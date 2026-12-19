const express = require('express');
const { authenticate, requireCoordinator, serviceOnly } = require('../middleware/auth');
const { HttpError, reply, asyncRoute, id, positiveInt, missing } = require('../http');
const entities = require('../repositories/entities');
const assignment = require('../services/assignment');
const notifications = require('../services/notifications');

const router = express.Router();
const read = (path, handler) => router.get(path, authenticate, requireCoordinator, asyncRoute(async (req, res) => {
  return reply(res, 200, 'OK', 'Data berhasil dimuat.', await handler(req));
}));

router.get('/internal/technicians/:technicianId/capacity', serviceOnly, asyncRoute(async (req, res) => {
  const result = await entities.capacity(id(req.params.technicianId));
  if (!result) throw missing('Teknisi tidak ditemukan.');
  return reply(res, 200, 'OK', 'Kapasitas tersedia.', result);
}));
router.get('/internal/assignments', serviceOnly, asyncRoute(async (req, res) => {
  return reply(res, 200, 'OK', 'Penugasan tersedia.', await entities.listAssignments(req.query));
}));

router.get('/me', authenticate, (req, res) => reply(res, 200, 'OK', 'Sesi aktif.', req.user));
read('/reports', req => entities.listReports(req.query));
router.get('/reports/:reportId', authenticate, asyncRoute(async (req, res) => {
  const report = await entities.getReport(id(req.params.reportId), req.user);
  if (!report) throw missing('Laporan tidak ditemukan.');
  return reply(res, 200, 'OK', 'Laporan tersedia.', report);
}));
read('/technicians', req => entities.listTechnicians(req.query));
read('/technicians/:technicianId/capacity', async req => {
  const result = await entities.capacity(id(req.params.technicianId));
  if (!result) throw missing('Teknisi tidak ditemukan.');
  return result;
});
read('/assignments', req => entities.listAssignments(req.query));
read('/assignments/history', req => entities.history(id(req.query.reportId)));
read('/dashboard/summary', () => entities.summary());

router.post('/assignment-process', authenticate, requireCoordinator, asyncRoute(async (req, res) => {
  const { reportId, technicianId, workloadConfirmation = false, confirmationContext } = req.body || {};
  if (![reportId, technicianId].every(positiveInt) || typeof workloadConfirmation !== 'boolean') {
    throw new HttpError(400, 'INVALID_INPUT', 'Parameter penugasan tidak valid.');
  }
  if (workloadConfirmation && (!positiveInt(confirmationContext?.capacity) ||
      !Number.isSafeInteger(confirmationContext.activeAssignments) || confirmationContext.activeAssignments < 0)) {
    throw new HttpError(400, 'INVALID_INPUT', 'Konteks konfirmasi tidak valid.');
  }
  const result = await assignment.assign({ reportId, technicianId, workloadConfirmation, confirmationContext, actor: req.user });
  const notificationStatus = await notifications.deliver(result.assignmentId);
  return reply(res, 201, 'ASSIGNMENT_CREATED', notificationStatus === 'CREATED' ? 'Teknisi berhasil ditugaskan.' : 'Penugasan berhasil. Notifikasi akan dicoba kembali.', { ...result, notificationStatus });
}));

router.get('/notifications', authenticate, asyncRoute(async (req, res) => reply(res, 200, 'OK', 'Notifikasi tersedia.', await notifications.list(req.user, req.query))));
router.get('/notifications/:notificationId', authenticate, asyncRoute(async (req, res) => reply(res, 200, 'OK', 'Notifikasi tersedia.', await notifications.detail(req.user, id(req.params.notificationId)))));
router.patch('/notifications/:notificationId/read', authenticate, asyncRoute(async (req, res) => {
  await notifications.markRead(req.user.userId, id(req.params.notificationId));
  return reply(res, 200, 'OK', 'Notifikasi ditandai dibaca.');
}));

module.exports = router;
