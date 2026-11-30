// Recebe o envio (ZIP ou pasta), guarda só arquivos de site e devolve a lista deles.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import busboy from 'busboy';
import yauzl from 'yauzl';
import { config } from './config.js';

export class UserError extends Error {}

const MB = 1024 * 1024;
const ALLOWED = new Set(('html htm css js mjs json map txt md xml svg webmanifest vtt srt csv ' +
  'jpg jpeg png gif webp avif bmp ico jfif mp3 wav ogg oga m4a aac mp4 webm ogv mov ' +
  'woff woff2 ttf otf eot pdf glb gltf bin obj mtl wasm').split(' '));
const SKIP_DIRS = new Set(['node_modules', '__macosx']);
const SKIP_FILES = new Set(['thumbs.db', 'desktop.ini']);

// Compactador antigo do Windows em português grava nomes em CP850, sem avisar.
const CP850 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´­±‗¾¶§÷¸°¨·¹³²■ ';
export function decodeName(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { /* não é UTF-8 */ }
  return [...buf].map((b) => (b < 128 ? String.fromCharCode(b) : CP850[b - 128])).join('');
}

/** Caminho relativo seguro; null para ignorar; lança se for inválido. */
export function cleanPath(raw) {
  const parts = raw.replaceAll('\\', '/').normalize('NFC').split('/').filter((s) => s && s !== '.');
  if (!parts.length) return null;
  if (parts.some((s) => s === '..' || /[\x00-\x1f]/.test(s) || Buffer.byteLength(s) > 200) || /^[a-z]:$/i.test(parts[0])) {
    throw new UserError(`O nome de arquivo "${raw.slice(0, 80)}" não é válido. Renomeie e envie de novo.`);
  }
  if (parts.length > 20) throw new UserError('O projeto tem pastas demais, uma dentro da outra.');
  if (parts.some((s) => s.startsWith('.') || SKIP_DIRS.has(s.toLowerCase())) || SKIP_FILES.has(parts.at(-1).toLowerCase())) return null;
  return parts.join('/');
}

class Store {
  constructor(dir) { this.dir = dir; this.files = new Map(); this.ignored = []; this.bytes = 0; }

  accepts(rel) {
    if (ALLOWED.has(path.posix.extname(rel).slice(1).toLowerCase())) return true;
    if (this.ignored.length < 50) this.ignored.push(rel);
    return false;
  }

  async write(rel, stream) {
    if (this.files.size >= config.maxFiles) throw new UserError(`O projeto passa de ${config.maxFiles} arquivos.`);
    this.files.set(rel, 0); // reserva já, para o limite valer com gravações simultâneas
    const dest = path.join(this.dir, ...rel.split('/'));
    let size = 0;
    const meter = new Transform({
      transform: (chunk, _enc, cb) => {
        size += chunk.length;
        this.bytes += chunk.length;
        cb(this.bytes > config.maxProject ? new UserError(`O projeto passa de ${config.maxProject / MB} MB descompactado. Reduza as imagens e os vídeos.`) : null, chunk);
      },
    });
    try {
      await fs.promises.mkdir(path.dirname(dest), { recursive: true });
      await pipeline(stream, meter, fs.createWriteStream(dest));
    } catch (e) {
      if (['ENOTDIR', 'EISDIR', 'EEXIST', 'ENAMETOOLONG', 'EINVAL'].includes(e.code)) {
        throw new UserError(`Não consegui guardar "${rel}". Confira o nome do arquivo.`);
      }
      throw e;
    }
    this.files.set(rel, size);
  }
}

const BROKEN = 'O ZIP está corrompido. Compacte a pasta outra vez e envie de novo.';

function extractZip(file, store) {
  return new Promise((resolve, reject) => {
    yauzl.open(file, { lazyEntries: true, decodeStrings: false }, (err, zip) => {
      if (err) return reject(new UserError('Não consegui abrir o arquivo. Envie um ZIP (RAR e 7z não são aceitos).'));
      let seen = 0;
      const stop = (e) => { zip.close(); reject(e); };
      const onEntry = async (entry) => {
        if (++seen > 20000) throw new UserError('O ZIP tem itens demais. Remova a pasta node_modules.');
        const raw = decodeName(entry.fileName);
        const isLink = ((entry.externalFileAttributes >>> 16) & 0o170000) === 0o120000;
        const rel = /[\\/]$/.test(raw) || isLink ? null : cleanPath(raw);
        if (rel && store.accepts(rel)) {
          if (entry.generalPurposeBitFlag & 1) throw new UserError('O ZIP tem senha. Compacte sem senha e envie de novo.');
          const stream = await new Promise((ok, no) => {
            zip.openReadStream(entry, (e, s) => (e ? no(new UserError('O ZIP usa uma compactação que não conheço. Use o compactador do próprio sistema.')) : ok(s)));
          });
          try { await store.write(rel, stream); } catch (e) {
            // erros de descompressão são culpa do ZIP; erros de disco sobem como estão
            if (e instanceof UserError || (e.code && !e.code.startsWith('Z_'))) throw e;
            throw new UserError(BROKEN);
          }
        }
        zip.readEntry();
      };
      zip.on('error', () => stop(new UserError(BROKEN)));
      zip.on('end', resolve);
      zip.on('entry', (entry) => onEntry(entry).catch(stop));
      zip.readEntry();
    });
  });
}

/** Remove as pastas "de embrulho" comuns a todos os arquivos. */
function unwrap(store) {
  const names = [...store.files.keys()];
  const common = names[0].split('/').slice(0, -1);
  for (const n of names) {
    const p = n.split('/').slice(0, -1);
    let i = 0;
    while (i < common.length && common[i] === p[i]) i++;
    common.length = i;
  }
  if (!common.length) return store.dir;
  const cut = common.join('/').length + 1;
  store.files = new Map([...store.files].map(([n, s]) => [n.slice(cut), s]));
  return path.join(store.dir, ...common);
}

function readForm(req, tmp, store, out) {
  return new Promise((resolve, reject) => {
    const tooBig = () => new UserError(`O envio passa de ${config.maxUpload / MB} MB. Reduza as imagens e os vídeos.`);
    if (Number(req.headers['content-length']) > config.maxUpload + MB) throw tooBig();
    let bb;
    try {
      bb = busboy({
        headers: req.headers, preservePath: true, defParamCharset: 'utf8',
        limits: { fieldSize: 20000, fields: 40, files: config.maxFiles * 2, fileSize: config.maxUpload },
      });
    } catch { throw new UserError('O formulário chegou incompleto. Tente enviar de novo.'); }

    const jobs = [];
    let received = 0;
    let failed = false;
    const stop = (e) => {
      if (failed) return;
      failed = true;
      req.unpipe(bb);
      bb.destroy();
      Promise.allSettled(jobs).then(() => reject(e));
    };
    const onFile = async (name, stream, info) => {
      if (!info.filename) return void stream.resume();
      if (name === 'zip') {
        if (!/\.zip$/i.test(info.filename)) throw new UserError('Envie um arquivo .zip (RAR e 7z não são aceitos) ou escolha a pasta do projeto.');
        out.zip = path.join(tmp, 'upload.zip');
        await pipeline(stream, fs.createWriteStream(out.zip));
      } else if (name === 'files') {
        const rel = cleanPath(info.filename);
        if (!rel || !store.accepts(rel)) return void stream.resume();
        await store.write(rel, stream);
      } else if (name === 'cover') {
        const chunks = [];
        let n = 0;
        for await (const c of stream) { n += c.length; if (n <= 5 * MB) chunks.push(c); }
        if (n > 5 * MB) throw new UserError('A capa passa de 5 MB. Use uma imagem menor.');
        if (n) out.cover = Buffer.concat(chunks);
      } else stream.resume();
    };
    req.on('data', (c) => { received += c.length; if (received > config.maxUpload + MB) stop(tooBig()); });
    req.on('aborted', () => stop(new UserError('O envio foi interrompido.')));
    bb.on('field', (k, v) => { out.fields[k] = v; });
    bb.on('filesLimit', () => stop(new UserError('O projeto tem arquivos demais. Remova a pasta node_modules.')));
    bb.on('file', (name, stream, info) => {
      stream.on('limit', () => stop(tooBig()));
      const job = onFile(name, stream, info);
      jobs.push(job);
      job.catch((e) => { stream.resume(); stop(e); });
    });
    bb.on('error', () => stop(new UserError('O envio chegou incompleto. Tente de novo.')));
    bb.on('close', () => Promise.all(jobs).then(() => { if (!failed) resolve(); }, () => {}));
    req.pipe(bb);
  });
}

/**
 * Lê um formulário multipart: "zip" ou "files" formam o projeto, "cover" é a capa,
 * o resto vai em `fields`. Chame cleanup() ao terminar.
 */
export async function receive(req) {
  const tmp = path.join(config.dataDir, 'tmp', crypto.randomUUID());
  await fs.promises.mkdir(path.join(tmp, 'site'), { recursive: true });
  const cleanup = () => fs.promises.rm(tmp, { recursive: true, force: true });
  const store = new Store(path.join(tmp, 'site'));
  const out = { fields: {}, zip: null, cover: null };
  try {
    await readForm(req, tmp, store, out);
    if (out.zip) await extractZip(out.zip, store);
    const root = store.files.size ? unwrap(store) : null;
    return { fields: out.fields, cover: out.cover, root, files: store.files, ignored: store.ignored, bytes: store.bytes, cleanup };
  } catch (e) {
    req.resume();
    await cleanup();
    throw e;
  }
}

export function imageType(buf) {
  const hex = buf.subarray(0, 12).toString('hex');
  if (hex.startsWith('ffd8ff')) return 'jpeg';
  if (hex.startsWith('89504e470d0a1a0a')) return 'png';
  if (hex.startsWith('47494638')) return 'gif';
  if (hex.startsWith('52494646') && hex.slice(16, 24) === '57454250') return 'webp';
  if (hex.slice(8, 16) === '66747970' && /avif|avis/.test(buf.subarray(8, 12).toString('latin1'))) return 'avif';
  return null;
}
