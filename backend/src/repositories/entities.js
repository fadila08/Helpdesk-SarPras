const pool = require('../db');
const { id } = require('../http');

const reportQuery = [
  'SELECT r.*, p.name AS reporter_name, a.assignment_id, a.technician_id, a.assigned_at, t.name AS technician_name',
  'FROM issues_report r JOIN users p ON p.user_id = r.reporter_id',
  'LEFT JOIN assignments a ON a.active_report_key = r.report_id',
  'LEFT JOIN users t ON t.user_id = a.technician_id'
].join(' ');

async function listReports({ search, category, location, priority, assignmentStatus, from, to, page = '1', pageSize = '25' } = {}) {
  const limit = Math.min(id(pageSize), 100);
  const offset = (id(page) - 1) * limit;
  const clauses = [];
  const params = [];
  if (typeof search === 'string' && search.trim()) {
    clauses.push('CONCAT_WS(" ",r.report_code,r.category,r.location,r.description) LIKE ?');
    params.push('%' + search.trim() + '%');
  }
  for (const [column, value] of [['category',category],['location',location],['priority',priority]]) {
    if (typeof value !== 'string' || !value) continue;
    clauses.push('r.' + column + ' = ?');
    params.push(value);
  }
  if (assignmentStatus === 'assigned') clauses.push('a.assignment_id IS NOT NULL');
  if (assignmentStatus === 'unassigned') clauses.push('a.assignment_id IS NULL');
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { clauses.push('r.created_at >= ?'); params.push(from); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { clauses.push('r.created_at < DATE_ADD(?, INTERVAL 1 DAY)'); params.push(to); }
  const where = clauses.length ? ' WHERE ' + clauses.join(' AND ') : '';
  const [[rows], [[totals]]] = await Promise.all([
    pool.execute(reportQuery + where + ' ORDER BY r.created_at DESC, r.report_id DESC LIMIT ? OFFSET ?', [...params, limit, offset]),
    pool.execute('SELECT COUNT(*) AS total FROM issues_report r LEFT JOIN assignments a ON a.active_report_key = r.report_id' + where, params)
  ]);
  return { rows, total: totals.total, page: Number(page), pageSize: limit };
}

async function getReport(reportId, user) {
  const restricted = user?.role === 'technician';
  const [[row]] = await pool.execute(reportQuery + ' WHERE r.report_id = ?' + (restricted ? ' AND a.technician_id = ?' : ''),
    restricted ? [reportId, user.userId] : [reportId]);
  return row;
}

async function listTechnicians({ search = '', skill = '' }) {
  const [rows] = await pool.execute([
    'SELECT u.user_id AS technicianId,u.name,u.skills,c.capacity,',
    "(SELECT COUNT(*) FROM assignments a WHERE a.technician_id = u.user_id AND a.status IN ('active','in_progress')) AS activeAssignments",
    "FROM users u JOIN technician_capacities c ON c.technician_id = u.user_id WHERE u.role = 'technician'",
    'AND u.name LIKE ? AND u.skills LIKE ? ORDER BY u.name'
  ].join(' '), ['%' + String(search) + '%', '%' + String(skill) + '%']);
  return rows.map(row => ({ ...row, workloadPercent: Math.round(row.activeAssignments * 100 / row.capacity) }));
}

async function capacity(technicianId) {
  const [[row]] = await pool.execute("SELECT c.capacity FROM technician_capacities c JOIN users u ON u.user_id=c.technician_id WHERE c.technician_id=? AND u.role='technician'", [technicianId]);
  return row && { technicianId, capacity: row.capacity };
}

async function listAssignments({ reportId, technicianId, status }) {
  const clauses = [];
  const params = [];
  if (reportId !== undefined) { clauses.push('report_id = ?'); params.push(id(reportId)); }
  if (technicianId !== undefined) { clauses.push('technician_id = ?'); params.push(id(technicianId)); }
  if (status === 'active') clauses.push("status IN ('active','in_progress')");
  else if (status !== undefined) { clauses.push('status = ?'); params.push(String(status)); }
  const where = clauses.length ? ' WHERE ' + clauses.join(' AND ') : '';
  const [rows] = await pool.execute('SELECT assignment_id, report_id, technician_id, status, assigned_at FROM assignments' + where + ' ORDER BY assignment_id DESC', params);
  return { rows, count: rows.length };
}

async function history(reportId) {
  const [rows] = await pool.execute('SELECT l.*, u.name AS actor_name FROM assignment_logs l JOIN users u ON u.user_id = l.actor_id WHERE l.report_id = ? ORDER BY l.log_id DESC', [reportId]);
  return rows;
}

async function summary() {
  const [[row]] = await pool.execute([
    'SELECT COUNT(*) AS total, COUNT(a.assignment_id) AS assigned,',
    "COALESCE(SUM(a.assignment_id IS NULL AND r.status = 'verified'),0) AS awaiting,",
    "COALESCE(SUM(r.priority = 'high' AND a.assignment_id IS NULL AND r.status = 'verified'),0) AS urgent",
    'FROM issues_report r LEFT JOIN assignments a ON a.active_report_key = r.report_id'
  ].join(' '));
  return Object.fromEntries(Object.entries(row).map(([key,value]) => [key, Number(value)]));
}

module.exports = { listReports, getReport, listTechnicians, capacity, listAssignments, history, summary };
