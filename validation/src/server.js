const { timingSafeEqual } = require('node:crypto');
const express = require('express');

const app = express();
const token = Buffer.from(process.env.SERVICE_TOKEN || '');
const apiUrl = process.env.API_URL || 'http://localhost:3001';

const reply = (res, status, code, message, data = null) => res.status(status).json({ success: status < 400, code, message, data });
const positiveInt = value => Number.isSafeInteger(value) && value > 0;
const route = handler => (req, res, next) => handler(req, res).catch(next);

app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));
app.get('/health', (req, res) => reply(res, 200, 'OK', 'Validation service ready.'));
app.use('/api/v1/assignment-validations', (req, res, next) => {
  const presented = Buffer.from(req.get('x-service-token') || '');
  if (!token.length || presented.length !== token.length || !timingSafeEqual(presented, token)) {
    return reply(res, 403, 'FORBIDDEN', 'Internal service access required.');
  }
  const { technicianId, reportId } = req.body || {};
  if (![technicianId, reportId].every(positiveInt)) return reply(res, 400, 'INVALID_INPUT', 'Invalid report or technician ID.');
  return next();
});

async function getEntity(path) {
  const response = await fetch(apiUrl + '/api/v1/internal' + path, {
    headers: { 'x-service-token': token.toString() },
    signal: AbortSignal.timeout(3000)
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Entity service returned ' + response.status);
  return (await response.json()).data;
}

app.post('/api/v1/assignment-validations/workload', route(async (req, res) => {
  const { technicianId } = req.body;
  const [technician, assignments] = await Promise.all([
    getEntity('/technicians/' + technicianId + '/capacity'),
    getEntity('/assignments?status=active&technicianId=' + technicianId)
  ]);
  if (!technician) return reply(res, 404, 'RESOURCE_NOT_FOUND', 'Technician not found.');
  const { capacity } = technician;
  const activeAssignments = assignments.count;
  const projectedAssignments = activeAssignments + 1;
  return reply(res, 200, 'WORKLOAD_VALIDATED', 'Workload validated.', {
    technicianId, capacity, activeAssignments, projectedAssignments,
    workloadPercent: Math.round(activeAssignments * 100 / capacity),
    projectedWorkloadPercent: Math.round(projectedAssignments * 100 / capacity),
    requiresConfirmation: projectedAssignments > capacity
  });
}));
app.post('/api/v1/assignment-validations/conflict', route(async (req, res) => {
  const assignments = await getEntity('/assignments?status=active&reportId=' + req.body.reportId);
  const hasConflict = assignments.count > 0;
  return reply(res, 200, 'CONFLICT_VALIDATED', 'Conflict validated.', {
    hasConflict, reason: hasConflict ? 'ACTIVE_ASSIGNMENT_EXISTS' : null
  });
}));
app.use((error, req, res, next) => {
  if (error.type === 'entity.parse.failed') return reply(res, 400, 'INVALID_INPUT', 'Invalid JSON.');
  console.error('Validation failed:', error.name);
  return reply(res, 503, 'ENTITY_SERVICE_UNAVAILABLE', 'Entity service unavailable.');
});
app.listen(Number(process.env.PORT || 3002), '0.0.0.0', () => console.log('Validation service listening.'));
