import { Router } from 'express';
import { config } from '../config.js';
import { db } from '../db.js';
import { clip, deleteUser } from '../projects.js';
import { hashPassword, checkPassword, startSession, endSession, endAllSessions, requireUser, rateLimit } from '../auth.js';

export const accountRoutes = Router();
// Uma turma inteira sai pelo mesmo IP: limite por IP folgado, limite por conta apertado.
const loginByIp = rateLimit(200, 10 * 60e3);
const loginByAccount = rateLimit(10, 10 * 60e3);
const signupByIp = rateLimit(80, 60 * 60e3);

const classes = () => db.prepare("SELECT MIN(class_name) n FROM users WHERE class_name <> '' GROUP BY fold(class_name) ORDER BY 1").all().map((r) => r.n);
const safeBack = (v) => (typeof v === 'string' && /^\/(?![/\\])[\w\-./?=&%]*$/.test(v) ? v : '/painel');

function checkProfile(b) {
  const v = { name: clip(b.name, 80).replace(/\s+/g, ' '), email: clip(b.email, 160).toLowerCase(), class_name: clip(b.class_name, 60).replace(/\s+/g, ' ') };
  const e = {};
  if (v.name.length < 2) e.name = 'Escreva seu nome.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) e.email = 'Confira o e-mail, ele parece incompleto.';
  return { v, e };
}
const badPassword = (p) => (typeof p !== 'string' || p.length < 8 ? 'A senha precisa de pelo menos 8 caracteres.' : p.length > 200 ? 'A senha é longa demais.' : null);

const signup = (res, status, values = {}, errors = {}) => res.status(status).render('signup', { title: 'Criar conta', values, errors, classes: classes(), needCode: Boolean(config.registrationCode) });

accountRoutes.get('/cadastro', (req, res) => (req.user ? res.redirect('/painel') : signup(res, 200)));
accountRoutes.post('/cadastro', async (req, res) => {
  const { v, e } = checkProfile(req.body);
  if (!signupByIp(req.ip)) e.form = 'Muitos cadastros vindos deste lugar. Tente daqui a uma hora.';
  const bad = badPassword(req.body.password);
  if (bad) e.password = bad;
  if (config.registrationCode && clip(req.body.code, 100) !== config.registrationCode) e.code = 'Código incorreto. Peça ao professor.';
  if (!Object.keys(e).length) {
    const hash = await hashPassword(req.body.password);
    try {
      const { lastInsertRowid } = db.prepare('INSERT INTO users (name, email, class_name, password_hash, created_at) VALUES (?,?,?,?,?)').run(v.name, v.email, v.class_name, hash, Date.now());
      startSession(res, lastInsertRowid);
      return res.redirect(303, '/painel/novo');
    } catch (err) {
      if (err.code !== 'SQLITE_CONSTRAINT_UNIQUE') throw err;
      e.email = 'Já existe uma conta com este e-mail. Entre com ela.';
    }
  }
  signup(res, 422, v, e);
});

accountRoutes.get('/entrar', (req, res) => (req.user ? res.redirect('/painel') : res.render('login', { title: 'Entrar', email: '', error: null, back: safeBack(req.query.voltar) })));
accountRoutes.post('/entrar', async (req, res) => {
  const email = clip(req.body.email, 160).toLowerCase();
  const back = safeBack(req.body.voltar);
  const retry = (status, error) => res.status(status).render('login', { title: 'Entrar', email, error, back });
  if (!loginByIp(req.ip) || !loginByAccount(email)) return retry(429, 'Muitas tentativas. Espere 10 minutos e tente de novo.');
  const u = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(email);
  if (!await checkPassword(String(req.body.password ?? '').slice(0, 200), u?.password_hash)) return retry(422, 'E-mail ou senha incorretos.');
  startSession(res, u.id);
  res.redirect(303, back);
});
accountRoutes.post('/sair', (req, res) => { endSession(req, res); res.redirect(303, '/'); });

const account = (req, res, status = 200, extra = {}) => res.status(status).render('account', { title: 'Minha conta', values: req.user, errors: {}, classes: classes(), ok: null, ...extra });
const OK = { perfil: 'Dados salvos.', senha: 'Senha trocada. Outros aparelhos foram desconectados.' };
accountRoutes.get('/conta', requireUser, (req, res) => account(req, res, 200, { ok: Object.hasOwn(OK, req.query.ok ?? '') ? OK[req.query.ok] : null }));
accountRoutes.post('/conta', requireUser, (req, res) => {
  const { v, e } = checkProfile(req.body);
  if (!Object.keys(e).length) {
    try {
      db.prepare('UPDATE users SET name=?, email=?, class_name=? WHERE id=?').run(v.name, v.email, v.class_name, req.user.id);
      return res.redirect(303, '/conta?ok=perfil');
    } catch (err) {
      if (err.code !== 'SQLITE_CONSTRAINT_UNIQUE') throw err;
      e.email = 'Outra conta já usa este e-mail.';
    }
  }
  account(req, res, 422, { values: v, errors: e });
});
accountRoutes.post('/conta/senha', requireUser, async (req, res) => {
  const bad = badPassword(req.body.password);
  if (bad) return account(req, res, 422, { errors: { password: bad } });
  if (!loginByAccount(req.user.email)) return account(req, res, 429, { errors: { current: 'Muitas tentativas. Espere 10 minutos.' } });
  if (!await checkPassword(String(req.body.current ?? '').slice(0, 200), req.user.password_hash)) return account(req, res, 422, { errors: { current: 'A senha atual não confere.' } });
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(await hashPassword(req.body.password), req.user.id);
  endAllSessions(req.user.id);
  startSession(res, req.user.id);
  res.redirect(303, '/conta?ok=senha');
});
accountRoutes.post('/conta/excluir', requireUser, async (req, res) => {
  if (!loginByAccount(req.user.email)) return account(req, res, 429, { errors: { remove: 'Muitas tentativas. Espere 10 minutos.' } });
  if (!await checkPassword(String(req.body.current ?? '').slice(0, 200), req.user.password_hash)) return account(req, res, 422, { errors: { remove: 'A senha não confere.' } });
  if (req.user.role === 'admin' && db.prepare("SELECT COUNT(*) n FROM users WHERE role='admin'").get().n === 1) {
    return account(req, res, 422, { errors: { remove: 'Você é a única pessoa na administração. Promova outra antes de excluir a conta.' } });
  }
  await deleteUser(req.user.id);
  endSession(req, res);
  res.redirect(303, '/');
});
