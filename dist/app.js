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

// ─── Carregar foto ────────────────────────────────────────────────────────────
byId('file').onchange = async event => {
  const selected = event.target.files[0];
  if (!selected) return;
  event.target.value = '';
  const current = ++request;
  const image   = new Image();
  const url     = URL.createObjectURL(selected);
  try {
    image.src = url;
    await image.decode();
    if (current !== request) return;
    sourceImage = image;
    const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
    photo.width  = Math.max(1, Math.round(image.naturalWidth  * scale));
    photo.height = Math.max(1, Math.round(image.naturalHeight * scale));
    corners.length = 0;
    byId('alignment').hidden = false;
    setStatus('📸 Foto carregada! Toque nos 4 cantos da grade na ordem indicada.', 'info');
    showPhoto();
  } catch {
    if (current === request) setStatus('❌ Não consegui abrir a foto. Tente JPEG ou PNG.', 'error');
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
  setStatus('↺ Marcação reiniciada. Toque no canto 1 (superior esquerdo).', 'info');
};

// ─── Mensagens de status ──────────────────────────────────────────────────────
function setStatus(text, type = 'info') {
  const el = byId('status');
  el.textContent = text;
  el.className   = `status-msg status-msg--${type}`;
}

// ─── Recortar glifo de uma célula ─────────────────────────────────────────────
function cropGlyph(image, index) {
  const width  = cellWidth  - 14;
  const height = cellHeight - labelHeight - 8;
  const tile   = canvas(width, height);
  const ctx    = tile.getContext('2d');
  const pixels = ctx.createImageData(width, height);
  const left   = (index % columns) * cellWidth  + 7;
  const top    = Math.floor(index / columns) * cellHeight + labelHeight;
  const [tl, tr, br, bl] = corners;

  const inkRGB = inkColors[byId('inkColor').value] ?? inkColors.navy;
  let minX = width, minY = height, maxX = -1, maxY = -1, ink = 0;

  for (let py2 = 0; py2 < height; py2++) {
    const v = (top + py2) / (rows * cellHeight);
    for (let px2 = 0; px2 < width; px2++) {
      const u  = (left + px2) / (columns * cellWidth);
      const px = Math.min(image.width  - 1, Math.max(0, Math.round((tl.x*(1-u)+tr.x*u)*(1-v)+(bl.x*(1-u)+br.x*u)*v)));
      const py = Math.min(image.height - 1, Math.max(0, Math.round((tl.y*(1-u)+tr.y*u)*(1-v)+(bl.y*(1-u)+br.y*u)*v)));
      const off  = (py * image.width + px) * 4;
      const gray = image.data[off]*.299 + image.data[off+1]*.587 + image.data[off+2]*.114;
      if (gray > 148) continue;
      const target = (py2 * width + px2) * 4;
      const alpha  = Math.min(255, Math.round((154 - gray) * 3.2));
      pixels.data.set([inkRGB[0], inkRGB[1], inkRGB[2], alpha], target);
      ink++;
      minX = Math.min(minX, px2); minY = Math.min(minY, py2);
      maxX = Math.max(maxX, px2); maxY = Math.max(maxY, py2);
    }
  }
  if (ink < 12) return null;
  ctx.putImageData(pixels, 0, 0);
  const glyph = canvas(maxX - minX + 1, maxY - minY + 1);
  glyph.getContext('2d').drawImage(tile, minX, minY, glyph.width, glyph.height, 0, 0, glyph.width, glyph.height);
  return glyph;
}

// ─── Extrair letra ────────────────────────────────────────────────────────────
byId('extract').onclick = () => {
  const turns = corners.map((a, i) => {
    const b = corners[(i + 1) % 4];
    const c = corners[(i + 2) % 4];
    return (b.x-a.x)*(c.y-b.y) - (b.y-a.y)*(c.x-b.x);
  });
  if (corners.length !== 4 || turns.some(t => t < 200)) {
    setStatus('⚠️ Confira a ordem dos quatro cantos e refaça a marcação.', 'error');
    return;
  }

  setStatus('⏳ Extraindo seus caracteres…', 'info');

  // Dá um frame para o navegador mostrar o status antes do processamento pesado
  requestAnimationFrame(() => {
    const clean = canvas(photo.width, photo.height);
    const ctx   = clean.getContext('2d');
    ctx.drawImage(sourceImage, 0, 0, clean.width, clean.height);
    const image = ctx.getImageData(0, 0, clean.width, clean.height);

    const extracted = characters
      .map((ch, i) => [ch, cropGlyph(image, i)])
      .filter(([, g]) => g);

    if (!extracted.length) {
      setStatus('❌ Nenhuma letra encontrada. Confira a marcação e use uma foto mais clara.', 'error');
      return;
    }

    glyphs.clear();
    extracted.forEach(([ch, g]) => glyphs.set(ch, g));
    custom = true;

    byId('alignment').hidden = true;
    setStatus(`✅ ${glyphs.size} caracteres extraídos! Sua letra está ativa.`, 'success');
    setStepDone('step1', 'badge1');

    // Mostra prévia dos glifos extraídos
    showGlyphPreview();

    render();
  });
};

// ─── Prévia dos glifos ────────────────────────────────────────────────────────
function showGlyphPreview() {
  const grid = byId('glyphGrid');
  grid.replaceChildren();
  glyphs.forEach((glyph, ch) => {
    const wrap = document.createElement('div');
    wrap.className = 'glyph-cell';
    wrap.title = ch;
    const img = document.createElement('img');
    img.src = glyph.toDataURL();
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
    const cellH  = cellHeight - labelHeight - 8;
    const scale  = (size * 0.9) / cellH;
    const height = glyph.height * scale;
    const width  = glyph.width  * scale;
    const base   = character.normalize('NFD')[0];
    const drop   = /[gjpqy,;]/.test(base) ? size * .17 : 0;
    const lift   = /["\'°ºª]/.test(character) ? size * .42 : /[-–—+]/.test(character) ? size * .24 : 0;
    return { glyph, height, drawWidth: width, width: width + size * .07, offset: drop - lift };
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
        ctx.drawImage(letter.glyph, x, y - letter.height + (letter.offset ?? 0), letter.drawWidth, letter.height);
      } else {
        ctx.fillStyle = inkCSS;
        ctx.fillText(letter.character, x, y);
        if (custom && letter.character.trim()) missing.add(letter.character);
      }
      x += letter.width;
    }
  }

  const count = pages.children.length;
  byId('pageCount').textContent = count === 1 ? '1 página A4' : `${count} páginas A4`;
  byId('png').textContent = count === 1 ? '⬇ PNG' : '⬇ PNG (1ª pág.)';
  byId('missing').textContent = missing.size
    ? `Caracteres sem glifo extraído (usando fonte padrão): ${[...missing].join(' ')}.`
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

// ─── Exportar ─────────────────────────────────────────────────────────────────
byId('png').onclick   = () => download(byId('pages').firstElementChild, 'Traco-Pagina-1.png');
byId('print').onclick = () => window.print();

// ─── Inicializa ───────────────────────────────────────────────────────────────
render();
