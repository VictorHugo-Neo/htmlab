import path from 'node:path';
import { Router } from 'express';
import { db, fold, siteDir, coverPath } from '../db.js';

export const publicRoutes = Router();
const PER_PAGE = 24;
const CARD = `p.id, p.slug, p.title, p.description, p.authors, p.version, p.auto_cover, p.custom_cover, p.updated_at, p.created_at,
  p.visibility, p.blocked, p.user_id, u.name AS owner_name, u.class_name`;

publicRoutes.get('/', (req, res) => {
  const q = String(req.query.q ?? '').trim().slice(0, 80);
  const turma = String(req.query.turma ?? '').trim().slice(0, 60);
  const where = ["p.visibility = 'public'", 'p.blocked = 0'];
  const args = [];
  if (q) {
    where.push("fold(p.title || ' ' || p.description || ' ' || p.authors || ' ' || u.name) LIKE ? ESCAPE '\\'");
    args.push(`%${fold(q).replace(/[\\%_]/g, '\\$&')}%`);
  }
  if (turma) { where.push('fold(u.class_name) = ?'); args.push(fold(turma)); }
  const from = `FROM projects p JOIN users u ON u.id = p.user_id WHERE ${where.join(' AND ')}`;
  const total = db.prepare(`SELECT COUNT(*) n ${from}`).get(...args).n;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const page = Math.min(pages, Math.max(1, parseInt(req.query.pagina, 10) || 1));
  const projects = db.prepare(`SELECT ${CARD} ${from} ORDER BY p.created_at DESC, p.id DESC LIMIT ? OFFSET ?`).all(...args, PER_PAGE, (page - 1) * PER_PAGE);
  const classes = db.prepare(`SELECT MIN(u.class_name) name FROM projects p JOIN users u ON u.id = p.user_id
    WHERE p.visibility = 'public' AND p.blocked = 0 AND u.class_name <> '' GROUP BY fold(u.class_name) ORDER BY 1`).all().map((r) => r.name);
  res.render('home', { title: 'HTMLab', projects, total, page, pages, q, turma, classes, fold });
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
  // Só existe página pública de quem publicou algo.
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
