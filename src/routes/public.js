import path from 'node:path';
import { Router } from 'express';
import { db, fold, siteDir, coverPath } from '../db.js';
import { CARD, galleryClasses, listGallery, readFilters } from '../gallery.js';

export const publicRoutes = Router();

const OK = { saiu: 'Você saiu da sua conta.', conta: 'Sua conta e seus projetos foram excluídos.' };
publicRoutes.get('/', (req, res) => {
  const filters = readFilters(req.query);
  const title = filters.q ? `Busca por ${filters.q}` : filters.turma ? `Projetos de ${filters.turma}` : 'HTMLab';
  const notice = Object.hasOwn(OK, req.query.ok ?? '') ? OK[req.query.ok] : null;
  res.render('home', { title, notice, ...filters, ...listGallery(filters), classes: galleryClasses(), fold });
});

publicRoutes.get('/projeto/:slug', (req, res, next) => {
  const p = db.prepare('SELECT p.*, u.name AS owner_name, u.class_name FROM projects p JOIN users u ON u.id = p.user_id WHERE p.slug = ?').get(req.params.slug);
  const own = p && req.user && (req.user.id === p.user_id || req.user.role === 'admin');
  if (!p || (p.blocked && !own)) return next();
  const published = db.prepare("SELECT COUNT(*) n FROM projects WHERE user_id = ? AND visibility = 'public' AND blocked = 0").get(p.user_id).n;
  res.render('project', { title: p.title, p, report: JSON.parse(p.report), published });
});

publicRoutes.get('/aluno/:id', (req, res, next) => {
  const owner = db.prepare('SELECT id, name, class_name FROM users WHERE id = ?').get(req.params.id);
  const projects = owner ? db.prepare(`SELECT ${CARD} FROM projects p JOIN users u ON u.id = p.user_id
    WHERE p.user_id = ? AND p.visibility = 'public' AND p.blocked = 0 ORDER BY p.created_at DESC`).all(owner.id) : [];
  if (!projects.length) return next();
  res.render('student', { title: owner.name, owner, projects });
});

publicRoutes.get('/capa/:slug', (req, res, next) => {
  const p = db.prepare('SELECT id, user_id, version, blocked, auto_cover, custom_cover FROM projects WHERE slug = ?').get(req.params.slug);
  if (!p || (p.blocked && req.user?.id !== p.user_id && req.user?.role !== 'admin')) return next();
  const file = p.custom_cover ? coverPath(p.custom_cover) : p.auto_cover && path.join(siteDir(p), p.auto_cover);
  if (!file) return next();
  res.set('Content-Security-Policy', "default-src 'none'; sandbox");
  res.sendFile(path.basename(file), { root: path.dirname(file), maxAge: '1d' }, (err) => { if (err && !res.headersSent) next(); });
});
