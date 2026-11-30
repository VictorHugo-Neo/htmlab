document.documentElement.classList.add('js');

/* Confirmação antes de ações da administração */
for (const f of document.querySelectorAll('form[data-confirm]')) {
  f.addEventListener('submit', (e) => { if (!confirm(f.dataset.confirm)) e.preventDefault(); });
}

/* Menu da conta: fecha com Esc, com clique fora ou quando o foco sai */
for (const menu of document.querySelectorAll('[data-menu]')) {
  const close = () => { menu.open = false; };
  document.addEventListener('pointerdown', (e) => { if (!menu.contains(e.target)) close(); });
  menu.addEventListener('focusout', (e) => { if (e.relatedTarget && !menu.contains(e.relatedTarget)) close(); });
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menu.open) { close(); menu.querySelector('summary').focus(); }
  });
}

/* Em tela estreita a lista de turmas rola: mostra a escolhida */
const chosen = document.querySelector('.classes [aria-current]');
if (chosen) chosen.parentElement.scrollLeft = chosen.offsetLeft - chosen.parentElement.offsetLeft;

/* Visualizador de projeto: só muda o jeito de ver, nunca o projeto */
const preview = document.querySelector('[data-preview]');
if (preview) {
  const $ = (s) => preview.querySelector(s);
  const info = $('.pv-info');
  const closeInfo = () => { info.open = false; info.querySelector('summary').focus(); };
  $('[data-close]').addEventListener('click', closeInfo);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && info.open) closeInfo(); });

  // Volta para a lista de onde a pessoa veio. Nada de history.back(): ele voltaria páginas dentro do projeto.
  try {
    const from = new URL(document.referrer);
    if (from.origin === location.origin && !from.pathname.startsWith('/projeto/')) $('[data-exit]').href = from.href;
  } catch { /* chegou direto pelo link */ }

  const box = $('[data-frame]');
  if (box) {
    const frame = box.querySelector('iframe');
    const stage = $('[data-stage]');
    const rotate = $('[data-rotate]');
    const sizes = { tablet: [820, 1180], phone: [390, 844] };
    let device = innerWidth <= 640 ? 'phone' : innerWidth < 1024 ? 'tablet' : 'desktop';
    let turned = false;

    const layout = () => {
      const { clientWidth: sw, clientHeight: sh } = stage;
      // No próprio celular ou tablet, o formato dele ocupa a tela toda.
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
      // Sem suporte (iPhone), esconder a barra já basta.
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

/* Envio com progresso */
function send(form, data, { onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', form.action);
    x.setRequestHeader('Accept', 'application/json');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
    x.onerror = () => reject(new Error('A conexão caiu durante o envio. Confira a internet e tente de novo.'));
    x.onload = () => {
      let r = {};
      try { r = JSON.parse(x.responseText); } catch { /* resposta de proxy */ }
      if (r.redirect) return resolve(r.redirect);
      reject(new Error(r.error || (x.status === 413 ? 'O arquivo é grande demais.' : 'Não consegui concluir. Tente de novo.')));
    };
    x.send(data);
  });
}
function showError(form, text) {
  const el = form.querySelector('[data-error]');
  el.textContent = text;
  el.hidden = !text;
  if (text) el.scrollIntoView({ block: 'nearest' });
}
async function submit(form, data, opts) {
  const btn = form.querySelector('button:not([type=button])');
  btn.disabled = true;
  showError(form, '');
  try { location.assign(await send(form, data, opts)); return true; } catch (e) {
    showError(form, e.message);
    btn.disabled = false;
    return false;
  }
}

for (const form of document.querySelectorAll('form[data-send]')) {
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(form, new FormData(form)); });
}

const heavy = /(^|\/)(node_modules|\.git|__MACOSX)(\/|$)/;

/** Percorre uma pasta arrastada. */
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
  const drop = form.querySelector('[data-drop]');
  const label = form.querySelector('[data-drop-label]');
  const zipInput = form.querySelector('input[name=zip]');
  const folder = form.querySelector('[data-folder]');
  const bar = form.querySelector('[data-progress]');
  const text = form.querySelector('[data-progress-text]');
  let picked = null; // { zip } ou { list: [{path, file}] }

  const size = (n) => `${(n / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
  function choose(p) {
    picked = p;
    showError(form, '');
    drop.classList.toggle('ready', Boolean(p));
    if (!p) return;
    label.textContent = p.zip ? `${p.zip.name} (${size(p.zip.size)})`
      : `${p.list[0].path.split('/')[0]}: ${p.list.length} arquivos (${size(p.list.reduce((s, f) => s + f.file.size, 0))})`;
  }
  function chooseList(list) {
    list = list.filter((f) => !heavy.test(f.path));
    if (list.length === 1 && /\.zip$/i.test(list[0].path)) return choose({ zip: list[0].file });
    if (!list.length) return showError(form, 'A pasta está vazia.');
    choose({ list });
  }
  zipInput.addEventListener('change', () => { if (zipInput.files[0]) choose({ zip: zipInput.files[0] }); });
  folder.addEventListener('change', () => chooseList([...folder.files].map((file) => ({ file, path: file.webkitRelativePath || file.name }))));

  for (const t of ['dragenter', 'dragover']) drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('over'); });
  for (const t of ['dragleave', 'drop']) drop.addEventListener(t, () => drop.classList.remove('over'));
  drop.addEventListener('drop', async (e) => {
    e.preventDefault();
    const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
    try {
      const list = [];
      for (const en of entries) list.push(...await walk(en));
      chooseList(list);
    } catch { showError(form, 'Não consegui ler o que foi arrastado. Use o botão para escolher.'); }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!picked) return showError(form, 'Escolha o ZIP ou a pasta do projeto.');
    const data = new FormData(form);
    data.delete('zip');
    if (picked.zip) data.append('zip', picked.zip, picked.zip.name);
    else for (const f of picked.list) data.append('files', f.file, f.path);
    bar.hidden = false;
    const ok = await submit(form, data, {
      onProgress(r) {
        bar.querySelector('progress').value = r * 100;
        text.textContent = r < 1 ? `Enviando, ${Math.round(r * 100)}%` : 'Lendo o projeto';
      },
    });
    if (!ok) bar.hidden = true;
  });
}
