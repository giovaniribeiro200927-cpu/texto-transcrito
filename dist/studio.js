const projectFolderCatalogKey = 'traco.project-folders.v1';

const studioProjects = (() => {
  const root = document.documentElement;
  const themeButtons = document.querySelectorAll('.theme-toggle');
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  const themeKey = 'traco.theme.v1';
  let preferredTheme;
  try { preferredTheme = localStorage.getItem(themeKey); } catch { /* Storage can be disabled. */ }

  function updateTheme() {
    const dark = preferredTheme ? preferredTheme === 'dark' : systemTheme.matches;
    root.dataset.theme = dark ? 'dark' : 'light';
    for (const button of themeButtons) button.setAttribute('aria-pressed', String(dark));
  }

  for (const button of themeButtons) button.onclick = () => {
    preferredTheme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(themeKey, preferredTheme); } catch { /* The current theme still applies. */ }
    updateTheme();
  };
  systemTheme.addEventListener('change', updateTheme);
  updateTheme();

  const menus = document.querySelectorAll('[data-menu]');
  function setMenu(button, expanded) {
    const menu = byId(button.dataset.menu);
    button.setAttribute('aria-expanded', String(expanded));
    if (button.dataset.menu === 'studioNav') {
      byId('studioLayout').dataset.menu = expanded ? 'expanded' : 'collapsed';
      const drawer = expanded && compact.matches;
      byId('studioMenuBackdrop').hidden = !drawer;
      byId('studioBottomMenu').setAttribute('aria-expanded', String(drawer));
      byId('estudio').inert = drawer;
      byId('studioBottomNav').inert = drawer;
    } else {
      menu.classList.toggle('mobile-open', expanded);
    }
  }
  const compact = matchMedia('(max-width: 719px)');
  const studioMenu = document.querySelector('[data-menu="studioNav"]');
  for (const link of byId('studioNav').querySelectorAll('a')) link.title = link.textContent.trim();
  function syncMenu() { setMenu(studioMenu, !compact.matches); }
  compact.addEventListener('change', syncMenu);
  syncMenu();

  let drawerOpener = studioMenu;
  function closeStudioDrawer() {
    setMenu(studioMenu, false);
    drawerOpener.focus();
  }

  for (const button of menus) button.onclick = () => {
    if (button === studioMenu && byId('studioLayout').matches('.wide-editing[data-menu="expanded"]:not(.editor-full-menu)')) {
      byId('studioLayout').classList.add('editor-full-menu');
      return;
    }
    const expanded = button.getAttribute('aria-expanded') !== 'true';
    setMenu(button, expanded);
    if (button === studioMenu && compact.matches) {
      drawerOpener = button;
      if (expanded) byId('studioNav').querySelector('a').focus();
    }
  };
  byId('studioBottomMenu').onclick = () => {
    drawerOpener = byId('studioBottomMenu');
    setMenu(studioMenu, true);
    byId('studioNav').querySelector('a').focus();
  };
  byId('studioMenuBackdrop').onclick = closeStudioDrawer;
  byId('studioNav').addEventListener('click', event => {
    if (compact.matches && event.target.closest('a')?.hash === location.hash) closeStudioDrawer();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (compact.matches && studioMenu.getAttribute('aria-expanded') === 'true') {
      closeStudioDrawer();
      return;
    }
    for (const button of menus) {
      const menu = byId(button.dataset.menu);
      if (button.getAttribute('aria-expanded') === 'true' && (menu.contains(document.activeElement) || button === document.activeElement)) {
        setMenu(button, false);
        button.focus();
      }
    }
  });

  const demo = byId('demoText');
  const demoPaperSettings = () => ({
    paper: byId('demoPaperStyle').value, inkColor: byId('demoInk').value,
    size: '28', paperColor: 'cream', lineSpacing: '1.38',
  });
  function paintDemo() {
    render({target: byId('demoPaper'), text: demo.value, samples: new Map(),
      compact: true, paperSettings: demoPaperSettings()});
  }
  let demoFrame;
  demo.addEventListener('input', () => {
    cancelAnimationFrame(demoFrame);
    demoFrame = requestAnimationFrame(paintDemo);
  });
  for (const id of ['demoPaperStyle', 'demoInk']) byId(id).addEventListener('change', paintDemo);
  const demoPaper = byId('demoPaper');
  const demoObserver = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    demoObserver.disconnect();
    if (!demoPaper.firstElementChild) paintDemo();
  }, {rootMargin: '120px'});
  demoObserver.observe(demoPaper);
  document.fonts.load('600 25px "Caveat Traço"').then(() => {
    if (demoPaper.firstElementChild) paintDemo();
    if (!glyphs.size && byId('pages').children.length) render();
  }).catch(() => { /* Canvas uses the system cursive if the font cannot load. */ });
  byId('openDemoEditor').onclick = () => void startNewProject(demo.value, demoPaperSettings());

  const locationPanels = {
    studio: ['dashboard', 'projectPanel', 'fontOverview', 'studioGallery'],
    projetos: ['projectPanel'],
    fontes: ['fontOverview'],
    biblioteca: ['studioGallery'],
    cadernos: ['notebookPanel'],
    historico: ['studioGallery'],
    configuracoes: ['studioGallery'],
    ajuda: ['studioHelp'],
    novo: ['workspace'],
    digitalizar: ['workspace'],
    step1: ['workspace'],
    step2: ['workspace'],
    personalizar: ['workspace'],
    documento: ['workspace'],
  };
  const panels = new Set(Object.values(locationPanels).flat());
  const editor = byId('draft');
  const projectName = byId('projectName');
  const projectStatus = byId('projectStatus');
  let projectId;
  let saveTimer;
  let loadingProject = false;
  let projectListRequest = 0;
  let lastRoute;
  let generation = 0;
  let versions = [];
  let pendingWrite = Promise.resolve();
  let failedSaveGeneration;

  function projects(mode, action) {
    return studioTransaction(['projects'], mode, stores => action(stores.projects));
  }

  function updateProjectRecord(id, update) {
    return projects('readwrite', store => {
      const read = store.get(id);
      read.onsuccess = () => {
        try {
          update(store, read.result);
        } catch {
          store.transaction.abort();
        }
      };
      return read;
    });
  }

  async function flushProject() {
    if (saveTimer && !await saveProject()) return false;
    await pendingWrite;
    if (failedSaveGeneration === generation) return saveProject();
    return true;
  }

  function projectSnapshot() {
    return {
      name: projectName.value.trim() || 'Documento sem título',
      text: editor.value,
      settings: Object.fromEntries(sheetFields.map(id => [id, byId(id).value])),
      samples: captureFont(),
      figures: documentImages.snapshot(),
      updated: Date.now(),
    };
  }

  async function saveProject() {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    if (loadingProject || (!projectId && !editor.value.trim() && !projectName.value.trim())) {
      projectStatus.textContent = '';
      return true;
    }
    if (!projectId) projectId = crypto.randomUUID();
    const current = generation;
    try {
      const project = {id: projectId, ...projectSnapshot(), versions};
      const write = pendingWrite.then(() => updateProjectRecord(project.id,
        (store, existing) => store.put({...existing, ...project})));
      pendingWrite = write.catch(() => {});
      await write;
      if (current === generation) {
        failedSaveGeneration = undefined;
        projectStatus.textContent = 'Salvo neste navegador.';
      }
      return true;
    } catch {
      if (current === generation) {
        failedSaveGeneration = generation;
        projectStatus.textContent = 'O navegador não conseguiu salvar este projeto.';
      }
      return false;
    }
  }

  function queueSave() {
    if (loadingProject) return;
    projectStatus.textContent = 'Salvando…';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveProject, 350);
  }

  editor.addEventListener('input', queueSave);
  projectName.addEventListener('input', queueSave);
  for (const field of sheetFields) byId(field).addEventListener('change', () => {
    if (projectId || editor.value.trim()) queueSave();
  });
  document.addEventListener('traco:glyphs', () => {
    if (projectId || editor.value.trim()) queueSave();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && saveTimer) void saveProject();
  });

  async function openProject(project) {
    if (loadingProject) return false;
    if (!await flushProject()) return false;
    if (loadingProject) return false;
    loadingProject = true;
    try {
      const [samples, figures] = await Promise.all([restoreFont(project.samples), documentImages.hydrate(project.figures)]);
      generation++;
      projectId = project.id;
      versions = project.versions ?? [];
      refreshVersions();
      projectName.value = project.name;
      clearManuscriptReview();
      if (samples.length) {
        activateGlyphs(samples, false);
      } else {
        clearActiveHandwriting();
      }
      applySettings(project.settings, true);
      editor.value = project.text;
      documentImages.replace(figures);
      resetTextHistory();
      updateCharCount();
      render();
      projectStatus.textContent = 'Salvo neste navegador.';
      location.hash = '#step2';
      return true;
    } catch {
      byId('projectList').prepend(Object.assign(document.createElement('p'), {textContent: 'Este projeto não pôde ser aberto.'}));
      return false;
    } finally {
      loadingProject = false;
    }
  }

  const versionStatus = byId('versionStatus');
  function refreshVersions() {
    const list = byId('versionList');
    list.replaceChildren();
    if (!versions.length) {
      list.textContent = 'As versões que você guardar vão aparecer aqui.';
      return;
    }
    const format = new Intl.DateTimeFormat('pt-BR', {dateStyle: 'short', timeStyle: 'medium'});
    for (const version of versions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `Restaurar · ${format.format(version.updated)}`;
      button.onclick = async () => {
        if (loadingProject || !window.confirm('Restaurar esta versão? O estado atual será guardado no histórico.')) return;
        const backup = projectSnapshot();
        const history = [backup, ...versions.filter(item => item !== version), version].slice(0, 10);
        if (await openProject({id: projectId, ...version, versions: history})) {
          versionStatus.textContent = await saveProject() ? 'Versão restaurada.' : 'Versão aberta. O navegador não conseguiu salvá-la.';
        } else {
          versionStatus.textContent = 'Não foi possível restaurar esta versão.';
        }
      };
      list.append(button);
    }
  }

  byId('saveVersion').onclick = async () => {
    if (loadingProject) return;
    if (!editor.value.trim() && !projectName.value.trim() && !projectId) {
      versionStatus.textContent = 'Digite um texto ou dê um nome ao projeto para guardar a primeira versão.';
      return;
    }
    const current = generation;
    const previous = versions;
    const next = [projectSnapshot(), ...versions].slice(0, 10);
    versions = next;
    const saved = await saveProject();
    if (current !== generation || versions !== next) return;
    if (!saved) versions = previous;
    refreshVersions();
    versionStatus.textContent = saved ? 'Versão guardada.' : 'O navegador não conseguiu guardar a versão.';
  };

  let projectEntries = [];
  let projectThumbnails;
  let projectView = 'grid';
  const folderDialog = byId('projectFolderDialog');
  const folderName = byId('projectFolderName');
  const folderError = byId('projectFolderError');

  function readProjectFolders() {
    try {
      const saved = JSON.parse(localStorage.getItem(projectFolderCatalogKey) ?? '[]');
      return Array.isArray(saved) ? saved.filter(name => typeof name === 'string' && name.trim() && name.length <= 60) : [];
    } catch {
      return [];
    }
  }

  byId('newProjectFolder').onclick = () => {
    byId('projectFolderForm').reset();
    folderError.textContent = '';
    folderDialog.showModal();
    folderName.focus();
  };
  byId('closeProjectFolder').onclick = () => folderDialog.close();
  byId('projectFolderForm').onsubmit = event => {
    event.preventDefault();
    const name = folderName.value.trim().normalize('NFC');
    if (!name) {
      folderError.textContent = 'Informe um nome para a pasta.';
      return;
    }
    if ([...byId('projectFolderFilter').options].some(option => searchKey(option.value) === searchKey(name))) {
      folderError.textContent = 'Já existe uma pasta com esse nome.';
      return;
    }
    const folders = readProjectFolders();
    try {
      localStorage.setItem(projectFolderCatalogKey, JSON.stringify([...folders, name]));
    } catch {
      folderError.textContent = 'O navegador não conseguiu guardar a pasta.';
      return;
    }
    updateProjectFolders();
    byId('projectFolderFilter').value = name;
    byId('projectSearch').value = '';
    byId('projectFavoritesOnly').checked = false;
    byId('projectManagementStatus').textContent = 'Pasta criada.';
    folderDialog.close();
    renderProjects();
  };
  byId('projectView').addEventListener('click', event => {
    const button = event.target.closest('button[data-view]');
    if (!button) return;
    projectView = button.dataset.view;
    for (const option of byId('projectView').children) {
      option.setAttribute('aria-pressed', String(option === button));
    }
    renderProjects();
  });
  const trashToggle = byId('projectTrashToggle');
  const showingTrash = () => lastRoute === 'projetos' && trashToggle.getAttribute('aria-pressed') === 'true';

  trashToggle.onclick = () => {
    const next = !showingTrash();
    trashToggle.setAttribute('aria-pressed', String(next));
    renderProjects();
  };

  async function setProjectTrash(id, trashed) {
    if (managingProject) return;
    managingProject = true;
    for (const button of managementForm.querySelectorAll('button')) button.disabled = true;
    try {
      if (!await flushProject()) throw new Error();
      const source = await updateProjectRecord(id, (store, existing) => {
        if (!existing) return;
        const project = {...existing};
        if (trashed) project.trashedAt = Date.now();
        else delete project.trashedAt;
        store.put(project);
      });
      if (!source) throw new Error();
      if (management.open) management.close();
      byId('projectManagementStatus').textContent = trashed ? 'Projeto movido para a lixeira.' : 'Projeto restaurado.';
      await listProjects();
      trashToggle.focus();
    } catch {
      const target = management.open ? managementError : byId('projectManagementStatus');
      target.textContent = 'Não foi possível alterar a lixeira. Tente novamente.';
    } finally {
      managingProject = false;
      for (const button of managementForm.querySelectorAll('button')) button.disabled = false;
    }
  }

  byId('trashManagedProject').onclick = () => void setProjectTrash(managedProjectId, true);

  let managedProjectId;
  let managingProject = false;
  const management = byId('projectManagement');
  const managementForm = byId('projectManagementForm');
  const managedName = byId('managedProjectName');
  const managementError = byId('projectManagementError');

  function manageProject(project) {
    managedProjectId = project.id;
    managedName.value = project.name;
    byId('managedProjectFolder').value = project.folder ?? '';
    byId('managedProjectTags').value = (project.tags ?? []).join(', ');
    byId('managedProjectFavorite').checked = Boolean(project.favorite);
    managementError.textContent = '';
    management.showModal();
    managedName.select();
  }

  byId('closeProjectManagement').onclick = () => management.close();
  management.addEventListener('cancel', event => {
    if (managingProject) event.preventDefault();
  });
  managementForm.onsubmit = async event => {
    event.preventDefault();
    if (managingProject) return;
    const name = managedName.value.trim();
    if (!name) {
      managementError.textContent = 'Informe um nome para o projeto.';
      managedName.focus();
      return;
    }
    const duplicate = event.submitter?.value === 'duplicate';
    const sourceId = managedProjectId;
    const resultId = duplicate ? crypto.randomUUID() : sourceId;
    const suffix = ' — cópia';
    const resultName = duplicate ? name.slice(0, managedName.maxLength - suffix.length) + suffix : name;
    const folder = byId('managedProjectFolder').value.trim();
    const tags = [...new Set(byId('managedProjectTags').value.split(',').map(tag => tag.trim()).filter(Boolean))];
    const favorite = byId('managedProjectFavorite').checked;
    managingProject = true;
    for (const button of managementForm.querySelectorAll('button')) button.disabled = true;
    try {
      if (!await flushProject()) throw new Error('O projeto atual precisa ser salvo antes de continuar.');
      const source = await updateProjectRecord(sourceId, (store, existing) => {
        if (!existing) return;
        const updated = {...existing, id: resultId, name: resultName, folder, tags, favorite, updated: Date.now()};
        if (duplicate) store.add({...updated, versions: []});
        else store.put(updated);
      });
      if (!source) throw new Error('Este projeto não está mais disponível.');
      if (!duplicate && projectId === sourceId) projectName.value = resultName;
      management.close();
      byId('projectSearch').value = '';
      byId('projectManagementStatus').textContent = duplicate ? 'Cópia criada.' : 'Projeto atualizado.';
      await listProjects();
      const active = [...byId('projectList').querySelectorAll('[data-project-manage]')]
        .find(button => button.dataset.projectManage === resultId);
      active?.focus();
    } catch (error) {
      managementError.textContent = error.message || 'O navegador não conseguiu alterar o projeto.';
    } finally {
      managingProject = false;
      for (const button of managementForm.querySelectorAll('button')) button.disabled = false;
    }
  };

  const projectSearchKey = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
  const projectDate = new Intl.DateTimeFormat('pt-BR', {dateStyle: 'short'});
  const projectNames = new Intl.Collator('pt-BR', {numeric: true, sensitivity: 'base'});

  function renderProjects() {
    const list = byId('projectList');
    const dashboard = lastRoute === 'studio';
    const trash = showingTrash();
    byId('projectTitle').textContent = dashboard ? 'Projetos recentes' : trash ? 'Lixeira de projetos' : 'Meus projetos';
    byId('projectFilters').hidden = dashboard || trash;
    byId('newProjectFolder').hidden = dashboard || trash;
    const term = dashboard || trash ? '' : projectSearchKey(byId('projectSearch').value.trim());
    const folder = dashboard || trash ? '' : byId('projectFolderFilter').value;
    const favoritesOnly = !dashboard && !trash && byId('projectFavoritesOnly').checked;
    const matched = projectEntries.filter(({project, key}) =>
      Boolean(project.trashedAt) === trash && (!term || key.includes(term)) && (!folder || project.folder === folder) && (!favoritesOnly || project.favorite));
    if (!dashboard && !trash && byId('projectSort').value === 'name') {
      matched.sort((first, second) => projectNames.compare(first.project.name, second.project.name));
    }
    if (trash) matched.sort((first, second) => second.project.trashedAt - first.project.trashedAt);
    list.dataset.view = trash ? 'list' : dashboard ? 'grid' : projectView;
    byId('projectResults').textContent = dashboard ? '' : `${matched.length} projeto(s) encontrado(s).`;
    projectThumbnails?.disconnect();
    list.replaceChildren();
    if (!matched.length) {
      const empty = document.createElement('div');
      empty.className = 'project-empty';
      const message = document.createElement('p');
      if (trash) message.textContent = 'A lixeira de projetos está vazia.';
      else if (term || favoritesOnly) message.textContent = 'Nenhum projeto corresponde à busca.';
      else if (folder) message.textContent = 'Esta pasta está vazia. Para mover um projeto, escolha a pasta em Gerenciar.';
      else message.textContent = 'Crie um documento para começar sua biblioteca.';
      empty.append(message);
      if (!trash && !term && !folder && !favoritesOnly) {
        const create = document.createElement('a');
        create.href = '#novo';
        create.textContent = 'Criar meu primeiro documento';
        empty.append(create);
      }
      list.append(empty);
      return;
    }
    const recentId = projectEntries.find(({project}) => !project.trashedAt)?.project.id;
    const visible = dashboard ? matched.slice(0, 3) : matched;
    const thumbnails = new Map();
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        const project = thumbnails.get(entry.target);
        thumbnails.delete(entry.target);
        void paintProjectThumbnail(entry.target, project);
      }
    }, {rootMargin: '120px'});
    projectThumbnails = observer;
    for (const {project} of visible) {
      if (trash) {
        const row = document.createElement('article');
        row.className = 'project-trash-row';
        const title = document.createElement('strong');
        title.textContent = project.name;
        const restore = document.createElement('button');
        restore.type = 'button';
        restore.textContent = 'Restaurar';
        restore.setAttribute('aria-label', 'Restaurar ' + project.name);
        restore.onclick = () => void setProjectTrash(project.id, false);
        row.append(title, restore);
        list.append(row);
        continue;
      }
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'project-card';
      const title = document.createElement('strong');
      title.textContent = (project.id === recentId ? 'Continuar · ' : '') + project.name;
      const metadata = document.createElement('span');
      metadata.className = 'project-card-meta';
      const model = pageModels[project.settings?.pageModel] ?? pageModels.a4;
      metadata.textContent = model.label + ' · ' + projectDate.format(project.updated);
      if (list.dataset.view === 'grid') {
        const thumbnail = document.createElement('span');
        thumbnail.className = 'project-thumbnail';
        thumbnail.setAttribute('aria-hidden', 'true');
        thumbnails.set(thumbnail, project);
        projectThumbnails.observe(thumbnail);
        action.append(thumbnail);
      }
      action.append(title, metadata);
      const organization = [project.favorite && '★ Favorito', project.folder, ...(project.tags ?? [])].filter(Boolean);
      if (organization.length) {
        const details = document.createElement('span');
        details.className = 'project-card-meta';
        details.textContent = organization.join(' · ');
        action.append(details);
      }
      action.onclick = () => openProject(project);
      if (dashboard) {
        list.append(action);
      } else {
        const card = document.createElement('article');
        card.className = 'managed-project';
        const manage = document.createElement('button');
        manage.type = 'button';
        manage.className = 'project-manage';
        manage.textContent = '⋯';
        manage.title = 'Gerenciar projeto';
        manage.setAttribute('aria-label', 'Gerenciar ' + project.name);
        manage.dataset.projectManage = project.id;
        manage.onclick = () => manageProject(project);
        card.append(action, manage);
        list.append(card);
      }
    }
  }

  async function paintProjectThumbnail(target, project) {
    const text = project.text.split('↡', 1)[0].slice(0, 280);
    const characters = new Set(text.normalize('NFD'));
    try {
      const samples = await restoreFont((project.samples ?? []).filter(sample =>
        characters.has(sample.character) || text.includes(sample.character)));
      if (!target.isConnected) return;
      render({target, text, samples: new Map(samples), paperSettings: project.settings ?? {},
        paperThumbnail: true, maxPages: 1});
    } catch {
      target.hidden = true;
    }
  }

  for (const id of ['projectSearch', 'projectSort', 'projectFolderFilter', 'projectFavoritesOnly']) {
    byId(id).addEventListener('input', renderProjects);
  }

  function updateProjectFolders() {
    const folderFilter = byId('projectFolderFilter');
    const selected = folderFilter.value;
    const assigned = projectEntries.map(({project}) => project.folder).filter(Boolean);
    const folders = [...new Set([...readProjectFolders(), ...assigned])].sort(projectNames.compare);
    folderFilter.replaceChildren(new Option('Todas as pastas', ''), ...folders.map(folder => new Option(folder, folder)));
    folderFilter.value = folders.includes(selected) ? selected : '';
    byId('projectFolderSuggestions').replaceChildren(...folders.map(folder => new Option(folder, folder)));
  }

  async function listProjects() {
    const current = ++projectListRequest;
    if (saveTimer) await saveProject();
    await pendingWrite;
    try {
      const entries = await projects('readonly', store => store.getAll());
      if (current !== projectListRequest) return;
      projectEntries = entries.sort((first, second) => second.updated - first.updated)
        .map(project => ({project, key: projectSearchKey([project.name, project.text, project.folder, ...(project.tags ?? [])].join('\n'))}));
      updateProjectFolders();
      renderProjects();
    } catch {
      if (current === projectListRequest) {
        projectEntries = [];
        byId('projectList').textContent = 'O navegador não conseguiu carregar seus projetos.';
      }
    }
  }

  function listFonts() {
    const list = byId('dashboardFonts');
    list.replaceChildren();
    for (const font of savedFonts()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = font.name;
      button.onclick = () => {
        selectHandwritingSource(true);
        savedFont.value = font.name;
        savedFont.onchange();
        location.hash = '#step1';
        loadFont.click();
      };
      list.append(button);
    }
    if (!list.children.length) list.textContent = 'Crie e salve uma caligrafia para encontrá-la aqui.';
  }

  async function startNewProject(text = '', settings) {
    if (!await flushProject()) return false;
    generation++;
    projectId = undefined;
    versions = [];
    refreshVersions();
    versionStatus.textContent = '';
    projectName.value = '';
    editor.value = text;
    if (settings) {
      clearActiveHandwriting();
      applySettings(settings, true);
    }
    documentImages.replace();
    resetTextHistory();
    updateCharCount();
    render();
    if (text.trim()) queueSave();
    else projectStatus.textContent = 'O salvamento começa ao nomear o documento ou escrever.';
    location.hash = '#step2';
    return true;
  }

  const routeTitles = {
    projetos: 'Projetos do Traço Studio', fontes: 'Caligrafias do Traço Studio',
    biblioteca: 'Biblioteca do Traço Studio', historico: 'Histórico do Traço Studio',
    configuracoes: 'Configurações do Traço Studio', ajuda: 'Ajuda do Traço Studio',
    novo: 'Novo projeto no Traço Studio', digitalizar: 'Digitalização no Traço Studio',
    step1: 'Caligrafia no Traço Studio', step2: 'Editor do Traço Studio',
    personalizar: 'Personalização do documento', documento: 'Documento manuscrito',
  };
  let focusRoute;
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || link.id === 'skipContent' || event.defaultPrevented || event.metaKey || event.ctrlKey
      || event.shiftKey || event.altKey) return;
    focusRoute = link.hash === location.hash ? undefined : link.hash;
  }, true);

  function focusDestination(target) {
    if (focusRoute !== location.hash) return;
    focusRoute = undefined;
    const destination = target.querySelector('h1, h2, h3') ?? target;
    if (!destination.hasAttribute('tabindex')) destination.tabIndex = -1;
    destination.focus({preventScroll: true});
  }

  const wideEditor = matchMedia('(min-width: 1280px)');
  const propertyPanel = byId('editorProperties');
  const editorSettings = byId('editorSettings');
  const workspace = byId('workspace');
  const editorFontChoice = byId('editorFontChoice');
  const editorFontStatus = byId('editorFontStatus');

  function refreshEditorFonts() {
    const previous = editorFontChoice.value;
    editorFontChoice.replaceChildren(new Option('Fonte de exemplo · Caveat', 'example'));
    for (const {name} of savedFonts()) editorFontChoice.add(new Option(name, `saved:${name}`));
    if ([...editorFontChoice.options].some(option => option.value === previous)) editorFontChoice.value = previous;
  }

  byId('applyEditorFont').onclick = async event => {
    const button = event.currentTarget;
    if (editorFontChoice.value === 'example') {
      if (glyphs.size && !window.confirm('Trocar a caligrafia deste documento pela fonte de exemplo?')) return;
      clearActiveHandwriting();
      render();
      document.dispatchEvent(new Event('traco:glyphs'));
      editorFontStatus.textContent = 'Fonte de exemplo aplicada.';
      return;
    }
    const name = editorFontChoice.value.slice('saved:'.length);
    showSavedFonts(name);
    if (savedFont.value !== name) {
      refreshEditorFonts();
      editorFontStatus.textContent = 'Essa caligrafia não está mais salva.';
      return;
    }
    button.disabled = true;
    try {
      await loadFont.onclick();
      editorFontStatus.textContent = fontStatus.textContent;
    } finally {
      button.disabled = false;
    }
  };

  const exportOptions = byId('openExportOptions');
  const fullEditorSlots = {
    export: byId('editorExportSlot'),
    preview: byId('previewExportSlot'),
  };
  for (const [id, token] of [['editorTextWidth', '--editor-text-width'], ['editorPropertiesWidth', '--editor-properties-width']]) {
    byId(id).addEventListener('input', event => {
      const percent = Number(event.target.value);
      workspace.style.setProperty(token, `${percent / 100}fr`);
    });
  }

  function syncEditorLayout() {
    const editing = ['step2', 'personalizar', 'documento'].includes(lastRoute);
    const sidePanel = editing && wideEditor.matches;
    const destination = sidePanel ? propertyPanel : byId('inlineEditorProperties');
    if (editorSettings.parentElement !== destination) destination.append(editorSettings);
    propertyPanel.hidden = !sidePanel;
    workspace.classList.toggle('editor-workbench', sidePanel);
    byId('studioLayout').classList.toggle('wide-editing', sidePanel);
    const exportSlot = sidePanel ? fullEditorSlots.export : fullEditorSlots.preview;
    if (exportOptions.parentElement !== exportSlot) {
      exportSlot.append(exportOptions);
      exportOptions.textContent = sidePanel ? 'Exportar' : 'Mais opções de exportação';
      exportOptions.classList.toggle('primary', sidePanel);
    }
    fullEditorSlots.export.hidden = !sidePanel;
    byId('editorInsertImage').hidden = !sidePanel;
  }

  wideEditor.addEventListener('change', syncEditorLayout);
  byId('editorInsertImage').onclick = () => {
    byId('documentImagesPanel').open = true;
    byId('insertDocumentImage').click();
  };

  function routeStudio() {
    const route = location.hash.slice(1);
    const active = Object.hasOwn(locationPanels, route) ? locationPanels[route] : undefined;
    const landing = !active;
    const routeTitle = byId('studioRouteTitle');
    routeTitle.textContent = Object.hasOwn(routeTitles, route) ? routeTitles[route] : '';
    routeTitle.hidden = !routeTitle.textContent;
    byId('landing').hidden = !landing;
    byId('studioLayout').hidden = landing;
    byId('skipContent').href = landing ? '#landingMain' : '#estudio';
    for (const id of panels) byId(id).hidden = !active?.includes(id);
    for (const link of document.querySelectorAll('#studioNav a, #studioBottomNav a')) {
      if (link.hash === location.hash) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }

    if (lastRoute !== route) {
      setMenu(document.querySelector('[data-menu="marketingNav"]'), false);
      if (compact.matches) setMenu(studioMenu, false);
    }
    if (!['step2', 'personalizar', 'documento'].includes(route)) byId('studioLayout').classList.remove('editor-full-menu');
    lastRoute = route;
    syncEditorLayout();
    if (['step2', 'personalizar', 'documento'].includes(route)) refreshEditorFonts();
    if (landing) {
      const target = route && route !== 'inicio' ? byId(route) : byId('landingMain');
      if (route && route !== 'inicio') target?.scrollIntoView();
      else window.scrollTo(0, 0);
      if (target) focusDestination(target);
      return;
    }
    if (!byId('projectPanel').hidden) {
      byId('projectTitle').textContent = route === 'studio' ? 'Projetos recentes' : 'Meus projetos';
      trashToggle.hidden = route === 'studio';
      byId('allProjects').hidden = route !== 'studio';
      byId('projectFilters').hidden = route === 'studio';
      void listProjects();
    }
    if (!byId('fontOverview').hidden) listFonts();

    const galleryOnly = ['historico', 'configuracoes'].includes(route);
    byId('studioGallery').querySelector('.lobby-heading').hidden = galleryOnly;
    byId('studioGallery').querySelector('.lobby-gallery > h2').hidden = galleryOnly;
    byId('lobbyOptions').hidden = galleryOnly;
    byId('paperLibraryActions').hidden = galleryOnly;
    byId('paperLibraryStatus').hidden = galleryOnly;
    byId('lobbyEmpty').classList.toggle('hide-gallery-status', galleryOnly);
    byId('settingsPanel').hidden = route !== 'configuracoes';
    byId('historyPanel').hidden = route !== 'historico';
    if (route === 'configuracoes') byId('settingsPanel').open = true;
    if (route === 'historico') {
      byId('historyPanel').open = true;
      void showHistory();
    } else {
      byId('historyPanel').open = false;
    }
    byId('workspace').dataset.editorMode = route;
    for (const link of byId('mobileEditorNav').querySelectorAll('a')) {
      if (link.hash === location.hash) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    byId('scanPanel').hidden = route !== 'digitalizar';
    if (route === 'digitalizar') {
      byId('replacementHint').hidden = false;
      byId('replacementPanel').hidden = false;
      byId('replacementPanel').open = true;
    }
    const replacementParent = route === 'digitalizar' ? byId('scanPanel') : byId('editorFields');
    if (byId('replacementPanel').parentElement !== replacementParent) replacementParent.prepend(byId('replacementPanel'));
    if (route !== 'digitalizar') byId('replacementPanel').open = false;
    if (['step2', 'personalizar', 'documento'].includes(route) && !byId('pages').children.length) render();
    if (route === 'novo') {
      void startNewProject();
      return;
    }
    const mobileEditor = matchMedia('(max-width: 700px)').matches;
    const destination = ['digitalizar', 'step1', 'step2', 'personalizar', 'documento'].includes(route)
      ? byId(route === 'digitalizar' ? 'scanPanel'
        : mobileEditor && route !== 'step1' ? 'mobileEditorNav'
        : route === 'personalizar' ? propertyPanel.hidden ? 'step2' : 'editorProperties' : route)
      : byId('estudio');
    const target = destination.hidden ? byId('step1') : destination;
    target.scrollIntoView();
    const routeSection = ['historico','configuracoes'].includes(route)
      ? byId(route === 'historico' ? 'historyPanel' : 'settingsPanel').querySelector('summary')
      : byId(active[0]);
    focusDestination(target.id === 'estudio' ? routeSection : target);
  }

  function nearestPageBreak() {
    const caret = editor.selectionStart;
    const previous = caret ? editor.value.lastIndexOf('↡', caret - 1) : -1;
    const next = editor.value.indexOf('↡', caret);
    if (previous < 0) return next;
    if (next < 0) return previous;
    return caret - previous <= next - caret ? previous : next;
  }

  function updatePageBreakButton() {
    byId('removePageBreak').disabled = !editor.value.includes('↡');
  }

  byId('insertPageBreak').onclick = () => {
    if (editor.value.length - (editor.selectionEnd - editor.selectionStart) >= editor.maxLength) return;
    editor.setRangeText('↡', editor.selectionStart, editor.selectionEnd, 'end');
    editor.dispatchEvent(new Event('input', {bubbles: true}));
    editor.focus();
  };
  byId('removePageBreak').onclick = () => {
    const index = nearestPageBreak();
    if (index < 0) return;
    editor.setRangeText('', index, index + 1, 'end');
    editor.dispatchEvent(new Event('input', {bubbles: true}));
    editor.focus();
  };
  editor.addEventListener('input', updatePageBreakButton);
  document.addEventListener('traco:draft', updatePageBreakButton);

  const undo = byId('undoText');
  const redo = byId('redoText');
  const importFile = byId('importTextFile');
  const importStatus = byId('importTextStatus');
  let textHistory = [editor.value];
  let textPosition = 0;
  let editRevision = 0;
  let importRequest = 0;

  function updateHistoryButtons() {
    undo.disabled = textPosition === 0;
    redo.disabled = textPosition === textHistory.length - 1;
  }

  function resetTextHistory() {
    textHistory = [editor.value];
    textPosition = 0;
    editRevision++;
    importStatus.textContent = '';
    updateHistoryButtons();
    updatePageBreakButton();
  }

  function recordText() {
    if (editor.value === textHistory[textPosition]) return;
    textHistory.splice(textPosition + 1);
    textHistory.push(editor.value);
    if (textHistory.length > 60) textHistory.shift();
    textPosition = textHistory.length - 1;
    editRevision++;
    updateHistoryButtons();
  }

  function restoreText(offset) {
    const target = textPosition + offset;
    if (target < 0 || target >= textHistory.length) return;
    textPosition = target;
    editor.value = textHistory[target];
    editRevision++;
    updateHistoryButtons();
    editor.dispatchEvent(new Event('input', {bubbles: true}));
  }

  undo.onclick = () => restoreText(-1);
  redo.onclick = () => restoreText(1);
  editor.addEventListener('input', recordText);
  editor.addEventListener('keydown', event => {
    if ((!event.ctrlKey && !event.metaKey) || event.altKey || event.isComposing) return;
    const key = event.key.toLowerCase();
    if (key !== 'z' && key !== 'y') return;
    event.preventDefault();
    restoreText(key === 'y' || event.shiftKey ? 1 : -1);
  });
  document.addEventListener('traco:draft', recordText);

  byId('importText').onclick = () => importFile.click();
  importFile.onchange = async () => {
    const file = importFile.files[0];
    importFile.value = '';
    if (!file) return;
    const current = ++importRequest;
    const revision = editRevision;
    try {
      if (file.size > editor.maxLength * 4 + 3) {
        importStatus.textContent = 'O arquivo excede o limite de 30.000 caracteres.';
        return;
      }
      const text = (await file.text()).replace(/\r\n?/g, '\n');
      if (current !== importRequest || revision !== editRevision) return;
      if (!text.trim() || text.includes('\0') || text.length > editor.maxLength) {
        importStatus.textContent = 'Escolha um TXT com conteúdo e até 30.000 caracteres.';
        return;
      }
      if (editor.value && editor.value !== text && !window.confirm('Substituir o texto atual pelo conteúdo do arquivo?')) return;
      editor.value = text;
      editor.dispatchEvent(new Event('input', {bubbles: true}));
      importStatus.textContent = 'Texto importado.';
      location.hash = '#step2';
    } catch {
      if (current === importRequest && revision === editRevision) importStatus.textContent = 'Não foi possível abrir o TXT.';
    }
  };

  byId('skipContent').addEventListener('click', event => {
    event.preventDefault();
    byId(event.currentTarget.hash.slice(1)).focus();
  });
  document.addEventListener('traco:draft', queueSave);
  document.addEventListener('traco:paper-model', () => {
    if (projectId || projectName.value.trim() || editor.value.trim()) queueSave();
  });
  document.addEventListener('traco:history-open', () => {
    generation++;
    projectId = undefined;
    versions = [];
    refreshVersions();
    versionStatus.textContent = '';
    projectName.value = '';
    editRevision++;
    queueMicrotask(resetTextHistory);
  });
  const preview = byId('documento');
  const zoom = byId('previewZoom');
  const fullscreen = byId('fullscreenPreview');
  function expandedPreview() {
    return document.fullscreenElement === preview || preview.classList.contains('focused-preview');
  }

  function updateFullscreen() {
    fullscreen.setAttribute('aria-pressed', String(expandedPreview()));
    fullscreen.textContent = expandedPreview() ? 'Sair da tela cheia' : 'Tela cheia';
  }

  async function exitFullscreen() {
    preview.classList.remove('focused-preview');
    document.body.classList.remove('focused-preview-open');
    if (document.fullscreenElement === preview) await document.exitFullscreen().catch(() => {});
    updateFullscreen();
  }

  zoom.onchange = () => byId('previewPaperBed').style.setProperty('--preview-zoom', `${Number(zoom.value) * 100}%`);
  fullscreen.onclick = async () => {
    if (expandedPreview()) {
      await exitFullscreen();
      return;
    }
    try {
      await preview.requestFullscreen();
    } catch {
      preview.classList.add('focused-preview');
      document.body.classList.add('focused-preview-open');
    }
    updateFullscreen();
  };
  document.addEventListener('fullscreenchange', updateFullscreen);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && preview.classList.contains('focused-preview')) {
      void exitFullscreen();
      fullscreen.focus();
    }
  });
  window.addEventListener('hashchange', () => { if (expandedPreview()) void exitFullscreen(); });
  window.addEventListener('hashchange', routeStudio);
  refreshVersions();
  routeStudio();
  return {openProject, projectSnapshot, flushProject, startNewProject};
})();
