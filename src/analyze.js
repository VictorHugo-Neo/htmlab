// Lê o projeto enviado: página inicial, título, tecnologias, capa e problemas comuns.
import fs from 'node:fs/promises';
import path from 'node:path';
import { Parser } from 'htmlparser2';
import { UserError, imageType } from './ingest.js';

const MAX_TEXT = 2 * 1024 * 1024;
const ext = (f) => path.posix.extname(f).slice(1).toLowerCase();
export const isHtml = (f) => /^html?$/.test(ext(f));
const LIBS = [[/bootstrap/i, 'Bootstrap'], [/tailwind/i, 'Tailwind'], [/jquery/i, 'jQuery'], [/react(-dom)?[.@/]/i, 'React'],
  [/\bvue[.@/]/i, 'Vue'], [/three(\.module|\.min)?\.js|three@/i, 'Three.js'], [/gsap/i, 'GSAP'], [/font-?awesome/i, 'Font Awesome'],
  [/swiper/i, 'Swiper'], [/leaflet/i, 'Leaflet'], [/chart(\.umd|\.min)?\.js/i, 'Chart.js'], [/p5(\.min)?\.js/i, 'p5.js']];

function decode(buf) {
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(buf), utf8: true }; } catch {
    return { text: new TextDecoder('windows-1252').decode(buf), utf8: false };
  }
}

function stripCssComments(css) {
  let out = '';
  let i = 0;
  for (;;) {
    const a = css.indexOf('/*', i);
    if (a < 0) return out + css.slice(i);
    out += css.slice(i, a);
    const b = css.indexOf('*/', a + 2);
    if (b < 0) return out;
    i = b + 2;
  }
}
const cssRefs = (css) => [...stripCssComments(css).matchAll(/url\(([^()\n]{1,500})\)/g)]
  .map((m) => m[1].trim().replace(/^['"]|['"]$/g, ''));

const REF_ATTR = { a: 'href', link: 'href', area: 'href', script: 'src', img: 'src', iframe: 'src', audio: 'src', video: 'src', source: 'src', input: 'src', object: 'data' };

function readHtml(text) {
  const r = { title: '', description: '', ogImage: '', refs: [], imgs: [], base: false };
  let inTitle = false;
  let inStyle = false;
  let svg = 0;
  const p = new Parser({
    onopentag(tag, a) {
      if (tag === 'svg') svg++;
      if (tag === 'title' && !svg && !r.title) inTitle = true;
      if (tag === 'style') inStyle = true;
      if (tag === 'base' && a.href) r.base = true;
      if (tag === 'meta') {
        const n = (a.name || a.property || '').toLowerCase();
        if (n === 'description') r.description ||= (a.content || '').trim();
        if (n === 'og:image') r.ogImage ||= (a.content || '').trim();
      }
      const ref = Object.hasOwn(REF_ATTR, tag) && a[REF_ATTR[tag]];
      if (ref && !(tag === 'link' && /preconnect|dns-prefetch/.test(a.rel || ''))) r.refs.push(ref);
      if (a.poster) r.refs.push(a.poster);
      if (tag === 'img' && a.src) r.imgs.push(a.src);
      if (a.style) r.refs.push(...cssRefs(a.style));
    },
    ontext(t) {
      if (inTitle) r.title += t;
      if (inStyle) r.refs.push(...cssRefs(t));
    },
    onclosetag(tag) {
      if (tag === 'svg') svg--;
      if (tag === 'title') inTitle = false;
      if (tag === 'style') inStyle = false;
    },
  });
  p.end(text);
  r.title = r.title.replace(/\s+/g, ' ').trim();
  r.description = r.description.replace(/\s+/g, ' ').trim();
  return r;
}

/** Resolve uma referência relativa. null = externa ou não verificável. */
export function resolveRef(from, ref) {
  ref = ref.trim();
  if (!ref || /[{}$<>]/.test(ref)) return null; // vazio ou modelo preenchido por JavaScript
  if (/^file:|^[a-z]:[\\/]/i.test(ref)) return { local: true };
  if (/^(#|%23|\/\/|[a-z][a-z0-9+.-]+:)/i.test(ref)) return null;
  let p = ref.split(/[?#]/)[0];
  if (!p) return null;
  try { p = decodeURIComponent(p); } catch { /* usa como está */ }
  p = p.normalize('NFC').replaceAll('\\', '/');
  const out = p.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const s of p.split('/')) {
    if (!s || s === '.') continue;
    if (s === '..') out.pop(); else out.push(s);
  }
  return { path: out.join('/') };
}

export function pickEntry(files) {
  const html = files.filter(isHtml).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  const base = (f) => path.posix.basename(f).toLowerCase().replace(/\.html?$/, '');
  return html.find((f) => base(f) === 'index')
    || html.find((f) => ['home', 'inicio', 'início', 'principal'].includes(base(f)))
    || html[0] || null;
}

export async function analyze({ root, files: fileMap, ignored, bytes }) {
  if (!root) throw new UserError('Não encontrei arquivos de site no envio. Mande o ZIP ou a pasta com as páginas HTML.');
  const files = [...fileMap.keys()].sort();
  const entry = pickEntry(files);
  if (!entry) throw new UserError('Não encontrei nenhuma página .html no projeto. Se ele foi feito com React, Vue ou Vite, envie a pasta "dist" gerada, não o código-fonte.');

  const lower = new Map(files.map((f) => [f.toLowerCase(), f]));
  const dirs = new Set(files.flatMap((f) => f.toLowerCase().split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'))));
  const legacy = [];
  const problems = [];
  const libs = new Set();
  const features = new Set();
  const seen = new Set();
  let entryInfo = null;

  const check = (from, ref) => {
    const r = resolveRef(from, ref);
    const key = `${from}\n${ref}`;
    if (!r || seen.has(key) || problems.length >= 60) return;
    seen.add(key);
    const add = (kind) => problems.push({ kind, from, ref: ref.slice(0, 200) });
    if (r.local) return add('local');
    const p = r.path.toLowerCase();
    // O servidor não diferencia maiúsculas de minúsculas, então isso não é problema aqui.
    if (!p || lower.has(p) || dirs.has(p) || lower.has(`${p}.html`)) return;
    add(/\.(php|asp|aspx|jsp|py)$/.test(p) ? 'server' : 'missing');
  };

  for (const f of files) {
    if (!/^(html?|css|m?js)$/.test(ext(f))) continue;
    const { text, utf8 } = decode(await fs.readFile(path.join(root, f)));
    if (!utf8) legacy.push(f);
    if (text.length > MAX_TEXT) continue;
    if (isHtml(f)) {
      const info = readHtml(text);
      if (f === entry) entryInfo = info;
      for (const ref of info.refs) {
        for (const [re, name] of LIBS) if (/\.(js|css)|cdn/i.test(ref) && re.test(ref)) libs.add(name);
        if (!info.base) check(f, ref);
      }
    } else if (ext(f) === 'css') for (const ref of cssRefs(text)) check(f, ref);
    if (/localStorage|sessionStorage|indexedDB/.test(text)) features.add('Salva dados no navegador');
    if (/getContext\(/.test(text)) features.add('Canvas');
    if (/AudioContext|<audio/.test(text)) features.add('Áudio');
    if (/<video/.test(text)) features.add('Vídeo');
    if (/<form/i.test(text)) features.add('Formulários');
  }

  const usable = async (f) => {
    const size = f && fileMap.get(f);
    if (!size || size > 3 * 1024 * 1024) return false;
    const h = await fs.open(path.join(root, f));
    try {
      const b = Buffer.alloc(16);
      await h.read(b, 0, 16, 0);
      return Boolean(imageType(b));
    } finally { await h.close(); }
  };
  const real = (ref) => { const r = ref && resolveRef(entry, ref); return r?.path ? lower.get(r.path.toLowerCase()) : null; };
  const big = (f) => fileMap.get(f) > 20000;
  const candidates = [
    real(entryInfo?.ogImage),
    ...(entryInfo?.imgs || []).map(real).filter(big),
    ...[...fileMap.keys()].filter((f) => big(f) && /^(jpe?g|png|webp|gif|avif|jfif)$/.test(ext(f))).sort((a, b) => fileMap.get(b) - fileMap.get(a)).slice(0, 10),
  ];
  let cover = null;
  for (const c of candidates) if (await usable(c)) { cover = c; break; }

  const count = (re) => files.filter((f) => re.test(ext(f))).length;
  const stats = {
    pages: count(/^html?$/), css: count(/^css$/), js: count(/^m?js$/),
    images: count(/^(jpe?g|png|gif|webp|svg|avif|bmp|jfif|ico)$/),
    media: count(/^(mp3|wav|ogg|oga|m4a|aac|mp4|webm|ogv|mov)$/),
  };
  const tech = ['HTML', ...(stats.css ? ['CSS'] : []), ...(stats.js ? ['JavaScript'] : []), ...libs];
  return {
    entry, files, cover, bytes,
    title: entryInfo?.title || '', description: entryInfo?.description || '',
    report: { stats, tech, features: [...features], problems, ignored, legacy },
  };
}
