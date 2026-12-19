const crypto = require('node:crypto');
const pool = require('../db');
const { HttpError, reply, asyncRoute } = require('../http');

const sessions = new Map();
const SESSION_AGE = 8 * 60 * 60 * 1000;
const demoPasswordKeys = new Map([
  ['admin@sarpras.local', 'COORDINATOR_PASSWORD'],
  ['koordinator@sarpras.local', 'REGULAR_PASSWORD'],
  ['rizky@sarpras.local', 'TECHNICIAN_PASSWORD'],
  ['dedi@sarpras.local', 'DEDI_PASSWORD'],
  ['andi@sarpras.local', 'ANDI_PASSWORD'],
  ['fajar@sarpras.local', 'FAJAR_PASSWORD']
]);

function secretMatches(input, expected) {
  if (typeof input !== 'string' || !expected) return false;
  const digest = text => crypto.createHash('sha256').update(text).digest();
  return crypto.timingSafeEqual(digest(input), digest(expected));
}

function getToken(req) {
  const bearer = req.get('authorization')?.match(/^Bearer (\S+)$/i);
  if (bearer) return bearer[1];
  return req.get('cookie')?.match(/(?:^|; )sarpras_session=([a-f0-9]+)/)?.[1];
}

function publicUser(row) {
  return { userId: row.user_id, name: row.name, role: row.role, canOverrideWorkload: Boolean(row.can_override_workload) };
}

const login = asyncRoute(async (req, res) => {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string') throw new HttpError(400, 'INVALID_INPUT', 'Masukkan email dan kata sandi.');
  const address = email.trim().toLowerCase();
  if (!secretMatches(password, process.env[demoPasswordKeys.get(address)])) {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Email atau kata sandi salah.');
  }
  const [[row]] = await pool.execute('SELECT user_id,name,role,can_override_workload FROM users WHERE email = ?', [address]);
  if (!row) throw new HttpError(401, 'UNAUTHENTICATED', 'Email atau kata sandi salah.');
  const token = crypto.randomBytes(32).toString('hex');
  const user = publicUser(row);
  for (const [key, session] of sessions) if (session.expires < Date.now()) sessions.delete(key);
  sessions.set(token, { user, expires: Date.now() + SESSION_AGE });
  res.cookie('sarpras_session', token, { httpOnly: true, sameSite: 'strict', maxAge: SESSION_AGE, secure: req.secure, path: '/' });
  return reply(res, 200, 'AUTHENTICATED', 'Login berhasil.', { user, token });
});

function authenticate(req, res, next) {
  const session = sessions.get(getToken(req));
  if (session && session.expires >= Date.now()) {
    req.user = session.user;
    return next();
  }
  return next(new HttpError(401, 'UNAUTHENTICATED', 'Silakan masuk terlebih dahulu.'));
}

function requireCoordinator(req, res, next) {
  if (req.user?.role !== 'coordinator') return next(new HttpError(403, 'FORBIDDEN', 'Akses koordinator diperlukan.'));
  return next();
}

function serviceOnly(req, res, next) {
  if (secretMatches(req.get('x-service-token'), process.env.SERVICE_TOKEN)) return next();
  return next(new HttpError(403, 'FORBIDDEN', 'Akses layanan internal diperlukan.'));
}

function logout(req, res) {
  sessions.delete(getToken(req));
  res.clearCookie('sarpras_session', { path: '/' });
  return reply(res, 200, 'LOGGED_OUT', 'Sesi berakhir.');
}

module.exports = { login, authenticate, requireCoordinator, serviceOnly, logout };
