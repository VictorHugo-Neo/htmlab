(() => {
  const GUIDES = {
    inicio: [
      { title: 'Bem-vindo à HTMLab!', text: 'Aqui ficam os sites, jogos e sistemas feitos pelos alunos. Vamos mostrar como usar esta tela.' },
      { at: '#q', title: 'Procure um projeto', text: 'Escreva o nome de um projeto ou de um aluno e clique em Buscar.' },
      { at: '.classes', title: 'Escolha uma turma', text: 'Clique em uma turma para ver só os projetos dela.' },
      { at: '.order', title: 'Mude a ordem', text: 'Veja primeiro os mais recentes, ou de A a Z.' },
      { at: '.work .thumb', title: 'Abra um projeto', text: 'Cada quadro é um projeto. Clique nele para abrir e usar.' },
      { at: '.bar a[href="/cadastro"]', title: 'Crie sua conta', text: 'Quer publicar o seu projeto? Comece por aqui. Se já tem conta, clique em Entrar.' },
      { at: '.bar a[href="/painel/novo"]', title: 'Envie o seu projeto', text: 'Este botão aparece em quase todas as telas. Use quando quiser publicar um projeto.' },
      { at: '.menu summary', title: 'Seu menu', text: 'Clique no seu nome para abrir sua conta ou sair.' },
    ],
    'inicio-vazio': [
      { title: 'Bem-vindo à HTMLab!', text: 'Aqui vão aparecer os sites, jogos e sistemas feitos pelos alunos. Ainda não há nenhum.' },
      { at: '.empty .btn', title: 'Seja a primeira pessoa', text: 'Clique aqui para publicar o primeiro projeto.' },
    ],
    aluno: [
      { at: 'main h1', title: 'Página de um aluno', text: 'Aqui estão todos os projetos que esta pessoa publicou.' },
      { at: '.work .thumb', title: 'Abra um projeto', text: 'Clique em um projeto para abrir e usar.' },
      { at: '.back', title: 'Volte quando quiser', text: 'Este link leva para a lista com os projetos de todo mundo.' },
    ],
    projeto: [
      { title: 'Você abriu um projeto', text: 'O site do aluno funciona de verdade nesta tela. Você pode clicar e usar à vontade.' },
      { at: '[data-exit]', title: 'Para sair', text: 'Clique aqui para voltar para a lista de projetos.' },
      { at: '.pv-devices', title: 'Veja em outros aparelhos', text: 'Estes botões mostram como o projeto aparece no computador, no tablet e no celular.' },
      { at: 'button[data-focus]', title: 'Tela cheia', text: 'O projeto ocupa a tela toda. Para voltar, clique em Sair da tela cheia.' },
      { at: '.pv-info summary', title: 'Sobre o projeto', text: 'Veja quem fez, a turma, a descrição e o link para compartilhar.' },
    ],
    entrar: [
      { at: '#f-email', title: 'Seu e-mail', text: 'Escreva o e-mail que você usou para criar a conta.' },
      { at: '#f-password', title: 'Sua senha', text: 'Para conferir o que digitou, clique em Mostrar senha.' },
      { at: 'main .btn', title: 'Entre', text: 'Depois de preencher, clique aqui.' },
      { at: '[data-tour=ajuda]', title: 'Não conseguiu?', text: 'Aqui você cria uma conta, ou vê o que fazer se esqueceu a senha.' },
    ],
    cadastro: [
      { title: 'Vamos criar sua conta', text: 'Com ela você publica e cuida dos seus projetos. Só precisa fazer uma vez.' },
      { at: '#f-name', title: 'Seu nome', text: 'Ele aparece nos projetos que você publicar.' },
      { at: '#f-class_name', title: 'Sua turma', text: 'Assim os colegas acham seus projetos pela turma. Pode deixar em branco.' },
      { at: '#f-email', title: 'Seu e-mail', text: 'Você vai usar para entrar. Ninguém mais vê.' },
      { at: '#f-password', title: 'Sua senha', text: 'Use pelo menos 8 letras ou números. Anote em um lugar seguro.' },
      { at: '#f-code', title: 'Código da turma', text: 'É um código que o professor informa. Se não sabe, pergunte.' },
      { at: 'main .btn', title: 'Para terminar', text: 'Clique aqui. Se faltar algo, a tela mostra em vermelho o que corrigir.' },
    ],
    'painel-vazio': [
      { title: 'Este é o seu espaço', text: 'Aqui vão ficar todos os projetos que você enviar. Por enquanto está vazio.' },
      { at: '.empty .btn', title: 'Comece por aqui', text: 'Clique neste botão para enviar seu primeiro projeto.' },
      { at: '.menu summary', title: 'Seu menu', text: 'Clique no seu nome para abrir sua conta ou sair.' },
    ],
    painel: [
      { at: 'main h1', title: 'Seus projetos', text: 'Aqui ficam todos os projetos que você enviou.' },
      { at: '.rows .status', title: 'Quem pode ver', text: 'Esta etiqueta diz se o projeto aparece para todos ou só para quem tem o link.' },
      { at: '.rows a[href*="#leitura"]', title: 'O que revisar', text: 'Quando algo pode dar erro no projeto, este aviso aparece. Clique para ver o que é.' },
      { at: '.rows .actions .btn:nth-child(1)', title: 'Ver', text: 'Abre o projeto como as outras pessoas veem.' },
      { at: '.rows .actions .btn:nth-child(2)', title: 'Editar', text: 'Muda o título, a capa e a descrição, ou troca os arquivos.' },
      { at: '.rows .actions .btn:nth-child(3)', title: 'Excluir', text: 'Apaga o projeto. Antes, uma tela pergunta se você tem certeza.' },
      { at: '.show-head .btn', title: 'Enviar outro', text: 'Use este botão para publicar mais um projeto.' },
    ],
    enviar: [
      { title: 'Vamos publicar um projeto', text: 'São 3 passos nesta mesma tela. Depois de publicar, você ainda pode mudar tudo.' },
      { at: '.help', title: 'Precisa de ajuda com os arquivos?', text: 'Clique aqui para ver como organizar a pasta e como fazer um ZIP.' },
      { at: '[data-drop]', title: 'Passo 1: os arquivos', text: 'Escolha a pasta do seu site ou um ZIP. Também dá para arrastar para dentro do quadro.' },
      { at: '#f-title', title: 'Passo 2: sobre o projeto', text: 'Dê um título e conte o que é. Se deixar em branco, usamos o que está na sua página.' },
      { at: '#f-authors', title: 'Quem fez', text: 'Se foi em grupo, escreva o nome de todos.' },
      { at: '.choice', title: 'Quem pode ver', text: 'Escolha se o projeto aparece para todo mundo ou só para quem tiver o link.' },
      { at: 'main form .btn.big', title: 'Passo 3: publique', text: 'Clique aqui e espere terminar. Não feche a página durante o envio.' },
    ],
    publicado: [
      { at: 'main h1', title: 'Deu certo!', text: 'Seu projeto já está na internet.' },
      { at: '.done .btn.big', title: 'Veja como ficou', text: 'Abra o projeto e confira se está tudo funcionando.' },
      { at: '.share', title: 'Mostre para os outros', text: 'Clique em Copiar link e cole em uma mensagem.' },
      { at: '.done .notice.warn', title: 'Algo para revisar', text: 'O projeto está no ar, mas alguma coisa pode dar erro. Clique no link para ver.' },
      { at: '.done > .actions', title: 'O que fazer agora', text: 'Mude os dados, veja seus projetos ou envie outro.' },
    ],
    editar: [
      { title: 'Aqui você muda o projeto', text: 'Dá para mudar os dados, trocar os arquivos e compartilhar.' },
      { at: '.jump', title: 'Atalhos', text: 'Clique no que você quer fazer e a tela vai direto para lá.' },
      { at: '#f-title', title: 'Dados do projeto', text: 'Mude o título, a descrição, quem fez e a capa.' },
      { at: '[data-tour=salvar]', title: 'Não esqueça de salvar', text: 'As mudanças nos dados só valem depois de clicar aqui.' },
      { at: '[data-drop]', title: 'Trocar os arquivos', text: 'Mudou o site? Escolha a pasta completa de novo e clique em Enviar nova versão.' },
      { at: '.share', title: 'Compartilhar', text: 'Copie o link para mostrar o projeto a outras pessoas.' },
      { at: '#leitura', title: 'O que revisar', text: 'Se faltar algum arquivo ou um link estiver errado, você vê aqui.' },
      { at: '#excluir', title: 'Excluir', text: 'Apaga o projeto. Antes, uma tela pergunta se você tem certeza.' },
    ],
    conta: [
      { at: '#f-name', title: 'Seus dados', text: 'Aqui você muda seu nome, sua turma e seu e-mail.' },
      { at: '[data-tour=salvar]', title: 'Salve', text: 'As mudanças só valem depois de clicar neste botão.' },
      { at: '[data-tour=senha]', title: 'Trocar a senha', text: 'Digite a senha que você usa hoje e depois a nova.' },
      { at: '[data-tour=excluir]', title: 'Excluir a conta', text: 'Apaga sua conta e seus projetos. Antes, uma tela pergunta se você tem certeza.' },
    ],
    confirmar: [
      { at: '.effects', title: 'Leia antes de decidir', text: 'Nada foi feito ainda. Esta lista diz o que acontece se você continuar.' },
      { at: '.choices .btn:first-child', title: 'Mudou de ideia?', text: 'Clique aqui para voltar. Tudo continua como está.' },
      { at: '.choices button', title: 'Tem certeza?', text: 'A ação só acontece quando você clica neste botão.' },
    ],
    admin: [
      { title: 'Administração', text: 'Aqui você cuida de todos os projetos e de todas as contas.' },
      { at: '#filter-projects', title: 'Procure um projeto', text: 'Escreva o título, o aluno ou a turma. A lista muda enquanto você digita.' },
      { at: '#table-projects .actions', title: 'Cuide de um projeto', text: 'Edite, tire do ar ou exclua. Tirar do ar guarda os arquivos, e dá para voltar atrás.' },
      { at: '#filter-users', title: 'Procure uma conta', text: 'Escreva o nome, o e-mail ou a turma.' },
      { at: '#table-users .actions', title: 'Cuide de uma conta', text: 'Gere uma senha nova para quem esqueceu, mude a permissão ou exclua a conta.' },
    ],
  };

  const name = document.body.dataset.guide;
  const viewer = document.body.dataset.preview !== undefined;
  const helps = [...document.querySelectorAll('[data-help]')];
  const steps = GUIDES[name];
  if (!steps || !window.HTMLDialogElement) {
    for (const b of helps) b.hidden = true;
    return;
  }

  const user = document.body.dataset.guideUser;
  const key = `guia:${user || 'visitante'}:${name}`;
  const store = () => (user ? sessionStorage : localStorage);
  let seen = document.body.hasAttribute('data-guide-seen');
  try { seen ||= store().getItem(key) === '1'; } catch {}
  function remember() {
    if (seen) return;
    seen = true;
    try { store().setItem(key, '1'); } catch {}
    if (user) fetch('/guia', { method: 'POST', body: new URLSearchParams({ tela: name }), keepalive: true }).catch(() => {});
  }

  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  const target = (s) => { const el = s.at && document.querySelector(s.at); return el?.matches('input') ? el.closest('.field') || el : el; };
  const visible = (el) => Boolean(el && el.getClientRects().length);

  const dialog = make('dialog', 'guide');
  const ring = make('div', 'guide-ring');
  const card = make('div', 'guide-card');
  const count = make('p', 'guide-count');
  const title = make('h2');
  const text = make('p', 'guide-text');
  const tip = make('p', 'hint', 'Para ver este guia de novo, clique em Ajuda, no alto da tela.');
  const row = make('div', 'guide-actions');
  const skip = make('button', 'btn line', 'Pular guia');
  const prev = make('button', 'btn line', 'Voltar');
  const next = make('button', 'btn');
  title.id = 'guide-title';
  title.tabIndex = -1;
  text.id = 'guide-text';
  count.id = 'guide-count';
  dialog.setAttribute('aria-labelledby', 'guide-count guide-title');
  dialog.setAttribute('aria-describedby', 'guide-text');
  title.setAttribute('aria-describedby', 'guide-count guide-text');
  for (const b of [skip, prev, next]) b.type = 'button';
  row.append(skip, prev, next);
  card.append(count, title, text, tip, row);
  dialog.append(ring, card);
  document.body.append(dialog);

  let list = [];
  let at = 0;
  let locked = 0;
  let origin = 0;
  const bar = document.querySelector('.bar');
  let focused = title;

  function place() {
    if (!dialog.open) return;
    const step = list[at];
    const el = target(step);
    const vw = document.documentElement.clientWidth;
    const vh = innerHeight;
    const gap = 14;
    card.style.maxHeight = '';
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    dialog.classList.toggle('plain', !visible(el));
    if (!visible(el)) {
      card.style.left = `${(vw - w) / 2}px`;
      card.style.top = `${Math.max(12, (vh - h) / 2)}px`;
      return;
    }
    const r = el.getBoundingClientRect();
    const box = {
      left: Math.max(4, r.left - 8), right: Math.min(vw - 4, r.right + 8),
      top: Math.max(4, r.top - 8), bottom: Math.min(vh - 4, r.bottom + 8),
    };
    Object.assign(ring.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${Math.max(0, box.right - box.left)}px`, height: `${Math.max(0, box.bottom - box.top)}px` });
    let left = Math.min(Math.max(12, box.left), vw - w - 12);
    let top;
    if (box.bottom + gap + h <= vh - 8) top = box.bottom + gap;
    else if (box.top - gap - h >= 8) top = box.top - gap - h;
    else {
      top = Math.min(Math.max(8, box.top), vh - h - 8);
      if (box.right + gap + w <= vw - 8) left = box.right + gap;
      else if (box.left - gap - w >= 8) left = box.left - gap - w;
      else {
        const above = box.top - gap - 8;
        const below = vh - box.bottom - gap - 8;
        const room = Math.max(above, below);
        if (room >= 170) {
          card.style.maxHeight = `${room}px`;
          top = below >= above ? box.bottom + gap : 8;
        } else {
          top = vh - h - 8;
          if (top - gap - box.top >= 60) ring.style.height = `${top - gap - box.top}px`;
        }
      }
    }
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
  }

  function scroll(el) {
    const root = document.documentElement;
    const to = (top) => { scrollTo({ top, behavior: 'instant' }); locked = scrollY; };
    if (!visible(el) || el.closest('.bar')) return to(0);
    const inset = bar && getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0;
    const r = el.getBoundingClientRect();
    const top = scrollY + r.top;
    const vh = innerHeight;
    const need = card.offsetHeight + 34;
    const beside = Math.max(root.clientWidth - r.right, r.left) >= card.offsetWidth + 34;
    const fits = (y) => {
      const start = top - y;
      const end = start + r.height;
      return start >= inset + 8 && end <= vh - 8 && (end + need <= vh || start >= need || beside);
    };
    const max = Math.max(0, root.scrollHeight - vh);
    const clamp = (y) => Math.min(max, Math.max(0, y));
    const options = [scrollY, 0, clamp(top - (vh - r.height) / 2), clamp(top - inset - 20), clamp(top + r.height + 20 - vh)];
    to(options.find(fits) ?? clamp(top - inset - 20));
  }

  function show(i) {
    at = i;
    const step = list[i];
    const last = i === list.length - 1;
    count.textContent = `Guia desta tela: ${i + 1} de ${list.length}`;
    title.textContent = step.title;
    text.textContent = step.text;
    tip.hidden = !last;
    skip.hidden = last;
    prev.hidden = i === 0;
    next.textContent = last ? 'Entendi, fechar guia' : 'Próximo';
    if (!viewer) scroll(target(step));
    card.scrollTop = 0;
    place();
    title.focus({ preventScroll: true });
  }

  function open() {
    if (dialog.open) return;
    for (const d of document.querySelectorAll('[data-menu][open], .pv-info[open]')) d.open = false;
    list = steps.filter((s) => !s.at || visible(target(s)));
    if (!list.length) return;
    const root = document.documentElement;
    root.classList.toggle('guide-gutter', innerWidth > root.clientWidth);
    root.classList.add('guide-open');
    origin = scrollY;
    dialog.showModal();
    show(0);
  }
  const go = (n) => {
    if (n >= list.length) dialog.close();
    else if (n >= 0) show(n);
  };
  next.addEventListener('click', () => go(at + 1));
  prev.addEventListener('click', () => go(at - 1));
  skip.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'ArrowRight' && at < list.length - 1) go(at + 1);
    if (e.key === 'ArrowLeft') go(at - 1);
    if (e.key === 'Enter' && e.target === title) { e.preventDefault(); go(at + 1); }
  });
  dialog.addEventListener('close', () => {
    document.documentElement.classList.remove('guide-open', 'guide-gutter');
    remember();
    if (!viewer) scrollTo({ top: origin, behavior: 'instant' });
  });
  for (const type of ['wheel', 'touchmove']) {
    dialog.addEventListener(type, (e) => {
      if (!(card.contains(e.target) && card.scrollHeight > card.clientHeight) && e.cancelable) e.preventDefault();
    }, { passive: false });
  }
  const settle = () => { if (dialog.open) { if (!viewer) scroll(target(list[at])); place(); } };
  addEventListener('resize', settle);
  new ResizeObserver(settle).observe(document.body);
  addEventListener('scroll', () => {
    if (!dialog.open) return;
    if (!viewer && scrollY !== locked) scrollTo({ top: locked, behavior: 'instant' });
    place();
  }, { passive: true });
  dialog.addEventListener('focusin', (e) => { focused = e.target; });
  addEventListener('blur', () => requestAnimationFrame(() => {
    if (dialog.open && !dialog.contains(document.activeElement)) (visible(focused) ? focused : title).focus({ preventScroll: true });
  }));

  for (const b of helps) b.addEventListener('click', open);
  if (!seen && !document.querySelector('[aria-invalid=true], .notice.bad[data-flash], .notice [id=new-password]')) requestAnimationFrame(() => requestAnimationFrame(open));
})();
