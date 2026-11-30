import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { db } from './db.js';
import { config } from './config.js';

const scrypt = promisify(crypto.scrypt);
const COOKIE = config.secure ? '__Host-htmlab' : 'htmlab_session';
const TTL = 14 * 24 * 3600 * 1000;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString('hex')}:${(await scrypt(pw, salt, 64)).toString('hex')}`;
}
const DUMMY = `${'00'.repeat(16)}:${'00'.repeat(64)}`;
/** Gasta o mesmo tempo com ou sem conta, para não revelar quais e-mails existem. */
export async function checkPassword(pw, stored) {
  const [salt, hash] = (stored || DUMMY).split(':');
  const got = await scrypt(pw, Buffer.from(salt, 'hex'), 64);
  return crypto.timingSafeEqual(got, Buffer.from(hash, 'hex')) && Boolean(stored);
}

const cookieOpts = { httpOnly: true, sameSite: 'lax', secure: config.secure, path: '/' };

export function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(sha(token), userId, Date.now() + TTL);
  res.cookie(COOKIE, token, { ...cookieOpts, maxAge: TTL });
}
export function endSession(req, res) {
  if (req.sessionHash) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionHash);
  res.clearCookie(COOKIE, cookieOpts);
}
export const endAllSessions = (userId) => db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);

export function loadUser(req, res, next) {
  const c = (req.headers.cookie || '').split(/;\s*/).find((x) => x.startsWith(COOKIE + '='));
  req.user = null;
  if (c) {
    const hash = sha(c.slice(COOKIE.length + 1));
    const user = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ?`).get(hash, Date.now());
    if (user) { req.user = user; req.sessionHash = hash; }
  }
  res.locals.user = req.user;
  next();
}

export function requireUser(req, res, next) {
  if (req.user) return next();
  if (req.method === 'GET') return res.redirect('/entrar?voltar=' + encodeURIComponent(req.originalUrl));
  req.resume();
  fail(req, res, 401, 'Sua sessão terminou. Entre de novo para continuar.');
}
export function requireAdmin(req, res, next) {
  if (req.user?.role === 'admin') return next();
  req.resume();
  res.status(404).render('error', { title: 'Página não encontrada', message: 'Esse endereço não existe na plataforma.' });
}

/** Barra POST vindo de outra origem, inclusive dos sites dos alunos. */
export function sameOrigin(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const { origin } = req.headers;
  if (origin ? origin === config.appUrl : req.headers['sec-fetch-site'] === 'same-origin') return next();
  req.resume();
  fail(req, res, 403, `Pedido recusado: ele não veio de ${config.appUrl}. Se este não é o endereço da plataforma, ajuste APP_URL.`);
}

const wantsJson = (req) => (req.headers.accept || '').includes('application/json');
export function fail(req, res, status, message) {
  if (wantsJson(req)) return res.status(status).json({ error: message });
  res.status(status).render('error', { title: 'Não deu certo', message });
}
export function done(req, res, url) {
  if (wantsJson(req)) return res.json({ redirect: url });
  res.redirect(303, url);
}

/** Limite simples em memória (um processo só). */
export function rateLimit(max, windowMs) {
  const hits = new Map();
  return (key) => {
    const now = Date.now();
    if (hits.size > 10000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
    const h = hits.get(key);
    if (!h || h.until < now) { hits.set(key, { n: 1, until: now + windowMs }); return true; }
    return ++h.n <= max;
  };
}
