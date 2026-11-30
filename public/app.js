document.documentElement.classList.add('js');

/* Confirmação antes de ações da administração */
for (const f of document.querySelectorAll('form[data-confirm]')) {
  f.addEventListener('submit', (e) => { if (!confirm(f.dataset.confirm)) e.preventDefault(); });
}

/* Tamanhos de tela na página do projeto */
for (const v of document.querySelectorAll('[data-viewer]')) {
  const frame = v.querySelector('iframe');
  v.addEventListener('click', (e) => {
    const b = e.target.closest('[data-width]');
    if (!b) return;
    frame.style.maxWidth = b.dataset.width ? `${b.dataset.width}px` : '';
    for (const x of v.querySelectorAll('[data-width]')) x.setAttribute('aria-pressed', String(x === b));
  });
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
