(() => {
  const dialog = byId('documentExportDialog');
  const form = byId('documentExportForm');
  const status = byId('exportStatus');
  const format = byId('exportFormat');
  const submit = byId('submitExport');
  const close = byId('closeExportOptions');
  const printArea = byId('documentExportPrint');
  const encoder = new TextEncoder();
  let active = false;

  for (const [value, model] of Object.entries(pageModels)) byId('exportPageModel').add(new Option(model.label, value));

  function updateFormat() {
    byId('jpegQualityOption').hidden = format.value !== 'jpeg';
    byId('exportTransparentOption').hidden = format.value !== 'png';
    byId('exportFormatHint').textContent = format.value === 'pdf'
      ? 'No diálogo de impressão, selecione Salvar como PDF.'
      : 'Ao escolher mais de uma página, as imagens são reunidas em um arquivo ZIP.';
  }

  function pageRange(value, pageCount) {
    if (!value.trim()) return new Set(Array.from({length: pageCount}, (_, index) => index + 1));
    const selected = new Set();
    for (const term of value.split(',')) {
      const match = term.trim().match(/^(\d{1,3})(?:\s*-\s*(\d{1,3}))?$/u);
      if (!match) throw new Error('Informe páginas como 1, 3-5.');
      const first = Number(match[1]);
      const last = Number(match[2] ?? match[1]);
      if (first < 1 || last < first || last > pageCount) {
        throw new Error(`O papel escolhido tem ${pageCount} página(s). Confira o intervalo.`);
      }
      for (let page = first; page <= last; page++) selected.add(page);
    }
    return selected;
  }

  function filename(value) {
    return value.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/gu, '-')
      .replace(/\.(?:png|jpe?g|pdf|zip)$/iu, '').replace(/[.\s]+$/u, '') || 'Traço';
  }

  const crcTable = Uint32Array.from({length: 256}, (_, byte) => {
    for (let bit = 0; bit < 8; bit++) byte = byte & 1 ? 0xedb88320 ^ (byte >>> 1) : byte >>> 1;
    return byte;
  });

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  async function imageFile(canvas, extension, dpi, quality) {
    const type = extension === 'png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((resolve, reject) => canvas.toBlob(file => {
      if (file?.type === type) resolve(file);
      else reject(new Error('Não foi possível gerar a imagem neste navegador.'));
    }, type, quality));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (extension === 'jpg') {
      const jfif = bytes[2] === 0xff && bytes[3] === 0xe0
        && String.fromCharCode(...bytes.slice(6, 10)) === 'JFIF';
      if (jfif) {
        const view = new DataView(bytes.buffer);
        bytes[13] = 1;
        view.setUint16(14, dpi);
        view.setUint16(16, dpi);
      }
      return new Blob([bytes], {type});
    }

    const density = new Uint8Array(21);
    const view = new DataView(density.buffer);
    view.setUint32(0, 9);
    density.set(encoder.encode('pHYs'), 4);
    view.setUint32(8, Math.round(dpi / .0254));
    view.setUint32(12, Math.round(dpi / .0254));
    density[16] = 1;
    view.setUint32(17, crc32(density.subarray(4, 17)));
    const parts = [bytes.subarray(0, 8)];
    let offset = 8;
    while (offset + 12 <= bytes.length) {
      const start = offset;
      const length = new DataView(bytes.buffer, offset, 4).getUint32(0);
      const chunk = String.fromCharCode(...bytes.slice(offset + 4, offset + 8));
      offset += length + 12;
      if (chunk !== 'pHYs') parts.push(bytes.subarray(start, offset));
      if (chunk === 'IHDR') parts.push(density);
    }
    return new Blob(parts, {type});
  }

  async function zipImages(files) {
    const body = [];
    const directory = [];
    let offset = 0;
    let directorySize = 0;
    for (const file of files) {
      const name = encoder.encode(file.name);
      const bytes = new Uint8Array(await file.blob.arrayBuffer());
      const crc = crc32(bytes);
      const local = new ArrayBuffer(30);
      const header = new DataView(local);
      header.setUint32(0, 0x04034b50, true);
      header.setUint16(4, 20, true);
      header.setUint16(6, 0x0800, true);
      header.setUint16(12, 33, true);
      header.setUint32(14, crc, true);
      header.setUint32(18, bytes.length, true);
      header.setUint32(22, bytes.length, true);
      header.setUint16(26, name.length, true);

      const central = new ArrayBuffer(46);
      const record = new DataView(central);
      record.setUint32(0, 0x02014b50, true);
      record.setUint16(4, 20, true);
      record.setUint16(6, 20, true);
      record.setUint16(8, 0x0800, true);
      record.setUint16(14, 33, true);
      record.setUint32(16, crc, true);
      record.setUint32(20, bytes.length, true);
      record.setUint32(24, bytes.length, true);
      record.setUint16(28, name.length, true);
      record.setUint32(42, offset, true);

      body.push(local, name, file.blob);
      directory.push(central, name);
      offset += local.byteLength + name.length + file.blob.size;
      directorySize += central.byteLength + name.length;
    }

    const closing = new ArrayBuffer(22);
    const end = new DataView(closing);
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    return new Blob([...body, ...directory, closing], {type: 'application/zip'});
  }

  function downloadFile(blob, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }

  function printPages(pages, name, width, height) {
    const title = document.title;
    const style = document.createElement('style');
    style.textContent = `@page tracoExport { size: ${width}mm ${height}mm; margin: 0; }`;
    document.head.append(style);
    document.title = name;
    printArea.style.setProperty('--print-width', `${width}mm`);
    printArea.style.setProperty('--print-height', `${height}mm`);
    printArea.replaceChildren(...pages);
    printArea.hidden = false;
    document.body.classList.add('printing-document-export');
    const cleanup = () => {
      document.body.classList.remove('printing-document-export');
      printArea.hidden = true;
      printArea.replaceChildren();
      document.title = title;
      style.remove();
    };
    window.addEventListener('afterprint', cleanup, {once: true});
    try {
      window.print();
    } catch (error) {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
      throw error;
    }
  }

  byId('openExportOptions').onclick = () => {
    byId('exportName').value = byId('projectName').value.trim() || 'Traço';
    status.textContent = '';
    updateFormat();
    dialog.showModal();
  };
  close.onclick = () => dialog.close();
  dialog.addEventListener('cancel', event => { if (active) event.preventDefault(); });
  format.onchange = updateFormat;

  form.onsubmit = async event => {
    event.preventDefault();
    if (active) return;
    active = submit.disabled = close.disabled = true;
    status.textContent = 'Preparando exportação…';
    const type = format.value;
    const dpi = Number(byId('exportResolution').value);
    const name = filename(byId('exportName').value);
    const range = byId('exportPages').value;
    const quality = Number(byId('jpegQuality').value);
    const transparent = type === 'png' && byId('exportTransparent').checked;
    const paperSettings = Object.fromEntries(sheetFields.map(id => [id, byId(id).value]));
    paperSettings.pageModel = byId('exportPageModel').value || paperSettings.pageModel;
    paperSettings.pageOrientation = byId('exportOrientation').value || paperSettings.pageOrientation;
    const target = document.createElement('div');
    const options = {target, samples: new Map(glyphs), figures: new Map(documentImages.active), text: byId('draft').value, paperSettings, maxPages: 60, exportDpi: dpi};
    try {
      await new Promise(requestAnimationFrame);
      if (!render({...options, pageNumbers: new Set()})) {
        throw new Error('O papel escolhido gera mais de 60 páginas. Divida o documento antes de exportar.');
      }
      const pageNumbers = pageRange(range, Number(target.dataset.logicalPages));
      const width = parseFloat(target.style.getPropertyValue('--print-width'));
      const height = parseFloat(target.style.getPropertyValue('--print-height'));
      if (Math.round(width * dpi / 25.4) * Math.round(height * dpi / 25.4) * pageNumbers.size > 50_000_000) {
        throw new Error('Selecione menos páginas ou uma resolução menor para exportar.');
      }
      render({...options, pageNumbers, transparent});
      const pages = [...target.children];
      if (type === 'pdf') {
        dialog.close();
        printPages(pages, name, width, height);
      } else {
        const extension = type === 'jpeg' ? 'jpg' : 'png';
        const files = [];
        for (const page of pages) {
          const suffix = pages.length > 1 ? `-pagina-${page.dataset.pageNumber}` : '';
          files.push({name: `${name}${suffix}.${extension}`, blob: await imageFile(page, extension, dpi, quality)});
          page.width = page.height = 1;
        }
        if (files.length === 1) downloadFile(files[0].blob, files[0].name);
        else downloadFile(await zipImages(files), `${name}.zip`);
        status.textContent = 'Arquivo gerado.';
      }
      void rememberSheet(type.toUpperCase(), options);
    } catch (error) {
      if (!dialog.open) dialog.showModal();
      status.textContent = error.message || 'Não foi possível exportar o documento.';
    } finally {
      active = submit.disabled = close.disabled = false;
    }
  };
})();
