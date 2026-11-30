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
const OK = { bloqueio: 'Situação do projeto atualizada.', excluido: 'Excluído.', papel: 'Permissão atualizada.' };
adminRoutes.get('/admin', (req, res) => page(res, { notice: Object.hasOwn(OK, req.query.ok ?? '') ? OK[req.query.ok] : null }));

adminRoutes.post('/admin/projetos/:id/bloqueio', (req, res) => {
  db.prepare('UPDATE projects SET blocked = ? WHERE id = ?').run(req.body.blocked === '1' ? 1 : 0, req.params.id);
  res.redirect(303, '/admin?ok=bloqueio');
});

const target = (req, res, next) => {
  req.target = db.prepare('SELECT id, name, role FROM users WHERE id = ?').get(req.params.id);
  if (!req.target) return next('route');
  if (req.target.id === req.user.id) return fail(req, res, 422, 'Para mudar a sua própria conta, use a página Minha conta.');
  next();
};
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
  res.redirect(303, '/admin?ok=excluido');
});
