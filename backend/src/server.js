const path = require('node:path');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const api = require('./routes/api');
const auth = require('./middleware/auth');
const notifications = require('./services/notifications');
const pool = require('./db');
const { errorHandler, HttpError, reply } = require('./http');
const swaggerUi = require('swagger-ui-express');
const { stringify } = require('yaml');
const openapi = require('./openapi');

const app = express();
const port = Number(process.env.PORT || 3001);
const publicPath = path.join(__dirname, '..', 'public');

app.disable('x-powered-by');
const openapiYaml = stringify(openapi, { aliasDuplicateObjects: false });
app.get('/api-docs/openapi.json', (req, res) => res.json(openapi));
app.get('/api-docs/openapi.yaml', (req, res) => res.type('application/yaml').send(openapiYaml));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(null, {
  customSiteTitle: 'Dokumentasi API Sistem Sarpras',
  swaggerOptions: { url: './openapi.json', validatorUrl: null, displayRequestDuration: true }
}));
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const origin = req.get('origin');
  if (!['GET','HEAD','OPTIONS'].includes(req.method) && origin && origin !== req.protocol + '://' + req.get('host')) {
    return next(new HttpError(403, 'FORBIDDEN', 'Asal permintaan tidak diizinkan.'));
  }
  return next();
});
app.use('/api', express.json({ limit: '32kb' }));
app.get('/api/v1/health', async (req, res) => {
  try {
    const result = await Promise.all([
      pool.query('SELECT 1'),
      fetch((process.env.VALIDATION_URL || 'http://localhost:3002') + '/health', { signal: AbortSignal.timeout(2000) })
    ]);
    if (!result[1].ok) throw new Error('Validation unavailable');
    return reply(res, 200, 'OK', 'Layanan siap.');
  } catch {
    return reply(res, 503, 'NOT_READY', 'Layanan belum siap.');
  }
});
const loginLimiter = rateLimit({
  windowMs: 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, skipSuccessfulRequests: true,
  handler: (req, res) => reply(res, 429, 'RATE_LIMITED', 'Terlalu banyak percobaan masuk. Coba lagi dalam satu menit.')
});
app.post('/api/v1/auth/login', loginLimiter, auth.login);
app.post('/api/v1/auth/logout', auth.authenticate, auth.logout);
app.use('/api/v1', api);
app.use('/api', (req, res) => reply(res, 404, 'RESOURCE_NOT_FOUND', 'Endpoint tidak ditemukan.'));
app.use(express.static(publicPath));
app.get('*', (req, res) => res.sendFile(path.join(publicPath, 'index.html')));
app.use(errorHandler);
app.listen(port, '0.0.0.0', () => {
  console.log('Sarpras API listening on ' + port);
  notifications.startRetry();
});
