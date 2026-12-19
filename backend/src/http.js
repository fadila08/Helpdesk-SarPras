class HttpError extends Error {
  constructor(status, code, message, data = null) {
    super(message);
    Object.assign(this, { status, code, data });
  }
}

function reply(res, status, code, message, data = null) {
  return res.status(status).json({ success: status < 400, code, message, data });
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) return reply(res, error.status, error.code, error.message, error.data);
  if (error.code === 'ER_DUP_ENTRY') return reply(res, 409, 'ASSIGNMENT_CONFLICT', 'Laporan sudah memiliki penugasan aktif.');
  if (error.type === 'entity.parse.failed') return reply(res, 400, 'INVALID_INPUT', 'JSON tidak valid.');
  console.error('Request failed:', error.code || error.message);
  return reply(res, 500, 'INTERNAL_ERROR', 'Permintaan gagal diproses.');
}

const asyncRoute = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const positiveInt = value => Number.isSafeInteger(value) && value > 0;
function id(value) {
  const result = Number(value);
  if (!positiveInt(result)) throw new HttpError(400, 'INVALID_INPUT', 'ID tidak valid.');
  return result;
}
function missing(message) { return new HttpError(404, 'RESOURCE_NOT_FOUND', message); }

module.exports = { HttpError, reply, errorHandler, asyncRoute, positiveInt, id, missing };
