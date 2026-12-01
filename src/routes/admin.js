import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../db.js';
import { requireUser, requireAdmin, hashPassword, endAllSessions, fail } from '../auth.js';
import { deleteUser } from '../projects.js';

export const adminRoutes = Router();
adminRoutes.use('/admin', requireUser, requireAdmin);

function page(res, extra = {}) {
  res.render('admin', {
    title: 'Administração', newPassword: null, notice: null,
    projects: db.prepare(`SELECT p.id, p.slug, p.title, p.authors, p.visibility, p.blocked, p.total_bytes, p.created_at, u.name AS owner_name, u.class_name
      FROM projects p JOIN users u ON u.id = p.user_id ORDER BY p.created_at DESC`).all(),
    users: db.prepare(`SELECT u.id, u.name, u.email, u.class_name, u.role, u.created_at, COUNT(p.id) AS projects
      FROM users u LEFT JOIN projects p ON p.user_id = u.id GROUP BY u.id ORDER BY u.name`).all(),
    ...extra,
  });
}
const OK = { fora: 'O projeto saiu do ar.', volta: 'O projeto voltou ao ar.', excluido: 'O projeto foi excluído.', conta: 'A conta e os projetos dela foram excluídos.', papel: 'A permissão da conta foi mudada.' };
adminRoutes.get('/admin', (req, res) => page(res, { notice: Object.hasOwn(OK, req.query.ok ?? '') ? OK[req.query.ok] : null }));

adminRoutes.get('/admin/projetos/:id/bloqueio', (req, res, next) => {
  const p = db.prepare('SELECT id, title, blocked FROM projects WHERE id = ?').get(req.params.id);
  if (!p) return next();
  if (p.blocked) return res.redirect('/admin');
  res.render('confirm', {
    title: `Tirar “${p.title}” do ar?`, back: '/admin', action: `/admin/projetos/${p.id}/bloqueio`, fields: { blocked: '1' }, danger: true,
    effects: ['O projeto some da galeria e o link para de funcionar.', 'Os arquivos ficam guardados.', 'Você pode pôr no ar de novo quando quiser.'],
    yes: 'Sim, tirar do ar', no: 'Não, deixar no ar',
  });
});
adminRoutes.post('/admin/projetos/:id/bloqueio', (req, res) => {
  const blocked = req.body.blocked === '1' ? 1 : 0;
  db.prepare('UPDATE projects SET blocked = ? WHERE id = ?').run(blocked, req.params.id);
  res.redirect(303, blocked ? '/admin?ok=fora' : '/admin?ok=volta');
});

const target = (req, res, next) => {
  req.target = db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(req.params.id);
  if (!req.target) return next('route');
  if (req.target.id === req.user.id) return fail(req, res, 422, 'Para mudar a sua própria conta, use a página Minha conta.');
  next();
};
const ask = {
  senha: (u) => ({ title: `Gerar uma senha nova para ${u.name}?`, danger: false, yes: 'Sim, gerar senha nova', no: 'Não, manter a senha atual',
    effects: ['A senha atual para de funcionar.', 'A conta sai de todos os aparelhos.', 'A senha nova aparece uma única vez, na próxima tela.'] }),
  papel: (u) => (u.role === 'admin'
    ? { title: `Tirar ${u.name} da administração?`, danger: false, fields: { role: 'student' }, yes: 'Sim, tornar aluno', no: 'Não, manter na administração', effects: ['A conta passa a cuidar só dos próprios projetos.'] }
    : { title: `Dar acesso de administração a ${u.name}?`, danger: false, fields: { role: 'admin' }, yes: 'Sim, dar acesso', no: 'Não, manter como aluno', effects: ['A conta poderá editar e excluir qualquer projeto.', 'A conta poderá trocar senhas e excluir outras contas.'] }),
  excluir: (u) => ({ title: `Excluir a conta de ${u.name}?`, danger: true, yes: 'Sim, excluir a conta', no: 'Não, manter a conta',
    effects: ['A conta deixa de existir.', 'Todos os projetos e arquivos dela são apagados.', 'Não dá para desfazer depois.'] }),
};
for (const [name, text] of Object.entries(ask)) {
  adminRoutes.get(`/admin/usuarios/:id/${name}`, target, (req, res) => {
    res.render('confirm', { back: '/admin#contas', action: `/admin/usuarios/${req.target.id}/${name}`, fields: {}, ...text(req.target) });
  });
}
adminRoutes.post('/admin/usuarios/:id/senha', target, async (req, res) => {
  const password = crypto.randomBytes(8).toString('base64url');
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(password), req.target.id);
  endAllSessions(req.target.id);
  res.set('Cache-Control', 'no-store');
  page(res, { newPassword: { name: req.target.name, password } });
});
adminRoutes.post('/admin/usuarios/:id/papel', target, (req, res) => {
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(req.body.role === 'admin' ? 'admin' : 'student', req.target.id);
  res.redirect(303, '/admin?ok=papel');
});
adminRoutes.post('/admin/usuarios/:id/excluir', target, async (req, res) => {
  await deleteUser(req.target.id);
  res.redirect(303, '/admin?ok=conta');
});
