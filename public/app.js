document.documentElement.classList.add('js');

const say = (() => {
  const el = document.createElement('div');
  el.className = 'sr';
  el.setAttribute('role', 'status');
  document.body.append(el);
  return (text) => { el.textContent = ''; setTimeout(() => { el.textContent = text; }, 50); };
})();

let leaving = false;
let sending = false;
const dirty = new Set();
addEventListener('beforeunload', (e) => {
  if (leaving || (!sending && !dirty.size)) return;
  e.preventDefault();
  e.returnValue = '';
});

const flash = document.querySelector('[data-flash]');
const wrong = document.querySelector('[aria-invalid=true]');
if (flash || wrong) requestAnimationFrame(() => (wrong || flash).focus());
if (flash && new URLSearchParams(location.search).has('ok')) {
  const url = new URL(location.href);
  url.searchParams.delete('ok');
  history.replaceState(null, '', url);
}

for (const b of document.querySelectorAll('[data-history]')) {
  if (history.length < 2) b.hidden = true;
  b.addEventListener('click', () => history.back());
}

for (const b of document.querySelectorAll('[data-reveal]')) {
  const input = document.getElementById(b.dataset.reveal);
  const show = (on) => {
    input.type = on ? 'text' : 'password';
    b.querySelector('span').textContent = on ? 'Esconder senha' : 'Mostrar senha';
  };
  b.addEventListener('click', () => show(input.type === 'password'));
  input.form.addEventListener('submit', () => show(false));
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const t = document.createElement('textarea');
  t.value = text;
  t.className = 'sr';
  document.body.append(t);
  t.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  t.remove();
  return ok;
}
for (const b of document.querySelectorAll('[data-copy]')) {
  const source = document.getElementById(b.dataset.copy);
  const label = b.querySelector('[data-copy-text]');
  const before = label.textContent;
  let timer;
  b.addEventListener('click', async () => {
    const ok = await copy(source.value ?? source.textContent);
    b.focus();
    if (!ok) source.select?.();
    label.textContent = ok ? 'Copiado!' : 'Selecione e copie';
    b.classList.toggle('copied', ok);
    say(ok ? 'Copiado. Agora é só colar onde quiser.' : 'Não consegui copiar. Selecione o texto e copie.');
    clearTimeout(timer);
    timer = setTimeout(() => { label.textContent = before; b.classList.remove('copied'); }, 4000);
  });
}

for (const input of document.querySelectorAll('[data-filter]')) {
  const rows = [...document.getElementById(input.dataset.filter).tBodies[0].rows];
  const note = input.parentElement.querySelector('[data-filter-count]');
  const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const texts = rows.map((r) => fold([...r.cells].slice(0, 3).map((c) => c.textContent).join(' ')));
  input.addEventListener('input', () => {
    const q = fold(input.value.trim());
    let shown = 0;
    rows.forEach((r, i) => { r.hidden = !texts[i].includes(q); if (!r.hidden) shown++; });
    note.textContent = !q ? '' : shown ? `Mostrando ${shown} de ${rows.length}.` : 'Nada encontrado. Tente só uma parte do nome.';
  });
}

const errorBox = (input) => input.closest('.field')?.querySelector('[data-field-error]');
function fieldError(input, text) {
  const box = errorBox(input);
  if (!box) return;
  box.querySelector('span').textContent = text;
  box.hidden = !text;
  input.closest('.field').classList.toggle('has-error', Boolean(text));
  if (text) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
}
function problem(input) {
  const label = input.closest('.field').querySelector('label').textContent.trim();
  const v = input.validity;
  if (input.required && !input.value.trim()) return `Falta preencher: ${label}.`;
  if (v.typeMismatch) return 'O e-mail está incompleto. Exemplo: nome@gmail.com';
  if (input.minLength > 0 && input.value.length < input.minLength) return `Está curto: tem ${input.value.length} de ${input.minLength} letras ou números.`;
  return v.valid ? '' : 'Confira o que você escreveu aqui.';
}
function valid(form) {
  const inputs = [...form.querySelectorAll('.field input')].filter((i) => errorBox(i) && i.type !== 'file');
  for (const i of inputs) fieldError(i, problem(i));
  const first = inputs.find((i) => i.getAttribute('aria-invalid'));
  first?.focus();
  return !first;
}
for (const form of document.querySelectorAll('form[data-check]')) {
  form.noValidate = true;
  form.addEventListener('input', (e) => {
    if (e.target.getAttribute('aria-invalid') && e.target.type !== 'file' && !problem(e.target)) fieldError(e.target, '');
  });
  form.addEventListener('submit', (e) => {
    if (valid(form)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  });
}

function busy(form, on) {
  const btn = form.querySelector('button:not([type=button])');
  if (on === (btn.getAttribute('aria-disabled') === 'true')) return;
  if (on) {
    btn.kept = [...btn.childNodes];
    btn.textContent = form.dataset.busy || 'Aguarde…';
    btn.setAttribute('aria-disabled', 'true');
    say(btn.textContent);
  } else {
    btn.replaceChildren(...btn.kept);
    btn.removeAttribute('aria-disabled');
  }
}
for (const form of document.querySelectorAll('form[method=post]:not([data-send], [data-upload])')) {
  form.addEventListener('submit', (e) => {
    if (form.sent) return e.preventDefault();
    form.sent = true;
    if (form.dataset.busy) busy(form, true);
  });
}
addEventListener('pageshow', (e) => {
  if (!e.persisted) return;
  leaving = false;
  for (const form of document.querySelectorAll('form[method=post]')) {
    form.sent = false;
    if (form.dataset.busy) busy(form, false);
  }
});

for (const menu of document.querySelectorAll('[data-menu]')) {
  const close = () => { menu.open = false; };
  document.addEventListener('pointerdown', (e) => { if (!menu.contains(e.target)) close(); });
  menu.addEventListener('focusout', (e) => { if (e.relatedTarget && !menu.contains(e.relatedTarget)) close(); });
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menu.open) { close(); menu.querySelector('summary').focus(); }
  });
}

const preview = document.querySelector('[data-preview]');
if (preview) {
  const $ = (s) => preview.querySelector(s);
  const info = $('.pv-info');
  const closeInfo = () => { info.open = false; info.querySelector('summary').focus(); };
  $('[data-close]').addEventListener('click', closeInfo);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && info.open) closeInfo(); });

  try {
    const from = new URL(document.referrer);
    if (from.origin === location.origin && !from.pathname.startsWith('/projeto/')) $('[data-exit]').href = from.href;
  } catch {}

  const box = $('[data-frame]');
  if (box) {
    const loading = $('[data-loading]');
    const loaded = () => { loading.hidden = true; };
    box.querySelector('iframe').addEventListener('load', loaded);
    addEventListener('load', loaded);
    setTimeout(() => { loading.textContent = 'Está demorando. A internet pode estar lenta. Espere mais um pouco.'; }, 10000);

    const frame = box.querySelector('iframe');
    const stage = $('[data-stage]');
    const rotate = $('[data-rotate]');
    const sizes = { tablet: [820, 1180], phone: [390, 844] };
    let device = innerWidth <= 640 ? 'phone' : innerWidth < 1024 ? 'tablet' : 'desktop';
    let turned = false;

    const layout = () => {
      const { clientWidth: sw, clientHeight: sh } = stage;
      const fill = device === 'desktop' ? sw >= 1024 : device === 'tablet' ? sw > 640 && sw <= 820 : sw <= 480;
      let [w, h] = [sw, sh];
      if (!fill) {
        [w, h] = sizes[device] ?? [1280, Infinity];
        if (turned && sizes[device]) [w, h] = [h, w];
      }
      const pad = fill || device === 'desktop' ? 0 : Math.min(16, sw * .03);
      const scale = Math.min(1, (sw - pad * 2) / w);
      h = Math.min(h, (sh - pad * 2) / scale);
      box.style.width = `${w * scale}px`;
      box.style.height = `${h * scale}px`;
      Object.assign(frame.style, { width: `${w}px`, height: `${h}px`, transform: scale < 1 ? `scale(${scale})` : '' });
      box.classList.toggle('device', pad > 0);
      rotate.hidden = fill || device === 'desktop';
      rotate.setAttribute('aria-pressed', String(turned));
      for (const b of preview.querySelectorAll('[data-device]')) b.setAttribute('aria-pressed', String(b.dataset.device === device));
    };
    for (const b of preview.querySelectorAll('[data-device]')) {
      b.addEventListener('click', () => { device = b.dataset.device; turned = false; layout(); });
    }
    rotate.addEventListener('click', () => { turned = !turned; layout(); });
    new ResizeObserver(layout).observe(stage);

    const back = $('[data-unfocus]');
    const focusMode = (on) => {
      preview.classList.toggle('focus', on);
      back.hidden = !on;
      if (on) info.open = false;
      (on ? back : $('[data-focus]')).focus();
    };
    $('[data-focus]').addEventListener('click', () => {
      focusMode(true);
      document.documentElement.requestFullscreen?.().catch(() => {});
    });
    back.addEventListener('click', () => {
      focusMode(false);
      if (document.fullscreenElement) document.exitFullscreen();
    });
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && preview.classList.contains('focus')) focusMode(false);
    });
  }
}

function send(form, data, { onProgress, onStart } = {}) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', form.action);
    x.setRequestHeader('Accept', 'application/json');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    x.onerror = () => reject(new Error('O envio parou no meio. Confira a internet. Se você mudou os arquivos depois de escolher, escolha de novo.'));
    x.onabort = () => reject(new Error('Você cancelou o envio. Nada foi publicado.'));
    x.onload = () => {
      let r = {};
      try { r = JSON.parse(x.responseText); } catch {}
      if (r.redirect) return resolve(r.redirect);
      const err = new Error(r.error || (x.status === 413 ? 'O arquivo é grande demais. Reduza as imagens e os vídeos.' : 'Não deu certo. Espere um pouco e tente de novo.'));
      err.login = r.login;
      reject(err);
    };
    onStart?.(x);
    x.send(data);
  });
}
function showError(form, text, login) {
  const el = form.querySelector('[data-error]');
  const box = el.querySelector('[data-error-text]');
  box.textContent = text;
  if (login) {
    const a = document.createElement('a');
    a.href = '/entrar';
    a.target = '_blank';
    a.textContent = 'Entrar em outra aba';
    box.append(' ', a, '. Depois volte aqui e tente de novo: o que você preencheu continua nesta página.');
  }
  el.hidden = !text;
  if (text) el.scrollIntoView({ block: 'center' });
}
async function submit(form, data, opts) {
  if (sending) return false;
  sending = true;
  busy(form, true);
  showError(form, '');
  try {
    const url = await send(form, data, opts);
    leaving = true;
    sending = false;
    location.assign(url);
    return true;
  } catch (e) {
    sending = false;
    busy(form, false);
    showError(form, e.message, e.login);
    return false;
  }
}

for (const form of document.querySelectorAll('form[data-send]')) {
  const note = form.querySelector('[data-unsaved]');
  form.addEventListener('input', () => {
    if (dirty.has(form)) return;
    dirty.add(form);
    note.textContent = 'Você mudou alguma coisa. Clique em Salvar alterações para não perder.';
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (form.cover.getAttribute('aria-invalid')) return form.cover.focus();
    if (unsaved(form)) return showError(form, 'Você escolheu arquivos e ainda não enviou. Envie os arquivos, ou tire a escolha, antes de salvar os dados.');
    submit(form, new FormData(form));
  });

  const img = form.querySelector('[data-cover]');
  const current = { src: img.getAttribute('src'), alt: img.alt, hidden: img.hidden };
  const coverNote = form.querySelector('[data-cover-note]');
  form.cover.addEventListener('change', () => {
    const file = form.cover.files[0];
    const bad = !file ? '' : !/^image\/(jpeg|png|webp|avif|gif)$/.test(file.type) ? 'Este arquivo não é uma imagem aceita. Use JPG, PNG, WebP, AVIF ou GIF.'
      : file.size > 5 * 1048576 ? 'Esta imagem é grande demais. Use uma de até 5 MB.' : '';
    fieldError(form.cover, bad);
    const ok = Boolean(file && !bad);
    coverNote.hidden = !ok;
    if (ok) { img.src = URL.createObjectURL(file); img.alt = 'Capa nova'; img.hidden = false; } else {
      if (current.src) img.src = current.src;
      img.alt = current.alt;
      img.hidden = current.hidden;
    }
  });
}

const unsaved = (form) => [...dirty].some((f) => f !== form);

const heavy = /(^|\/)(node_modules|\.git|__MACOSX)(\/|$)/;

async function walk(entry, prefix = '') {
  const p = prefix + entry.name;
  if (heavy.test(p)) return [];
  if (entry.isFile) return [{ path: p, file: await new Promise((ok, no) => entry.file(ok, no)) }];
  const reader = entry.createReader();
  const out = [];
  for (;;) {
    const batch = await new Promise((ok, no) => reader.readEntries(ok, no));
    if (!batch.length) return out;
    for (const c of batch) out.push(...await walk(c, `${p}/`));
  }
}

for (const form of document.querySelectorAll('form[data-upload]')) {
  const $ = (s) => form.querySelector(s);
  const drop = $('[data-drop]');
  const label = $('[data-drop-label]');
  const hint = $('[data-drop-hint]');
  const zipInput = $('input[name=zip]');
  const folder = $('[data-folder]');
  const clear = $('[data-clear]');
  const bar = $('[data-progress]');
  const meter = bar.querySelector('progress');
  const text = $('[data-progress-text]');
  const cancel = $('[data-cancel]');
  const maxMb = Number(zipInput.dataset.max);
  const idle = { label: label.textContent, hint: hint.textContent };
  let picked = null;

  zipInput.accept += ',.html,.htm,.css,.js,image/*';
  zipInput.multiple = true;
  if (!('webkitdirectory' in folder) || /Android|iPhone|iPad/.test(navigator.userAgent)) {
    $('[data-folder-label]').hidden = true;
    label.textContent = idle.label = 'Escolha o ZIP do seu projeto';
  }

  const size = (n) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`);
  const count = (n) => `${n} ${n === 1 ? 'arquivo' : 'arquivos'}`;
  function pickError(message) {
    const box = $('[data-pick-error]');
    box.querySelector('span').textContent = message;
    box.hidden = !message;
    drop.classList.toggle('wrong', Boolean(message));
  }
  function choose(p) {
    picked = p;
    pickError('');
    showError(form, '');
    drop.classList.toggle('ready', Boolean(p));
    clear.hidden = !p;
    if (p) dirty.add(form); else dirty.delete(form);
    zipInput.value = '';
    folder.value = '';
    if (!p) {
      label.textContent = idle.label;
      hint.textContent = idle.hint;
      return;
    }
    const name = p.zip ? p.zip.name : p.list[0].path.includes('/') ? p.list[0].path.split('/')[0] : p.list.length === 1 ? p.list[0].path : count(p.list.length);
    const bytes = p.zip ? p.zip.size : p.list.reduce((s, f) => s + f.file.size, 0);
    const next = form.querySelector('button:not([type=button])').textContent.trim();
    label.textContent = `Escolhido: ${name}`;
    hint.textContent = `${p.zip ? '' : `${count(p.list.length)}, `}${size(bytes)}. Ainda não foi enviado: clique em “${next}” quando terminar.`;
    say(`${label.textContent}. ${hint.textContent}`);
  }
  function refuse(message) {
    choose(null);
    pickError(message);
  }
  function chooseList(list) {
    list = list.filter((f) => !heavy.test(f.path));
    const total = list.reduce((s, f) => s + f.file.size, 0);
    if (!list.length) return refuse('Esta pasta está vazia. Escolha a pasta onde estão os arquivos do site.');
    if (total > maxMb * 1048576) return refuse(`São ${size(total)}, e o limite é ${maxMb} MB. Reduza as imagens e os vídeos.`);
    if (list.length === 1 && /\.zip$/i.test(list[0].path)) return choose({ zip: list[0].file });
    if (list.length === 1 && /\.(rar|7z|tar|gz)$/i.test(list[0].path)) return refuse('Este tipo de arquivo não é aceito. Use um ZIP ou escolha a pasta.');
    if (!list.some((f) => /\.html?$/i.test(f.path))) return refuse('Não há nenhuma página .html aqui. Escolha a pasta onde está o seu index.html.');
    choose({ list });
  }
  zipInput.addEventListener('change', () => { if (zipInput.files.length) chooseList([...zipInput.files].map((file) => ({ file, path: file.name }))); });
  folder.addEventListener('change', () => chooseList([...folder.files].map((file) => ({ file, path: file.webkitRelativePath || file.name }))));
  clear.addEventListener('click', () => {
    choose(null);
    say('Escolha retirada.');
    (folder.closest('label').hidden ? zipInput : folder).focus();
  });

  for (const t of ['dragover', 'drop']) addEventListener(t, (e) => e.preventDefault());
  for (const t of ['dragenter', 'dragover']) drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); });
  for (const t of ['dragleave', 'drop']) drop.addEventListener(t, () => drop.classList.remove('over'));
  drop.addEventListener('drop', async (e) => {
    e.preventDefault();
    const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
    try {
      const list = [];
      for (const en of entries) list.push(...await walk(en));
      chooseList(list);
    } catch { refuse('Não consegui ler o que foi arrastado. Use o botão para escolher.'); }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    if (!picked) {
      pickError('Falta escolher a pasta ou o ZIP do projeto.');
      drop.scrollIntoView({ block: 'center' });
      (folder.closest('label').hidden ? zipInput : folder).focus({ preventScroll: true });
      return;
    }
    if (unsaved(form)) return showError(form, 'Você mudou os dados do projeto e ainda não salvou. Clique em “Salvar alterações” antes de enviar os arquivos.');
    const data = new FormData(form);
    data.delete('zip');
    if (picked.zip) data.append('zip', picked.zip, picked.zip.name);
    else for (const f of picked.list) data.append('files', f.file, f.path);
    let step = 0;
    let xhr;
    meter.value = 0;
    text.textContent = 'Enviando: 0%';
    cancel.hidden = false;
    cancel.onclick = () => xhr.abort();
    bar.hidden = false;
    bar.scrollIntoView({ block: 'center' });
    const ok = await submit(form, data, {
      onStart(x) { xhr = x; },
      onProgress(r) {
        meter.value = r * 100;
        text.textContent = r < 1 ? `Enviando: ${Math.round(r * 100)}%` : 'Tudo enviado. Conferindo o projeto…';
        if (r === 1) cancel.hidden = true;
        if (Math.floor(r * 4) > step) { step = Math.floor(r * 4); say(text.textContent); }
      },
    });
    if (!ok) {
      bar.hidden = true;
      form.querySelector('button:not([type=button])').focus({ preventScroll: true });
    }
  });
}
