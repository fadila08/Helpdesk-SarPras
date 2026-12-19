import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';

process.loadEnvFile('.env');
const base = process.env.SARPRAS_TEST_URL || 'http://127.0.0.1:3011/api/v1';
const env = { ...process.env, DOCKER_CONFIG: process.env.DOCKER_CONFIG || process.env.HOME + '/.colima/sarpras/cli-config' };
const context = process.env.SARPRAS_DOCKER_CONTEXT || 'colima-sarpras';
const composeBin = process.env.SARPRAS_COMPOSE_BIN || 'docker-compose';

function sql(statement) {
  return execFileSync(composeBin, ['--context', context, 'exec', '-T', 'mysql', 'sh', '-c', 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -N -B "$MYSQL_DATABASE"'], {
    env, input: statement, encoding: 'utf8', stdio: ['pipe','pipe','pipe']
  }).trim();
}

async function http(path, { token, method = 'GET', payload } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: payload ? JSON.stringify(payload) : undefined
  });
  return { status: response.status, body: await response.json() };
}

async function login(email, password) {
  const result = await http('/auth/login', { method: 'POST', payload: { email, password } });
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return result.body.data.token;
}

const baseId = randomInt(100_000, 900_000) * 10;
const ids = Array.from({ length: 7 }, (_, offset) => baseId + offset);
const [success, overload, concurrent, rollback, notifyFail, boundary1, boundary2] = ids;
const triggerSuffix = String(baseId);
const assignmentTrigger = 'it_assign_' + triggerSuffix;
const notificationTrigger = 'it_notify_' + triggerSuffix;
let tests = 0;

async function check(name, run) {
  await run();
  tests += 1;
  console.log('PASS ' + name);
}

const admin = await login('admin@sarpras.local', process.env.SARPRAS_COORDINATOR_PASSWORD);
const regular = await login('koordinator@sarpras.local', process.env.SARPRAS_REGULAR_PASSWORD);
const technician = await login('rizky@sarpras.local', process.env.SARPRAS_TECHNICIAN_PASSWORD);
const assign = (reportId, technicianId, extra = {}, token = admin) => http('/assignment-process', {
  token, method: 'POST', payload: { reportId, technicianId, workloadConfirmation: false, ...extra }
});
const count = reportId => Number(sql('SELECT count(*) FROM assignments WHERE report_id=' + reportId));
const workload = async techId => {
  const result = await http('/technicians', { token: admin });
  return result.body.data.find(item => item.technicianId === techId);
};
function expected(result, status, code) {
  assert.equal(result.status, status, JSON.stringify(result.body));
  if (code) assert.equal(result.body.code, code, JSON.stringify(result.body));
}

try {
  sql('INSERT INTO issues_report (report_id,report_code,reporter_id,category,location,priority,status,description) VALUES ' +
    ids.map(value => '(' + value + ",'IT-" + value + "',10,'AC','Integration test','high','verified','Isolated integration fixture')").join(',') + ';');

  await check('health and authentication', async () => {
    expected(await http('/health'), 200, 'OK');
    expected(await http('/reports'), 401);
    expected(await http('/auth/login', { method: 'POST', payload: { email: 'admin@sarpras.local', password: 'wrong' } }), 401);
    if (process.env.SARPRAS_COORDINATOR_PASSWORD !== process.env.SARPRAS_REGULAR_PASSWORD) {
      expected(await http('/auth/login', { method: 'POST', payload: { email: 'admin@sarpras.local', password: process.env.SARPRAS_REGULAR_PASSWORD } }), 401);
    }
    expected(await assign(success, 25, {}, technician), 403, 'FORBIDDEN');
    expected(await http('/internal/assignments'), 403, 'FORBIDDEN');
  });

  await check('entity reads and search', async () => {
    const response = await http('/reports?search=IT-' + baseId + '&pageSize=1', { token: admin });
    expected(response, 200);
    assert.equal(response.body.data.rows[0].report_id, success);
    const capacity = await http('/technicians/25/capacity', { token: admin });
    expected(capacity, 200);
    assert.ok(capacity.body.data.capacity > 0);
  });

  await check('invalid input and missing resource', async () => {
    expected(await assign(-1, 25), 400, 'INVALID_INPUT');
    expected(await assign(99999999, 25), 404, 'RESOURCE_NOT_FOUND');
    expected(await assign(success, 99999999), 404, 'RESOURCE_NOT_FOUND');
    expected(await assign(success, 25, { workloadConfirmation: true }), 400, 'INVALID_INPUT');
    assert.equal(count(success), 0);
  });

  await check('success, new workload, audit and notification', async () => {
    const before = await workload(25);
    assert.ok(before.activeAssignments < before.capacity, 'The demo Rizky fixture must have room for one assignment.');
    const result = await assign(success, 25);
    expected(result, 201, 'ASSIGNMENT_CREATED');
    assert.equal(result.body.data.notificationStatus, 'CREATED');
    assert.equal(count(success), 1);
    const after = await workload(25);
    assert.equal(after.activeAssignments, before.activeAssignments + 1);
    const report = await http('/reports/' + success, { token: admin });
    assert.equal(report.body.data.status, 'assigned');
    const history = await http('/assignments/history?reportId=' + success, { token: admin });
    assert.equal(history.body.data[0].event, 'ASSIGNMENT_CREATED');
    const notifications = await http('/notifications', { token: technician });
    const notification = notifications.body.data.find(item => item.report_id === success);
    assert.ok(notification);
    expected(await http('/notifications/' + notification.notification_id + '/read', { token: technician, method: 'PATCH' }), 200);
    const updated = await http('/notifications/' + notification.notification_id, { token: technician });
    assert.ok(updated.body.data.read_at);
  });

  await check('duplicate assignment conflict', async () => {
    expected(await assign(success, 25), 409, 'ASSIGNMENT_CONFLICT');
    assert.equal(count(success), 1);
  });

  await check('overload requires confirmation, stale context denied, role denied, authorized override succeeds', async () => {
    const before = await workload(26);
    assert.ok(before.activeAssignments >= before.capacity);
    const warning = await assign(overload, 26);
    expected(warning, 409, 'WORKLOAD_CONFIRMATION_REQUIRED');
    assert.equal(warning.body.data.projectedAssignments, before.activeAssignments + 1);
    assert.equal(count(overload), 0);
    const context = { capacity: before.capacity, activeAssignments: before.activeAssignments };
    expected(await assign(overload, 26, { workloadConfirmation: true, confirmationContext: { ...context, activeAssignments: before.activeAssignments - 1 } }), 409, 'WORKLOAD_CONFIRMATION_REQUIRED');
    expected(await assign(overload, 26, { workloadConfirmation: true, confirmationContext: context }, regular), 403, 'FORBIDDEN');
    expected(await assign(overload, 26, { workloadConfirmation: true, confirmationContext: context }), 201, 'ASSIGNMENT_CREATED');
  });

  await check('capacity boundary at exactly 100%', async () => {
    const before = await workload(25);
    assert.equal(before.capacity - before.activeAssignments, 1, 'Demo Rizky fixture must be one assignment from capacity.');
    expected(await assign(boundary1, 25), 201, 'ASSIGNMENT_CREATED');
    const warning = await assign(boundary2, 25);
    expected(warning, 409, 'WORKLOAD_CONFIRMATION_REQUIRED');
    assert.equal(warning.body.data.workloadPercent, 100);
    assert.equal(count(boundary2), 0);
  });

  await check('concurrent requests create exactly one active assignment', async () => {
    const results = await Promise.all([assign(concurrent, 27), assign(concurrent, 28)]);
    assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
    assert.equal(count(concurrent), 1);
  });

  await check('persistence failure rolls back report and assignment', async () => {
    sql('DELIMITER $$\nCREATE TRIGGER ' + assignmentTrigger + ' BEFORE INSERT ON assignment_logs FOR EACH ROW BEGIN IF NEW.report_id=' + rollback + " THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='integration failure'; END IF; END$$\nDELIMITER ;\n");
    try {
      expected(await assign(rollback, 28), 500, 'INTERNAL_ERROR');
      assert.equal(count(rollback), 0);
      assert.equal(sql('SELECT status FROM issues_report WHERE report_id=' + rollback), 'verified');
    } finally { sql('DROP TRIGGER IF EXISTS ' + assignmentTrigger); }
  });

  await check('notification failure preserves assignment and retries after recovery', async () => {
    sql('DELIMITER $$\nCREATE TRIGGER ' + notificationTrigger + ' BEFORE INSERT ON notifications FOR EACH ROW BEGIN IF NEW.report_id=' + notifyFail + " THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='integration failure'; END IF; END$$\nDELIMITER ;\n");
    try {
      const result = await assign(notifyFail, 28);
      expected(result, 201, 'ASSIGNMENT_CREATED');
      assert.equal(result.body.data.notificationStatus, 'FAILED');
      assert.equal(count(notifyFail), 1);
      assert.equal(sql('SELECT notification_status FROM assignments WHERE report_id=' + notifyFail), 'FAILED');
    } finally { sql('DROP TRIGGER IF EXISTS ' + notificationTrigger); }
    for (let attempt = 0; attempt < 15; attempt++) {
      if (sql('SELECT notification_status FROM assignments WHERE report_id=' + notifyFail) === 'CREATED') break;
      await new Promise(resolve => setTimeout(resolve, 1500));
    }
    assert.equal(sql('SELECT notification_status FROM assignments WHERE report_id=' + notifyFail), 'CREATED');
    assert.equal(sql('SELECT COUNT(*) FROM notifications WHERE report_id=' + notifyFail), '1');
  });
  console.log('PASS ' + tests + ' integration scenarios');
} finally {
  sql('DROP TRIGGER IF EXISTS ' + assignmentTrigger + '; DROP TRIGGER IF EXISTS ' + notificationTrigger +
    '; DELETE FROM notifications WHERE report_id IN (' + ids.join(',') + ')' +
    '; DELETE FROM assignment_logs WHERE report_id IN (' + ids.join(',') + ')' +
    '; DELETE FROM assignments WHERE report_id IN (' + ids.join(',') + ')' +
    '; DELETE FROM issues_report WHERE report_id IN (' + ids.join(',') + ');');
  console.log('Integration fixtures cleaned up.');
}
