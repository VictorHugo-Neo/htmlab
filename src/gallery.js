// Consulta da galeria pública: busca, turma, ordem e página.
import { db, fold } from './db.js';

const PER_PAGE = 24;
const PUBLIC = "p.visibility = 'public' AND p.blocked = 0";
const ORDERS = { recentes: 'p.created_at DESC, p.id DESC', nome: 'fold(p.title), p.id' };
export const CARD = `p.id, p.slug, p.title, p.description, p.authors, p.version, p.auto_cover, p.custom_cover, p.updated_at, p.created_at,
  p.visibility, p.blocked, p.user_id, u.name AS owner_name, u.class_name`;

/** Lê os filtros do endereço, com limites. Valor desconhecido vira o padrão. */
export function readFilters(query) {
  return {
    q: String(query.q ?? '').trim().slice(0, 80),
    turma: String(query.turma ?? '').trim().slice(0, 60),
    ordem: query.ordem === 'nome' ? 'nome' : 'recentes',
    pagina: Math.max(1, parseInt(query.pagina, 10) || 1),
  };
}

export function listGallery({ q, turma, ordem, pagina }) {
  const where = [PUBLIC];
  const args = [];
  if (q) {
    where.push("fold(p.title || ' ' || p.description || ' ' || p.authors || ' ' || u.name) LIKE ? ESCAPE '\\'");
    args.push(`%${fold(q).replace(/[\\%_]/g, '\\$&')}%`);
  }
  if (turma) { where.push('fold(u.class_name) = ?'); args.push(fold(turma)); }
  const from = `FROM projects p JOIN users u ON u.id = p.user_id WHERE ${where.join(' AND ')}`;
  const total = db.prepare(`SELECT COUNT(*) n ${from}`).get(...args).n;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const page = Math.min(pages, pagina);
  const projects = db.prepare(`SELECT ${CARD} ${from} ORDER BY ${ORDERS[ordem]} LIMIT ? OFFSET ?`).all(...args, PER_PAGE, (page - 1) * PER_PAGE);
  return { projects, total, page, pages };
}

/** Turmas com pelo menos um projeto na galeria. */
export function galleryClasses() {
  return db.prepare(`SELECT MIN(u.class_name) name FROM projects p JOIN users u ON u.id = p.user_id
    WHERE ${PUBLIC} AND u.class_name <> '' GROUP BY fold(u.class_name) ORDER BY 1`).all().map((r) => r.name);
}
