const pool = require('../db');
const { missing } = require('../http');

async function deliver(assignmentId) {
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [[assignment]] = await connection.execute('SELECT * FROM assignments WHERE assignment_id = ? FOR UPDATE', [assignmentId]);
    if (assignment.notification_status !== 'CREATED') {
      await connection.execute('INSERT INTO notifications (recipient_id,report_id,assignment_id,type,message) VALUES (?,?,?,?,?)',
        [assignment.technician_id, assignment.report_id, assignmentId, 'ASSIGNMENT_CREATED', 'Anda mendapat penugasan laporan sarana dan prasarana baru.']);
      await connection.execute("UPDATE assignments SET notification_status='CREATED' WHERE assignment_id=?", [assignmentId]);
    }
    await connection.commit();
    return 'CREATED';
  } catch (error) {
    await connection?.rollback().catch(() => {});
    console.error('Notification delivery failed:', error.code || error.message);
  } finally {
    connection?.release();
  }
  await pool.execute("UPDATE assignments SET notification_status='FAILED' WHERE assignment_id=? AND notification_status<>'CREATED'", [assignmentId]).catch(error => {
    console.error('Could not record notification failure:', error.code || error.message);
  });
  return 'FAILED';
}

function startRetry() {
  let running = false;
  return setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const [rows] = await pool.execute("SELECT assignment_id FROM assignments WHERE notification_status<>'CREATED' ORDER BY assignment_id LIMIT 100");
      for (const row of rows) await deliver(row.assignment_id);
    } catch (error) {
      console.error('Notification retry failed:', error.code || error.message);
    } finally {
      running = false;
    }
  }, 15_000);
}

const view = [
  'SELECT n.*,u.name AS recipient_name,r.report_code FROM notifications n',
  'JOIN users u ON u.user_id=n.recipient_id LEFT JOIN issues_report r ON r.report_id=n.report_id'
].join(' ');

async function list(user, { readStatus, type, from, to } = {}) {
  const clauses = [];
  const values = [];
  if (user.role !== 'coordinator') { clauses.push('n.recipient_id = ?'); values.push(user.userId); }
  if (readStatus === 'unread') clauses.push('n.read_at IS NULL');
  if (readStatus === 'read') clauses.push('n.read_at IS NOT NULL');
  if (typeof type === 'string' && type) { clauses.push('n.type = ?'); values.push(type); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { clauses.push('n.created_at >= ?'); values.push(from); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { clauses.push('n.created_at < DATE_ADD(?, INTERVAL 1 DAY)'); values.push(to); }
  const where = clauses.length ? ' WHERE ' + clauses.join(' AND ') : '';
  const [rows] = await pool.execute(view + where + ' ORDER BY n.notification_id DESC LIMIT 200', values);
  return rows;
}

async function detail(user, notificationId) {
  const isCoordinator = user.role === 'coordinator';
  const [[row]] = await pool.execute(view + ' WHERE n.notification_id = ?' + (isCoordinator ? '' : ' AND n.recipient_id = ?'),
    isCoordinator ? [notificationId] : [notificationId, user.userId]);
  if (!row) throw missing('Notifikasi tidak ditemukan.');
  return row;
}

async function markRead(userId, notificationId) {
  const [result] = await pool.execute('UPDATE notifications SET read_at=COALESCE(read_at,CURRENT_TIMESTAMP) WHERE notification_id=? AND recipient_id=?', [notificationId, userId]);
  if (!result.affectedRows) throw missing('Notifikasi tidak ditemukan.');
}

module.exports = { deliver, startRetry, list, detail, markRead };
