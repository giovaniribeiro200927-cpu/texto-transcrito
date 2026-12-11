(() => {
  const storageKey = 'traco.paper-library.v1';
  const grid = byId('lobbyOptions');
  const search = byId('lobbySearch');
  const filters = [...document.querySelectorAll('.lobby-filters button')];
  const status = byId('paperLibraryStatus');
  const dialog = byId('paperModelDialog');
  const form = byId('paperModelForm');
  const nameInput = byId('paperModelName');
  const dialogStatus = byId('paperModelStatus');
  const paperFields = [
    ['pageModel', 'Formato'],
    ['paper', 'Tipo de papel'],
    ['pageOrientation', 'Orientação'],
    ['pageMargin', 'Margens'],
    ['paperColor', 'Cor do papel'],
    ['rulingColor', 'Cor das linhas e pontos'],
    ['rulingSpacing', 'Distância da pauta ou grade'],
    ['lineSpacing', 'Altura da linha automática'],
  ];
  const controls = new Map();
  const descriptions = {
    a4: 'Folha A4 em branco para documentos, cartas e relatórios.',
    college: 'Pauta universitária com linha de margem para anotações longas.',
    school: 'Papel escolar pautado para anotações e resumos.',
    grid: 'Grade quadriculada para contas e diagramas.',
    dots: 'Papel com pontos para planejar e diagramar.',
    report: 'A4 pautada com margens largas para relatórios e resumos.',
    millimeter: 'Papel quadriculado com divisões de 1 mm para gráficos e matemática.',
    planning: 'A4 quadriculada em paisagem para criar planejamentos e calendários.',
  };
  let library = {models: [], favorites: []};
  let category = 'all';
  let currentModel;
  let previewFrame;

  function normalizeSettings(input) {
    return Object.fromEntries(paperFields.map(([id]) => {
      const options = [...byId(id).options];
      const value = options.find(option => option.value === input?.[id])?.value;
      return [id, value ?? (options.find(option => option.defaultSelected) ?? options[0]).value];
    }));
  }

  function snapshotSettings() {
    return Object.fromEntries(paperFields.map(([id]) => [id, byId(id).value]));
  }

  function readModel(input, id) {
    const name = typeof input?.name === 'string' ? input.name.trim().normalize('NFC') : '';
    if (!name || name.length > 60 || !input.settings || typeof input.settings !== 'object' || Array.isArray(input.settings)) {
      return null;
    }
    const settings = normalizeSettings(input.settings);
    if (paperFields.some(([key]) => Object.hasOwn(input.settings, key) && input.settings[key] !== settings[key])) {
      return null;
    }
    return {id, name, settings};
  }

  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    if (Array.isArray(stored.models)) {
      library.models = stored.models.filter(model => typeof model?.id === 'string' && model.id.startsWith('custom-'))
        .map(model => readModel(model, model.id)).filter(Boolean);
    }
    if (Array.isArray(stored.favorites)) library.favorites = stored.favorites.filter(id => typeof id === 'string');
  } catch {
    status.textContent = 'O navegador não conseguiu carregar a biblioteca de papel.';
  }

  function saveLibrary(next, messageTarget = status) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      library = next;
      return true;
    } catch {
      messageTarget.textContent = 'O navegador não conseguiu salvar esta alteração.';
      return false;
    }
  }

  for (const [id, title] of paperFields) {
    const label = document.createElement('label');
    label.textContent = title;
    const select = byId(id).cloneNode(true);
    select.id = `paper-model-${id}`;
    label.append(select);
    byId('paperModelFields').append(label);
    controls.set(id, select);
  }

  function paintPaper(target, settings, paperThumbnail = false) {
    render({target, text: '', samples: new Map(), paperSettings: settings, paperThumbnail});
  }

  function showEditor(model, edit = false) {
    currentModel = model;
    dialogStatus.textContent = '';
    byId('paperModelTitle').textContent = edit
      ? model ? 'Editar modelo de papel' : 'Criar modelo de papel'
      : model.name;
    const description = byId('paperModelDescription');
    description.textContent = model
      ? descriptions[model.id] ?? 'Modelo de papel personalizado, guardado neste navegador.'
      : 'O modelo começa com as configurações de papel do editor atual.';
    form.hidden = !edit;
    byId('paperModelOptions').hidden = edit;
    byId('editPaperModel').hidden = byId('deletePaperModel').hidden = !model?.id.startsWith('custom-');
    nameInput.value = model?.name ?? '';
    const settings = model?.settings ?? snapshotSettings();
    for (const [id, select] of controls) select.value = settings[id];
    paintPaper(byId('paperLargePreview'), settings);
    if (!dialog.open) dialog.showModal();
    if (edit) nameInput.focus();
  }

  function applyModel(model) {
    applySettings(model.settings);
    render();
    document.dispatchEvent(new Event('traco:paper-model'));
    if (dialog.open) dialog.close();
    location.hash = glyphs.size ? '#step2' : '#step1';
  }

  function makeAction(label, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.onclick = handler;
    return button;
  }

  function paperCard(model, link = document.createElement('a')) {
    const card = document.createElement('article');
    card.className = 'paper-card';
    card.dataset.item = model.id;
    link.className = 'lobby-option';
    link.href = '#step1';
    link.replaceChildren();
    const title = document.createElement('strong');
    title.textContent = model.name;
    const thumbnail = document.createElement('div');
    thumbnail.className = 'paper-thumbnail';
    thumbnail.setAttribute('aria-hidden', 'true');
    paintPaper(thumbnail, model.settings, true);
    link.append(thumbnail, title);
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      event.stopPropagation();
      applyModel(model);
    });
    const description = document.createElement('p');
    description.textContent = descriptions[model.id] ?? 'Modelo personalizado';
    description.className = 'note';
    const actions = document.createElement('div');
    actions.className = 'paper-card-actions';
    const preview = makeAction('Ver modelo', () => showEditor(model));
    preview.setAttribute('aria-label', `Ver modelo ${model.name}`);
    const favorite = makeAction('', () => {
      const favorites = library.favorites.includes(model.id)
        ? library.favorites.filter(id => id !== model.id) : [...library.favorites, model.id];
      if (!saveLibrary({...library, favorites})) return;
      updateFavorite();
      filterGallery();
      if (card.hidden) filters.find(button => button.dataset.category === category).focus();
    });
    favorite.setAttribute('aria-label', `Favorito: ${model.name}`);
    function updateFavorite() {
      const saved = library.favorites.includes(model.id);
      favorite.textContent = saved ? '★' : '☆';
      favorite.setAttribute('aria-pressed', String(saved));
    }
    updateFavorite();
    actions.append(preview, favorite);
    if (link.parentElement === grid) link.before(card);
    else grid.append(card);
    card.append(link, description, actions);
  }

  for (const link of [...grid.querySelectorAll('[data-lobby-model]')]) {
    const id = link.dataset.lobbyModel;
    const settings = normalizeSettings({pageModel: id, paper: pageModels[id].ruling});
    paperCard({id, name: link.querySelector('strong').textContent, settings}, link);
  }
  for (const [id, name, settings] of [
    ['report', 'Relatório pautado', {paper:'lined', pageMargin:'25', rulingColor:'slate'}],
    ['millimeter', 'Papel milimetrado', {paper:'grid', pageMargin:'10', rulingSpacing:'1', rulingColor:'blue'}],
    ['planning', 'Planejamento semanal', {paper:'grid', pageOrientation:'landscape', rulingSpacing:'12', rulingColor:'green'}],
  ]) paperCard({id, name, settings: normalizeSettings(settings)});

  function refreshCustomCards() {
    for (const card of grid.querySelectorAll('[data-item^="custom-"]')) card.remove();
    for (const model of library.models) paperCard(model);
    filterGallery();
  }

  function filterGallery() {
    const terms = searchKey(search.value).trim().split(/\s+/u);
    let matches = 0;
    for (const item of grid.children) {
      const kind = item.dataset.item?.startsWith('custom-') ? 'custom' : item.dataset.item ? 'paper' : 'tools';
      const featured = category === 'favorites' && library.favorites.includes(item.dataset.item);
      const allowed = category === 'all' || category === kind || featured || (category === 'paper' && kind === 'custom');
      const indexed = searchKey(item.textContent + (item.dataset.pattern === 'lined' ? ' pauta pautado' : ''));
      item.hidden = !allowed || !terms.every(term => indexed.includes(term));
      if (!item.hidden) matches++;
    }
    const empty = byId('lobbyEmpty');
    empty.hidden = matches > 0;
    empty.textContent = category === 'favorites' && !search.value.trim()
      ? 'Marque a estrela de um modelo para encontrá-lo aqui.'
      : 'Nenhum modelo encontrado.';
  }

  function selectCategory(next) {
    category = next;
    for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.category === next));
    filterGallery();
    grid.scrollLeft = 0;
  }

  search.addEventListener('input', filterGallery);
  for (const button of filters) button.onclick = () => selectCategory(button.dataset.category);
  byId('newPaperModel').onclick = () => showEditor(null, true);
  byId('closePaperModel').onclick = () => dialog.close();
  byId('applyPaperModel').onclick = () => applyModel(currentModel);
  byId('editPaperModel').onclick = () => showEditor(currentModel, true);
  byId('deletePaperModel').onclick = () => {
    if (!window.confirm(`Excluir o modelo “${currentModel.name}” da biblioteca?`)) return;
    const id = currentModel.id;
    if (!saveLibrary({
      models: library.models.filter(model => model.id !== id),
      favorites: library.favorites.filter(favorite => favorite !== id),
    }, dialogStatus)) return;
    dialog.close();
    refreshCustomCards();
    status.textContent = 'Modelo excluído.';
    byId('newPaperModel').focus();
  };
  byId('exportPaperModel').onclick = () => {
    const {name, settings} = currentModel;
    const blob = new Blob([JSON.stringify({format: 'traco-paper-model', version: 1, name, settings}, null, 2)], {type:'application/json'});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    const filename = searchKey(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    link.download = `traco-${filename || 'papel'}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  };

  function storeModel(model, messageTarget) {
    if (library.models.some(item => item.id !== model.id && searchKey(item.name) === searchKey(model.name))) {
      messageTarget.textContent = 'Já existe um modelo personalizado com esse nome.';
      return false;
    }
    const exists = library.models.some(item => item.id === model.id);
    const models = exists ? library.models.map(item => item.id === model.id ? model : item) : [...library.models, model];
    if (!saveLibrary({...library, models}, messageTarget)) return false;
    search.value = '';
    refreshCustomCards();
    selectCategory('custom');
    return true;
  }

  form.addEventListener('change', () => {
    cancelAnimationFrame(previewFrame);
    previewFrame = requestAnimationFrame(() => {
      if (dialog.open && !form.hidden) {
        paintPaper(byId('paperLargePreview'), Object.fromEntries([...controls].map(([id, select]) => [id, select.value])));
      }
    });
  });
  form.onsubmit = event => {
    event.preventDefault();
    const settings = Object.fromEntries([...controls].map(([id, select]) => [id, select.value]));
    const model = readModel({name: nameInput.value, settings}, currentModel?.id ?? `custom-${crypto.randomUUID()}`);
    if (!model) {
      dialogStatus.textContent = 'Digite um nome para o modelo.';
      return;
    }
    if (storeModel(model, dialogStatus)) {
      showEditor(model);
      byId('applyPaperModel').focus();
      dialogStatus.textContent = 'Modelo guardado neste navegador.';
    }
  };

  const fileInput = byId('paperModelFile');
  byId('importPaperModel').onclick = () => fileInput.click();
  fileInput.onchange = async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    try {
      if (file.size > 32768) throw new Error('Invalid model size');
      const data = JSON.parse(await file.text());
      if (data?.format !== 'traco-paper-model' || data.version !== 1) throw new Error('Unknown model format');
      const model = readModel(data, `custom-${crypto.randomUUID()}`);
      if (!model) throw new Error('Invalid model');
      if (storeModel(model, status)) status.textContent = 'Modelo importado.';
    } catch {
      status.textContent = 'Escolha um arquivo JSON exportado pela biblioteca de papel do Traço.';
    }
  };
  refreshCustomCards();
})();
