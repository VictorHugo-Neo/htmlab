import { Router } from 'express';
import { config } from '../config.js';
import { db } from '../db.js';
import { clip, deleteUser } from '../projects.js';
import { hashPassword, checkPassword, startSession, endSession, endAllSessions, requireUser, rateLimit } from '../auth.js';

export const accountRoutes = Router();
const loginByIp = rateLimit(200, 10 * 60e3);
const loginByAccount = rateLimit(10, 10 * 60e3);
const signupByIp = rateLimit(80, 60 * 60e3);

const classes = () => db.prepare("SELECT MIN(class_name) n FROM users WHERE class_name <> '' GROUP BY fold(class_name) ORDER BY 1").all().map((r) => r.n);
const safeBack = (v) => (typeof v === 'string' && /^\/(?![/\\])[\w\-./?=&%]*$/.test(v) ? v : '/painel');

function checkProfile(b) {
  const v = { name: clip(b.name, 80).replace(/\s+/g, ' '), email: clip(b.email, 160).toLowerCase(), class_name: clip(b.class_name, 60).replace(/\s+/g, ' ') };
  const e = {};
  if (v.name.length < 2) e.name = 'Escreva seu nome, com pelo menos 2 letras.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) e.email = 'O e-mail está incompleto. Exemplo: nome@gmail.com';
  return { v, e };
}
const badPassword = (p) => (typeof p !== 'string' || p.length < 8 ? 'A senha está curta. Use pelo menos 8 letras ou números.' : p.length > 200 ? 'A senha é longa demais. Use até 200 caracteres.' : null);

const signup = (res, status, values = {}, errors = {}) => res.status(status).render('signup', { title: status >= 400 ? 'Erro ao criar conta' : 'Criar conta', values, errors, classes: classes(), needCode: Boolean(config.registrationCode) });

accountRoutes.get('/cadastro', (req, res) => (req.user ? res.redirect('/painel') : signup(res, 200)));
accountRoutes.post('/cadastro', async (req, res) => {
  const { v, e } = checkProfile(req.body);
  if (!signupByIp(req.ip)) e.form = 'Muitos cadastros vindos deste lugar. Tente daqui a uma hora.';
  const bad = badPassword(req.body.password);
  if (bad) e.password = bad;
  if (config.registrationCode && clip(req.body.code, 100) !== config.registrationCode) e.code = 'Este código não está certo. Confira com o professor.';
  if (!Object.keys(e).length) {
    const hash = await hashPassword(req.body.password);
    try {
      const { lastInsertRowid } = db.prepare('INSERT INTO users (name, email, class_name, password_hash, created_at) VALUES (?,?,?,?,?)').run(v.name, v.email, v.class_name, hash, Date.now());
      startSession(res, lastInsertRowid);
      return res.redirect(303, '/painel/novo?ok=conta');
    } catch (err) {
      if (err.code !== 'SQLITE_CONSTRAINT_UNIQUE') throw err;
      e.email = 'Já existe uma conta com este e-mail. Se ela é sua, use a página Entrar.';
    }
  }
  signup(res, 422, v, e);
});

accountRoutes.get('/entrar', (req, res) => (req.user ? res.redirect('/painel') : res.render('login', { title: 'Entrar', email: '', error: null, back: safeBack(req.query.voltar), must: Boolean(req.query.voltar) })));
accountRoutes.post('/entrar', async (req, res) => {
  const email = clip(req.body.email, 160).toLowerCase();
  const back = safeBack(req.body.voltar);
  const retry = (status, error) => res.status(status).render('login', { title: 'Erro ao entrar', email, error, back, must: false });
  if (!loginByIp(req.ip) || !loginByAccount(email)) return retry(429, 'Muitas tentativas. Espere 10 minutos e tente de novo.');
  const u = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(email);
  if (!await checkPassword(String(req.body.password ?? '').slice(0, 200), u?.password_hash)) return retry(422, 'O e-mail ou a senha não estão certos. Confira se a tecla Caps Lock está desligada e tente de novo.');
  startSession(res, u.id);
  res.redirect(303, back);
});
const GUIDES = new Set(['inicio', 'inicio-vazio', 'aluno', 'projeto', 'entrar', 'cadastro', 'painel-vazio', 'painel', 'enviar', 'publicado', 'editar', 'conta', 'confirmar', 'admin']);
accountRoutes.post('/guia', requireUser, (req, res) => {
  const { tela } = req.body;
  if (!GUIDES.has(tela)) return res.sendStatus(422);
  const seen = new Set(req.user.guides.split(',').filter(Boolean)).add(tela);
  db.prepare('UPDATE users SET guides = ? WHERE id = ?').run([...seen].join(','), req.user.id);
  res.sendStatus(204);
});
accountRoutes.post('/sair', (req, res) => { endSession(req, res); res.redirect(303, '/?ok=saiu'); });

const account = (req, res, status = 200, extra = {}) => res.status(status).render('account', { title: status >= 400 ? 'Erro em Minha conta' : 'Minha conta', values: req.user, errors: {}, classes: classes(), notice: null, ...extra });
const OK = { perfil: 'Pronto! Seus dados foram salvos.', senha: 'Pronto! Sua senha foi trocada. Nos outros aparelhos, você vai precisar entrar de novo.' };
accountRoutes.get('/conta', requireUser, (req, res) => account(req, res, 200, { notice: Object.hasOwn(OK, req.query.ok ?? '') ? OK[req.query.ok] : null }));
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
  if (!await checkPassword(String(req.body.current ?? '').slice(0, 200), req.user.password_hash)) return account(req, res, 422, { errors: { current: 'Esta não é a sua senha atual. Tente de novo.' } });
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(await hashPassword(req.body.password), req.user.id);
  endAllSessions(req.user.id);
  startSession(res, req.user.id);
  res.redirect(303, '/conta?ok=senha');
});
const confirmDelete = (res, status = 200, error = null) => res.status(status).render('confirm', {
  title: 'Excluir sua conta?', back: '/conta', action: '/conta/excluir', fields: {}, danger: true, askPassword: true, error,
  effects: ['Sua conta deixa de existir e você sai da plataforma.', 'Todos os seus projetos e arquivos são apagados.', 'Não dá para desfazer depois.'],
  yes: 'Sim, excluir minha conta', no: 'Não, manter minha conta',
});
accountRoutes.get('/conta/excluir', requireUser, (req, res) => confirmDelete(res));
accountRoutes.post('/conta/excluir', requireUser, async (req, res) => {
  if (!loginByAccount(req.user.email)) return confirmDelete(res, 429, 'Muitas tentativas. Espere 10 minutos.');
  if (!await checkPassword(String(req.body.current ?? '').slice(0, 200), req.user.password_hash)) return confirmDelete(res, 422, 'Esta não é a sua senha. Tente de novo.');
  if (req.user.role === 'admin' && db.prepare("SELECT COUNT(*) n FROM users WHERE role='admin'").get().n === 1) {
    return confirmDelete(res, 422, 'Você é a única pessoa na administração. Dê acesso a outra antes de excluir a conta.');
  }
  await deleteUser(req.user.id);
  endSession(req, res);
  res.redirect(303, '/?ok=conta');
});
