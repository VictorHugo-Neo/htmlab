import { Router } from 'express';
import { config } from '../config.js';
import { db } from '../db.js';
import { requireUser, done } from '../auth.js';
import { receive, UserError } from '../ingest.js';
import { isHtml } from '../analyze.js';
import { createProject, replaceFiles, updateProject, deleteProject, exclusive } from '../projects.js';

export const projectRoutes = Router();
projectRoutes.use('/painel', requireUser);

const isMultipart = (req) => /^multipart\/form-data/i.test(req.headers['content-type'] || '');
async function withUpload(req, fn) {
  if (!isMultipart(req)) throw new UserError('O formulário chegou incompleto. Tente enviar de novo.');
  return exclusive(req.user.id, async () => {
    const up = await receive(req);
    try { return await fn(up); } finally { await up.cleanup(); }
  }).catch((e) => { req.resume(); throw e; });
}

const count = (id) => db.prepare('SELECT COUNT(*) n FROM projects WHERE user_id = ?').get(id).n;
const checkQuota = (id) => {
  if (count(id) >= config.maxProjects) throw new UserError(`Você chegou ao limite de ${config.maxProjects} projetos. Exclua um para enviar outro.`);
};

function owned(req, res, next) {
  const p = db.prepare('SELECT p.*, u.name AS owner_name, u.class_name FROM projects p JOIN users u ON u.id = p.user_id WHERE p.id = ?').get(req.params.id);
  if (!p || (p.user_id !== req.user.id && req.user.role !== 'admin')) { req.resume(); return next('route'); }
  req.project = p;
  next();
}

projectRoutes.get('/painel', (req, res) => {
  const projects = db.prepare(`SELECT p.*, u.name AS owner_name, u.class_name FROM projects p JOIN users u ON u.id = p.user_id
    WHERE p.user_id = ? ORDER BY p.updated_at DESC`).all(req.user.id).map((p) => ({ ...p, problems: JSON.parse(p.report).problems.length }));
  res.render('dashboard', { title: 'Meus projetos', projects, max: config.maxProjects, notice: req.query.ok === 'excluido' ? 'O projeto foi excluído.' : null });
});
projectRoutes.get('/painel/novo', (req, res) => res.render('new', {
  title: 'Enviar projeto', max: config.maxProjects, full: count(req.user.id) >= config.maxProjects,
  notice: req.query.ok === 'conta' ? 'Pronto! Sua conta foi criada e você já entrou. Agora envie seu primeiro projeto.' : null,
}));
projectRoutes.post('/painel/projetos', async (req, res) => {
  const id = await withUpload(req, (up) => { checkQuota(req.user.id); return createProject(req.user, up); });
  done(req, res, `/painel/projetos/${id}/pronto`);
});

const OK = { salvo: 'Pronto! As alterações foram salvas.', arquivos: 'Pronto! A nova versão já está no ar.' };
projectRoutes.get('/painel/projetos/:id', owned, (req, res) => {
  const p = req.project;
  res.render('edit', {
    title: p.title, p, report: JSON.parse(p.report), pages: JSON.parse(p.files).filter(isHtml),
    notice: Object.hasOwn(OK, req.query.ok ?? '') ? OK[req.query.ok] : null,
  });
});
projectRoutes.get('/painel/projetos/:id/pronto', owned, (req, res) => {
  const p = req.project;
  res.render('published', { title: 'Projeto publicado', p, problems: JSON.parse(p.report).problems.length });
});
projectRoutes.get('/painel/projetos/:id/excluir', owned, (req, res) => {
  const p = req.project;
  res.render('confirm', {
    title: `Excluir o projeto “${p.title}”?`, back: `/painel/projetos/${p.id}`, action: `/painel/projetos/${p.id}/excluir`, fields: {}, danger: true,
    effects: ['O projeto sai da plataforma e o link para de funcionar.', 'Todos os arquivos enviados são apagados.', 'Não dá para desfazer depois.'],
    yes: 'Sim, excluir o projeto', no: 'Não, manter o projeto',
  });
});
projectRoutes.post('/painel/projetos/:id', owned, async (req, res) => {
  await withUpload(req, (up) => updateProject(req.project, up.fields, up.cover));
  done(req, res, `/painel/projetos/${req.project.id}?ok=salvo`);
});
projectRoutes.post('/painel/projetos/:id/arquivos', owned, async (req, res) => {
  await withUpload(req, (up) => {
    const now = db.prepare('SELECT id, version, entry FROM projects WHERE id = ?').get(req.project.id);
    if (!now) throw new UserError('Este projeto foi excluído durante o envio.');
    return replaceFiles(now, up);
  });
  done(req, res, `/painel/projetos/${req.project.id}?ok=arquivos`);
});
projectRoutes.post('/painel/projetos/:id/excluir', owned, async (req, res) => {
  await deleteProject(req.project);
  res.redirect(303, req.project.user_id === req.user.id ? '/painel?ok=excluido' : '/admin?ok=excluido');
});
