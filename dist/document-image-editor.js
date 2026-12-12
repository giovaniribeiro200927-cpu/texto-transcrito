(() => {
  const form = byId('imageControls');
  const editor = byId('draft');
  const select = byId('documentImage');
  const input = byId('documentImageFile');
  const status = byId('documentImageStatus');
  const width = byId('documentImageWidth');
  const align = byId('documentImageAlign');
  const name = byId('documentImageName');

  function refresh() {
    const previous = select.value;
    const records = documentImages.snapshot();
    select.replaceChildren(new Option('Escolha uma imagem', ''), ...records.map(record => new Option(record.name, record.id)));
    select.value = records.some(record => record.id === previous) ? previous : '';
    updateSelection();
  }

  function updateSelection() {
    const item = documentImages.active.get(select.value);
    form.hidden = !item;
    if (!item) return;
    width.value = item.width;
    align.value = item.align;
    name.value = item.name;
  }

  byId('insertDocumentImage').onclick = () => input.click();
  input.onchange = async () => {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    byId('insertDocumentImage').disabled = true;
    try {
      const id = await documentImages.importPhoto(file);
      if (id) {
        refresh();
        select.value = id;
        updateSelection();
        status.textContent = 'Imagem inserida.';
      }
    } catch (error) {
      status.textContent = error.message;
    } finally {
      byId('insertDocumentImage').disabled = false;
    }
  };

  select.onchange = updateSelection;
  byId('locateDocumentImage').onclick = () => {
    const id = select.value;
    if (!id) return;
    const mark = documentImages.marker(id);
    const index = editor.value.indexOf(mark);
    if (index >= 0) {
      editor.focus();
      editor.setSelectionRange(index, index + mark.length);
    }
  };

  for (const field of [width, align, name]) field.onchange = () => {
    const record = documentImages.active.get(select.value);
    if (!record) return;
    record.width = Number(width.value);
    record.align = align.value;
    record.name = name.value.trim() || record.name;
    refresh();
    scheduleRender();
    document.dispatchEvent(new Event('traco:draft'));
  };

  byId('removeDocumentImage').onclick = () => {
    if (!select.value) return;
    const before = editor.value;
    const mark = documentImages.marker(select.value);
    editor.value = before.split('\n').filter(line => line.trim() !== mark).join('\n');
    editor.dispatchEvent(new Event('input', {bubbles:true}));
    status.textContent = 'Imagem removida do documento.';
  };

  editor.addEventListener('input', refresh);
  document.addEventListener('traco:draft', refresh);
  document.addEventListener('traco:images', refresh);
})();
