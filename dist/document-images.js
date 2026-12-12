const documentImages = (() => {
  let images = new Map();
  let revision = 0;
  const limit = 12;
  const alignments = ['left', 'center', 'right'];
  const marker = id => `⟦imagem:${id}⟧`;
  const sourcePattern = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/u;

  function validate(records = []) {
    if (!Array.isArray(records) || records.length > limit) throw new Error('Dados de imagens inválidos.');
    const ids = new Set();
    return records.map(record => {
      if (!record || !/^[a-f0-9-]{36}$/u.test(record.id) || ids.has(record.id)
        || typeof record.uri !== 'string' || record.uri.length > 1_500_000 || !sourcePattern.test(record.uri)
        || ![25, 50, 75, 100].includes(record.width) || !alignments.includes(record.align)
        || typeof record.name !== 'string' || !record.name.trim() || record.name.length > 80) {
        throw new Error('Dados de imagens inválidos.');
      }
      ids.add(record.id);
      const {id, uri, width, align, name} = record;
      return {id, uri, width, align, name};
    });
  }

  async function decode(uri) {
    const image = new Image();
    image.src = uri;
    await image.decode();
    return image;
  }

  async function hydrate(records) {
    const entries = await Promise.all(validate(records).map(async record => {
      const source = await decode(record.uri);
      if (Math.max(source.naturalWidth, source.naturalHeight) > 900) throw new Error('Imagem salva com dimensões inválidas.');
      return [record.id, {...record, source}];
    }));
    return new Map(entries);
  }

  function snapshot(text = byId('draft').value, collection = images) {
    return [...collection.values()].filter(record => text.includes(marker(record.id)))
      .map(({id, uri, width, align, name}) => ({id, uri, width, align, name}));
  }

  function replace(collection = new Map()) {
    images = collection;
    revision++;
    document.dispatchEvent(new Event('traco:images'));
  }

  async function importPhoto(file) {
    const current = revision;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size || file.size > 12 * 1024 * 1024) {
      throw new Error('Escolha uma imagem PNG, JPEG ou WebP de até 12 MB.');
    }
    const url = URL.createObjectURL(file);
    try {
      const original = await decode(url);
      if (original.naturalWidth * original.naturalHeight > 40_000_000) throw new Error('A imagem excede 40 megapixels.');
      const reduced = photoCanvas(original, 900);
      let uri = reduced.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', .86);
      if (uri.length > 1_500_000) {
        const opaque = canvas(reduced.width, reduced.height);
        const context = opaque.getContext('2d');
        context.fillStyle = '#fff';
        context.fillRect(0,0,opaque.width,opaque.height);
        context.drawImage(reduced,0,0);
        uri = opaque.toDataURL('image/jpeg', .86);
      }
      const id = crypto.randomUUID();
      const source = await decode(uri);
      if (current !== revision) return;
      const name = file.name.trim().slice(0, 80) || 'Imagem';
      const record = {id, uri, name, width:50, align:'center', source};
      const editor = byId('draft');
      const {value, selectionStart:start, selectionEnd:end} = editor;
      const leading = start && value[start - 1] !== '\n' ? '\n' : '';
      const trailing = end === value.length || value[end] !== '\n' ? '\n' : '';
      const block = leading + marker(id) + trailing;
      if (images.size >= limit) throw new Error('Este documento tem o limite de 12 imagens nesta sessão.');
      if (value.length - (end - start) + block.length > editor.maxLength) throw new Error('Abra espaço no texto para inserir outra imagem.');
      images.set(id, record);
      editor.setRangeText(block, start, end, 'end');
      editor.dispatchEvent(new Event('input', {bubbles:true}));
      return id;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return {get active() { return images; }, replace, snapshot, hydrate, validate, importPhoto, marker};
})();
