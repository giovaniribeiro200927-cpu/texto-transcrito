(() => {
  const status = byId('notebookStatus');
  const search = byId('notebookSearch');
  const filter = byId('notebookCategoryFilter');
  const favorites = byId('notebookFavorites');
  const dialog = byId('notebookDialog');
  const formStatus = byId('notebookFormStatus');
  const covers = new Set(['navy', 'indigo', 'forest', 'clay']);
  const storeNames = ['notebooks', 'projects'];
  let notebooks = [];
  let documents = new Map();
  let selectedId;
  let editingId;
  let loading = false;
  let revision = 0;

  const newId = () => crypto.randomUUID();
  const selectedNotebook = () => notebooks.find(book => book.id === selectedId);

  function makeButton(label, action, ariaLabel) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (ariaLabel) button.setAttribute('aria-label', ariaLabel);
    button.onclick = action;
    return button;
  }

  function contains(text, term) {
    return searchKey(text ?? '').includes(term);
  }

  function pageMatches(page, term) {
    const project = documents.get(page.projectId);
    return contains(project?.name, term) || contains(project?.text, term);
  }

  function renderLibrary() {
    const notebook = selectedNotebook();
    byId('notebookList').hidden = Boolean(notebook);
    byId('openNotebook').hidden = !notebook;
    byId('newNotebook').hidden = Boolean(notebook);
    filter.parentElement.hidden = Boolean(notebook);
    if (notebook) {
      renderNotebook(notebook);
      return;
    }
    const previousFilter = filter.value;
    const categories = [...new Set(notebooks.map(book => book.category).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    filter.replaceChildren(new Option('Todas', ''), ...categories.map(category => new Option(category, category)));
    filter.value = categories.includes(previousFilter) ? previousFilter : '';
    const term = searchKey(search.value.trim());
    const list = byId('notebookList');
    list.replaceChildren();
    for (const book of notebooks) {
      if (filter.value && book.category !== filter.value) continue;
      if (!contains(book.name, term) && !contains(book.category, term) && !book.divisions.some(division =>
        contains(division.name, term) || division.pages.some(page => pageMatches(page, term)))) continue;
      const card = document.createElement('article');
      card.className = 'notebook-card';
      const cover = makeButton(book.name, () => {
        selectedId = book.id;
        favorites.checked = false;
        status.textContent = '';
        renderLibrary();
        byId('openNotebookTitle').focus();
      }, `Abrir caderno ${book.name}`);
      cover.className = 'notebook-cover';
      cover.dataset.cover = book.cover;
      const meta = document.createElement('p');
      meta.className = 'note';
      const count = book.divisions.reduce((sum, division) => sum + division.pages.length, 0);
      meta.textContent = `${book.category || 'Sem categoria'} · ${count} ${count === 1 ? 'página' : 'páginas'}`;
      card.append(cover, meta);
      list.append(card);
    }
    if (!list.children.length) list.textContent = notebooks.length
      ? 'Nenhum caderno corresponde à busca.' : 'Crie seu primeiro caderno para organizar seus documentos.';
  }

  function renderNotebook(book) {
    const title = byId('openNotebookTitle');
    title.textContent = book.name;
    title.tabIndex = -1;
    title.dataset.cover = book.cover;
    byId('openNotebookCategory').textContent = book.category || 'Sem categoria';
    byId('printNotebook').disabled = !book.divisions.some(division => division.pages.length);
    const container = byId('notebookDivisions');
    const term = searchKey(search.value.trim());
    const bookMatches = contains(book.name, term) || contains(book.category, term);
    let shown = 0;
    container.replaceChildren();
    for (const division of book.divisions) {
      const divisionMatches = bookMatches || contains(division.name, term);
      const pages = division.pages.filter(page => (!favorites.checked || page.favorite) && (divisionMatches || pageMatches(page, term)));
      if ((term || favorites.checked) && !pages.length) continue;
      shown++;
      const section = document.createElement('section');
      section.className = 'notebook-division';
      const heading = document.createElement('h3');
      heading.textContent = division.name;
      section.append(heading);
      const tools = document.createElement('div');
      tools.className = 'actions';
      tools.append(makeButton('Nova página', () => run(() => createPage(book.id, division.id)), `Nova página em ${division.name}`));
      tools.append(makeButton('Renomear divisória', () => {
        const name = window.prompt('Nome da divisória', division.name)?.trim().slice(0, 50);
        if (name) run(() => changeNotebook(book.id, item => {
          item.divisions.find(entry => entry.id === division.id).name = name;
        }, 'Divisória renomeada.'));
      }, `Renomear divisória ${division.name}`));
      section.append(tools);
      const projects = [...documents.values()].filter(project => !project.trashedAt && !book.divisions.some(entry =>
        entry.pages.some(page => page.projectId === project.id)));
      if (projects.length) {
        const add = document.createElement('form');
        add.className = 'actions notebook-add-project';
        const label = document.createElement('label');
        label.textContent = 'Adicionar documento existente';
        const picker = document.createElement('select');
        picker.append(new Option('Selecione um projeto', ''), ...projects.map(project => new Option(project.name, project.id)));
        label.append(picker);
        const submit = makeButton('Adicionar', null, `Adicionar documento em ${division.name}`);
        submit.type = 'submit';
        submit.disabled = true;
        picker.onchange = () => { submit.disabled = !picker.value; };
        add.onsubmit = event => {
          event.preventDefault();
          if (!picker.value) return;
          run(() => changeNotebook(book.id, item => {
            if (item.divisions.some(entry => entry.pages.some(page => page.projectId === picker.value))) return;
            item.divisions.find(entry => entry.id === division.id).pages.push({projectId: picker.value, favorite: false});
          }, 'Documento adicionado.'));
        };
        add.append(label, submit);
        section.append(add);
      }
      const list = document.createElement('ol');
      list.className = 'notebook-page-list';
      for (const page of pages) list.append(renderPage(book, division, page));
      if (pages.length) section.append(list);
      else {
        const empty = document.createElement('p');
        empty.className = 'note';
        empty.textContent = 'Esta divisória ainda está vazia.';
        section.append(empty);
      }
      container.append(section);
    }
    if (!shown) container.textContent = favorites.checked
      ? 'Nenhuma página favorita corresponde à busca.' : 'Nenhuma página corresponde à busca.';
  }

  function renderPage(book, division, page) {
    const row = document.createElement('li');
    row.className = 'notebook-page';
    const documentName = documents.get(page.projectId)?.name ?? 'Documento indisponível';
    const open = makeButton(documentName, () => run(async () => {
      if (!await studioProjects.flushProject()) throw new Error('save');
      const project = await studioTransaction(['projects'], 'readonly', ({projects}) => projects.get(page.projectId));
      if (!project || project.trashedAt || !await studioProjects.openProject(project)) throw new Error('open');
    }), `Abrir página ${documentName}`);
    open.disabled = Boolean(documents.get(page.projectId)?.trashedAt);
    if (open.disabled) open.textContent += ' · Na lixeira';
    const actions = document.createElement('div');
    actions.className = 'notebook-page-actions';
    const mark = makeButton(page.favorite ? '★' : '☆', () => run(() => changeNotebook(book.id, item => {
      findPage(item, division.id, page.projectId).favorite = !page.favorite;
    }, page.favorite ? 'Página removida dos favoritos.' : 'Página favoritada.')), `Favorita: ${documentName}`);
    mark.setAttribute('aria-pressed', String(page.favorite));
    actions.append(mark);
    const index = division.pages.indexOf(page);
    for (const [offset, label] of [[-1, 'Subir'], [1, 'Descer']]) {
      const move = makeButton(label, () => run(() => changeNotebook(book.id, item => {
        const pages = item.divisions.find(entry => entry.id === division.id).pages;
        const current = pages.findIndex(entry => entry.projectId === page.projectId);
        const next = current + offset;
        if (current < 0 || next < 0 || next >= pages.length) return;
        [pages[current], pages[next]] = [pages[next], pages[current]];
      }, 'Ordem atualizada.')), `${label} página ${documentName}`);
      move.disabled = index + offset < 0 || index + offset >= division.pages.length;
      actions.append(move);
    }
    if (book.divisions.length > 1) {
      const moveTo = document.createElement('select');
      moveTo.setAttribute('aria-label', `Mover ${documentName} para outra divisória`);
      moveTo.append(new Option('Mover para…', ''), ...book.divisions.filter(entry => entry.id !== division.id)
        .map(entry => new Option(entry.name, entry.id)));
      moveTo.onchange = () => {
        const target = moveTo.value;
        if (target) run(() => changeNotebook(book.id, item => {
          const origin = item.divisions.find(entry => entry.id === division.id);
          const destination = item.divisions.find(entry => entry.id === target);
          const current = origin.pages.findIndex(entry => entry.projectId === page.projectId);
          if (current >= 0 && destination) destination.pages.push(origin.pages.splice(current, 1)[0]);
        }, 'Página movida.'));
      };
      actions.append(moveTo);
    }
    actions.append(makeButton('Remover do caderno', () => {
      if (window.confirm('Remover a página do caderno? O documento continuará em Meus projetos.')) {
        run(() => changeNotebook(book.id, item => {
          const section = item.divisions.find(entry => entry.id === division.id);
          section.pages = section.pages.filter(entry => entry.projectId !== page.projectId);
        }, 'Página removida do caderno.'));
      }
    }, `Remover página ${documentName} do caderno`));
    row.append(open, actions);
    return row;
  }

  function findPage(book, divisionId, projectId) {
    return book.divisions.find(division => division.id === divisionId).pages.find(page => page.projectId === projectId);
  }

  async function loadNotebooks() {
    const current = ++revision;
    if (!await studioProjects.flushProject()) throw new Error('save');
    const [books, projects] = await studioTransaction(storeNames, 'readonly',
      stores => [stores.notebooks.getAll(), stores.projects.getAll()]);
    if (current !== revision) return;
    notebooks = books.sort((a, b) => b.updated - a.updated);
    documents = new Map(projects.map(project => [project.id, project]));
    const panel = byId('notebookDivisions');
    const focusedLabel = panel.contains(document.activeElement) && document.activeElement.getAttribute('aria-label');
    renderLibrary();
    if (focusedLabel) {
      const equivalent = [...panel.querySelectorAll('button, select')]
        .find(control => control.getAttribute('aria-label') === focusedLabel && !control.disabled);
      (equivalent ?? byId('openNotebookTitle')).focus({preventScroll: true});
    }
  }

  async function run(action, errorTarget = status) {
    if (loading) return;
    loading = true;
    errorTarget.textContent = '';
    try {
      await action();
    } catch {
      errorTarget.textContent = 'Não foi possível concluir a ação. Confira o armazenamento deste navegador.';
    } finally {
      loading = false;
    }
  }

  async function changeNotebook(id, change, message, newProject) {
    await studioTransaction(storeNames, 'readwrite', ({notebooks, projects}) => {
      const read = notebooks.get(id);
      read.onsuccess = () => {
        const book = read.result;
        if (!book) return notebooks.transaction.abort();
        try {
          change(book);
          book.updated = Date.now();
          notebooks.put(book);
          if (newProject) projects.add(newProject);
        } catch {
          notebooks.transaction.abort();
        }
      };
      return read;
    });
    await loadNotebooks();
    status.textContent = message;
  }

  async function createPage(bookId, divisionId) {
    if (!await studioProjects.flushProject()) throw new Error('save');
    const initial = studioProjects.projectSnapshot();
    const project = {
      ...initial, id: newId(), name: 'Nova página', text: '', versions: [], figures: [],
      settings: {...initial.settings, pageModel: 'college', paper: 'lined', pageOrientation: 'portrait', pageMargin: 'model'},
    };
    await changeNotebook(bookId, book => {
      book.divisions.find(division => division.id === divisionId).pages.push({projectId: project.id, favorite: false});
    }, 'Página criada.', project);
    if (!await studioProjects.openProject(project)) throw new Error('open');
  }

  function openForm(book) {
    editingId = book?.id;
    formStatus.textContent = '';
    byId('notebookDialogTitle').textContent = book ? 'Editar caderno' : 'Criar caderno';
    byId('notebookName').value = book?.name ?? '';
    byId('notebookCategory').value = book?.category ?? '';
    byId('notebookCover').value = book?.cover ?? 'navy';
    dialog.showModal();
    byId('notebookName').focus();
  }

  byId('notebookForm').onsubmit = event => {
    event.preventDefault();
    const name = byId('notebookName').value.trim();
    const category = byId('notebookCategory').value.trim();
    const cover = byId('notebookCover').value;
    if (!name || !covers.has(cover)) {
      formStatus.textContent = 'Digite um título para o caderno.';
      return;
    }
    run(async () => {
      const metadata = {name, category, cover};
      if (editingId) {
        await changeNotebook(editingId, book => Object.assign(book, metadata), 'Caderno atualizado.');
      } else {
        const book = {...metadata, id: newId(), updated: Date.now(), divisions: [{id: newId(), name: 'Geral', pages: []}]};
        await studioTransaction(['notebooks'], 'readwrite', stores => stores.notebooks.add(book));
        selectedId = book.id;
        search.value = '';
        favorites.checked = false;
        await loadNotebooks();
        status.textContent = 'Caderno criado.';
      }
      dialog.close();
      byId('openNotebookTitle').focus();
    }, formStatus);
  };

  byId('newNotebook').onclick = () => openForm();
  byId('editNotebook').onclick = () => openForm(selectedNotebook());
  byId('closeNotebookDialog').onclick = () => dialog.close();
  byId('closeNotebook').onclick = () => {
    selectedId = undefined;
    search.value = '';
    status.textContent = '';
    renderLibrary();
    byId('newNotebook').focus();
  };

  byId('addDivision').onsubmit = event => {
    event.preventDefault();
    const input = byId('divisionName');
    const name = input.value.trim();
    if (!name) return;
    run(async () => {
      await changeNotebook(selectedId, book => book.divisions.push({id: newId(), name, pages: []}), 'Divisória adicionada.');
      input.value = '';
    });
  };

  byId('duplicateNotebook').onclick = () => run(async () => {
    if (!await studioProjects.flushProject()) throw new Error('save');
    const originalId = selectedId;
    const copyId = newId();
    await studioTransaction(storeNames, 'readwrite', ({notebooks, projects}) => {
      const bookRequest = notebooks.get(originalId);
      const projectRequest = projects.getAll();
      projectRequest.onsuccess = () => {
        try {
          const original = bookRequest.result;
          if (!original) return projects.transaction.abort();
          const indexed = new Map(projectRequest.result.map(project => [project.id, project]));
          const divisions = original.divisions.map(division => ({
            ...division, id: newId(),
            pages: division.pages.map(page => {
              const project = indexed.get(page.projectId);
              if (!project) throw new Error('missing project');
              const id = newId();
              const {trashedAt, ...content} = project;
              projects.add({...content, id, updated: Date.now()});
              return {...page, projectId: id};
            }),
          }));
          notebooks.add({...original, id: copyId, name: `${original.name.slice(0, 52)} (cópia)`, updated: Date.now(), divisions});
        } catch {
          projects.transaction.abort();
        }
      };
      return projectRequest;
    });
    selectedId = copyId;
    search.value = '';
    favorites.checked = false;
    await loadNotebooks();
    status.textContent = 'Caderno duplicado com cópias independentes das páginas.';
  });

  byId('deleteNotebook').onclick = () => {
    const book = selectedNotebook();
    if (!book || !window.confirm(`Excluir “${book.name}”? Os documentos continuarão em Meus projetos.`)) return;
    run(async () => {
      await studioTransaction(['notebooks'], 'readwrite', stores => stores.notebooks.delete(book.id));
      selectedId = undefined;
      await loadNotebooks();
      status.textContent = 'Caderno excluído. Os documentos foram mantidos.';
      byId('newNotebook').focus();
    });
  };

  byId('printNotebook').onclick = () => run(async () => {
    await loadNotebooks();
    const book = selectedNotebook();
    const target = byId('notebookPrint');
    const dynamicStyle = document.createElement('style');
    const pageRules = new Map();
    target.replaceChildren();
    let pageCount = 0;
    for (const division of book.divisions) {
      for (const page of division.pages) {
        const project = documents.get(page.projectId);
        if (!project) throw new Error('missing project');
        const stage = document.createElement('div');
        const [samples, figures] = await Promise.all([restoreFont(project.samples), documentImages.hydrate(project.figures)]);
        const complete = render({target: stage, samples: new Map(samples), figures, text: project.text,
          paperSettings: project.settings, maxPages: 60 - pageCount});
        if (!complete) {
          target.replaceChildren();
          status.textContent = 'O caderno excede 60 folhas. Exporte as páginas separadamente.';
          return;
        }
        const width = parseFloat(stage.style.getPropertyValue('--print-width'));
        const height = parseFloat(stage.style.getPropertyValue('--print-height'));
        const pageName = `notebook_${width}_${height}`;
        pageRules.set(pageName, `@page ${pageName} { size: ${width}mm ${height}mm; margin: 0; }`);
        for (const canvas of [...stage.children]) {
          canvas.style.setProperty('page', pageName);
          canvas.style.setProperty('--print-width', `${width}mm`);
          canvas.style.setProperty('--print-height', `${height}mm`);
          target.append(canvas);
          pageCount++;
        }
      }
    }
    dynamicStyle.textContent = [...pageRules.values()].join('\n');
    document.head.append(dynamicStyle);
    target.hidden = false;
    document.body.classList.add('printing-notebook');
    const cleanup = () => {
      document.body.classList.remove('printing-notebook');
      target.hidden = true;
      target.replaceChildren();
      dynamicStyle.remove();
    };
    window.addEventListener('afterprint', cleanup, {once: true});
    try {
      window.print();
    } catch (error) {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
      throw error;
    }
  });

  function onRoute() {
    if (location.hash === '#cadernos') void run(loadNotebooks);
  }

  for (const field of [search, filter, favorites]) field.addEventListener('input', renderLibrary);
  window.addEventListener('hashchange', onRoute);
  onRoute();
})();
