const pool = require('../db');
const { HttpError, missing } = require('../http');
const { getReport } = require('../repositories/entities');

const validationUrl = process.env.VALIDATION_URL || 'http://localhost:3002';

async function validate(kind, payload) {
  try {
    const response = await fetch(validationUrl + '/api/v1/assignment-validations/' + kind, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-service-token': process.env.SERVICE_TOKEN },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000)
    });
    if (response.status === 404) throw missing('Teknisi atau kapasitas tidak ditemukan.');
    if (!response.ok) throw new Error('Validation service returned ' + response.status);
    return (await response.json()).data;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, 'VALIDATION_UNAVAILABLE', 'Layanan validasi belum tersedia. Coba lagi.');
  }
}

function conflict() {
  return new HttpError(409, 'ASSIGNMENT_CONFLICT', 'Laporan sudah memiliki penugasan aktif.');
}

function requireEligible(report) {
  if (!report) throw missing('Laporan tidak ditemukan.');
  if (report.status !== 'verified') throw new HttpError(409, 'REPORT_NOT_ELIGIBLE', 'Hanya laporan terverifikasi yang dapat ditugaskan.');
}

async function assign({ reportId, technicianId, workloadConfirmation, confirmationContext, actor }) {
  const report = await getReport(reportId);
  if (report?.assignment_id) throw conflict();
  requireEligible(report);

  const payload = { reportId, technicianId };
  const workload = await validate('workload', payload);
  if (workload.requiresConfirmation) {
    const contextMatches = confirmationContext?.capacity === workload.capacity && confirmationContext.activeAssignments === workload.activeAssignments;
    if (!workloadConfirmation || !contextMatches) throw new HttpError(409, 'WORKLOAD_CONFIRMATION_REQUIRED', 'Beban teknisi akan melebihi kapasitas.', workload);
    if (!actor.canOverrideWorkload) throw new HttpError(403, 'FORBIDDEN', 'Izin untuk melampaui kapasitas teknisi diperlukan.');
  }
  if ((await validate('conflict', payload)).hasConflict) throw conflict();

  const connection = await pool.getConnection();
  try {
    await connection.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await connection.beginTransaction();
    const [[currentReport]] = await connection.execute('SELECT report_code, status FROM issues_report WHERE report_id = ? FOR UPDATE', [reportId]);
    const [[active]] = await connection.execute('SELECT assignment_id FROM assignments WHERE active_report_key = ?', [reportId]);
    if (active) throw conflict();
    requireEligible(currentReport);
    const [[tech]] = await connection.execute("SELECT c.capacity FROM technician_capacities c JOIN users u ON u.user_id=c.technician_id WHERE c.technician_id=? AND u.role='technician' FOR UPDATE", [technicianId]);
    if (!tech) throw missing('Teknisi atau kapasitas tidak ditemukan.');
    const [[current]] = await connection.execute("SELECT COUNT(*) AS activeAssignments FROM assignments WHERE technician_id=? AND status IN ('active','in_progress')", [technicianId]);
    if (tech.capacity !== workload.capacity || Number(current.activeAssignments) !== workload.activeAssignments) {
      throw new HttpError(409, 'VALIDATION_CONTEXT_CHANGED', 'Beban atau kapasitas teknisi berubah. Muat ulang data lalu coba lagi.');
    }
    const [insert] = await connection.execute('INSERT INTO assignments (report_id,technician_id,assigned_by) VALUES (?,?,?)', [reportId, technicianId, actor.userId]);
    await connection.execute("UPDATE issues_report SET status='assigned' WHERE report_id=?", [reportId]);
    await connection.execute('INSERT INTO assignment_logs (report_id,assignment_id,actor_id,event,detail) VALUES (?,?,?,?,?)',
      [reportId, insert.insertId, actor.userId, 'ASSIGNMENT_CREATED', JSON.stringify({ technicianId, override: workload.requiresConfirmation, capacity: tech.capacity, activeAssignments: workload.activeAssignments })]);
    await connection.commit();
    return { assignmentId: insert.insertId, reportId, reportCode: currentReport.report_code, technicianId, status: 'active' };
  } catch (error) {
    await connection.rollback().catch(() => {});
    if (['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(error.code)) {
      throw new HttpError(409, 'VALIDATION_CONTEXT_CHANGED', 'Data penugasan berubah. Muat ulang data lalu coba lagi.');
    }
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = { assign };
