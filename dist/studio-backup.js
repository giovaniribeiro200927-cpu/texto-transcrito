(() => {
  const maxBytes = 32 * 1024 * 1024;
  const stores = ['projects', 'notebooks'];
  const paperKey = 'traco.paper-library.v1';
  const themeKey = 'traco.theme.v1';
  const status = byId('studioBackupStatus');
  const picker = byId('studioBackupFile');
  const review = byId('backupReview');
  const download = byId('downloadStudioBackup');
  const choose = byId('chooseStudioBackup');
  const restore = byId('confirmStudioBackup');
  const cancel = byId('cancelStudioBackup');
  const reload = byId('reloadStudioBackup');
  let pending;

  const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const read = (key, fallback) => JSON.parse(localStorage.getItem(key) ?? JSON.stringify(fallback));
  const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const short = (value, limit, allowEmpty = false) => typeof value === 'string' && value.length <= limit && (allowEmpty || value.trim());
  const validId = value => typeof value === 'string' && /^[\w-]{1,100}$/u.test(value);

  function requireValid(condition) {
    if (!condition) throw new Error('O arquivo contém dados inválidos ou incompatíveis com o Traço.');
  }

  function validateSettings(values) {
    requireValid(plain(values));
    return Object.fromEntries(Object.entries(values).filter(([field, value]) =>
      sheetFields.includes(field) && [...byId(field).options].some(option => option.value === value)));
  }

  function validatePNG(png) {
    requireValid(typeof png === 'string' && png.length <= 2_000_000 && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/u.test(png));
    const header = atob(png.slice(22, 62));
    requireValid(header.startsWith('\x89PNG\r\n\x1a\n') && header.slice(12, 16) === 'IHDR');
    const dimension = offset => header.charCodeAt(offset) * 2 ** 24 + header.charCodeAt(offset + 1) * 2 ** 16
      + header.charCodeAt(offset + 2) * 256 + header.charCodeAt(offset + 3);
    requireValid(dimension(16) >= 1 && dimension(16) <= 1024 && dimension(20) >= 1 && dimension(20) <= 1024);
    return png;
  }

  function validateSamples(value) {
    requireValid(Array.isArray(value) && value.length <= characters.length);
    const names = new Set();
    function sample(record) {
      requireValid(plain(record) && Number.isFinite(record.baseline) && Math.abs(record.baseline) <= 2048);
      return {baseline: record.baseline, png: validatePNG(record.png)};
    }
    return value.map(record => {
      requireValid(plain(record) && characters.includes(record.character) && !names.has(record.character));
      names.add(record.character);
      const variants = record.variants ?? [];
      requireValid(Array.isArray(variants) && variants.length < glyphSampleLimit);
      return {character: record.character, ...sample(record), ...(variants.length ? {variants: variants.map(sample)} : {})};
    });
  }

  function snapshot(record) {
    requireValid(plain(record) && short(record.name, 80) && short(record.text, 30000, true)
      && Number.isFinite(record.updated));
    return {name: record.name, text: record.text, settings: validateSettings(record.settings),
      samples: validateSamples(record.samples), figures: documentImages.validate(record.figures), updated: record.updated};
  }

  function uniqueRecords(records) {
    requireValid(Array.isArray(records) && records.length <= 1000);
    const ids = new Set();
    for (const record of records) {
      requireValid(plain(record) && validId(record.id) && !ids.has(record.id));
      ids.add(record.id);
    }
    return ids;
  }

  function validateBackup(input) {
    requireValid(plain(input) && input.format === 'traco-studio-backup' && input.version === 1);
    const projectIds = uniqueRecords(input.projects);
    uniqueRecords(input.notebooks);
    const projects = input.projects.map(record => {
      const versions = record.versions ?? [];
      requireValid(Array.isArray(versions) && versions.length <= 10);
      const {folder = '', tags = [], favorite = false, trashedAt} = record;
      requireValid(trashedAt === undefined || (Number.isSafeInteger(trashedAt) && trashedAt > 0));
      requireValid(typeof folder === 'string' && folder.length <= 60
        && Array.isArray(tags) && tags.every(tag => typeof tag === 'string' && tag.trim())
        && tags.join(',').length <= 180 && typeof favorite === 'boolean');
      return {id: record.id, ...snapshot(record), versions: versions.map(snapshot),
        ...(folder && {folder}), ...(tags.length && {tags}), ...(favorite && {favorite}), ...(trashedAt && {trashedAt})};
    });
    const notebooks = input.notebooks.map(book => {
      requireValid(short(book.name, 60) && short(book.category, 40, true) && Number.isFinite(book.updated)
        && ['navy','indigo','forest','clay'].includes(book.cover));
      uniqueRecords(book.divisions);
      requireValid(book.divisions.length > 0);
      const assigned = new Set();
      const divisions = book.divisions.map(division => {
        requireValid(short(division.name, 50) && Array.isArray(division.pages) && division.pages.length <= 1000);
        return {id: division.id, name: division.name, pages: division.pages.map(page => {
          requireValid(plain(page) && projectIds.has(page.projectId) && !assigned.has(page.projectId)
            && typeof page.favorite === 'boolean');
          assigned.add(page.projectId);
          return {projectId: page.projectId, favorite: page.favorite};
        })};
      });
      return {id: book.id, name: book.name, category: book.category, cover: book.cover, updated: book.updated, divisions};
    });
    requireValid(Array.isArray(input.fonts) && input.fonts.length <= 1000 && plain(input.paper));
    uniqueRecords(input.paper.models);
    const fonts = input.fonts.map(font => {
      requireValid(plain(font) && short(font.name, 60) && font.samples?.length);
      return {name: font.name, samples: validateSamples(font.samples)};
    });
    const paper = {
      models: input.paper.models.map(model => {
        requireValid(model.id.startsWith('custom-') && short(model.name, 60));
        return {id: model.id, name: model.name, settings: validateSettings(model.settings)};
      }),
      favorites: input.paper.favorites,
    };
    requireValid(Array.isArray(paper.favorites) && paper.favorites.length <= 2000 && paper.favorites.every(validId));
    const theme = input.theme;
    requireValid(theme == null || theme === 'light' || theme === 'dark');
    const projectFolders = input.projectFolders ?? [];
    requireValid(Array.isArray(projectFolders) && projectFolders.every(name => short(name, 60)));
    return {projects, notebooks, fonts, paper, defaults: validateSettings(input.defaults), theme, projectFolders};
  }

  function localData() {
    return {
      fonts: savedFonts(),
      paper: read(paperKey, {models: [], favorites: []}),
      defaults: read(settingsKey, {}),
      theme: localStorage.getItem(themeKey),
      projectFolders: read(projectFolderCatalogKey, []),
    };
  }

  function mergeNamed(existing, incoming, equals, suffixId) {
    const result = [...existing];
    const map = new Map();
    for (const item of incoming) {
      const match = result.find(candidate => equals(candidate, item)
        && (candidate.name === item.name || candidate.name.startsWith(`${item.name.slice(0, 42)} (restaurado`)));
      if (match) {
        if (item.id) map.set(item.id, match.id);
        continue;
      }
      const copy = {...item};
      if (result.some(candidate => searchKey(candidate.name) === searchKey(copy.name))) {
        const root = copy.name.slice(0, 42);
        let index = 1;
        do {
          copy.name = `${root} (restaurado${index === 1 ? '' : ` ${index}`})`;
          index++;
        } while (result.some(candidate => searchKey(candidate.name) === searchKey(copy.name)));
      }
      if (item.id && result.some(candidate => candidate.id === item.id)) copy.id = suffixId + crypto.randomUUID();
      if (item.id) map.set(item.id, copy.id);
      result.push(copy);
    }
    return {result, map};
  }

  function mergeRecords(store, current, incoming) {
    const map = new Map();
    for (const item of incoming) {
      const {id, ...content} = item;
      const candidates = current.filter(record => record.id === id || record.backupSource === id);
      const match = candidates.find(candidate => equal(content, Object.fromEntries(
        Object.keys(content).map(key => [key, candidate[key] ?? (['versions','figures','tags'].includes(key) ? [] : undefined)]))));
      if (match) {
        map.set(id, match.id);
        continue;
      }
      const entry = candidates.length ? {...item, id: crypto.randomUUID(), backupSource:id} : item;
      store.add(entry);
      current.push(entry);
      map.set(id, entry.id);
    }
    return map;
  }

  async function applyBackup(data) {
    const local = localData();
    const fonts = mergeNamed(local.fonts, data.fonts, (a, b) => equal(a.samples, b.samples));
    const models = mergeNamed(local.paper.models, data.paper.models, (a, b) => equal(a.settings, b.settings), 'custom-');
    const favorites = [...new Set([...local.paper.favorites, ...data.paper.favorites.map(id => models.map.get(id) ?? id)])];
    const changes = [
      [fontLibraryKey, JSON.stringify(fonts.result)],
      [paperKey, JSON.stringify({models: models.result, favorites})],
      [settingsKey, JSON.stringify({...data.defaults, ...local.defaults})],
    ];
    const projectFolders = [...new Set([...local.projectFolders, ...data.projectFolders])];
    if (projectFolders.length) changes.push([projectFolderCatalogKey, JSON.stringify(projectFolders)]);
    if (!local.theme && data.theme) changes.push([themeKey, data.theme]);
    const written = [];
    try {
      // Apply synchronously before the database transaction so a local quota error cannot leave orphan pages.
      for (const [key, value] of changes) {
        const previous = localStorage.getItem(key);
        if (previous === value) continue;
        localStorage.setItem(key, value);
        written.push([key, previous, value]);
      }
      await studioTransaction(stores, 'readwrite', ({projects, notebooks}) => {
        const existingProjects = projects.getAll();
        const existingNotebooks = notebooks.getAll();
        existingNotebooks.onsuccess = () => {
          try {
            const idMap = mergeRecords(projects, existingProjects.result, data.projects);
            const books = data.notebooks.map(book => ({...book, divisions: book.divisions.map(section => ({
              ...section, pages: section.pages.map(page => ({...page, projectId: idMap.get(page.projectId)})),
            }))}));
            mergeRecords(notebooks, existingNotebooks.result, books);
          } catch {
            notebooks.transaction.abort();
          }
        };
        return existingNotebooks;
      });
    } catch (error) {
      for (const [key, previous, writtenValue] of written.reverse()) {
        if (localStorage.getItem(key) !== writtenValue) continue;
        if (previous === null) localStorage.removeItem(key);
        else localStorage.setItem(key, previous);
      }
      throw error;
    }
  }

  async function run(action) {
    download.disabled = choose.disabled = restore.disabled = cancel.disabled = true;
    try {
      await action();
    } catch (error) {
      status.textContent = error instanceof Error && error.name === 'Error'
        ? error.message : 'O navegador não conseguiu concluir a operação de backup.';
    } finally {
      download.disabled = choose.disabled = restore.disabled = cancel.disabled = false;
    }
  }

  download.onclick = () => run(async () => {
    status.textContent = 'Preparando backup…';
    if (!await studioProjects.flushProject()) throw new Error('Salve o projeto atual antes de fazer o backup.');
    const [projects, notebooks] = await studioTransaction(stores, 'readonly',
      data => [data.projects.getAll(), data.notebooks.getAll()]);
    const blob = new Blob([JSON.stringify({format:'traco-studio-backup', version:1, projects, notebooks, ...localData()})], {type:'application/json'});
    if (blob.size > maxBytes) throw new Error('Os dados ultrapassam o limite de 32 MB do backup.');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `Traço-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    status.textContent = 'Backup gerado.';
  });

  choose.onclick = () => picker.click();
  picker.onchange = () => run(async () => {
    const file = picker.files[0];
    picker.value = '';
    if (!file) return;
    pending = undefined;
    review.hidden = true;
    status.textContent = 'Conferindo backup…';
    if (file.size > maxBytes) throw new Error('O arquivo ultrapassa o limite de 32 MB.');
    let raw;
    try { raw = JSON.parse(await file.text()); } catch { throw new Error('Escolha um arquivo JSON de backup do Traço.'); }
    const data = validateBackup(raw);
    const pngs = new Set();
    function collect(samples) {
      for (const glyph of samples) {
        pngs.add(glyph.png);
        for (const variant of glyph.variants ?? []) pngs.add(variant.png);
      }
    }
    for (const font of data.fonts) collect(font.samples);
    for (const project of data.projects) {
      collect(project.samples);
      for (const version of project.versions) collect(version.samples);
    }
    for (const project of data.projects) {
      await documentImages.hydrate(project.figures);
      for (const version of project.versions) await documentImages.hydrate(version.figures);
    }
    const images = [...pngs];
    for (let offset = 0; offset < images.length; offset += 8) {
      await Promise.all(images.slice(offset, offset + 8).map(async png => {
        const image = new Image();
        image.src = png;
        try { await image.decode(); } catch { throw new Error('O backup contém uma amostra de caligrafia danificada.'); }
      }));
    }
    pending = data;
    status.textContent = `Backup conferido. ${data.projects.length} projeto(s), ${data.notebooks.length} caderno(s), ${data.fonts.length} fonte(s) e ${data.paper.models.length} modelo(s) de papel. A restauração acrescenta os dados e preserva as versões locais.`;
    review.hidden = false;
  });

  cancel.onclick = () => {
    pending = undefined;
    review.hidden = true;
    status.textContent = 'Importação cancelada.';
  };
  restore.onclick = () => run(async () => {
    if (!pending) return;
    status.textContent = 'Restaurando backup…';
    if (!await studioProjects.flushProject()) throw new Error('Salve o projeto atual antes de restaurar.');
    await applyBackup(pending);
    pending = undefined;
    review.hidden = true;
    reload.hidden = false;
    showSavedFonts();
    status.textContent = 'Backup restaurado. Recarregue para aplicar as preferências e atualizar a biblioteca de papel.';
  });
  reload.onclick = () => location.reload();
})();
