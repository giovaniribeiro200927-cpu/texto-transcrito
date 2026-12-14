(() => {
  const dialog = byId('studioCommands');
  const query = byId('studioCommandQuery');
  const results = byId('studioCommandResults');
  const empty = byId('studioCommandStatus');
  const trigger = byId('openStudioCommands');
  const commands = [
    ['Criar novo documento', 'novo', 'projeto escrever'],
    ['Criar caligrafia', 'step1', 'letra fonte foto amostras'],
    ['Abrir meus projetos', 'projetos', 'documentos salvos'],
    ['Digitalizar texto', 'digitalizar', 'ocr foto imagem reconhecer substituir'],
    ['Criar caderno', 'cadernos', 'novo bloco anotações', 'newNotebook'],
    ['Abrir cadernos', 'cadernos', 'biblioteca anotações'],
    ['Explorar modelos', 'biblioteca', 'papel folha pauta'],
    ['Editar documento', 'step2', 'escrever conteúdo'],
    ['Personalizar documento', 'personalizar', 'tinta tamanho margens espaçamento'],
    ['Exportar documento', 'documento', 'baixar pdf png jpeg svg imprimir', 'openExportOptions'],
    ['Minhas caligrafias', 'fontes', 'fontes salvas'],
    ['Abrir histórico', 'historico', 'recentes exportações fontes folhas'],
    ['Abrir configurações', 'configuracoes', 'preferências ajustes backup privacidade armazenamento'],
    ['Visão geral', 'studio', 'painel início dashboard'],
    ['Abrir ajuda', 'ajuda', 'dúvidas tutorial suporte'],
  ];
  const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const searchable = commands.map(command => ({command, terms: normalize(command.join(' '))}));
  const editorRoutes = new Set(['step2', 'personalizar', 'documento']);
  const openPage = (route, action) => {
    dialog.close();
    function activate() {
      const button = action && byId(action);
      button?.click();
    }
    if (location.hash === '#' + route) {
      activate();
      return;
    }
    if (action) window.addEventListener('hashchange', activate, {once: true});
    location.hash = route;
  };

  function render() {
    const tokens = normalize(query.value).trim().split(/\s+/);
    results.replaceChildren();
    for (const {command: [title, route, , action], terms} of searchable) {
      if (!tokens.every(token => terms.includes(token))) continue;
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = title;
      if (editorRoutes.has(route) && !glyphs.size) {
        button.disabled = true;
        button.textContent += ' · requer caligrafia ativa';
      }
      button.onclick = () => openPage(route, action);
      item.append(button);
      results.append(item);
    }
    empty.hidden = results.childElementCount > 0;
  }

  function open() {
    if (document.querySelector('dialog[open]')) return;
    query.value = '';
    render();
    dialog.showModal();
    query.focus();
  }

  trigger.onclick = open;
  byId('closeStudioCommands').onclick = () => dialog.close();
  query.addEventListener('input', render);
  dialog.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') event.stopPropagation();
    const buttons = [...results.querySelectorAll('button:enabled')];
    if (!buttons.length) return;
    const index = buttons.indexOf(document.activeElement);
    if (event.key === 'Enter' && event.target === query) {
      event.preventDefault();
      buttons[0].click();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const target = event.key === 'ArrowDown' ? index + 1 : index < 0 ? buttons.length - 1 : index - 1;
      (buttons[target] || query).focus();
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing) return;
    event.preventDefault();
    if (dialog.open) dialog.close();
    else open();
  });
  if (/Mac|iPhone|iPad/.test(navigator.platform)) trigger.querySelector('kbd').textContent = '⌘ K';

  async function updateStorage() {
    if (location.hash !== '#configuracoes') return;
    const usage = byId('studioStorageUsage');
    try {
      const estimate = await navigator.storage?.estimate?.();
      if (!Number.isFinite(estimate?.usage)) throw new Error();
      const format = new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 1});
      const amount = estimate.usage >= 1e6
        ? format.format(estimate.usage / 1e6) + ' MB'
        : format.format(estimate.usage / 1e3) + ' kB';
      usage.textContent = amount + ' em uso, segundo a estimativa do navegador para este endereço.';
    } catch {
      usage.textContent = 'O navegador não disponibilizou uma estimativa de espaço usado.';
    }
  }
  window.addEventListener('hashchange', updateStorage);
  void updateStorage();
})();
