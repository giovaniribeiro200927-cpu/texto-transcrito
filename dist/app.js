// ─── Utilidades ───────────────────────────────────────────────────────────────
const byId = id => document.getElementById(id);

function selectHandwritingSource(useSavedFont) {
  byId('handwritingSaved').checked = useSavedFont;
  byId('handwritingPhoto').checked = !useSavedFont;
  byId('savedFontPanel').hidden = !useSavedFont;
  byId('photoHandwritingPanel').hidden = useSavedFont;
}

byId('handwritingSaved').addEventListener('change', () => selectHandwritingSource(true));
byId('handwritingPhoto').addEventListener('change', () => selectHandwritingSource(false));
selectHandwritingSource(byId('handwritingSaved').checked);

document.addEventListener('click', event => {
  const link = event.target.closest('.lobby-option');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const replacement = link.id === 'replaceEntry';
  byId('replacementHint').hidden = !replacement;
  if (replacement) byId('replacementPanel').open = true;
  const sourceMode = byId('sourceMode');
  if (link.dataset.lobbySource) selectHandwritingSource(false);
  if (link.dataset.lobbySource && sourceMode.value !== link.dataset.lobbySource) {
    sourceMode.value = link.dataset.lobbySource;
    sourceMode.dispatchEvent(new Event('change'));
  }
  if (link.hasAttribute('data-lobby-fonts')) selectHandwritingSource(true);
  if (link.dataset.lobbyModel) {
    const model = byId('pageModel');
    model.value = link.dataset.lobbyModel;
    model.dispatchEvent(new Event('change'));
    if (!byId('step2').hidden) {
      event.preventDefault();
      location.hash = '#step2';
    }
  }
});

function searchKey(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
}

// ─── Constantes ───────────────────────────────────────────────────────────────
const basicTemplate = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789ÁÀÂÃÉÊÍÓÔÕÚÜÇáàâãéêíóôõúüç.,:;!?-–—()/"\'@%+&°ºª');
const columns     = 10;
const mathTemplate = Array.from('xyzabcnθπΔαβγλμσωΦΩ∞0123456789+−×÷·=≠≈<>≤≥±√∛∑∏∫∂∈∉∪∩∅ℕℤℚℝℂ→⇒↔()[]{}|,./:^_%°′″⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻₀₁₂₃₄₅₆₇₈₉½⅓⅔¼¾');
const characters = [...new Set([
  ...basicTemplate,
  ...mathTemplate,
  ...Array.from('ÄËÏÖŸäëïöÿÈÌÒÙèìòùÑñÆæŒœ¡¿«»“”‘’…•§⁄∝≡∠⊥∥∴∃∀¬∧∨⊆⊂∄∋‰ₐₑₒₓ'),
])];

function selectedTemplate() {
  return byId('sourceMode').value === 'math' ? mathTemplate : basicTemplate;
}
const cellWidth   = 100;
const cellHeight  = 110;
const labelHeight = 25;

// ─── Estado ───────────────────────────────────────────────────────────────────
const glyphs = new Map();
const photo  = byId('photo');
const photoContext = photo.getContext('2d', { willReadFrequently: true });
const corners = [];
let sourceImage;
let captureSource;

function calibrationEvent(step) {
  document.dispatchEvent(new CustomEvent('traco:calibration', {detail: step}));
}
let request = 0;
let reader;
let reading = false;
let manuscriptPage;
let manuscriptImage;
let recognition = [];
let automaticSamples = new Map();
const manualSamples = new Map();
const reviewSources = new WeakMap();
const cropCorners = [];
const manualPhoto = byId('manualPhoto');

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
  const text = byId('draft').value;
  const words = text.replaceAll('↡', ' ').trim().match(/\S+/gu)?.length ?? 0;
  byId('charCount').textContent = text.length.toLocaleString('pt-BR');
  byId('wordCount').textContent = `${words.toLocaleString('pt-BR')} ${words === 1 ? 'palavra' : 'palavras'}`;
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
function calibrationSheet() {
  const symbols = selectedTemplate();
  const rows = Math.ceil(symbols.length / columns);
  const sheet = canvas(1120, Math.max(1584, 296 + rows * cellHeight));
  const ctx   = sheet.getContext('2d');

  // Fundo
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, sheet.width, sheet.height);

  // Cabeçalho
  ctx.fillStyle = '#20182d';
  ctx.font = 'bold 48px Georgia';
  ctx.fillText(symbols === mathTemplate ? 'Traço • Folha de matemática' : 'Traço • Folha Modelo', 60, 78);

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
  for (let i = 0; i < symbols.length; i++) {
    const cx = left + (i % columns) * cellWidth;
    const cy = top  + Math.floor(i / columns) * cellHeight;
    const baseline = cy + labelHeight + (cellHeight - labelHeight) * 0.72;
    ctx.beginPath(); ctx.moveTo(cx + 4, baseline); ctx.lineTo(cx + cellWidth - 4, baseline); ctx.stroke();
  }

  // Rótulos dos caracteres
  ctx.fillStyle = '#5830a3';
  ctx.font      = '15px sans-serif';
  symbols.forEach((ch, i) => {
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

  return sheet;
}

byId('template').onclick = () => download(calibrationSheet(), selectedTemplate() === mathTemplate
  ? 'Traco-Folha-Matematica.png' : 'Traco-Folha-Modelo.png');

byId('printTemplate').onclick = () => {
  const printable = byId('calibrationPrint');
  const format = byId('printPageFormat');
  const previous = format.textContent;
  printable.replaceChildren(calibrationSheet());
  printable.hidden = false;
  document.body.classList.add('printing-calibration');
  format.textContent = '@page { size: A4; margin: 0; }';
  window.addEventListener('afterprint', () => {
    printable.hidden = true;
    printable.replaceChildren();
    document.body.classList.remove('printing-calibration');
    format.textContent = previous;
  }, {once: true});
  window.print();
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
  manuscriptImage = undefined;
  recognition = [];
  automaticSamples.clear();
  manualSamples.clear();
  cropCorners.length = 0;
  byId('manualSamples').hidden = true;
  byId('manualSamples').open = false;
  byId('manualLetter').value = '';
  byId('cropZoom').value = '100';
  manualPhoto.style.width = '';
  byId('manualStatus').textContent = '';
  byId('addCrop').disabled = true;
  manualPhoto.width = manualPhoto.height = 1;
  byId('automaticReview').hidden = true;
  byId('manuscriptReview').hidden = true;
  byId('transcription').value = '';
  byId('uncertainReview').textContent = '';
  byId('copyTranscription').disabled = true;
  byId('sampleGrid').replaceChildren();
  byId('sampleSelection').textContent = '';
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
  byId('printTemplate').hidden = manuscript;
  byId('uploadLabel').textContent = manuscript ? 'Enviar foto do caderno' : 'Enviar foto da folha modelo';
}

byId('sourceMode').onchange = () => {
  request++;
  stopReading();
  clearManuscriptReview();
  byId('alignment').hidden = true;
  updateSourceMode();
  captureSource = undefined;
  calibrationEvent('prepare');
  setStatus('Envie uma foto para criar amostras da sua letra.');
};

byId('cancelReading').onclick = () => {
  request++;
  stopReading();
  setStatus('Leitura cancelada. Você pode enviar outra foto.');
};

function validLetter(value) {
  const character = value.trim().normalize('NFC');
  return characters.includes(character) ? character : '';
}

function updateApplyButton() {
  const grid = byId('sampleGrid');
  const selected = grid.querySelectorAll('input:checked').length;
  document.dispatchEvent(new Event('traco:sample-selection'));
  byId('applySamples').disabled = !selected;
  byId('sampleSelection').textContent = grid.childElementCount
    ? `${selected} de ${grid.childElementCount} amostras selecionadas.`
    : '';
}

function showSampleCards() {
  const grid = byId('sampleGrid');
  const previous = new Map([...grid.children].map(card => [card.dataset.sampleId, card]));
  grid.replaceChildren();
  const samples = [
    ...[...automaticSamples].flatMap(([character, glyph]) => glyphSamples(glyph).map((sample, i) => [character, sample, i, false])),
    ...[...manualSamples].flatMap(([character, recuts]) => recuts.map((sample, i) => [character, sample, i, true])),
  ];
  for (const [character, glyph, index, manual] of samples) {
    const card = document.createElement('div');
    card.className = 'sample-card';
    card.dataset.character = character;
    card.dataset.sampleId = `${manual ? 'manual' : 'ocr'}:${character}:${index}`;
    reviewSources.set(card, glyph);
    const img = document.createElement('img');
    img.src = glyphPNG(glyph.image);
    img.alt = 'Recorte da foto';
    const letter = document.createElement('input');
    letter.type = 'text';
    letter.className = 'sample-letter';
    letter.maxLength = 3;
    letter.autocomplete = 'off';
    letter.spellcheck = false;
    const sampleLabel = `${character}, ${manual ? 'recorte manual' : 'recorte automático'} ${index + 1}`;
    letter.setAttribute('aria-label', `Corrigir rótulo: ${sampleLabel}`);
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.setAttribute('aria-label', `Usar amostra: ${sampleLabel}`);
    const old = previous.get(card.dataset.sampleId);
    const keep = old?.querySelector('img').src === img.src;
    letter.value = keep ? old.querySelector('input[type="text"]').value : character;
    check.checked = keep ? old.querySelector('input[type="checkbox"]').checked : manual || (index === 0 && glyph.suggested === true);
    const adjustments = document.createElement('details');
    adjustments.className = 'sample-adjustments';
    const summary = document.createElement('summary');
    summary.textContent = 'Ajustar';
    adjustments.append(summary);
    for (const [name, title, min, max, initial] of [
      ['width', 'Largura (%)', 70, 130, 100],
      ['baseline', 'Altura na linha (%)', -20, 20, 0],
    ]) {
      const field = document.createElement('label');
      field.textContent = title;
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = min;
      slider.max = max;
      slider.dataset.adjustment = name;
      slider.value = keep ? old.querySelector(`[data-adjustment="${name}"]`).value : initial;
      field.append(slider);
      adjustments.append(field);
    }
    card.append(img, letter, check, adjustments);
    grid.append(card);
  }
  updateApplyButton();
}

function showSampleReview() {
  const text = byId('transcription').value.split('\n');
  if (text.length !== recognition.length) {
    automaticSamples.clear();
    showSampleCards();
    byId('sampleSummary').textContent = `Mantenha as ${recognition.length} linhas detectadas na foto.`;
    return;
  }

  const ink = inkColors[byId('inkColor').value] ?? inkColors.navy;
  automaticSamples = handwriting.samples(manuscriptPage, recognition, text, characters, ink);
  showSampleCards();
  const unseparated = [...new Set(text.join('').normalize('NFC'))]
    .filter(ch => characters.includes(ch) && !automaticSamples.has(ch) && !manualSamples.has(ch));
  const message = automaticSamples.size
    ? 'Compare cada recorte com o rótulo. Corrija a letra se necessário e marque apenas os recortes corretos.'
    : 'A leitura gerou texto sem recortes seguros. Você pode recortar uma letra na foto ou usar a folha modelo.';
  byId('sampleSummary').textContent = unseparated.length
    ? `${message} Sem recorte: ${unseparated.join(' ')}.`
    : message;
}

byId('transcription').oninput = () => {
  byId('copyTranscription').disabled = !byId('transcription').value.trim();
  automaticSamples.clear();
  showSampleCards();
  byId('sampleSummary').textContent = 'Atualize os recortes para conferir o texto editado.';
};
byId('updateSamples').onclick = showSampleReview;
byId('copyTranscription').onclick = () => {
  const transcription = byId('transcription').value;
  const draft = byId('draft');
  if (!transcription.trim()) return;
  const previous = draft.value ? draft.value + '\n\n' : '';
  draft.value = (previous + transcription).slice(0, draft.maxLength);
  updateCharCount();
  render();
  document.dispatchEvent(new Event('traco:draft'));
  byId('copyTranscription').disabled = true;
  byId('sampleSummary').textContent = 'Leitura copiada para o documento. Confira os recortes e selecione as letras para ativar sua caligrafia.';
};
function reviewedGlyph(card) {
  const glyph = reviewSources.get(card);
  const width = Number(card.querySelector('[data-adjustment="width"]').value);
  const baseline = Number(card.querySelector('[data-adjustment="baseline"]').value);
  if (!baseline && width === 100) return {image: glyph.image, baseline: glyph.baseline};
  const image = canvas(Math.max(1, Math.round(glyph.image.width * width / 100)), glyph.image.height);
  image.getContext('2d').drawImage(glyph.image, 0, 0, image.width, image.height);
  return {image, baseline: glyph.baseline + image.height * baseline / 100};
}

byId('sampleGrid').onchange = updateApplyButton;
byId('applySamples').onclick = () => {
  const checked = [...byId('sampleGrid').querySelectorAll('input:checked')];
  if (!checked.length) return;
  const selected = new Map();
  for (const input of checked) {
    const card = input.closest('.sample-card');
    const label = card.querySelector('input[type="text"]');
    const character = validLetter(label.value);
    if (!character) {
      byId('sampleSummary').textContent = 'Digite um único caractere válido para cada recorte marcado.';
      label.focus();
      return;
    }
    const prior = selected.get(character);
    if (prior && glyphSamples(prior).length >= glyphSampleLimit) {
      byId('sampleSummary').textContent = `Selecione até ${glyphSampleLimit} amostras para ${character}.`;
      input.focus();
      return;
    }
    selected.set(character, combineGlyphSamples(prior, reviewedGlyph(card)));
  }
  if (reading) {
    request++;
    stopReading();
  }
  const keep = byId('keepSamples').checked;
  activateGlyphs([...selected], keep, keep && byId('appendVariants').checked);
};

function updateManualCrop() {
  const ctx = manualPhoto.getContext('2d');
  ctx.drawImage(manuscriptImage, 0, 0, manualPhoto.width, manualPhoto.height);
  const [first, second] = cropCorners;
  ctx.strokeStyle = '#5830a3';
  ctx.fillStyle = '#5830a3';
  ctx.lineWidth = Math.max(2, manualPhoto.width * .004);
  if (second) ctx.strokeRect(first.x, first.y, second.x - first.x, second.y - first.y);
  else if (first) ctx.fillRect(first.x - 4, first.y - 4, 8, 8);
  const hasArea = second && Math.abs(second.x - first.x) >= 2 && Math.abs(second.y - first.y) >= 2;
  byId('addCrop').disabled = !hasArea || !validLetter(byId('manualLetter').value);
  byId('manualStatus').textContent = second && !hasArea
    ? 'Marque dois cantos opostos com espaço para a letra.'
    : first && !second ? 'Toque no canto oposto da letra.' : '';
}

manualPhoto.onclick = event => {
  if (!manuscriptImage) return;
  if (cropCorners.length === 2) cropCorners.length = 0;
  const bounds = manualPhoto.getBoundingClientRect();
  cropCorners.push({
    x: Math.max(0, Math.min(manualPhoto.width, (event.clientX - bounds.left) * manualPhoto.width / bounds.width)),
    y: Math.max(0, Math.min(manualPhoto.height, (event.clientY - bounds.top) * manualPhoto.height / bounds.height)),
  });
  updateManualCrop();
};

byId('cropZoom').onchange = event => {
  manualPhoto.style.width = `${event.target.value}%`;
};
byId('manualLetter').oninput = updateManualCrop;
byId('resetCrop').onclick = () => {
  cropCorners.length = 0;
  updateManualCrop();
};

byId('addCrop').onclick = () => {
  const character = validLetter(byId('manualLetter').value);
  if (!character || cropCorners.length !== 2) return;
  const ink = inkColors[byId('inkColor').value] ?? inkColors.navy;
  const glyph = handwriting.manualSample(manuscriptPage, cropCorners, ink);
  if (!glyph) {
    byId('manualStatus').textContent = 'O recorte ficou sem tinta. Marque os cantos ao redor da letra.';
    return;
  }
  const recuts = manualSamples.get(character) ?? [];
  if (recuts.length >= glyphSampleLimit || (recuts.length && recuts.some(sample =>
    sample.baseline === glyph.baseline && glyphPNG(sample.image) === glyphPNG(glyph.image)))) {
    byId('manualStatus').textContent = recuts.length >= glyphSampleLimit
      ? `Já há ${glyphSampleLimit} recortes manuais para ${character} nesta foto.`
      : 'Esse recorte já foi adicionado. Selecione outra ocorrência na foto.';
    return;
  }
  manualSamples.set(character, [...recuts, glyph]);
  byId('manualLetter').value = '';
  cropCorners.length = 0;
  updateManualCrop();
  byId('manualStatus').textContent = `Recorte de ${character} adicionado.`;
  byId('manuscriptReview').hidden = false;
  showSampleCards();
  byId('sampleSummary').textContent = 'Confira os recortes marcados antes de usar as letras.';
};

function rotatePhoto(source, angle) {
  if (!angle) return source;
  const sideways = angle % 180 !== 0;
  const target = canvas(sideways ? source.height : source.width, sideways ? source.width : source.height);
  const ctx = target.getContext('2d');
  ctx.translate(target.width / 2, target.height / 2);
  ctx.rotate(angle * Math.PI / 180);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return target;
}

function photoCanvas(image, maxSide = 1600) {
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const source = canvas(Math.max(1, Math.round(image.naturalWidth * scale)), Math.max(1, Math.round(image.naturalHeight * scale)));
  source.getContext('2d').drawImage(image, 0, 0, source.width, source.height);
  return source;
}

function textFromRecognition(lines) {
  return lines.map(parts => parts.map(part => part.tokens.map(token => token.letter).join('')).join(' ')).join('\n');
}

function handwritingReader() {
  return new Worker(new URL('handwriting-worker.js?v=5', document.baseURI), {type: 'module'});
}

function readManuscript(image, current) {
  const source = image instanceof HTMLCanvasElement ? image : photoCanvas(image);
  const page = handwriting.prepare(source);
  manuscriptPage = page;
  manuscriptImage = source;
  manualPhoto.width = source.width;
  manualPhoto.height = source.height;
  byId('manualSamples').hidden = false;
  updateManualCrop();
  byId('goManual').hidden = false;
  if (!navigator.onLine) {
    setStatus('Sem conexão para a leitura automática. Use o recorte manual ou a folha modelo.');
    return;
  }
  const photo = source.getContext('2d').getImageData(0, 0, source.width, source.height);
  const failed = () => {
    if (current !== request) return;
    stopReading();
    setStatus('Não consegui iniciar ou concluir a leitura. Confira a conexão para baixar o modelo ou use a folha modelo.', 'error');
  };

  reading = true;
  byId('cancelReading').hidden = false;
  setStatus('Preparando a IA no seu aparelho. O primeiro download pode demorar.');
  try {
    reader ??= handwritingReader();
    reader.onerror = failed;
    reader.onmessageerror = failed;
    reader.onmessage = ({data}) => {
      if (current !== request) return;
      if (data.failed) {
        failed();
      } else if (data.detecting) {
        setStatus('Localizando as linhas na foto…');
      } else if (data.tooMany) {
        reading = false;
        stopReading();
        setStatus('A foto tem regiões de texto demais. Envie uma parte da página com a escrita principal.', 'error');
      } else if (data.progress) {
        setStatus(`Identificando letras na linha ${data.progress} de ${data.total}…`);
      } else if (data.recognition) {
        reading = false;
        stopReading();
        if (data.angle) {
          manuscriptImage = rotatePhoto(source, data.angle);
          manuscriptPage = handwriting.prepare(manuscriptImage);
          manualPhoto.width = manuscriptImage.width;
          manualPhoto.height = manuscriptImage.height;
          cropCorners.length = 0;
          updateManualCrop();
        }
        recognition = data.recognition;
        if (!recognition.length) {
          setStatus('Nenhuma linha legível encontrada. Confira se a página está inteira, sem reflexo e com as letras em foco, ou use o recorte manual.', 'error');
          return;
        }
        byId('automaticReview').hidden = false;
        byId('transcription').value = textFromRecognition(recognition);
        const uncertain = recognition.flat().reduce((sum, part) =>
          sum + part.tokens.filter(token => token.uncertain).length, 0);
        const letters = recognition.flatMap(line => line.flatMap(part => part.tokens))
          .filter(token => token.letter.trim());
        const weak = letters.filter(token => token.score < .55).length;
        byId('uncertainReview').textContent = weak > letters.length * .25
          ? 'Parte da escrita ficou difícil de ler. Revise o texto ou tente uma foto mais nítida, sem reflexo.'
          : uncertain
          ? `${uncertain === 1 ? 'A IA teve dúvida em 1 caractere' : `A IA teve dúvida em ${uncertain} caracteres`}. Confira o texto reconhecido antes de usar.`
          : '';
        byId('copyTranscription').disabled = !byId('transcription').value.trim();
        byId('manuscriptReview').hidden = false;
        showSampleReview();
        calibrationEvent('review');
        const message = automaticSamples.size
          ? 'Imagem analisada. Confira os recortes das letras antes de aplicar.'
          : 'Texto reconhecido. Use o recorte manual se quiser adicionar letras desta foto.';
        setStatus(data.angle ? 'Orientação corrigida. ' + message : message, automaticSamples.size ? 'success' : 'info');
      }
    };
    reader.postMessage({photo: {width: photo.width, height: photo.height, data: photo.data}}, [photo.data.buffer]);
  } catch {
    failed();
  }
}

byId('readAsManuscript').onclick = () => {
  if (!sourceImage) return;
  byId('sourceMode').value = 'manuscript';
  byId('sourceMode').dispatchEvent(new Event('change'));
  captureSource = sourceImage;
  calibrationEvent('process');
  readManuscript(captureSource, request);
};

updateSourceMode();

// ─── Carregar foto ────────────────────────────────────────────────────────────
function inspectPhoto(image) {
  const hints = [];
  if (Math.min(image.naturalWidth, image.naturalHeight) < 480) {
    hints.push('A foto tem baixa resolução. Uma imagem maior pode melhorar a leitura de letras pequenas.');
  }
  const scale = 128 / Math.max(image.naturalWidth, image.naturalHeight);
  const thumbnail = canvas(Math.max(1, Math.round(image.naturalWidth * scale)), Math.max(1, Math.round(image.naturalHeight * scale)));
  const context = thumbnail.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, thumbnail.width, thumbnail.height);
  context.drawImage(image, 0, 0, thumbnail.width, thumbnail.height);
  const {data} = context.getImageData(0, 0, thumbnail.width, thumbnail.height);
  const values = [];
  for (let i = 0; i < data.length; i += 4) values.push(.2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2]);
  values.sort((first, second) => first - second);
  const sample = quantile => values[Math.floor((values.length - 1) * quantile)];
  if (sample(.85) < 112) hints.push('A foto parece escura. Se puder, refaça com luz uniforme.');
  else if (sample(.95) - sample(.03) < 32) hints.push('O texto tem pouco contraste. Tente melhorar a iluminação e mantenha a câmera firme.');
  return hints.join(' ');
}

function photoFileError(file) {
  if (!file.size) return 'O arquivo está vazio. Escolha outra foto.';
  if (file.size > 25 * 1024 * 1024) return 'A foto excede 25 MB. Reduza o tamanho do arquivo.';
  if (file.type && (!file.type.startsWith('image/') || file.type === 'image/svg+xml')) {
    return 'Escolha uma foto, como JPEG ou PNG.';
  }
  return '';
}

function photoDimensionsError(image) {
  if (image.naturalWidth * image.naturalHeight > 60_000_000) {
    return 'A foto excede 60 megapixels. Reduza a resolução ou envie um recorte.';
  }
  if (Math.min(image.naturalWidth, image.naturalHeight) < 80) {
    return 'A imagem é pequena demais para distinguir as letras. Envie um recorte maior.';
  }
  return '';
}

async function loadCalibrationPhoto(selected) {
  if (!selected) return;
  const quality = byId('photoQuality');
  quality.hidden = true;
  const current = ++request;
  stopReading();
  clearManuscriptReview();
  byId('alignment').hidden = true;
  captureSource = undefined;
  calibrationEvent('capture');
  const manuscript = byId('sourceMode').value === 'manuscript';
  const fileError = photoFileError(selected);
  if (fileError) {
    setStatus(fileError, 'error');
    return;
  }
  const image   = new Image();
  const url     = URL.createObjectURL(selected);
  try {
    image.src = url;
    await image.decode();
    if (current !== request) return;
    const dimensionsError = photoDimensionsError(image);
    if (dimensionsError) {
      setStatus(dimensionsError, 'error');
      return;
    }
    quality.textContent = inspectPhoto(image);
    quality.hidden = !quality.textContent;
    captureSource = photoCanvas(image, manuscript ? 1600 : 1800);
    processCalibration(captureSource, current);
  } catch {
    if (current === request) {
      const message = manuscript ? 'Não consegui abrir ou processar o arquivo. Se for HEIC, PDF ou um arquivo danificado, exporte a página como JPEG ou PNG.' : 'Não consegui abrir a foto. Tente JPEG ou PNG.';
      setStatus(message, 'error');
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

function processCalibration(source, current) {
  calibrationEvent('process');
  if (byId('sourceMode').value === 'manuscript') {
    readManuscript(source, current);
    return;
  }
  sourceImage = source;
  photo.width = source.width;
  photo.height = source.height;
  corners.length = 0;
  byId('alignment').hidden = false;
  setStatus('Foto carregada. Marque os quatro cantos da grade da folha modelo.');
  showPhoto();
  suggestCalibrationCorners(false);
}

function suggestCalibrationCorners(reportFailure) {
  const currentSource = sourceImage;
  const currentRequest = request;
  const previousCorners = corners.slice();
  requestAnimationFrame(() => {
    if (currentRequest !== request || sourceImage !== currentSource
      || corners.length !== previousCorners.length
      || corners.some((corner, i) => corner !== previousCorners[i])) return;
    const rows = Math.ceil(selectedTemplate().length / columns);
    const points = findCalibrationCorners(currentSource, calibrationSheet(), rows);
    if (points && hasTemplateGrid(currentSource.getContext('2d').getImageData(0, 0, photo.width, photo.height),
      gridProjection(points), rows)) {
      corners.splice(0, corners.length, ...points);
      showPhoto();
      setStatus('Cantos sugeridos. Confira a marcação e prossiga ou marque novamente.', 'success');
    } else if (reportFailure) {
      setStatus('A detecção não confirmou a grade. Você pode girar a foto ou marcar os cantos manualmente.');
    }
  });
}

byId('detectCorners').onclick = () => suggestCalibrationCorners(true);

byId('rotateCapture').onclick = () => {
  if (!captureSource) return;
  const current = ++request;
  stopReading();
  clearManuscriptReview();
  captureSource = rotatePhoto(captureSource, 90);
  processCalibration(captureSource, current);
};

for (const id of ['file', 'cameraFile']) {
  byId(id).onchange = event => {
    const selected = event.target.files[0];
    event.target.value = '';
    void loadCalibrationPhoto(selected);
  };
}

const captureZone = byId('captureZone');
captureZone.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  captureZone.classList.add('dragging');
});
captureZone.addEventListener('dragleave', event => {
  if (!captureZone.contains(event.relatedTarget)) captureZone.classList.remove('dragging');
});
captureZone.addEventListener('drop', event => {
  if (!event.dataTransfer.files.length) return;
  event.preventDefault();
  captureZone.classList.remove('dragging');
  if (event.dataTransfer.files.length === 1) void loadCalibrationPhoto(event.dataTransfer.files[0]);
  else setStatus('Envie apenas uma foto por vez.', 'error');
});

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
    setStatus('✔ 4 cantos marcados. Clique em "Extrair para revisão" para continuar.', 'success');
  } else {
    setStatus(`📌 Canto ${corners.length} marcado. Marque o canto ${corners.length + 1}.`, 'info');
  }
};

byId('reset').onclick = () => {
  corners.length = 0;
  showPhoto();
  setStatus('↺ Marcação reiniciada. Toque nos cantos da grade.', 'info');
};

function addKeyboardMarker(surface, redraw) {
  let cursor;
  const moves = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
  function paint() {
    redraw();
    if (!cursor) return;
    const context = surface.getContext('2d');
    const size = Math.max(8, Math.round(surface.width * .013));
    context.save();
    context.strokeStyle = '#28167a';
    context.lineWidth = Math.max(2, size * .15);
    context.shadowColor = '#fff';
    context.shadowBlur = 3;
    context.beginPath();
    context.moveTo(cursor.x - size, cursor.y);
    context.lineTo(cursor.x + size, cursor.y);
    context.moveTo(cursor.x, cursor.y - size);
    context.lineTo(cursor.x, cursor.y + size);
    context.stroke();
    context.restore();
  }
  surface.addEventListener('focus', () => {
    cursor = {x: surface.width / 2, y: surface.height / 2};
    paint();
  });
  surface.addEventListener('blur', () => {
    cursor = undefined;
    if (surface.getClientRects().length) redraw();
  });
  surface.addEventListener('keydown', event => {
    if (!cursor) return;
    const move = Object.hasOwn(moves, event.key) && moves[event.key];
    if (!move && event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (move) {
      const step = event.shiftKey ? 20 : 2;
      cursor.x = Math.max(0, Math.min(surface.width - 1, cursor.x + step * move[0]));
      cursor.y = Math.max(0, Math.min(surface.height - 1, cursor.y + step * move[1]));
    } else {
      const rect = surface.getBoundingClientRect();
      surface.dispatchEvent(new MouseEvent('click', {
        bubbles: true,
        clientX: rect.left + cursor.x * rect.width / surface.width,
        clientY: rect.top + cursor.y * rect.height / surface.height,
      }));
    }
    paint();
  });
}

addKeyboardMarker(photo, showPhoto);
addKeyboardMarker(manualPhoto, updateManualCrop);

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

function cropGlyph(image, index, project, inkRGB, rows) {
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

// Uma folha pautada comum não tem as divisórias verticais da folha modelo.
function hasTemplateGrid(image, project, rows) {
  const width = columns * cellWidth;
  const height = rows * cellHeight;

  function light(x, y) {
    const [sx, sy] = project(x / width, y / height);
    const px = Math.min(image.width - 1, Math.max(0, Math.round(sx)));
    const py = Math.min(image.height - 1, Math.max(0, Math.round(sy)));
    const offset = (py * image.width + px) * 4;
    const luminance = image.data[offset] * .299 + image.data[offset + 1] * .587 + image.data[offset + 2] * .114;
    return 255 + (luminance - 255) * image.data[offset + 3] / 255;
  }

  function hasLine(position, span, vertical) {
    const at = vertical ? (cross, along) => light(cross, along) : (cross, along) => light(along, cross);
    let matches = 0;
    const samples = 32;
    for (let i = 1; i <= samples; i++) {
      const along = span * i / (samples + 1);
      const paper = (at(position - 8, along) + at(position + 8, along)) / 2;
      let stroke = 255;
      for (let offset = -5; offset <= 5; offset++) stroke = Math.min(stroke, at(position + offset, along));
      if (paper - stroke >= 20) matches++;
    }
    return matches >= samples * .65;
  }

  const vertical = Array.from({length: columns - 1}, (_, i) => hasLine((i + 1) * cellWidth, height, true));
  const horizontal = Array.from({length: rows - 1}, (_, i) => hasLine((i + 1) * cellHeight, width, false));
  return vertical.filter(Boolean).length >= 6 && horizontal.filter(Boolean).length >= 6;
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

    const symbols = selectedTemplate();
    const rows = Math.ceil(symbols.length / columns);
    if (!hasTemplateGrid(image, project, rows)) {
      setStatus('Não encontrei a grade da folha modelo. Se a foto for de um caderno, toque em “Ler esta foto como texto manuscrito”.', 'error');
      return;
    }

    const extracted = symbols
      .map((ch, i) => [ch, cropGlyph(image, i, project, ink, rows)])
      .filter(([, g]) => g);

    if (!extracted.length) {
      setStatus('❌ Nenhuma letra encontrada. Confira a marcação e use uma foto mais clara.', 'error');
      return;
    }

    automaticSamples = new Map(extracted.map(([character, sample]) => [character, {...sample, suggested: true}]));
    byId('manuscriptReview').hidden = false;
    showSampleCards();
    setStatus('Grade processada. Confira os caracteres antes de aplicar.');
    calibrationEvent('review');
  });
};

function updateAppendVariants() {
  byId('appendVariantsOption').hidden = byId('keepSamplesOption').hidden || !byId('keepSamples').checked;
}

byId('keepSamples').addEventListener('change', updateAppendVariants);

function clearActiveHandwriting() {
  glyphs.clear();
  byId('keepSamplesOption').hidden = true;
  byId('keepSamples').checked = false;
  byId('appendVariants').checked = false;
  updateAppendVariants();
  byId('saveFontForm').hidden = true;
  byId('glyphPreview').hidden = true;
  byId('status').hidden = true;
  byId('step1').classList.remove('step-card--done');
  byId('badge1').textContent = 'Pendente';
  byId('badge1').className = 'step-badge step-badge--todo';
  savedFont.onchange();
}

function activateGlyphs(extracted, keep = byId('keepSamples').checked, append = false) {
  if (!keep) glyphs.clear();
  extracted.forEach(([ch, glyph]) => {
    if (!glyphs.has(ch)) glyphs.set(ch, glyph);
    else if (append) glyphs.set(ch, combineGlyphSamples(glyphs.get(ch), glyph));
  });
  byId('keepSamplesOption').hidden = false;
  updateAppendVariants();
  byId('saveFontForm').hidden = false;
  savedFont.onchange();
  calibrationEvent('finish');
  byId('replacementPanel').hidden = false;


  byId('alignment').hidden = true;
  updateActiveFontStatus();
  setStepDone('step1', 'badge1');
  showGlyphPreview();
  render();
  document.dispatchEvent(new Event('traco:glyphs'));
}

const fontLibraryKey = 'traco.font-library.v1';
const savedFont = byId('savedFont');
const fontStatus = byId('fontStatus');
const loadFont = byId('loadFont');

function savedFonts() {
  try {
    const fonts = JSON.parse(localStorage.getItem(fontLibraryKey) ?? '[]');
    return Array.isArray(fonts) ? fonts.filter(font => typeof font?.name === 'string') : [];
  } catch {
    return [];
  }
}

function showSavedFonts(selected = savedFont.value) {
  const fonts = savedFonts().sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  savedFont.replaceChildren(new Option(fonts.length ? 'Selecione uma fonte' : 'Nenhuma fonte salva', ''));
  for (const {name} of fonts) savedFont.add(new Option(name, name));
  if (fonts.some(font => font.name === selected)) savedFont.value = selected;
  savedFont.disabled = !fonts.length;
  savedFont.onchange();
}

savedFont.onchange = () => {
  byId('savedFontEditor').hidden = true;
  for (const id of ['loadFont', 'renameFont', 'duplicateFont', 'deleteFont']) byId(id).disabled = !savedFont.value;
  byId('updateSavedFont').disabled = !savedFont.value || !glyphs.size;
};

byId('saveFontForm').onsubmit = event => {
  event.preventDefault();
  const nameInput = byId('fontName');
  const name = nameInput.value.trim().normalize('NFC');
  if (!name || !glyphs.size) {
    fontStatus.textContent = 'Ative uma caligrafia e digite um nome para salvar.';
    return;
  }
  try {
    const fonts = savedFonts();
    if (fonts.some(font => font.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) {
      fontStatus.textContent = 'Já existe uma fonte com esse nome. Escolha outro nome para guardar as duas.';
      return;
    }
    const samples = captureFont();
    localStorage.setItem(fontLibraryKey, JSON.stringify([...fonts, {name, samples}]));
    showSavedFonts(name);
    rememberFont(name);
    nameInput.value = '';
    fontStatus.textContent = `Fonte “${name}” salva neste navegador.`;
    byId('calibrationSaveStatus').textContent = fontStatus.textContent;
  } catch {
    fontStatus.textContent = 'Não foi possível salvar. Verifique se o navegador permite armazenar dados e tem espaço disponível.';
  }
};

loadFont.onclick = async () => {
  const name = savedFont.value;
  if (!name) return;
  const current = ++request;
  stopReading();
  loadFont.disabled = true;
  try {
    const font = savedFonts().find(item => item.name === name);
    if (!font?.samples.length) throw new Error('Fonte indisponível');
    const samples = await restoreFont(font.samples);
    if (current !== request) return;
    clearManuscriptReview();
    captureSource = undefined;
    calibrationEvent('prepare');
    activateGlyphs(samples, false);
    rememberFont(name);
    setStatus(`Fonte “${name}” ativa. Você já pode escrever e exportar.`, 'success');
    fontStatus.textContent = `Fonte “${name}” carregada.`;
    byId('savedFontEditor').hidden = false;
  } catch {
    if (current === request) fontStatus.textContent = 'Não foi possível carregar essa fonte.';
  } finally {
    loadFont.disabled = !savedFont.value;
  }
};

function changeSavedFont(action) {
  const name = savedFont.value;
  const fonts = savedFonts();
  const font = fonts.find(item => item.name === name);
  if (!font) return;
  let nextName = '';
  let nextFonts = fonts.filter(item => item !== font);
  if (action === 'delete') {
    if (!window.confirm(`Excluir a fonte “${name}” da biblioteca deste navegador?`)) return;
  } else {
    const answer = window.prompt(action === 'rename' ? 'Novo nome da fonte' : 'Nome da cópia', action === 'rename' ? name : `${name.slice(0, 52)} (cópia)`);
    if (answer === null) return;
    nextName = answer.trim().normalize('NFC');
    if (!nextName || nextName.length > 60 || fonts.some(item => (action !== 'rename' || item !== font)
      && item.name.toLocaleLowerCase('pt-BR') === nextName.toLocaleLowerCase('pt-BR'))) {
      fontStatus.textContent = 'Digite um nome único de até 60 caracteres.';
      return;
    }
    if (action === 'duplicate') nextFonts = fonts;
    nextFonts = [...nextFonts, {...font, name: nextName}];
  }
  try {
    localStorage.setItem(fontLibraryKey, JSON.stringify(nextFonts));
    showSavedFonts(nextName);
    if (nextName) rememberFont(nextName);
    fontStatus.textContent = nextName ? `Fonte “${nextName}” guardada.` : `Fonte “${name}” excluída.`;
  } catch {
    fontStatus.textContent = 'Não foi possível atualizar a biblioteca.';
  }
}

byId('renameFont').onclick = () => changeSavedFont('rename');
byId('duplicateFont').onclick = () => changeSavedFont('duplicate');
byId('deleteFont').onclick = () => changeSavedFont('delete');
byId('updateSavedFont').onclick = () => {
  const name = savedFont.value;
  if (!name || !glyphs.size || !window.confirm(`Substituir as amostras da fonte “${name}” pelas amostras ativas?`)) return;
  const fonts = savedFonts();
  const index = fonts.findIndex(font => font.name === name);
  if (index === -1) return;
  try {
    fonts[index] = {...fonts[index], samples: captureFont()};
    localStorage.setItem(fontLibraryKey, JSON.stringify(fonts));
    rememberFont(name);
    fontStatus.textContent = `Amostras da fonte “${name}” atualizadas.`;
  } catch {
    fontStatus.textContent = 'Não foi possível atualizar as amostras.';
  }
};

try {
  showSavedFonts();
} catch {
  fontStatus.textContent = 'O navegador não disponibilizou as fontes salvas.';
}

// ─── Prévia dos glifos ────────────────────────────────────────────────────────
function updateActiveFontStatus() {
  const count = glyphs.size === 1 ? '1 caractere extraído' : `${glyphs.size} caracteres extraídos`;
  const total = [...glyphs.values()].reduce((sum, glyph) => sum + glyphSamples(glyph).length, 0);
  const detail = total > glyphs.size ? ` ${total} amostras ao todo.` : '';
  setStatus(`✅ ${count}! Sua letra está ativa.${detail}`, 'success');
}

function updateGlyphVariants(character, samples, removedIndex) {
  const {image, baseline} = samples[0];
  glyphs.set(character, {image, baseline, variants: samples.slice(1)});
  showGlyphPreview();
  const group = [...byId('glyphGrid').children].find(cell => cell.dataset.character === character);
  const controls = group.querySelectorAll('button');
  const focus = controls[Math.min(removedIndex * 2, controls.length - 1)] ?? byId('glyphPreview').querySelector('summary');
  focus.focus({preventScroll: true});
  updateActiveFontStatus();
  render();
  document.dispatchEvent(new Event('traco:glyphs'));
}

function showGlyphPreview() {
  const grid = byId('glyphGrid');
  grid.replaceChildren();
  for (const [character, glyph] of glyphs) {
    const group = document.createElement('div');
    group.className = 'glyph-cell';
    group.dataset.character = character;
    const label = document.createElement('strong');
    label.textContent = character;
    group.append(label);
    const samples = glyphSamples(glyph);
    for (const [index, sample] of samples.entries()) {
      const card = document.createElement('div');
      card.className = 'glyph-variant';
      const image = document.createElement('img');
      image.src = glyphPNG(sample.image);
      image.alt = index === 0 ? `${character}, amostra principal` : `${character}, alternativa ${index}`;
      card.append(image);
      if (samples.length > 1) {
        if (index > 0) {
          const promote = document.createElement('button');
          promote.type = 'button';
          promote.textContent = 'Tornar principal';
          promote.setAttribute('aria-label', `Tornar principal: ${character}, alternativa ${index}`);
          promote.onclick = () => updateGlyphVariants(character,
            [sample, ...samples.filter((_, i) => i !== index)], 0);
          card.append(promote);
        }
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = 'Remover';
        remove.setAttribute('aria-label', `Remover amostra ${index + 1} de ${character}`);
        remove.onclick = () => updateGlyphVariants(character, samples.filter((_, i) => i !== index), index);
        card.append(remove);
      }
      group.append(card);
    }
    grid.append(group);
  }
  byId('glyphPreview').hidden = false;
}

// ─── Render ───────────────────────────────────────────────────────────────────
const pageModels = {
  a4: {label: 'A4', width: 210, height: 297, ruling: 'plain', margin: 18},
  college: {label: 'Universitário', width: 200, height: 275, ruling: 'lined', margin: 20},
  school: {label: 'Escolar', width: 148, height: 210, ruling: 'lined', margin: 16},
  grid: {label: 'Quadriculado', width: 148, height: 210, ruling: 'grid', margin: 15},
  dots: {label: 'Pontilhado', width: 148, height: 210, ruling: 'dots', margin: 15},
};

const renderedInk = new WeakMap();

function evenInk(source, ink) {
  const previous = renderedInk.get(source);
  if (previous?.ink === ink) return previous.image;

  const image = canvas(source.width, source.height);
  const ctx = image.getContext('2d');
  ctx.drawImage(source, 0, 0);
  const pixels = ctx.getImageData(0, 0, image.width, image.height);
  const data = pixels.data;
  const histogram = new Uint32Array(256);
  let count = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 8) continue;
    histogram[data[i]]++;
    count++;
  }

  // Equaliza os traços principais e conserva a transparência das bordas.
  let reference = 255;
  let remaining = Math.ceil(count * .35);
  while (reference > 8 && remaining > histogram[reference]) {
    remaining -= histogram[reference--];
  }
  const gain = 255 / reference;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = ink[0];
    data[i + 1] = ink[1];
    data[i + 2] = ink[2];
    data[i + 3] *= gain;
  }
  ctx.putImageData(pixels, 0, 0);
  renderedInk.set(source, {ink, image});
  return image;
}

const inkWeights = new WeakMap();
const balancedInk = new WeakMap();

function inkStrokeWidth(image) {
  if (inkWeights.has(image)) return inkWeights.get(image);
  const {width, height} = image;
  const {data} = image.getContext('2d').getImageData(0, 0, width, height);
  const solid = (x, y) => x >= 0 && y >= 0 && x < width && y < height && data[(y * width + x) * 4 + 3] >= 128;
  let area = 0;
  let edge = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!solid(x, y)) continue;
      area++;
      edge += Number(!solid(x-1, y)) + Number(!solid(x+1, y)) + Number(!solid(x, y-1)) + Number(!solid(x, y+1));
    }
  }
  const weight = edge ? 2 * area / edge : 0;
  inkWeights.set(image, weight);
  return weight;
}

function balanceInkWeight(source, target) {
  const measured = inkStrokeWidth(source);
  if (!target || measured <= target * 1.18) return source;
  const radius = Math.min(4, measured * .36, (measured - target) * .55);
  const cached = balancedInk.get(source);
  if (cached?.radius === radius) return cached.image;

  const {width, height} = source;
  const original = source.getContext('2d').getImageData(0, 0, width, height);
  const image = canvas(width, height);
  const context = image.getContext('2d');
  const output = context.createImageData(width, height);
  output.data.set(original.data);
  const neighbors = [];
  const reach = Math.ceil(radius);
  for (let y = -reach; y <= reach; y++) {
    for (let x = -reach; x <= reach; x++) {
      const amount = Math.max(0, Math.min(1, radius + 1 - Math.hypot(x, y)));
      if (amount && (x || y)) neighbors.push([x, y, amount]);
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4 + 3;
      const initial = original.data[offset];
      if (!initial) continue;
      let alpha = initial;
      for (const [dx, dy, amount] of neighbors) {
        const sx = x + dx;
        const sy = y + dy;
        const next = sx >= 0 && sx < width && sy >= 0 && sy < height ? original.data[(sy * width + sx) * 4 + 3] : 0;
        alpha = Math.min(alpha, initial + (next - initial) * amount);
      }
      output.data[offset] = Math.max(initial * .16, alpha);
    }
  }
  context.putImageData(output, 0, 0);
  balancedInk.set(source, {radius, image});
  return image;
}

function render(demo) {
  const pages = demo?.target ?? byId('pages');
  const samples = demo?.samples ?? glyphs;
  const figures = demo ? demo.figures ?? new Map() : documentImages.active;
  pages.replaceChildren();

  const previewSettings = demo?.paperSettings;
  const setting = (name, fallback) => previewSettings?.[name] ?? (demo ? fallback : byId(name).value);
  const size = Number(setting('size', '25'));
  const paperStyle = setting('paper', 'lined');
  const model = demo?.compact ? {width: 90, height: 62, margin: 7}
    : pageModels[setting('pageModel', 'a4')] ?? pageModels.a4;
  const landscape = setting('pageOrientation', 'portrait') === 'landscape';
  const width = landscape ? model.height : model.width;
  const height = landscape ? model.width : model.height;
  if (!demo) byId('printPageFormat').textContent = `@page { size: ${width}mm ${height}mm; margin: 0; }`;
  pages.style.setProperty('--print-width', `${width}mm`);
  pages.style.setProperty('--print-height', `${height}mm`);
  const inkKey = setting('inkColor', 'navy');
  const paperKey = setting('paperColor', 'cream');
  const bgColor = paperColors[paperKey] ?? '#fffefa';
  const rulingColors = {slate: '#9aa6b6', blue: '#8bb2df', rose: '#d09aaa', green: '#8ebca5'};
  const rulerColor = rulingColors[setting('rulingColor', 'auto')] ?? lineColors[paperKey] ?? '#dee4ef';
  const inkHex = inkColors[inkKey] ?? inkColors.navy;
  const inkCSS = `rgb(${inkHex.join(',')})`;
  const guideGap = Number(setting('rulingSpacing', 'auto')) * 96 / 25.4;
  const line = (paperStyle === 'lined' && guideGap >= 18 && guideGap) || size * Number(setting('lineSpacing', '1.38'));
  const letterGap = size * Number(setting('letterSpacing', '0'));
  const missing    = new Set();
  const marginSetting = setting('pageMargin', 'model');
  const margin = Math.round((marginSetting === 'model' ? model.margin : Number(marginSetting)) * 96 / 25.4);
  const wordSpacing = Number(setting('wordSpacing', '1'));
  const pageWidth  = Math.round(width * 96 / 25.4);
  const pageHeight = Math.round(height * 96 / 25.4);
  const limit      = pageWidth - margin;
  const sampleScale = size * .9 / (cellHeight - labelHeight - 8);
  const ascents = [...samples]
    .filter(([character, glyph]) => /^[aceimnorsuvwxz]$/u.test(character) && glyph.baseline > 0)
    .map(([, glyph]) => glyph.baseline * sampleScale)
    .sort((a, b) => a - b);
  const typicalAscent = ascents.length >= 3 ? ascents[Math.floor(ascents.length / 2)] : size * .38;

  let ctx, x, y;
  const draft = (demo?.text ?? byId('draft').value).normalize('NFC').replaceAll('\t', '    ');
  const explicitLines = draft.split(/[\n↡]/u).length;
  const manyBreaks = (draft.match(/↡/gu)?.length ?? 0) >= 8;
  const resolution = demo?.exportDpi ? demo.exportDpi / 96 : demo?.paperThumbnail ? .3
    : demo?.compact ? 2 : previewSettings || explicitLines > 180 || draft.length > 16000 || manyBreaks ? 1 : 2;
  const skippedPageContext = demo?.pageNumbers && canvas(1, 1).getContext('2d');
  let logicalPages = 0;
  let drawPage = true;
  let pageLimitReached = false;

  function newPage() {
    if ((!demo || demo.maxPages !== undefined) && logicalPages >= (demo?.maxPages ?? 60)) {
      pageLimitReached = true;
      return;
    }
    logicalPages++;
    drawPage = !skippedPageContext || demo.pageNumbers.has(logicalPages);
    if (drawPage) {
      const pixelsWide = demo?.exportDpi ? Math.round(width * demo.exportDpi / 25.4) : Math.round(pageWidth * resolution);
      const pixelsHigh = demo?.exportDpi ? Math.round(height * demo.exportDpi / 25.4) : Math.round(pageHeight * resolution);
      const page = canvas(pixelsWide, pixelsHigh);
      page.className = 'page';
      page.setAttribute('aria-label', `Página ${logicalPages}`);
      page.dataset.pageNumber = logicalPages;
      pages.append(page);
      ctx = page.getContext('2d');
      ctx.scale(demo?.exportDpi ? pixelsWide / pageWidth : resolution,
        demo?.exportDpi ? pixelsHigh / pageHeight : resolution);

      // Fundo
      if (!demo?.transparent) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, pageWidth, pageHeight);
      }

      // Pauta
      if (paperStyle === 'lined') {
        ctx.strokeStyle = rulerColor;
        ctx.lineWidth   = 0.8;
        for (let bl = margin + size; bl <= pageHeight - margin; bl += line) {
          ctx.beginPath(); ctx.moveTo(margin, bl + 5); ctx.lineTo(limit, bl + 5); ctx.stroke();
        }
      } else if (paperStyle === 'grid') {
        ctx.strokeStyle = rulerColor;
        const step = guideGap || size * 0.95;
        const millimeterGrid = setting('rulingSpacing', 'auto') === '1';
        for (let column = 0; margin + column * step <= limit; column++) {
          const xGrid = margin + column * step;
          ctx.lineWidth = millimeterGrid && column % 10 !== 0 ? .32 : .6;
          ctx.beginPath(); ctx.moveTo(xGrid, margin); ctx.lineTo(xGrid, pageHeight - margin); ctx.stroke();
        }
        for (let row = 0; margin + row * step <= pageHeight - margin; row++) {
          const yGrid = margin + row * step;
          ctx.lineWidth = millimeterGrid && row % 10 !== 0 ? .32 : .6;
          ctx.beginPath(); ctx.moveTo(margin, yGrid); ctx.lineTo(limit, yGrid); ctx.stroke();
        }
      } else if (paperStyle === 'dots') {
        ctx.fillStyle = rulerColor;
        const step = guideGap || 19;
        for (let gy = margin; gy <= pageHeight - margin; gy += step) {
          for (let gx = margin; gx <= limit; gx += step) {
            ctx.fillRect(gx, gy, 1.5, 1.5);
          }
        }
      }

      if (model.margin >= 16 && model.ruling === 'lined' && paperStyle === 'lined') {
        ctx.strokeStyle = '#ce9b9b';
        ctx.beginPath();
        ctx.moveTo(margin - 9, margin);
        ctx.lineTo(margin - 9, pageHeight - margin);
        ctx.stroke();
      }

    } else {
      ctx = skippedPageContext;
    }

    const example = `600 ${size}px "Caveat Traço", cursive`;
    ctx.font = samples.size ? `italic ${size}px Georgia, serif` : example;
    const xHeight = ctx.measureText('x').actualBoundingBoxAscent || size * .5;
    const fittedSize = Math.max(size * .58, Math.min(size * 1.1, size * typicalAscent / xHeight));
    if (samples.size) ctx.font = `italic ${fittedSize}px Georgia, serif`;
    ctx.fillStyle = inkCSS;
    y = margin + size;
    x = margin;
  }

  function nextLine() {
    x  = margin;
    y += line;
    if (y > pageHeight - margin) newPage();
  }

  const mode = demo?.demoVariation ?? setting('variationMode', 'uniform');
  const variable = mode === 'natural' || mode === 'custom';
  const alternateSamples = mode === 'custom' && setting('variationSamples', 'off') === 'on';
  const strength = id => variable ? mode === 'natural' ? 1 : Number(setting(id, '1')) : 0;
  const tilt = strength('variationTilt') * .035;
  const baselineShift = strength('variationBaseline') * size * .055;
  const sizeShift = mode === 'custom' ? strength('variationSize') * .045 : 0;
  const spacingShift = strength('variationSpacing') * size * .025;
  const inkShift = mode === 'custom' ? strength('variationInk') * .065 : 0;
  let supportOpacity;
  function matchedSupportOpacity() {
    if (supportOpacity !== undefined) return supportOpacity;
    const strokes = [...samples.values()].slice(0, 12);
    const buffer = canvas(1, 1);
    const context = buffer.getContext('2d', {willReadFrequently: true});
    const values = [];
    for (const {image} of strokes) {
      buffer.width = Math.max(1, Math.ceil(image.width * sampleScale));
      buffer.height = Math.max(1, Math.ceil(image.height * sampleScale));
      context.drawImage(evenInk(image, inkHex), 0, 0, image.width * sampleScale, image.height * sampleScale);
      const {data} = context.getImageData(0, 0, buffer.width, buffer.height);
      let coverage = 0;
      let pixels = 0;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 96) continue;
        coverage += data[i];
        pixels++;
      }
      if (pixels) values.push(coverage / (pixels * 255));
    }
    values.sort((a, b) => a - b);
    supportOpacity = Math.max(.58, values[Math.floor(values.length / 2)] ?? 1);
    return supportOpacity;
  }
  const occurrences = new Map();
  const fallbackWidths = new Map();
  const supportGlyphs = new Map();
  let position = 0;

  const strokeWeights = [...samples].filter(([character]) => /\p{L}/u.test(character))
    .map(([, glyph]) => inkStrokeWidth(evenInk(glyph.image, inkHex))).filter(weight => weight > 0).sort((a, b) => a - b);
  const typicalStroke = strokeWeights.length > 1 ? strokeWeights[Math.floor((strokeWeights.length - 1) / 2)] : 0;

  function metrics(character) {
    const place = position++;
    let primary = samples.get(character);
    let accent;
    if (!primary) {
      const [base, mark, extra] = character.normalize('NFD');
      if (!extra && ['̀','́','̂','̃','̈','̧'].includes(mark)) {
        primary = samples.get(base);
        if (primary) accent = mark;
      }
    }
    if (!primary) {
      let width = fallbackWidths.get(character);
      if (width === undefined) {
        width = Math.max(size * .25, ctx.measureText(character).width) + size * .045;
        fallbackWidths.set(character, width);
      }
      return {width: character.trim() ? width : width * wordSpacing + (spacingShift ? spacingShift * variationValue(place, character, 7) : 0)};
    }
    let glyph = primary;
    if (!accent && alternateSamples && primary.variants?.length) {
      const count = occurrences.get(character) ?? 0;
      const match = count % (primary.variants.length + 1);
      glyph = match ? primary.variants[match - 1] : primary;
      occurrences.set(character, count + 1);
    }
    const scale = sampleScale * (1 + (sizeShift ? sizeShift * variationValue(place, character, 13) : 0));
    const drawWidth = glyph.image.width * scale;
    return {
      glyph: balanceInkWeight(evenInk(glyph.image, inkHex), typicalStroke),
      accent,
      baseline: glyph.baseline * scale + (baselineShift ? baselineShift * variationValue(place, character, 29) : 0),
      height: glyph.image.height * scale,
      drawWidth,
      width: Math.max(1, drawWidth + size * .07 + (spacingShift ? spacingShift * variationValue(place, character, 7) : 0)),
      angle: tilt ? tilt * variationValue(place, character, 37) : 0,
      opacity: inkShift ? 1 - inkShift * (variationValue(place, character, 53) + 1) / 2 : 1,
    };
  }

  function paintAccent(letter) {
    const middle = letter.drawWidth / 2;
    const radius = Math.max(1.4, Math.min(size * .135, letter.drawWidth * .33));
    const top = -letter.baseline - size * .10;
    ctx.strokeStyle = inkCSS;
    ctx.lineWidth = Math.max(.65, size * .044);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    switch (letter.accent) {
      case '́': ctx.moveTo(middle - radius * .55, top); ctx.lineTo(middle + radius * .55, top - radius); break;
      case '̀': ctx.moveTo(middle - radius * .55, top - radius); ctx.lineTo(middle + radius * .55, top); break;
      case '̂': ctx.moveTo(middle - radius, top); ctx.lineTo(middle, top - radius); ctx.lineTo(middle + radius, top); break;
      case '̃':
        ctx.moveTo(middle - radius, top);
        ctx.bezierCurveTo(middle - radius * .35, top - radius * 1.7,
          middle + radius * .25, top + radius * .8, middle + radius, top - radius * .5);
        break;
      case '̈':
        ctx.moveTo(middle - radius * .65, top - radius * .25);
        ctx.lineTo(middle - radius * .65, top - radius * .25 + .15);
        ctx.moveTo(middle + radius * .65, top - radius * .25);
        ctx.lineTo(middle + radius * .65, top - radius * .25 + .15);
        break;
      case '̧': {
        const bottom = letter.height - letter.baseline;
        ctx.moveTo(middle + radius * .3, bottom);
        ctx.quadraticCurveTo(middle - radius * 1.4, bottom + radius, middle + radius * .35, bottom + radius);
        ctx.quadraticCurveTo(middle + radius, bottom + radius * 2, middle - radius * .55, bottom + radius * 2.2);
        break;
      }
    }
    ctx.stroke();
  }

  function paintSupport(character) {
    if (!samples.size) {
      ctx.fillText(character, x, y);
      return;
    }
    if (!supportGlyphs.has(character)) {
      const factor = 3;
      const width = Math.ceil((fallbackWidths.get(character) + size) * factor);
      const height = Math.ceil(size * 2.5 * factor);
      const inset = size * .45;
      const baseline = size * 1.5;
      const image = canvas(width, height);
      const ink = image.getContext('2d', {willReadFrequently: true});
      ink.scale(factor, factor);
      ink.font = ctx.font;
      ink.fillStyle = inkCSS;
      ink.fillText(character, inset, baseline);
      const pixels = ink.getImageData(0, 0, width, height);
      const alpha = Uint8Array.from({length: width * height}, (_, index) => pixels.data[index * 4 + 3]);
      for (let row = 1; row < height - 1; row++) {
        for (let col = 1; col < width - 1; col++) {
          const i = row * width + col;
          if (!alpha[i]) continue;
          const interior = Math.min(alpha[i], alpha[i-1], alpha[i+1], alpha[i-width], alpha[i+width]);
          pixels.data[i * 4 + 3] = alpha[i] * .43 + interior * .57;
        }
      }
      ink.putImageData(pixels, 0, 0);
      supportGlyphs.set(character, {image, width:width / factor, height:height / factor, inset, baseline});
    }
    const support = supportGlyphs.get(character);
    ctx.globalAlpha = matchedSupportOpacity();
    ctx.drawImage(support.image, x - support.inset, y - support.baseline, support.width, support.height);
    ctx.globalAlpha = 1;
  }

  function paintGlyph(letter) {
    if (!drawPage) return;
    if (!letter.accent && !letter.angle && letter.opacity === 1) {
      ctx.drawImage(letter.glyph, x, y - letter.baseline, letter.drawWidth, letter.height);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(letter.angle);
    ctx.globalAlpha = letter.opacity;
    ctx.drawImage(letter.glyph, 0, -letter.baseline, letter.drawWidth, letter.height);
    if (letter.accent) paintAccent(letter);
    ctx.restore();
  }

  const mathEnabled = setting('mathMode', 'off') === 'on';
  let invalidFormulas = 0;
  let reducedFormulas = 0;

  function* layoutTokens() {
    const splitText = /↡|\n|[^\S\n]+|[^\s↡]+/gu;
    const hasMath = mathEnabled && (draft.includes('\\[') || draft.includes('\\('));
    if (!hasMath && !figures.size) {
      yield* draft.match(splitText) ?? [];
      return;
    }
    const lines = draft.split('\n');
    for (const [index, row] of lines.entries()) {
      const imageId = row.trim().match(/^⟦imagem:([a-f0-9-]{36})⟧$/u)?.[1];
      if (imageId && figures.has(imageId)) {
        yield {image: figures.get(imageId)};
        continue;
      }
      if (!hasMath) {
        yield* row.match(splitText) ?? [];
        if (index < lines.length - 1) yield '\n';
        continue;
      }
      const wrapped = row.trim().match(/^\\\[(.+?)\\\]$/u);
      if (wrapped && !row.includes('↡')) {
        try {
          yield {formula: mathLayout.parse(wrapped[1])};
          continue;
        } catch {
          invalidFormulas++;
        }
      } else if (row.trim().startsWith('\\[')) {
        invalidFormulas++;
      }
      let end = 0;
      for (const inline of row.matchAll(/\\\((.+?)\\\)/gu)) {
        yield* row.slice(end, inline.index).match(splitText) ?? [];
        try {
          yield {formula: mathLayout.parse(inline[1]), inline: true};
        } catch {
          invalidFormulas++;
          yield* inline[0].match(splitText) ?? [];
        }
        end = inline.index + inline[0].length;
      }
      yield* row.slice(end).match(splitText) ?? [];
      if (index < lines.length - 1) yield '\n';
    }
  }

  function paintFormula(tree) {
    const block = mathLayout.measure(ctx, tree, size);
    const height = block.ascent + block.descent;
    const padding = size * .18;
    const availableWidth = limit - margin;
    const availableHeight = pageHeight - 2 * margin - 2 * padding;
    const fit = Math.min(1, availableWidth / block.width, availableHeight / height);
    if (fit < .8) reducedFormulas++;
    if (y - size + 2 * padding + height * fit > pageHeight - margin) newPage();
    if (pageLimitReached) return;
    const top = y - size;
    if (drawPage) {
      ctx.save();
      ctx.translate(margin, top + padding);
      ctx.scale(fit, fit);
      ctx.fillStyle = inkCSS;
      ctx.strokeStyle = inkCSS;
      block.draw(ctx, 0, block.ascent);
      ctx.restore();
    }
    x = margin;
    const rows = Math.max(1, Math.ceil((height * fit + 2 * padding) / line));
    y += rows * line;
  }

  function paintDocumentImage({source, width, align}) {
    const pictureWidth = (limit - margin) * width / 100;
    const ratio = source.naturalHeight / source.naturalWidth;
    const padding = size * .24;
    const maxHeight = pageHeight - 2 * margin - 2 * padding;
    const pictureHeight = Math.min(pictureWidth * ratio, maxHeight);
    const fitWidth = pictureHeight / ratio;
    if (y - size + pictureHeight + 2 * padding > pageHeight - margin + .01) newPage();
    if (pageLimitReached) return;
    const left = align === 'right' ? limit - fitWidth
      : align === 'center' ? (margin + limit - fitWidth) / 2 : margin;
    if (drawPage) ctx.drawImage(source, left, y - size + padding, fitWidth, pictureHeight);
    x = margin;
    y += line * Math.max(1, Math.ceil((pictureHeight + 2 * padding) / line));
  }

  function paintInlineFormula(tree) {
    const block = mathLayout.measure(ctx, tree, size * .86);
    const fit = Math.min(1, (limit - margin) / block.width,
      size * .83 / block.ascent, Math.max(size * .22, line - size) / block.descent);
    if (fit < .8) reducedFormulas++;
    const width = block.width * fit;
    if (x + width > limit && x > margin) nextLine();
    if (y > pageHeight - margin) newPage();
    if (pageLimitReached) return;
    if (drawPage) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(fit, fit);
      ctx.fillStyle = inkCSS;
      ctx.strokeStyle = inkCSS;
      block.draw(ctx, 0, 0);
      ctx.restore();
    }
    x += width;
  }

  newPage();

  renderText: for (const token of layoutTokens()) {
    if (pageLimitReached) break;
    if (token === '↡') { newPage(); continue; }
    if (token === '\n') { nextLine(); continue; }
    if (typeof token === 'object') {
      if (token.image) paintDocumentImage(token.image);
      else if (token.inline) paintInlineFormula(token.formula);
      else paintFormula(token.formula);
      continue;
    }
    if (y > pageHeight - margin) newPage();
    if (pageLimitReached) break;
    const letters = Array.from(token, ch => ({character: ch, ...metrics(ch)}));
    if (token.trim() && letterGap) {
      for (let i = 0; i < letters.length - 1; i++) letters[i].width += letterGap;
    }
    const tokenWidth  = letters.reduce((s, l) => s + l.width, 0);
    if (token.trim() && x > margin && x + tokenWidth > limit && tokenWidth <= limit - margin) nextLine();
    for (const letter of letters) {
      if (x + letter.width > limit) nextLine();
      if (pageLimitReached) break renderText;
      if (letter.glyph) {
        paintGlyph(letter);
      } else if (letter.character.trim()) {
        missing.add(letter.character);
        if (drawPage) paintSupport(letter.character);
      }
      x += letter.width;
    }
  }

  if (demo) {
    if (skippedPageContext) pages.dataset.logicalPages = logicalPages;
    return !pageLimitReached;
  }
  byId('mathRenderStatus').textContent = [
    invalidFormulas ? `${invalidFormulas} bloco(s) matemático(s) com sintaxe inválida aparecem como texto.` : '',
    reducedFormulas ? 'Algumas expressões foram reduzidas para caber na folha.' : '',
  ].filter(Boolean).join(' ');
  const count = pages.children.length;
  byId('pageCount').textContent = `${count} ${count === 1 ? 'página' : 'páginas'} · ${model.label}`;
  byId('pageRenderStatus').textContent = pageLimitReached
    ? 'O documento passa de 60 páginas. Reduza o texto ou divida o projeto antes de exportar.' : '';
  byId('png').disabled = pageLimitReached;
  byId('print').disabled = pageLimitReached;
  const selector = byId('activePage');
  const selectedPage = Math.min(Number(selector.value) || 1, count);
  if (selector.options.length !== count) {
    selector.replaceChildren(...Array.from({length: count}, (_, index) => new Option(String(index + 1), index + 1)));
  }
  selector.value = String(selectedPage);
  byId('pageNavigation').hidden = count < 2;
  showDocumentPage();
  const activeSource = samples.size ? 'Caligrafia própria' : 'Fonte de exemplo · Caveat';
  byId('editorHandwriting').textContent = activeSource;
  byId('previewSource').textContent = activeSource;
  byId('missing').textContent = samples.size && missing.size
    ? `Caracteres completados com a fonte de apoio: ${[...missing].join(' ')}.`
    : '';
}

function showDocumentPage() {
  const selector = byId('activePage');
  const current = Number(selector.value);
  const pages = byId('pages');
  for (const [index, page] of [...pages.children].entries()) {
    page.classList.toggle('inactive-page', index + 1 !== current);
  }
  byId('previousPage').disabled = current <= 1;
  byId('nextPage').disabled = current >= pages.children.length;
  byId('png').textContent = pages.children.length === 1 ? 'Baixar PNG' : `PNG da página ${current}`;
  document.dispatchEvent(new Event('traco:page-rendered'));
}

byId('activePage').onchange = showDocumentPage;
for (const [id, step] of [['previousPage', -1], ['nextPage', 1]]) {
  byId(id).onclick = () => {
    const selector = byId('activePage');
    selector.value = String(Number(selector.value) + step);
    showDocumentPage();
  };
}

// ─── Agenda render ────────────────────────────────────────────────────────────
let renderFrame;
function scheduleRender() {
  cancelAnimationFrame(renderFrame);
  renderFrame = requestAnimationFrame(() => render());
}
byId('draft').oninput      = scheduleRender;
byId('size').onchange      = scheduleRender;
byId('paper').onchange     = scheduleRender;
byId('pageModel').onchange = () => {
  byId('paper').value = pageModels[byId('pageModel').value].ruling;
  render();
};
byId('inkColor').onchange  = scheduleRender;
byId('paperColor').onchange = scheduleRender;
byId('lineSpacing').onchange = scheduleRender;
byId('letterSpacing').onchange = scheduleRender;
for (const id of ['pageMargin', 'pageOrientation', 'wordSpacing', 'rulingColor', 'rulingSpacing']) byId(id).onchange = scheduleRender;

let replacementRequest = 0;
let replacementReader;
const replacementStatus = byId('replacementStatus');
const replacementText = byId('replacementText');

byId('replacementFile').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  const current = ++replacementRequest;
  replacementReader?.terminate();
  replacementReader = undefined;
  byId('replacementReview').hidden = true;
  replacementText.value = '';
  if (!navigator.onLine) {
    replacementStatus.textContent = 'Conecte-se à internet para ler o texto da foto.';
    return;
  }
  const fileError = photoFileError(file);
  if (fileError) {
    replacementStatus.textContent = fileError;
    return;
  }
  replacementStatus.textContent = 'Lendo a folha no seu aparelho…';

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (current !== replacementRequest) return;
    const dimensionsError = photoDimensionsError(image);
    if (dimensionsError) {
      replacementStatus.textContent = dimensionsError;
      return;
    }
    const source = photoCanvas(image);
    const photo = source.getContext('2d').getImageData(0, 0, source.width, source.height);
    const worker = handwritingReader();
    replacementReader = worker;
    const fail = message => {
      worker.terminate();
      if (current === replacementRequest) {
        replacementReader = undefined;
        replacementStatus.textContent = message;
      }
    };
    worker.onerror = worker.onmessageerror = () => fail('A leitura falhou. Confira a conexão ou tente outra imagem.');
    worker.onmessage = ({data}) => {
      if (current !== replacementRequest) return;
      if (data.failed) fail('A leitura falhou. Confira a conexão ou tente outra imagem.');
      else if (data.tooMany) fail('A folha tem muitas regiões de texto. Tente enviar um recorte.');
      else if (data.progress) replacementStatus.textContent = `Lendo linha ${data.progress} de ${data.total}…`;
      else if (data.recognition) {
        worker.terminate();
        replacementReader = undefined;
        replacementText.value = textFromRecognition(data.recognition).slice(0, replacementText.maxLength);
        byId('replacementReview').hidden = !replacementText.value.trim();
        replacementStatus.textContent = replacementText.value.trim()
          ? 'Confira o texto reconhecido antes de aplicá-lo.'
          : 'Nenhum texto legível encontrado. Tente uma foto mais nítida.';
      }
    };
    worker.postMessage({photo: {width: photo.width, height: photo.height, data: photo.data}}, [photo.data.buffer]);
  } catch {
    if (current === replacementRequest) {
      replacementReader?.terminate();
      replacementReader = undefined;
      replacementStatus.textContent = 'Não consegui abrir a imagem. Tente um arquivo JPEG ou PNG.';
    }
  } finally {
    URL.revokeObjectURL(url);
  }
};

byId('useReplacementText').onclick = () => {
  if (!replacementText.value.trim()) return;
  const draft = byId('draft');
  if (draft.value.trim() && !window.confirm('Substituir o texto atual do editor pelo texto desta folha?')) return;
  draft.value = replacementText.value.slice(0, draft.maxLength);
  updateCharCount();
  render();
  document.dispatchEvent(new Event('traco:draft'));
  location.hash = '#step2';
  if (!draft.closest('[hidden]')) draft.focus();
};

const settingsKey = 'traco.defaults.v1';
const recentFontsKey = 'traco.recent-fonts.v1';
const defaultFields = [
  ['pageModel', 'Modelo de página'],
  ['inkColor', 'Cor da tinta'],
  ['lineSpacing', 'Entre linhas'],
  ['letterSpacing', 'Entre letras'],
];
const newSheetDefaults = {
  pageMargin:'model', pageOrientation:'portrait', wordSpacing:'1', rulingColor:'auto', rulingSpacing:'auto',
  mathMode:'off', variationMode:'uniform', variationSamples:'off', variationTilt:'1', variationBaseline:'1',
  variationSize:'1', variationSpacing:'1', variationInk:'0',
};
const sheetFields = ['pageModel', 'paper', 'size', 'paperColor', 'inkColor', 'lineSpacing', 'letterSpacing', ...Object.keys(newSheetDefaults)];
const variationDetails = {
  uniform: 'Usa a amostra principal de cada caractere, com tamanho e tinta constantes.',
  natural: 'Mantém o mesmo recorte para cada letra, com variações sutis de inclinação e espaçamento.',
  custom: 'Escolha quais variações aparecem no documento.',
};

function updateVariationControls() {
  const mode = byId('variationMode').value;
  byId('customVariations').hidden = mode !== 'custom';
  byId('variationHint').textContent = variationDetails[mode];
}

for (const id of Object.keys(newSheetDefaults).filter(key => key.startsWith('variation'))) {
  byId(id).addEventListener('change', () => {
    updateVariationControls();
    scheduleRender();
  });
}
updateVariationControls();
byId('mathMode').addEventListener('change', scheduleRender);
const historyStatus = byId('historyStatus');

function saveGlyph({image, baseline}) {
  return {baseline, png: glyphPNG(image)};
}

function captureFont(source = glyphs) {
  return [...source].map(([character, glyph]) => ({
    character, ...saveGlyph(glyph),
    ...(glyph.variants?.length ? {variants: glyph.variants.map(saveGlyph)} : {}),
  }));
}

async function decodeGlyph({baseline, png}) {
  const source = new Image();
  source.src = png;
  await source.decode();
  const image = canvas(source.naturalWidth, source.naturalHeight);
  image.getContext('2d').drawImage(source, 0, 0);
  return {image, baseline};
}

function restoreFont(samples) {
  return Promise.all(samples.map(async sample => {
    const [primary, ...variants] = await Promise.all([sample, ...(sample.variants ?? []).slice(0, glyphSampleLimit - 1)].map(decodeGlyph));
    return [sample.character, {...primary, variants}];
  }));
}

function applySettings(settings, restoreLegacyPageSettings = false) {
  for (const id of sheetFields) {
    const select = byId(id);
    if ([...select.options].some(option => option.value === settings[id])) select.value = settings[id];
    else if (restoreLegacyPageSettings && Object.hasOwn(newSheetDefaults, id)) select.value = newSheetDefaults[id];
  }
  if (!settings.paper && settings.pageModel && pageModels[settings.pageModel]) {
    byId('paper').value = pageModels[settings.pageModel].ruling;
  }
  updateVariationControls();
}

try {
  applySettings(JSON.parse(localStorage.getItem(settingsKey) ?? '{}'));
} catch {
  byId('settingsStatus').textContent = 'Os ajustes padrão não puderam ser carregados.';
}

for (const [id, label] of defaultFields) {
  const field = document.createElement('label');
  const caption = document.createElement('span');
  caption.className = 'settings-label';
  caption.textContent = label;
  const select = byId(id).cloneNode(true);
  select.id = `default-${id}`;
  select.value = byId(id).value;
  field.append(caption, select);
  byId('defaultControls').append(field);
}

byId('defaultSettings').onsubmit = event => {
  event.preventDefault();
  const settings = Object.fromEntries(defaultFields.map(([id]) => [id, byId(`default-${id}`).value]));
  try {
    localStorage.setItem(settingsKey, JSON.stringify(settings));
    applySettings(settings);
    render();
    byId('settingsStatus').textContent = 'Ajustes padrão salvos.';
  } catch {
    byId('settingsStatus').textContent = 'O navegador não conseguiu salvar os ajustes.';
  }
};

function rememberFont(name) {
  try {
    const recent = JSON.parse(localStorage.getItem(recentFontsKey) ?? '[]');
    localStorage.setItem(recentFontsKey, JSON.stringify([name, ...recent.filter(item => item !== name)].slice(0, 10)));
  } catch {
    historyStatus.textContent = 'O navegador não conseguiu atualizar o histórico de fontes.';
  }
}

function openSheetDatabase() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('traco-history', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('sheets', {keyPath: 'id', autoIncrement: true});
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
}

async function sheetHistory(mode, operation) {
  const db = await openSheetDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('sheets', mode);
      const store = tx.objectStore('sheets');
      const result = operation(store);
      tx.oncomplete = () => resolve(result.result);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function rememberSheet(format, exported) {
  const text = exported?.text ?? byId('draft').value;
  const glyphSource = exported?.samples ?? glyphs;
  if (!text.trim() || !glyphSource.size) return;
  try {
    const settings = exported?.paperSettings ?? Object.fromEntries(sheetFields.map(id => [id, byId(id).value]));
    const sheet = {text, settings, samples: captureFont(glyphSource),
      figures: documentImages.snapshot(text, exported?.figures), format, created: Date.now()};
    await sheetHistory('readwrite', store => {
      const add = store.add(sheet);
      const keys = store.getAllKeys();
      keys.onsuccess = () => {
        for (const key of keys.result.slice(0, -10)) store.delete(key);
      };
      return add;
    });
  } catch {
    byId('fontStatus').textContent = 'A folha não pôde ser guardada no histórico.';
    historyStatus.textContent = 'A folha não pôde ser guardada no histórico.';
  }
}

function historyButton(container, label, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.onclick = action;
  container.append(button);
}

async function reopenSheet(sheet) {
  const draft = byId('draft');
  if (draft.value.trim() && draft.value !== sheet.text && !window.confirm('Abrir esta folha e substituir o texto atual do editor?')) return;
  const current = ++request;
  stopReading();
  try {
    const [samples, figures] = await Promise.all([restoreFont(sheet.samples), documentImages.hydrate(sheet.figures)]);
    if (current !== request) return;
    if (!await studioProjects.flushProject()) {
      historyStatus.textContent = 'O projeto atual não pôde ser salvo. Tente novamente antes de abrir esta folha.';
      return;
    }
    if (current !== request) return;
    document.dispatchEvent(new Event('traco:history-open'));
    clearManuscriptReview();
    applySettings(sheet.settings, true);
    draft.value = sheet.text;
    documentImages.replace(figures);
    updateCharCount();
    if (samples.length) activateGlyphs(samples, false);
    else { clearActiveHandwriting(); render(); }
    location.hash = '#step2';
  } catch {
    historyStatus.textContent = 'Não foi possível reabrir esta folha.';
  }
}

async function showHistory() {
  if (!byId('historyPanel').open || byId('studioGallery').hidden) return;
  const fonts = byId('recentFonts');
  const sheets = byId('recentSheets');
  try {
    const names = JSON.parse(localStorage.getItem(recentFontsKey) ?? '[]');
    const available = new Set(savedFonts().map(font => font.name));
    fonts.replaceChildren();
    for (const name of names.filter(name => available.has(name))) {
      historyButton(fonts, name, () => {
        selectHandwritingSource(true);
        savedFont.value = name;
        savedFont.onchange();
        location.hash = '#step1';
        loadFont.click();
      });
    }
    if (!fonts.children.length) fonts.textContent = 'Nenhuma fonte usada recentemente.';
  } catch {
    fonts.textContent = 'Não foi possível carregar as fontes recentes.';
  }

  try {
    const entries = await sheetHistory('readonly', store => store.getAll());
    sheets.replaceChildren();
    for (const sheet of entries.reverse()) {
      const title = sheet.text.trim().replace(/\s+/gu, ' ').slice(0, 48);
      const date = new Date(sheet.created).toLocaleString('pt-BR', {dateStyle: 'short', timeStyle: 'short'});
      historyButton(sheets, `${title} · ${sheet.format} · ${date}`, () => reopenSheet(sheet));
    }
    if (!sheets.children.length) sheets.textContent = 'Nenhuma folha recente.';
  } catch {
    sheets.textContent = 'Não foi possível carregar as folhas recentes.';
  }
}

byId('historyPanel').addEventListener('toggle', showHistory);
window.addEventListener('hashchange', showHistory);

// ─── Exportar ─────────────────────────────────────────────────────────────────
byId('png').onclick = () => {
  render();
  if (byId('png').disabled) return;
  const page = Number(byId('activePage').value);
  download(byId('pages').children[page - 1], `Traco-Pagina-${page}.png`);
  rememberSheet('PNG');
};
byId('print').onclick = () => {
  render();
  if (byId('print').disabled) return;
  rememberSheet('Impressão');
  window.print();
};
