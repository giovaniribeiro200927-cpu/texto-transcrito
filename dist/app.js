// ─── Utilidades ───────────────────────────────────────────────────────────────
const byId = id => document.getElementById(id);

// Efeito de brilho nos botões acompanhando o cursor
document.addEventListener('mousemove', e => {
  const el = e.target.closest('button, .button');
  if (!el) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--mx', ((e.clientX - r.left) / r.width  * 100) + '%');
  el.style.setProperty('--my', ((e.clientY - r.top)  / r.height * 100) + '%');
});

// ─── Constantes ───────────────────────────────────────────────────────────────
const characters  = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789ÁÀÂÃÉÊÍÓÔÕÚÜÇáàâãéêíóôõúüç.,:;!?-–—()/"\'@%+&°ºª');
const columns     = 10;
const rows        = Math.ceil(characters.length / columns);
const cellWidth   = 100;
const cellHeight  = 110;
const labelHeight = 25;

// ─── Estado ───────────────────────────────────────────────────────────────────
const glyphs = new Map();
const photo  = byId('photo');
const photoContext = photo.getContext('2d', { willReadFrequently: true });
const corners = [];
let sourceImage;
let custom  = false;
let request = 0;
let reader;
let reading = false;
let manuscriptPage;
let reviewSamples = new Map();

// ─── Cores de tinta e papel ───────────────────────────────────────────────────
const inkColors = {
  navy:      [22,  37,  76],
  black:     [15,  15,  20],
  darkblue:  [20,  50, 160],
  indigo:    [55,  48, 163],
  darkgreen: [20,  90,  40],
  maroon:    [100,  20,  30],
};
const paperColors = {
  cream:      '#fffefa',
  white:      '#ffffff',
  ivory:      '#fffff0',
  lightblue:  '#f0f4ff',
  lightgreen: '#f0fff4',
};
const lineColors = {
  cream:      '#dee4ef',
  white:      '#e0e0e0',
  ivory:      '#e8e8d0',
  lightblue:  '#d0d8f8',
  lightgreen: '#c0e8cc',
};

// ─── Helpers de canvas ────────────────────────────────────────────────────────
function canvas(width, height) {
  const el = document.createElement('canvas');
  el.width  = width;
  el.height = height;
  return el;
}

function download(element, name) {
  element.toBlob(blob => {
    if (!blob) return;
    const url  = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
}

// ─── Contador de caracteres ───────────────────────────────────────────────────
function updateCharCount() {
  const len = byId('draft').value.length;
  byId('charCount').textContent = len.toLocaleString('pt-BR');
}
byId('draft').addEventListener('input', updateCharCount);
updateCharCount();

// ─── Badges de passo ──────────────────────────────────────────────────────────
function setStepDone(stepId, badgeId) {
  const card  = byId(stepId);
  const badge = byId(badgeId);
  card.classList.add('step-card--done');
  badge.textContent = '✔ Concluído';
  badge.className   = 'step-badge step-badge--done';
}

// ─── Baixar folha modelo ──────────────────────────────────────────────────────
byId('template').onclick = () => {
  const sheet = canvas(1120, 1584);
  const ctx   = sheet.getContext('2d');

  // Fundo
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, sheet.width, sheet.height);

  // Cabeçalho
  ctx.fillStyle = '#20182d';
  ctx.font = 'bold 48px Georgia';
  ctx.fillText('Traço • Folha Modelo', 60, 78);

  ctx.fillStyle = '#5830a3';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Como preencher:', 60, 118);

  ctx.fillStyle = '#44405a';
  ctx.font = '18px sans-serif';
  ctx.fillText('① Escreva com caneta preta ou azul no espaço abaixo de cada caractere.', 60, 146);
  ctx.fillText('② Deixe uma margem ao redor de cada letra e escreva sem ultrapassar as linhas.', 60, 172);
  ctx.fillText('③ Fotografe a folha inteira de frente, com boa iluminação e sem sombras.', 60, 198);
  ctx.fillText('④ No site, clique em "Enviar foto" e marque os 4 cantos da grade (números 1-2-3-4).', 60, 224);

  const left = 60;
  const top  = 256;

  // Grade
  ctx.strokeStyle = '#9b8bb4';
  ctx.lineWidth   = 1.5;
  for (let col = 0; col <= columns; col++) {
    const x = left + col * cellWidth;
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + rows * cellHeight); ctx.stroke();
  }
  for (let row = 0; row <= rows; row++) {
    const y = top + row * cellHeight;
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + columns * cellWidth, y); ctx.stroke();
  }

  // Linha de escrita dentro de cada célula
  ctx.strokeStyle = '#d0c8e0';
  ctx.lineWidth   = 0.8;
  for (let i = 0; i < characters.length; i++) {
    const cx = left + (i % columns) * cellWidth;
    const cy = top  + Math.floor(i / columns) * cellHeight;
    const baseline = cy + labelHeight + (cellHeight - labelHeight) * 0.72;
    ctx.beginPath(); ctx.moveTo(cx + 4, baseline); ctx.lineTo(cx + cellWidth - 4, baseline); ctx.stroke();
  }

  // Rótulos dos caracteres
  ctx.fillStyle = '#5830a3';
  ctx.font      = '15px sans-serif';
  characters.forEach((ch, i) => {
    const cx = left + (i % columns) * cellWidth;
    const cy = top  + Math.floor(i / columns) * cellHeight;
    ctx.fillText(ch, cx + 7, cy + 18);
  });

  // Marcadores de canto
  const gridRight  = left + columns * cellWidth;
  const gridBottom = top  + rows    * cellHeight;
  const cornerDefs = [
    { x: left,       y: top,         label: '1', align: 'right',  base: 'top'    },
    { x: gridRight,  y: top,         label: '2', align: 'left',   base: 'top'    },
    { x: gridRight,  y: gridBottom,  label: '3', align: 'left',   base: 'bottom' },
    { x: left,       y: gridBottom,  label: '4', align: 'right',  base: 'bottom' },
  ];
  cornerDefs.forEach(({ x, y, label }) => {
    ctx.fillStyle = '#5830a3';
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'white';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y + 6);
  });
  ctx.textAlign = 'left';

  download(sheet, 'Traco-Folha-Modelo.png');
};

// ─── Exibir foto com marcadores de canto ─────────────────────────────────────
function showPhoto() {
  photoContext.drawImage(sourceImage, 0, 0, photo.width, photo.height);

  corners.forEach(({ x, y }, i) => {
    // Halo
    photoContext.fillStyle = 'rgba(88, 48, 163, .25)';
    photoContext.beginPath();
    photoContext.arc(x, y, 26, 0, Math.PI * 2);
    photoContext.fill();
    // Círculo
    photoContext.fillStyle = '#5830a3';
    photoContext.beginPath();
    photoContext.arc(x, y, 18, 0, Math.PI * 2);
    photoContext.fill();
    // Número
    photoContext.fillStyle = 'white';
    photoContext.font = 'bold 16px sans-serif';
    photoContext.textAlign = 'center';
    photoContext.fillText(i + 1, x, y + 6);
  });
  photoContext.textAlign = 'left';

  byId('extract').disabled = corners.length !== 4;

  // Atualiza os indicadores de progresso dos cantos
  for (let i = 1; i <= 4; i++) {
    const cp = byId(`cp${i}`);
    if (i <= corners.length) {
      cp.classList.add('cp--done');
    } else {
      cp.classList.remove('cp--done');
    }
  }
}

// ─── Ler texto manuscrito ─────────────────────────────────────────────────────
function clearManuscriptReview() {
  manuscriptPage = undefined;
  reviewSamples.clear();
  byId('manuscriptReview').hidden = true;
  byId('transcription').value = '';
  byId('copyTranscription').disabled = true;
  byId('sampleGrid').replaceChildren();
  byId('sampleSummary').textContent = '';
  byId('applySamples').disabled = true;
}

function stopReading() {
  if (reading) {
    reader?.terminate();
    reader = undefined;
  }
  reading = false;
  byId('cancelReading').hidden = true;
}

function updateSourceMode() {
  const manuscript = byId('sourceMode').value === 'manuscript';
  byId('sourceMode').setAttribute('aria-describedby', manuscript ? 'manuscriptGuide' : 'sourceGuide');
  byId('sourceGuide').hidden = manuscript;
  byId('manuscriptGuide').hidden = !manuscript;
  byId('template').hidden = manuscript;
  byId('uploadLabel').textContent = manuscript ? '📷 Enviar foto do caderno' : '📷 Enviar foto da folha modelo';
}

byId('sourceMode').onchange = () => {
  request++;
  stopReading();
  clearManuscriptReview();
  byId('alignment').hidden = true;
  updateSourceMode();
  setStatus('Envie uma foto para criar amostras da sua letra.');
};

byId('cancelReading').onclick = () => {
  request++;
  stopReading();
  setStatus('Leitura cancelada. Você pode enviar outra foto.');
};

function updateApplyButton() {
  byId('applySamples').disabled = !byId('sampleGrid').querySelector('input:checked');
}

function showSampleReview() {
  const text = byId('transcription').value.split('\n');
  const grid = byId('sampleGrid');
  grid.replaceChildren();
  updateApplyButton();
  if (text.length !== manuscriptPage.lines.length) {
    byId('sampleSummary').textContent = `Mantenha as ${manuscriptPage.lines.length} linhas detectadas na foto.`;
    return;
  }

  const ink = inkColors[byId('inkColor').value] ?? inkColors.navy;
  reviewSamples = handwriting.samples(manuscriptPage, text, characters, ink);
  const unseparated = [...new Set(text.join('').normalize('NFC'))].filter(ch => characters.includes(ch) && !reviewSamples.has(ch));
  const message = reviewSamples.size
    ? `${reviewSamples.size} letras e sinais isolados. Desmarque os recortes incorretos antes de usar.`
    : 'Nenhum caractere isolado. Tente uma foto com letras mais separadas ou use a folha modelo.';
  byId('sampleSummary').textContent = unseparated.length
    ? `${message} Sem recorte: ${unseparated.join(' ')}.`
    : message;

  for (const [character, glyph] of reviewSamples) {
    const label = document.createElement('label');
    const img = document.createElement('img');
    img.src = glyph.image.toDataURL();
    img.alt = '';
    const text = document.createElement('span');
    text.textContent = character;
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.value = character;
    check.checked = true;
    label.append(img, text, check);
    grid.append(label);
  }
  updateApplyButton();
}

byId('transcription').oninput = () => {
  byId('copyTranscription').disabled = !byId('transcription').value.trim();
  byId('sampleGrid').replaceChildren();
  byId('sampleSummary').textContent = 'Atualize os recortes para conferir o texto editado.';
  updateApplyButton();
};
byId('updateSamples').onclick = showSampleReview;
byId('copyTranscription').onclick = () => {
  const transcription = byId('transcription').value;
  const draft = byId('draft');
  if (!transcription.trim()) return;
  // O texto de exemplo pode ser substituído. Um documento editado recebe a leitura ao final.
  const previous = draft.value && draft.value !== draft.defaultValue ? draft.value + '\n\n' : '';
  draft.value = (previous + transcription).slice(0, draft.maxLength);
  updateCharCount();
  render();
  byId('copyTranscription').disabled = true;
  byId('sampleSummary').textContent = 'Leitura copiada para o documento. Confira os recortes e selecione as letras para ativar sua caligrafia.';
};
byId('sampleGrid').onchange = updateApplyButton;
byId('applySamples').onclick = () => {
  const checked = [...byId('sampleGrid').querySelectorAll('input:checked')];
  if (!checked.length) return;
  activateGlyphs(checked.map(input => [input.value, reviewSamples.get(input.value)]));
  clearManuscriptReview();
};

function readManuscript(image, current) {
  const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
  const source = canvas(Math.max(1, Math.round(image.naturalWidth * scale)), Math.max(1, Math.round(image.naturalHeight * scale)));
  source.getContext('2d').drawImage(image, 0, 0, source.width, source.height);
  const page = handwriting.prepare(source);
  if (!page.lines.length) {
    setStatus('Nenhuma linha de escrita encontrada. Tente uma foto mais nítida, com as linhas na horizontal.', 'error');
    return;
  }
  if (page.lines.length > 40) {
    setStatus('Foram encontradas mais de 40 linhas. Recorte a foto e envie uma parte da página.', 'error');
    return;
  }

  const lines = page.lines.map(line => handwriting.modelInput(page, line));
  const failed = () => {
    if (current !== request) return;
    stopReading();
    setStatus('Não consegui iniciar ou concluir a leitura. Confira a conexão para baixar o modelo ou use a folha modelo.', 'error');
  };

  reading = true;
  byId('cancelReading').hidden = false;
  setStatus('Preparando a IA no seu aparelho. O primeiro download pode demorar.');
  try {
    reader ??= new Worker(new URL('handwriting-worker.js', document.baseURI), {type: 'module'});
    reader.onerror = failed;
    reader.onmessageerror = failed;
    reader.onmessage = ({data}) => {
      if (current !== request) return;
      if (data.failed) {
        failed();
      } else if (data.progress) {
        setStatus(`Lendo a linha ${data.progress} de ${data.total}…`);
      } else if (data.transcription) {
        reading = false;
        stopReading();
        manuscriptPage = page;
        byId('transcription').value = data.transcription.join('\n');
        byId('copyTranscription').disabled = !byId('transcription').value.trim();
        byId('manuscriptReview').hidden = false;
        showSampleReview();
        setStatus('Leitura concluída. Confira as letras antes de usar.', 'success');
      }
    };
    reader.postMessage({lines}, lines.map(line => line.data.buffer));
  } catch {
    failed();
  }
}

byId('readAsManuscript').onclick = () => {
  if (!sourceImage) return;
  byId('sourceMode').value = 'manuscript';
  byId('sourceMode').dispatchEvent(new Event('change'));
  readManuscript(sourceImage, request);
};

updateSourceMode();

// ─── Carregar foto ────────────────────────────────────────────────────────────
byId('file').onchange = async event => {
  const selected = event.target.files[0];
  if (!selected) return;
  event.target.value = '';
  const current = ++request;
  stopReading();
  clearManuscriptReview();
  byId('alignment').hidden = true;
  const manuscript = byId('sourceMode').value === 'manuscript';
  const image   = new Image();
  const url     = URL.createObjectURL(selected);
  try {
    image.src = url;
    await image.decode();
    if (current !== request) return;
    if (manuscript) {
      readManuscript(image, current);
      return;
    }
    sourceImage = image;
    const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
    photo.width  = Math.max(1, Math.round(image.naturalWidth  * scale));
    photo.height = Math.max(1, Math.round(image.naturalHeight * scale));
    corners.length = 0;
    byId('alignment').hidden = false;
    setStatus('📸 Foto carregada. Marque os quatro cantos da grade da folha modelo.', 'info');
    showPhoto();
  } catch {
    if (current === request) {
      const message = manuscript ? 'Não consegui processar a foto. Tente um JPEG ou PNG menor.' : 'Não consegui abrir a foto. Tente JPEG ou PNG.';
      setStatus(message, 'error');
    }
  } finally {
    URL.revokeObjectURL(url);
  }
};

// ─── Marcar cantos ────────────────────────────────────────────────────────────
photo.onclick = event => {
  if (corners.length === 4) return;
  const bounds = photo.getBoundingClientRect();
  corners.push({
    x: (event.clientX - bounds.left) / bounds.width  * photo.width,
    y: (event.clientY - bounds.top)  / bounds.height * photo.height,
  });
  if (corners.length === 4) {
    const cx = corners.reduce((sum, point) => sum + point.x, 0) / 4;
    const cy = corners.reduce((sum, point) => sum + point.y, 0) / 4;
    corners.sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
    const topLeft = corners.reduce((best, point, i) =>
      point.x + point.y < corners[best].x + corners[best].y ? i : best, 0);
    corners.push(...corners.splice(0, topLeft));
  }
  showPhoto();
  if (corners.length === 4) {
    setStatus('✔ 4 cantos marcados. Clique em "Usar minha letra" para extrair.', 'success');
  } else {
    setStatus(`📌 Canto ${corners.length} marcado. Marque o canto ${corners.length + 1}.`, 'info');
  }
};

byId('reset').onclick = () => {
  corners.length = 0;
  showPhoto();
  setStatus('↺ Marcação reiniciada. Toque nos cantos da grade.', 'info');
};

// ─── Mensagens de status ──────────────────────────────────────────────────────
function setStatus(text, type = 'info') {
  const el = byId('status');
  el.textContent = text;
  el.className   = `status-msg status-msg--${type}`;
}

// ─── Retificar a perspectiva e recortar um glifo da grade ─────────────────────
function gridProjection([tl, tr, br, bl]) {
  const ax = tr.x - br.x, ay = tr.y - br.y;
  const bx = bl.x - br.x, by = bl.y - br.y;
  const cx = tl.x - tr.x + br.x - bl.x;
  const cy = tl.y - tr.y + br.y - bl.y;
  const determinant = ax * by - bx * ay;
  const g = (cx * by - bx * cy) / determinant;
  const h = (ax * cy - cx * ay) / determinant;
  const ux = tr.x - tl.x + g * tr.x, vx = bl.x - tl.x + h * bl.x;
  const uy = tr.y - tl.y + g * tr.y, vy = bl.y - tl.y + h * bl.y;
  return (u, v) => {
    const scale = 1 + g * u + h * v;
    return [(ux * u + vx * v + tl.x) / scale, (uy * u + vy * v + tl.y) / scale];
  };
}

function cropGlyph(image, index, project, inkRGB) {
  const width = cellWidth - 14;
  const height = cellHeight - labelHeight - 8;
  const left = (index % columns) * cellWidth + 7;
  const top = Math.floor(index / columns) * cellHeight + labelHeight;
  const gridWidth = columns * cellWidth;
  const gridHeight = rows * cellHeight;
  const luminosity = new Uint8Array(width * height).fill(255);
  const histogram = new Uint32Array(256);
  let sampleCount = 0;

  for (let y = 0; y < height; y++) {
    const v = (top + y) / gridHeight;
    for (let x = 0; x < width; x++) {
      const gridX = left + x;
      const gridY = top + y;
      // Os círculos impressos do modelo ocupam 18 px ao redor dos cantos.
      if (Math.hypot(Math.min(gridX, gridWidth - gridX), Math.min(gridY, gridHeight - gridY)) < 21) continue;
      const [sourceX, sourceY] = project(gridX / gridWidth, v);
      const px = Math.min(image.width - 1, Math.max(0, Math.round(sourceX)));
      const py = Math.min(image.height - 1, Math.max(0, Math.round(sourceY)));
      const off = (py * image.width + px) * 4;
      const gray = image.data[off] * .299 + image.data[off + 1] * .587 + image.data[off + 2] * .114;
      const light = Math.round(255 + (gray - 255) * (image.data[off + 3] / 255));
      luminosity[y * width + x] = light;
      histogram[light]++;
      sampleCount++;
    }
  }

  // A faixa mais clara da célula estima a cor do papel nessa parte da foto.
  let background = 255;
  let brightPixels = histogram[background];
  while (background > 0 && brightPixels < sampleCount * .25) {
    background--;
    brightPixels += histogram[background];
  }
  const tile = canvas(width, height);
  const ctx = tile.getContext('2d');
  const pixels = ctx.createImageData(width, height);
  let minX = width, minY = height, maxX = -1, maxY = -1, ink = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const contrast = background - luminosity[y * width + x];
      if (contrast < Math.max(28, background * .24)) continue;
      const alpha = Math.min(255, Math.round(contrast * 3));
      pixels.data.set([...inkRGB, alpha], (y * width + x) * 4);
      ink++;
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
  }
  if (ink < 12) return null;
  ctx.putImageData(pixels, 0, 0);
  const glyph = canvas(maxX - minX + 1, maxY - minY + 1);
  glyph.getContext('2d').drawImage(tile, minX, minY, glyph.width, glyph.height, 0, 0, glyph.width, glyph.height);
  return {image: glyph, baseline: (cellHeight - labelHeight) * .72 - minY};
}

// ─── Extrair letra ────────────────────────────────────────────────────────────
byId('extract').onclick = () => {
  const turns = corners.map((a, i) => {
    const b = corners[(i + 1) % 4];
    const c = corners[(i + 2) % 4];
    return (b.x-a.x)*(c.y-b.y) - (b.y-a.y)*(c.x-b.x);
  });
  if (corners.length !== 4 || turns.some(t => t < 200)) {
    setStatus('⚠️ Marque os quatro cantos externos da grade, um de cada vez.', 'error');
    return;
  }

  const current = request;
  const project = gridProjection(corners);
  const ink = inkColors[byId('inkColor').value] ?? inkColors.navy;
  setStatus('⏳ Extraindo seus caracteres…', 'info');

  // Dá um frame para o navegador mostrar o status antes do processamento pesado
  requestAnimationFrame(() => {
    if (current !== request || corners.length !== 4) return;
    const clean = canvas(photo.width, photo.height);
    const ctx   = clean.getContext('2d');
    ctx.drawImage(sourceImage, 0, 0, clean.width, clean.height);
    const image = ctx.getImageData(0, 0, clean.width, clean.height);

    const extracted = characters
      .map((ch, i) => [ch, cropGlyph(image, i, project, ink)])
      .filter(([, g]) => g);

    if (!extracted.length) {
      setStatus('❌ Nenhuma letra encontrada. Confira a marcação e use uma foto mais clara.', 'error');
      return;
    }

    activateGlyphs(extracted);
  });
};

function activateGlyphs(extracted) {
  const keep = byId('keepSamples').checked;
  if (!keep) glyphs.clear();
  extracted.forEach(([ch, glyph]) => {
    if (!keep || !glyphs.has(ch)) glyphs.set(ch, glyph);
  });
  byId('keepSamplesOption').hidden = false;
  custom = true;

  byId('alignment').hidden = true;
  const count = glyphs.size === 1 ? '1 caractere extraído' : `${glyphs.size} caracteres extraídos`;
  setStatus(`✅ ${count}! Sua letra está ativa.`, 'success');
  setStepDone('step1', 'badge1');
  showGlyphPreview();
  render();
}

// ─── Prévia dos glifos ────────────────────────────────────────────────────────
function showGlyphPreview() {
  const grid = byId('glyphGrid');
  grid.replaceChildren();
  glyphs.forEach((glyph, ch) => {
    const wrap = document.createElement('div');
    wrap.className = 'glyph-cell';
    wrap.title = ch;
    const img = document.createElement('img');
    img.src = glyph.image.toDataURL();
    img.alt = ch;
    const lbl = document.createElement('span');
    lbl.textContent = ch;
    wrap.append(img, lbl);
    grid.append(wrap);
  });
  byId('glyphPreview').hidden = false;
}

// ─── Render ───────────────────────────────────────────────────────────────────
function render() {
  const pages      = byId('pages');
  pages.replaceChildren();

  const size       = Number(byId('size').value);
  const paperStyle = byId('paper').value;
  const inkKey     = byId('inkColor').value;
  const paperKey   = byId('paperColor').value;

  const bgColor    = paperColors[paperKey]  ?? '#fffefa';
  const rulerColor = lineColors[paperKey]   ?? '#dee4ef';
  const inkHex     = inkColors[inkKey]      ?? inkColors.navy;
  const inkCSS     = `rgb(${inkHex.join(',')})`;

  const line       = size * 1.95;
  const missing    = new Set();
  const margin     = 68;
  const pageWidth  = 794;
  const pageHeight = 1123;
  const limit      = pageWidth - margin;
  const fallbackFont = `italic ${size}px "Comic Sans MS", cursive`;
  const fillMissing = byId('fillMissing').checked;

  let ctx, x, y;

  function newPage() {
    const page     = canvas(pageWidth * 2, pageHeight * 2);
    page.className = 'page';
    page.setAttribute('aria-label', `Página ${pages.children.length + 1}`);
    pages.append(page);
    ctx = page.getContext('2d');
    ctx.scale(2, 2);

    // Fundo
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, pageWidth, pageHeight);

    // Pauta
    if (paperStyle === 'lined') {
      ctx.strokeStyle = rulerColor;
      ctx.lineWidth   = 0.8;
      for (let bl = margin + size; bl <= pageHeight - margin; bl += line) {
        ctx.beginPath(); ctx.moveTo(margin, bl + 5); ctx.lineTo(limit, bl + 5); ctx.stroke();
      }
    } else if (paperStyle === 'grid') {
      ctx.strokeStyle = rulerColor;
      ctx.lineWidth   = 0.6;
      const step = size * 0.95;
      for (let gx = margin; gx <= limit; gx += step) {
        ctx.beginPath(); ctx.moveTo(gx, margin); ctx.lineTo(gx, pageHeight - margin); ctx.stroke();
      }
      for (let gy = margin; gy <= pageHeight - margin; gy += step) {
        ctx.beginPath(); ctx.moveTo(margin, gy); ctx.lineTo(limit, gy); ctx.stroke();
      }
    }

    ctx.font      = fallbackFont;
    ctx.fillStyle = inkCSS;
    y = margin + size;
    x = margin;
  }

  function nextLine() {
    x  = margin;
    y += line;
    if (y > pageHeight - margin) newPage();
  }

  function metrics(character) {
    const glyph = glyphs.get(character);
    if (!glyph) {
      return { width: Math.max(size * .25, ctx.measureText(character).width) + size * .045 };
    }
    const scale = size * .9 / (cellHeight - labelHeight - 8);
    const height = glyph.image.height * scale;
    const width = glyph.image.width * scale;
    return {glyph: glyph.image, baseline: glyph.baseline * scale, height, drawWidth: width, width: width + size * .07};
  }

  newPage();

  const draft = byId('draft').value.normalize('NFC').replaceAll('\t', '    ');
  for (const token of draft.match(/\n|[^\S\n]+|\S+/gu) ?? []) {
    if (token === '\n') { nextLine(); continue; }
    const letters     = Array.from(token, ch => ({ character: ch, ...metrics(ch) }));
    const tokenWidth  = letters.reduce((s, l) => s + l.width, 0);
    if (token.trim() && x > margin && x + tokenWidth > limit && tokenWidth <= limit - margin) nextLine();
    for (const letter of letters) {
      if (x + letter.width > limit) nextLine();
      if (letter.glyph) {
        ctx.drawImage(letter.glyph, x, y - letter.baseline, letter.drawWidth, letter.height);
      } else if (letter.character.trim()) {
        if (custom) missing.add(letter.character);
        if (!custom || fillMissing) {
          ctx.fillStyle = inkCSS;
          ctx.fillText(letter.character, x, y);
        } else {
          ctx.strokeStyle = '#8b8296';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 1, y - size * .56, Math.max(2, letter.width - 3), size * .56);
        }
      }
      x += letter.width;
    }
  }

  const count = pages.children.length;
  byId('pageCount').textContent = count === 1 ? '1 página A4' : `${count} páginas A4`;
  byId('png').textContent = count === 1 ? '⬇ PNG' : '⬇ PNG (1ª pág.)';
  byId('previewSource').textContent = custom ? 'Caligrafia da sua foto' : 'Fonte de exemplo. Envie uma foto e aplique as amostras para usar sua letra.';
  byId('fillMissingOption').hidden = !missing.size;
  byId('missing').textContent = missing.size
    ? `Sem amostra em sua caligrafia (${fillMissing ? 'fonte de exemplo' : 'marcados com caixas'}): ${[...missing].join(' ')}.`
    : '';
}

// ─── Agenda render ────────────────────────────────────────────────────────────
let renderFrame;
function scheduleRender() {
  cancelAnimationFrame(renderFrame);
  renderFrame = requestAnimationFrame(render);
}
byId('draft').oninput      = scheduleRender;
byId('size').onchange      = scheduleRender;
byId('paper').onchange     = scheduleRender;
byId('inkColor').onchange  = scheduleRender;
byId('paperColor').onchange = scheduleRender;
byId('fillMissing').onchange = scheduleRender;

// ─── Exportar ─────────────────────────────────────────────────────────────────
byId('png').onclick   = () => download(byId('pages').firstElementChild, 'Traco-Pagina-1.png');
byId('print').onclick = () => window.print();

// ─── Inicializa ───────────────────────────────────────────────────────────────
render();
