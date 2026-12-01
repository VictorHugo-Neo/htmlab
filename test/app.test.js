import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import yazl from 'yazl';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'htmlab-'));
Object.assign(process.env, { DATA_DIR: dir, APP_URL: 'http://app.test', SITES_URL: 'http://{slug}.sites.test', MAX_PROJECT_MB: '2', MAX_PROJECTS_PER_USER: '6', REGISTRATION_CODE: '' });
const { createApp } = await import('../src/app.js');
const { db } = await import('../src/db.js');
const { parseSitesUrl } = await import('../src/config.js');
const { cleanPath, decodeName } = await import('../src/ingest.js');
const { slugify } = await import('../src/projects.js');
const { holdPaint } = await import('../src/sites.js');
const { pickEntry, resolveRef } = await import('../src/analyze.js');

let server;
before(async () => { server = createApp().listen(0); await new Promise((r) => server.once('listening', r)); });
after(() => { server.closeAllConnections(); server.close(); db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

function call(method, url, { host = 'app.test', cookie, body, type, origin = 'http://app.test', accept } = {}) {
  return new Promise((resolve, reject) => {
    const headers = { host };
    if (cookie) headers.cookie = cookie;
    if (method !== 'GET' && origin) headers.origin = origin;
    if (type) headers['content-type'] = type;
    if (accept) headers.accept = accept;
    if (body) headers['content-length'] = Buffer.byteLength(body);
    const req = http.request({ port: server.address().port, method, path: url, headers }, (res) => {
      const c = [];
      res.on('data', (d) => c.push(d));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(c).toString(), cookie: (res.headers['set-cookie'] || []).map((s) => s.split(';')[0]).join('; ') }));
    });
    req.on('error', reject);
    req.end(body);
  });
}
const form = (o) => ({ body: new URLSearchParams(o).toString(), type: 'application/x-www-form-urlencoded' });
function zip(files) {
  return new Promise((resolve) => {
    const z = new yazl.ZipFile();
    for (const [n, c] of Object.entries(files)) z.addBuffer(Buffer.from(c), n);
    z.end();
    const out = [];
    z.outputStream.on('data', (d) => out.push(d)).on('end', () => resolve(Buffer.concat(out)));
  });
}
function multipart(fields, files = []) {
  const b = 'XXbXX';
  const parts = Object.entries(fields).map(([k, v]) => Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  for (const [name, fn, data] of files) parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${name}"; filename="${fn}"\r\nContent-Type: application/octet-stream\r\n\r\n`), Buffer.from(data), Buffer.from('\r\n'));
  parts.push(Buffer.from(`--${b}--\r\n`));
  return { body: Buffer.concat(parts), type: `multipart/form-data; boundary=${b}` };
}
let n = 0;
async function signup(name = 'Ana') {
  const r = await call('POST', '/cadastro', form({ name, email: `u${++n}@x.com`, class_name: '3º A', password: 'segredo123' }));
  assert.equal(r.status, 303);
  return { cookie: r.cookie, email: `u${n}@x.com` };
}
async function upload(cookie, files, fields = {}, url = '/painel/projetos') {
  return call('POST', url, { cookie, accept: 'application/json', ...multipart(fields, [['zip', 'p.zip', await zip(files)]]) });
}
const idOf = (r) => Number(JSON.parse(r.text).redirect.match(/projetos\/(\d+)/)[1]);
const project = (id) => db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
const site = (slug, url = '/') => call('GET', url, { host: `${slug}.sites.test` });

test('fluxo completo: envia, lê, mostra, edita, troca versão, exclui', async () => {
  const { cookie } = await signup();
  const r = await upload(cookie, {
    'meu-site/index.html': '<title>Padaria do Zé</title><meta name="description" content="Pães"><link href="css/Estilo.css"><img src="sumiu.png"><form action="x.php">',
    'meu-site/css/estilo.css': 'a{}', 'meu-site/js/a.js': 'localStorage.x=1', 'meu-site/x.php': '<?php', 'meu-site/.env': 'S=1',
  });
  assert.equal(r.status, 200, r.text);
  const id = idOf(r);
  let p = project(id);
  assert.equal(p.title, 'Padaria do Zé');
  assert.equal(p.description, 'Pães');
  assert.equal(p.slug, 'padaria-do-ze');
  const rep = JSON.parse(p.report);
  assert.deepEqual(rep.problems.map((x) => x.ref), ['sumiu.png']);
  assert.deepEqual(rep.ignored, ['meu-site/x.php']);
  assert.deepEqual(rep.tech, ['HTML', 'CSS', 'JavaScript']);

  assert.match((await call('GET', '/')).text, /Padaria do Zé/);
  assert.match((await call('GET', '/?q=PADARIA+do+ze')).text, /padaria-do-ze/);
  assert.doesNotMatch((await call('GET', '/?q=nada')).text, /padaria-do-ze/);
  assert.match((await call('GET', '/projeto/padaria-do-ze')).text, /http:\/\/padaria-do-ze\.sites\.test/);
  assert.match((await site(p.slug)).text, /Padaria/);
  assert.equal((await site(p.slug, '/css/Estilo.css')).status, 200, 'ignora maiúsculas');
  assert.equal((await site(p.slug, '/x.php')).status, 404);
  assert.equal((await site(p.slug, '/..%2f..%2fhtmlab.db')).status, 404);
  assert.equal((await call('GET', `/painel/projetos/${id}`, { cookie })).status, 200);

  const e = await call('POST', `/painel/projetos/${id}`, { cookie, accept: 'application/json', ...multipart({ title: 'Novo', description: 'd', authors: 'Ana e Bia', visibility: 'unlisted' }) });
  assert.equal(e.status, 200, e.text);
  assert.doesNotMatch((await call('GET', '/')).text, /padaria-do-ze/);
  assert.match((await call('GET', '/projeto/padaria-do-ze')).text, /Ana e Bia/);

  const old = p.version;
  assert.equal((await upload(cookie, { 'index.html': '<title>v2</title>ok' }, {}, `/painel/projetos/${id}/arquivos`)).status, 200);
  p = project(id);
  assert.equal(p.title, 'Novo');
  assert.match((await site(p.slug)).text, /v2/);
  assert.ok(!fs.existsSync(path.join(dir, 'sites', String(id), old)));

  assert.equal((await call('POST', `/painel/projetos/${id}/excluir`, { cookie })).status, 303);
  assert.equal((await site('padaria-do-ze')).status, 404);
  assert.ok(!fs.existsSync(path.join(dir, 'sites', String(id))));
  assert.deepEqual(fs.readdirSync(path.join(dir, 'tmp')), []);
});

test('envio de pasta preserva caminhos e acentos', async () => {
  const { cookie } = await signup();
  const r = await call('POST', '/painel/projetos', { cookie, accept: 'application/json', ...multipart({ title: 'Pasta' }, [
    ['files', 'site/index.html', '<img src="img/pão.svg">'], ['files', 'site/img/pão.svg', '<svg/>'], ['files', 'site/node_modules/a.js', 'x']]) });
  assert.equal(r.status, 200, r.text);
  const p = project(idOf(r));
  assert.deepEqual(JSON.parse(p.files), ['img/pão.svg', 'index.html']);
  assert.equal((await site(p.slug, '/img/p%C3%A3o.svg')).status, 200);
});

test('recusa envios ruins com explicação e sem deixar lixo', async () => {
  const { cookie } = await signup();
  const bad = async (files, re) => { const r = await upload(cookie, files); assert.equal(r.status, 422); assert.match(JSON.parse(r.text).error, re); };
  await bad({ 'src/main.jsx': 'x', 'package.json': '{}' }, /\.html/);
  await bad({ 'index.html': 'x', 'grande.txt': Buffer.alloc(3 * 1048576) }, /2 MB/);
  const junk = await call('POST', '/painel/projetos', { cookie, accept: 'application/json', ...multipart({}, [['zip', 'p.zip', 'nao sou zip']]) });
  assert.match(junk.text, /ZIP/);
  const rar = await call('POST', '/painel/projetos', { cookie, accept: 'application/json', ...multipart({}, [['zip', 'p.rar', 'Rar!']]) });
  assert.match(rar.text, /RAR/);
  const empty = await call('POST', '/painel/projetos', { cookie, accept: 'application/json', ...multipart({ title: 'x' }) });
  assert.equal(empty.status, 422);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'tmp')), []);
  assert.equal((await upload(cookie, { 'index.html': 'ok' })).status, 200);
});

test('zip slip é recusado', async () => {
  const { cookie } = await signup();
  const z = await zip({ 'index.html': 'x', 'aa/evil.html': 'x' });
  const evil = Buffer.from(z.toString('latin1').replaceAll('aa/evil.html', '../evil.html'), 'latin1');
  const r = await call('POST', '/painel/projetos', { cookie, accept: 'application/json', ...multipart({}, [['zip', 'p.zip', evil]]) });
  assert.equal(r.status, 422);
});

test('visualizador: tela cheia, só leitura até para quem é dono', async () => {
  const a = await signup('Caio');
  const id = idOf(await upload(a.cookie, { 'index.html': '<title>Vitrine</title>' }, { visibility: 'unlisted' }));
  for (const cookie of [undefined, a.cookie]) {
    const { text } = await call('GET', '/projeto/vitrine', { cookie });
    assert.match(text, /data-exit/);
    assert.match(text, /Publicado por<\/dt><dd>Caio/);
    assert.doesNotMatch(text, /<form|\/painel\//);
    assert.doesNotMatch(text, /@x\.com/);
    assert.doesNotMatch(text, /href="\/aluno\//);
  }
  await call('POST', `/painel/projetos/${id}`, { cookie: a.cookie, ...multipart({ title: 'Vitrine', visibility: 'public' }) });
  assert.match((await call('GET', '/projeto/vitrine')).text, /href="\/aluno\//);
});

test('galeria: ordena, mantém filtros nos links e anuncia a busca', async () => {
  const { cookie } = await signup('Duda');
  await upload(cookie, { 'index.html': 'x' }, { title: 'Ábaco galeria', description: 'Conta bolinhas' });
  await upload(cookie, { 'index.html': 'x' }, { title: 'Zebra galeria' });
  const order = (t) => t.indexOf('Ábaco galeria</a>') < t.indexOf('Zebra galeria</a>');
  const recent = (await call('GET', '/?q=galeria')).text;
  const byName = (await call('GET', '/?q=galeria&ordem=nome')).text;
  assert.equal(order(recent), false);
  assert.equal(order(byName), true);
  assert.equal(order((await call('GET', '/?q=galeria&ordem=DROP')).text), false, 'ordem desconhecida vira a padrão');
  assert.match(byName, /<title>Busca por galeria · HTMLab/);
  assert.match(byName, /2 projetos com “galeria”/);
  assert.match(byName, /name="ordem" value="nome"/);
  assert.match(byName, /Conta bolinhas/);
  assert.match((await call('GET', '/?q=inexistente')).text, /Nenhum projeto com “inexistente”/);
});

test('CSS e JS têm versão no endereço', async () => {
  const { text } = await call('GET', '/');
  for (const f of ['style.css', 'app.js']) {
    const url = text.match(new RegExp(`/static/${f}\\?v=[a-z0-9]+`))?.[0];
    assert.ok(url, f);
    assert.equal((await call('GET', url)).status, 200);
  }
});

test('site de aluno: CSS e imagem saem do cache; HTML, JS e erro sempre revalidam', async () => {
  const { cookie } = await signup();
  const r = await upload(cookie, { 'index.html': '<title>Cache</title>', 'a.css': 'a{}', 'a.js': '1', 'a.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>' });
  assert.equal(r.status, 200, r.text);
  const { slug } = project(idOf(r));
  const get = async (u) => (await site(slug, u)).headers;
  for (const u of ['/a.css', '/a.svg', '/a.css?v=2']) assert.match((await get(u))['cache-control'], /stale-while-revalidate/, u);
  for (const u of ['/', '/index.html', '/a.js', '/sumiu.css']) assert.equal((await get(u))['cache-control'], 'no-cache', u);
});

test('site de aluno: a página espera o CSS antes de aparecer', async () => {
  const S = '<script>0</script>';
  const L = '<link rel="stylesheet" href="a.css">';
  assert.equal(holdPaint(`<head>${L}</head><body>x`), `<head>${L}${S}</head><body>x`);
  assert.equal(holdPaint(`${L}<BODY class=a>x`), `${L}${S}<BODY class=a>x`, 'sem <head>');
  assert.equal(holdPaint(`<head><!-- </head> -->${L}<script>"</head>"</script></head>`), `<head><!-- </head> -->${L}<script>"</head>"</script>${S}</head>`);
  for (const h of ['<head><link rel="icon" href="a"></head><body>', '<p>oi', `<head></head><body>${L}`]) assert.equal(holdPaint(h), h);
  const { cookie } = await signup();
  const html = `\ufeff<head><title>Açaí</title>${L}</head><body>Pão ☕`;
  const r = await upload(cookie, { 'index.html': html, 'a.css': 'a{}' });
  const { slug } = project(idOf(r));
  const p = await site(slug);
  assert.equal(p.text, html.replace('</head>', `${S}</head>`));
  assert.equal(p.headers['content-type'], 'text/html; charset=utf-8');
  const again = await new Promise((ok) => http.get({ port: server.address().port, path: '/', headers: { host: `${slug}.sites.test`, 'if-none-match': p.headers.etag } }, (x) => { x.resume(); ok(x); }));
  assert.equal(again.statusCode, 304);
});

test('um aluno não mexe no projeto do outro', async () => {
  const a = await signup('Ana'); const b = await signup('Bia');
  const id = idOf(await upload(a.cookie, { 'index.html': '<title>Da Ana</title>' }));
  assert.equal((await call('GET', `/painel/projetos/${id}`, { cookie: b.cookie })).status, 404);
  assert.equal((await call('POST', `/painel/projetos/${id}/excluir`, { cookie: b.cookie })).status, 404);
  assert.equal((await upload(b.cookie, { 'index.html': 'x' }, {}, `/painel/projetos/${id}/arquivos`)).status, 404);
  assert.equal((await call('GET', '/admin', { cookie: b.cookie })).status, 404);
  assert.equal((await call('POST', `/admin/projetos/${id}/bloqueio`, { cookie: b.cookie, ...form({ blocked: '1' }) })).status, 404);
  assert.ok(project(id) && !project(id).blocked);
});

test('POST de outra origem é barrado e a origem dos sites não serve a plataforma', async () => {
  const { cookie } = await signup();
  const id = idOf(await upload(cookie, { 'index.html': '<title>Iso</title>' }));
  for (const origin of ['http://iso.sites.test', 'null', null]) {
    assert.equal((await call('POST', `/painel/projetos/${id}/excluir`, { cookie, origin })).status, 403);
  }
  assert.equal((await call('GET', '/painel', { host: 'iso.sites.test', cookie })).status, 404);
  const s = await site('iso');
  assert.match(s.headers['content-security-policy'], /frame-ancestors 'self' http:\/\/app\.test/);
  assert.equal(s.headers['set-cookie'], undefined);
  assert.match((await call('GET', '/')).headers['content-security-policy'], /frame-src http:\/\/\*\.sites\.test/);
});

test('título com HTML sai escapado', async () => {
  const { cookie } = await signup();
  await upload(cookie, { 'index.html': 'x' }, { title: '<script>alert(1)</script>' });
  assert.doesNotMatch((await call('GET', '/')).text, /<script>alert/);
});

test('limite de projetos por conta', async () => {
  const { cookie } = await signup();
  for (let i = 0; i < 6; i++) assert.equal((await upload(cookie, { 'index.html': 'x' })).status, 200);
  assert.match((await upload(cookie, { 'index.html': 'x' })).text, /limite/);
});

test('conta: login, senha, edição e exclusão', async () => {
  const { cookie, email } = await signup();
  assert.equal((await call('POST', '/cadastro', form({ name: 'Outro', email, password: 'segredo123' }))).status, 422);
  assert.equal((await call('POST', '/entrar', form({ email, password: 'errada' }))).status, 422);
  const l = await call('POST', '/entrar', form({ email, password: 'segredo123', voltar: '//evil.com' }));
  assert.equal(l.headers.location, '/painel');
  assert.equal((await call('POST', '/conta', { cookie, ...form({ name: 'Novo Nome', email, class_name: '' }) })).status, 303);
  assert.equal((await call('POST', '/conta/senha', { cookie: l.cookie, ...form({ current: 'segredo123', password: 'outra-senha' }) })).status, 303);
  assert.equal((await call('GET', '/painel', { cookie })).status, 302, 'outras sessões caem');
  const l2 = await call('POST', '/entrar', form({ email, password: 'outra-senha' }));
  const id = idOf(await upload(l2.cookie, { 'index.html': 'x' }));
  assert.equal((await call('POST', '/conta/excluir', { cookie: l2.cookie, ...form({ current: 'nao' }) })).status, 422);
  assert.equal((await call('POST', '/conta/excluir', { cookie: l2.cookie, ...form({ current: 'outra-senha' }) })).status, 303);
  assert.equal(project(id), undefined);
  assert.ok(!fs.existsSync(path.join(dir, 'sites', String(id))));
});

test('ações definitivas passam por uma tela de confirmação que não muda nada', async () => {
  const a = await signup('Lia'); const b = await signup('Rui');
  const r = await upload(a.cookie, { 'index.html': '<title>Final</title>' }, { visibility: 'unlisted' });
  const id = idOf(r);
  const done = await call('GET', JSON.parse(r.text).redirect, { cookie: a.cookie });
  assert.match(done.text, /Seu projeto está no ar/);
  assert.match(done.text, /value="http:\/\/app\.test\/projeto\/final"/);
  assert.match(done.text, /Só abre quem tiver o link/);
  for (const url of [`/painel/projetos/${id}/excluir`, '/conta/excluir']) {
    const { status, text } = await call('GET', url, { cookie: a.cookie });
    assert.equal(status, 200);
    assert.match(text, /O que vai acontecer/);
    assert.match(text, /Não, manter/);
  }
  for (const url of [`/painel/projetos/${id}/excluir`, `/painel/projetos/${id}/pronto`, `/admin/projetos/${id}/bloqueio`]) {
    assert.equal((await call('GET', url, { cookie: b.cookie })).status, 404, url);
  }
  assert.ok(project(id));
  db.prepare("UPDATE users SET role='admin' WHERE email=?").run(b.email);
  const uid = db.prepare('SELECT id FROM users WHERE email=?').get(a.email).id;
  for (const url of ['senha', 'papel', 'excluir'].map((x) => `/admin/usuarios/${uid}/${x}`).concat(`/admin/projetos/${id}/bloqueio`)) {
    assert.match((await call('GET', url, { cookie: b.cookie })).text, /O que vai acontecer/, url);
  }
  assert.equal(db.prepare('SELECT role FROM users WHERE id=?').get(uid).role, 'student');
  assert.equal(project(id).blocked, 0);
  const out = await call('POST', '/sair', { cookie: a.cookie });
  assert.match((await call('GET', out.headers.location)).text, /Você saiu da sua conta/);
});

test('guia de cada tela: aparece na primeira vez e fica guardado na conta', async () => {
  const a = await signup('Nina'); const b = await signup('Otto');
  const body = async (cookie, url) => (await call('GET', url, { cookie })).text.match(/<body[^>]*>/)[0];
  const js = fs.readFileSync(new URL('../public/guide.js', import.meta.url), 'utf8');
  const id = idOf(await upload(a.cookie, { 'index.html': '<title>Guiado</title>' }));
  const screens = { '/painel': 'painel', '/painel/novo': 'enviar', '/conta': 'conta', '/conta/excluir': 'confirmar', '/projeto/guiado': 'projeto', [`/painel/projetos/${id}`]: 'editar', [`/painel/projetos/${id}/pronto`]: 'publicado', '/': 'inicio' };
  for (const [url, name] of Object.entries(screens)) {
    assert.match(await body(a.cookie, url), new RegExp(`data-guide="${name}"`), url);
    assert.doesNotMatch(await body(a.cookie, url), /data-guide-seen/, url);
    assert.match(js, new RegExp(`^    '?${name}'?: \\[`, 'm'), name);
    assert.equal((await call('POST', '/guia', { cookie: a.cookie, ...form({ tela: name }) })).status, 204);
    assert.match(await body(a.cookie, url), /data-guide-seen/, url);
  }
  assert.match(await body(b.cookie, '/painel'), /data-guide="painel-vazio"/);
  assert.doesNotMatch(await body(b.cookie, '/painel/novo'), /data-guide-seen/, 'cada conta tem o seu');
  assert.equal((await call('POST', '/guia', { cookie: a.cookie, ...form({ tela: 'x,y' }) })).status, 422);
  assert.equal((await call('POST', '/guia', { accept: 'application/json', ...form({ tela: 'painel' }) })).status, 401);
  for (const url of ['/entrar', '/cadastro']) assert.match(await body(undefined, url), /data-guide=/);
});

test('administração tira do ar e gera senha', async () => {
  const adm = await signup('Prof'); const al = await signup('Aluno');
  db.prepare("UPDATE users SET role='admin' WHERE email=?").run(adm.email);
  const id = idOf(await upload(al.cookie, { 'index.html': '<title>Bloq</title>' }));
  await call('POST', `/admin/projetos/${id}/bloqueio`, { cookie: adm.cookie, ...form({ blocked: '1' }) });
  assert.equal((await site('bloq')).status, 404);
  assert.equal((await call('GET', '/projeto/bloq')).status, 404);
  assert.equal((await call('GET', '/projeto/bloq', { cookie: al.cookie })).status, 200);
  const uid = db.prepare('SELECT id FROM users WHERE email=?').get(al.email).id;
  const pw = (await call('POST', `/admin/usuarios/${uid}/senha`, { cookie: adm.cookie })).text.match(/<code>([^<]+)<\/code>/)[1];
  assert.equal((await call('POST', '/entrar', form({ email: al.email, password: pw }))).status, 303);
});

test('capa: aceita imagem, recusa disfarce', async () => {
  const { cookie } = await signup();
  const id = idOf(await upload(cookie, { 'index.html': '<title>Capa</title>' }));
  const send = (data) => call('POST', `/painel/projetos/${id}`, { cookie, accept: 'application/json', ...multipart({ title: 'Capa' }, [['cover', 'c.png', data]]) });
  assert.equal((await send('<svg onload=alert(1)>')).status, 422);
  assert.equal((await send(Buffer.from('89504e470d0a1a0a0000000000', 'hex'))).status, 200);
  const c = await call('GET', '/capa/capa');
  assert.equal(c.status, 200);
  assert.equal(c.headers['content-type'], 'image/png');
});

test('index em subpasta e página antiga em windows-1252', async () => {
  const { cookie } = await signup();
  const p = project(idOf(await upload(cookie, { 'html/index.html': Buffer.from('<title>Ação</title><link href="../css/a.css">', 'latin1'), 'css/a.css': 'a{}' })));
  assert.equal(p.title, 'Ação');
  assert.deepEqual(JSON.parse(p.report).problems, []);
  assert.equal((await site(p.slug)).headers.location, '/html/index.html');
  assert.equal((await site(p.slug, '/html/index.html')).headers['content-type'], 'text/html; charset=windows-1252');
});

test('funções puras', () => {
  assert.equal(slugify('Sabores & Encantos — Cultura, história'), 'sabores-encantos');
  assert.equal(slugify('Uma frase bem comprida que passa do limite de letras'), 'uma-frase-bem-comprida-que-passa-do');
  assert.equal(slugify('日本'), 'projeto');
  assert.equal(cleanPath('a\\b.html'), 'a/b.html');
  assert.equal(cleanPath('__MACOSX/x'), null);
  assert.throws(() => cleanPath('../x'));
  assert.throws(() => cleanPath('C:\\x'));
  assert.equal(decodeName(Buffer.from([0x70, 0xc6, 0x6f])), 'pão');
  assert.equal(pickEntry(['b.html', 'home.html']), 'home.html');
  assert.equal(pickEntry(['a.css']), null);
  assert.deepEqual(resolveRef('a/b.html', '../c%20d.png?x'), { path: 'c d.png' });
  assert.equal(resolveRef('a.html', 'mailto:x@y'), null);
  assert.deepEqual(resolveRef('a.html', 'C:\\Users\\x.png'), { local: true });
  assert.throws(() => parseSitesUrl('http://a.com/{slug}', 'http://a.com'));
  const m = parseSitesUrl('http://a.com:81/{slug}/', 'http://a.com').match('a.com:81', '/foo/x.css');
  assert.deepEqual(m, { slug: 'foo', rest: '/x.css', base: '/foo' });
  assert.equal(parseSitesUrl('https://{slug}.e.br', 'https://app.e.br').appSlug, 'app');
});
