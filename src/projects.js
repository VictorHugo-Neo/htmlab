import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './config.js';
import { db, siteDir, coverPath } from './db.js';
import { analyze, isHtml } from './analyze.js';
import { UserError, imageType } from './ingest.js';

const RESERVED = new Set(['www', 'app', 'api', 'admin', 'mail', 'smtp', 'ftp', 'ns1', 'ns2', 'static', 'painel', 'htmlab']);
export const clip = (s, n) => String(s ?? '').replace(/[\x00-\x08\x0b-\x1f]/g, '').trim().slice(0, n);

export function slugify(s) {
  // "Nome do site — Frase longa" vira só o nome
  const name = s.split(/\s+[—–|·-]\s+/)[0];
  const words = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().match(/[a-z0-9]+/g) || ['projeto'];
  let out = words[0].slice(0, 40);
  for (const w of words.slice(1)) {
    if (out.length + 1 + w.length > 40) break;
    out += `-${w}`;
  }
  return out;
}
function freeSlug(title) {
  const base = slugify(title);
  for (let i = 1; ; i++) {
    const s = i === 1 ? base : `${base}-${i}`;
    if (!RESERVED.has(s) && s !== config.sites.appSlug && !db.prepare('SELECT 1 FROM projects WHERE slug = ?').get(s)) return s;
  }
}
const visibility = (f) => (f.visibility === 'unlisted' ? 'unlisted' : 'public');

async function moveDir(from, to) {
  await fs.mkdir(path.dirname(to), { recursive: true });
  await fs.rename(from, to);
}

const busy = new Set();
/** Um envio por pessoa de cada vez. */
export async function exclusive(userId, fn) {
  if (busy.has(userId)) throw new UserError('Já há um envio seu em andamento. Espere ele terminar.');
  busy.add(userId);
  try { return await fn(); } finally { busy.delete(userId); }
}

export async function createProject(user, up) {
  const a = await analyze(up);
  const f = up.fields;
  const title = clip(f.title, 120) || clip(a.title, 120) || clip(`Projeto de ${user.name}`, 120);
  const version = crypto.randomUUID();
  const now = Date.now();
  const id = db.prepare(`INSERT INTO projects
    (user_id, slug, title, description, authors, visibility, version, entry, auto_cover, files, report, file_count, total_bytes, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    user.id, freeSlug(title), title, clip(f.description, 1000) || clip(a.description, 1000), clip(f.authors, 160) || user.name,
    visibility(f), version, a.entry, a.cover, JSON.stringify(a.files), JSON.stringify(a.report), a.files.length, a.bytes, now, now,
  ).lastInsertRowid;
  try { await moveDir(up.root, siteDir({ id, version })); } catch (e) {
    db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    throw e;
  }
  return id;
}

export async function replaceFiles(project, up) {
  const a = await analyze(up);
  const next = { id: project.id, version: crypto.randomUUID() };
  await moveDir(up.root, siteDir(next));
  const entry = a.files.includes(project.entry) ? project.entry : a.entry;
  const r = db.prepare('UPDATE projects SET version=?, entry=?, auto_cover=?, files=?, report=?, file_count=?, total_bytes=?, updated_at=? WHERE id=?')
    .run(next.version, entry, a.cover, JSON.stringify(a.files), JSON.stringify(a.report), a.files.length, a.bytes, Date.now(), project.id);
  await fs.rm(siteDir(r.changes ? project : next), { recursive: true, force: true });
}

export async function updateProject(project, fields, cover) {
  const title = clip(fields.title, 120);
  if (!title) throw new UserError('O projeto precisa de um título.');
  const files = JSON.parse(project.files);
  const entry = files.includes(fields.entry) && isHtml(fields.entry) ? fields.entry : project.entry;
  let custom = fields.remove_cover ? null : project.custom_cover;
  if (cover) {
    const type = imageType(cover);
    if (!type) throw new UserError('A capa precisa ser uma imagem JPG, PNG, WebP, AVIF ou GIF.');
    custom = `${project.id}-${crypto.randomUUID()}.${type}`;
    await fs.writeFile(coverPath(custom), cover);
  }
  db.prepare('UPDATE projects SET title=?, description=?, authors=?, visibility=?, entry=?, custom_cover=?, updated_at=? WHERE id=?')
    .run(title, clip(fields.description, 1000), clip(fields.authors, 160) || project.authors, visibility(fields), entry, custom, Date.now(), project.id);
  if (project.custom_cover && project.custom_cover !== custom) await fs.rm(coverPath(project.custom_cover), { force: true });
}

async function removeFiles(p) {
  await fs.rm(path.join(config.dataDir, 'sites', String(p.id)), { recursive: true, force: true });
  if (p.custom_cover) await fs.rm(coverPath(p.custom_cover), { force: true });
}
export async function deleteProject(p) {
  db.prepare('DELETE FROM projects WHERE id = ?').run(p.id);
  await removeFiles(p);
}
export async function deleteUser(userId) {
  const list = db.prepare('SELECT id, custom_cover FROM projects WHERE user_id = ?').all(userId);
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  for (const p of list) await removeFiles(p);
}
