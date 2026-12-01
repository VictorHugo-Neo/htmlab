// Entrega os sites dos alunos, sempre em origem separada da plataforma.
import fs from 'node:fs/promises';
import path from 'node:path';
import { Parser } from 'htmlparser2';
import { config } from './config.js';
import { db, siteDir } from './db.js';

const meta = db.prepare('SELECT id, version, blocked, entry FROM projects WHERE slug = ?');
const manifest = db.prepare('SELECT files, report FROM projects WHERE slug = ?');
const cache = new Map();

function load(slug) {
  const p = meta.get(slug);
  if (!p || p.blocked) return null;
  let c = cache.get(slug);
  if (!c || c.version !== p.version) {
    const m = manifest.get(slug);
    const files = JSON.parse(m.files);
    c = { version: p.version, dir: siteDir(p), exact: new Set(files), lower: new Map(files.map((f) => [f.toLowerCase(), f])), legacy: new Set(JSON.parse(m.report).legacy) };
    if (cache.size >= 200) cache.delete(cache.keys().next().value);
    cache.set(slug, c);
  }
  return { ...c, entry: p.entry };
}

// Revalidar o CSS antes de usar deixava a página aparecer sem estilo a cada navegação (visto no Firefox).
// Aqui o navegador usa a cópia que tem e atualiza em segundo plano: versão nova aparece no carregamento seguinte.
const ASSET = /\.(css|woff2?|ttf|otf|png|jpe?g|gif|webp|avif|svg|ico)$/i;
const ASSET_CACHE = 'public, max-age=10, stale-while-revalidate=604800';

/**
 * O Firefox pode pintar o <body> antes de o CSS chegar, e a página pisca sem estilo.
 * Um script em linha depois do CSS faz o navegador esperar por ele antes de ler o <body>.
 * Recebe e devolve latin1 (um byte por caractere), para não mexer na codificação do arquivo.
 */
export function holdPaint(html) {
  let css = false; let at = -1;
  const parser = new Parser({
    onopentagname(name) { if (name === 'body' && at < 0) at = parser.startIndex; },
    onopentag(name, attrs) { if (name === 'link' && at < 0 && /(^|\s)stylesheet(\s|$)/i.test(attrs.rel || '')) css = true; },
    onclosetag(name, implied) { if (name === 'head' && !implied && at < 0) at = parser.startIndex; },
  });
  parser.end(html.slice(0, 65536));
  return css && at >= 0 ? `${html.slice(0, at)}<script>0</script>${html.slice(at)}` : html;
}

const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');

function notFound(res, text) {
  res.status(404).type('html').send(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Não encontrado</title><body style="font:18px/1.5 system-ui;margin:15vh auto;max-width:32rem;padding:0 1.5rem;color:#16302a">
<h1 style="font-size:1.6rem">${text}</h1><p><a href="${config.appUrl}/" target="_top" style="color:#0b6b4f">Ver todos os projetos</a></p>`);
}

export function sitesHandler(req, res, next) {
  const m = config.sites.match(req.headers.host, req.url.split('?')[0]);
  if (!m) return next();
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': `frame-ancestors 'self' ${config.appUrl}`,
    'Origin-Agent-Cluster': '?1',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cache-Control': 'no-cache',
  });
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    req.resume();
    return res.status(405).type('html').send('<!doctype html><meta charset="utf-8"><p style="font:18px system-ui;margin:3rem">Este formulário é demonstrativo: os projetos publicados aqui não têm servidor próprio.');
  }
  const site = /^[a-z0-9-]{1,60}$/.test(m.slug) ? load(m.slug) : null;
  if (!site) return notFound(res, 'Este projeto não está disponível');
  const q = req.url.indexOf('?');
  const query = q < 0 ? '' : req.url.slice(q);
  if (m.rest === '') return res.redirect(`${m.base}/${query}`);
  let p;
  try { p = decodeURIComponent(m.rest).normalize('NFC').replace(/^\/+/, ''); } catch { return notFound(res, 'Endereço inválido'); }
  if (p === '') {
    if (site.entry !== 'index.html') return res.redirect(`${m.base}/${encodePath(site.entry)}${query}`);
    p = 'index.html';
  }
  // Só sai o que está na lista do projeto, então não há como escapar da pasta.
  const get = (f) => (site.exact.has(f) ? f : site.lower.get(f.toLowerCase()));
  const file = p.endsWith('/') ? get(`${p}index.html`) : get(p) || get(`${p}.html`);
  if (!file) {
    if (!p.endsWith('/') && get(`${p}/index.html`)) return res.redirect(`${m.base}/${encodePath(p)}/${query}`);
    return notFound(res, 'Esta página não existe no projeto');
  }
  const headers = {};
  if (ASSET.test(file)) headers['Cache-Control'] = ASSET_CACHE;
  if (site.legacy.has(file)) {
    const type = { html: 'text/html', htm: 'text/html', css: 'text/css' }[path.extname(file).slice(1).toLowerCase()] || 'text/javascript';
    headers['Content-Type'] = `${type}; charset=windows-1252`;
  }
  if (/\.html?$/i.test(file)) {
    return fs.readFile(path.join(site.dir, file), 'latin1').then(
      (html) => res.set({ 'Content-Type': 'text/html; charset=utf-8', ...headers }).send(Buffer.from(holdPaint(html), 'latin1')),
      () => notFound(res, 'Esta página não existe no projeto'),
    ).catch(next);
  }
  res.sendFile(file, { root: site.dir, cacheControl: false, headers }, (err) => {
    if (err && !res.headersSent) notFound(res, 'Esta página não existe no projeto');
  });
}
