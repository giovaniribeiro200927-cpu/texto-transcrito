// Detecta linhas e separa letras com espaços visíveis na foto original.
const handwriting = (() => {
  function ranges(counts, minimum, maxGap = 0) {
    const result = [];
    for (let i = 0; i < counts.length; i++) {
      if (counts[i] < minimum) continue;
      const last = result.at(-1);
      if (last && i - last.end <= maxGap) last.end = i + 1;
      else result.push({start: i, end: i + 1});
    }
    return result;
  }

  function removeRules(mask, width, height, vertical) {
    const length = vertical ? height : width;
    const count = vertical ? width : height;
    const stride = vertical ? width : 1;
    const step = vertical ? 1 : width;
    const original = mask.slice();
    const minimumLength = length * (vertical ? .25 : .3);
    for (let line = 0; line < count; line++) {
      const offset = line * step;
      let coverage = 0;
      for (let p = 0; p < length; p++) if (original[offset + p * stride]) coverage++;
      // A pauta pode aparecer em segmentos onde cruza a escrita ou uma sombra.
      const ruled = coverage > length * .45;
      let start = 0;
      while (start < length) {
        if (!original[offset + start * stride]) {
          start++;
          continue;
        }
        let end = start + 1;
        while (end < length && original[offset + end * stride]) end++;
        if (ruled || end - start > minimumLength) {
          for (let p = start; p < end; p++) {
            const index = offset + p * stride;
            const crosses = line >= 4 && line + 4 < count
              && original[index - 4 * step] && original[index + 4 * step];
            if (!crosses) mask[index] = 0;
          }
        }
        start = end;
      }
    }
  }

  function prepare(source) {
    const {width, height} = source;
    const rgba = source.getContext('2d').getImageData(0, 0, width, height).data;
    const stride = width + 1;
    const light = new Uint8Array(width * height);
    const integral = new Uint32Array(stride * (height + 1));
    for (let y = 0; y < height; y++) {
      let sum = 0;
      for (let x = 0; x < width; x++) {
        const index = y * width + x;
        const p = index * 4;
        const luminosity = rgba[p] * .299 + rgba[p + 1] * .587 + rgba[p + 2] * .114;
        light[index] = 255 + (luminosity - 255) * rgba[p + 3] / 255;
        sum += light[index];
        integral[(y + 1) * stride + x + 1] = sum + integral[y * stride + x + 1];
      }
    }

    const mask = new Uint8Array(light.length);
    const radius = Math.max(8, Math.min(36, Math.round(width / 35)));
    const margin = Math.max(1, Math.round(Math.min(width, height) * .012));
    for (let y = margin; y < height - margin; y++) {
      const top = Math.max(0, y - radius);
      const bottom = Math.min(height, y + radius + 1);
      for (let x = margin; x < width - margin; x++) {
        const left = Math.max(0, x - radius);
        const right = Math.min(width, x + radius + 1);
        const sum = integral[bottom * stride + right] - integral[bottom * stride + left]
          - integral[top * stride + right] + integral[top * stride + left];
        const background = sum / ((right - left) * (bottom - top));
        const index = y * width + x;
        const contrast = background - light[index];
        if (contrast > Math.max(19, background * .11)) {
          mask[index] = Math.min(255, Math.round(contrast * 3.5));
        }
      }
    }

    removeRules(mask, width, height, false);
    removeRules(mask, width, height, true);
    const densities = new Uint32Array(height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) if (mask[y * width + x]) densities[y]++;
    }
    const bands = ranges(densities, Math.max(2, Math.round(width * .005)), Math.max(2, Math.round(height * .002)));
    const lines = [];
    for (const band of bands) {
      const lineHeight = band.end - band.start;
      if (lineHeight < Math.max(4, width * .006)) continue;
      const columns = new Uint32Array(width);
      for (let y = band.start; y < band.end; y++) {
        for (let x = 0; x < width; x++) if (mask[y * width + x]) columns[x]++;
      }
      const left = columns.findIndex(Boolean);
      const right = columns.findLastIndex(Boolean) + 1;
      if (right - left < lineHeight * 1.2) continue;
      lines.push({
        start: band.start,
        end: band.end,
        left,
        right,
        groups: ranges(columns, 1),
      });
    }
    return {mask, width, height, lines};
  }

  function modelInput(page, line) {
    const padding = 6;
    const width = line.right - line.left + 2 * padding;
    const height = line.end - line.start + 2 * padding;
    const data = new Uint8Array(width * height * 3).fill(255);
    for (let y = line.start; y < line.end; y++) {
      for (let x = line.left; x < line.right; x++) {
        const index = ((y - line.start + padding) * width + x - line.left + padding) * 3;
        const light = 255 - page.mask[y * page.width + x];
        data.fill(light, index, index + 3);
      }
    }
    return {width, height, data};
  }

  function matchWords(line, text) {
    const words = text.normalize('NFC').trim().split(/\s+/u).filter(Boolean);
    if (!words.length || line.groups.length < words.length) return [];
    if (words.length === 1) return [{letters: Array.from(words[0]), groups: line.groups}];

    const gaps = line.groups.slice(1).map((group, i) => ({
      index: i + 1,
      width: group.start - line.groups[i].end,
    })).sort((a, b) => b.width - a.width);
    const wordGaps = gaps.slice(0, words.length - 1);
    const lastGap = wordGaps.at(-1).width;
    const otherGap = gaps[words.length - 1]?.width ?? 0;
    if (lastGap < Math.max(2, (line.end - line.start) * .11) || lastGap < otherGap * 1.25) return [];
    const boundaries = [0, ...wordGaps.map(gap => gap.index).sort((a, b) => a - b), line.groups.length];
    return words.map((word, i) => ({
      letters: Array.from(word),
      groups: line.groups.slice(boundaries[i], boundaries[i + 1]),
    }));
  }

  function inkBounds(page, left, right, start, end) {
    let minX = right, maxX = left, top = end, bottom = start;
    let points = 0;
    for (let y = start; y < end; y++) {
      for (let x = left; x < right; x++) {
        if (!page.mask[y * page.width + x]) continue;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
        points++;
      }
    }
    return {start: minX, end: maxX, top, bottom, points};
  }

  function makeSample(page, {start, end, top, bottom}, inkRGB, scale, baseline) {
    const original = canvas(end - start, bottom - top);
    const ctx = original.getContext('2d');
    const pixels = ctx.createImageData(original.width, original.height);
    for (let y = top; y < bottom; y++) {
      for (let x = start; x < end; x++) {
        const alpha = page.mask[y * page.width + x];
        if (alpha) pixels.data.set([...inkRGB, alpha], ((y - top) * original.width + x - start) * 4);
      }
    }
    ctx.putImageData(pixels, 0, 0);
    const glyph = canvas(Math.max(1, Math.round(original.width * scale)), Math.max(1, Math.round(original.height * scale)));
    glyph.getContext('2d').drawImage(original, 0, 0, glyph.width, glyph.height);
    return {image: glyph, baseline: (baseline - top) * scale};
  }

  function manualSample(page, [first, second], inkRGB) {
    const left = Math.floor(Math.min(first.x, second.x));
    const right = Math.min(page.width, Math.ceil(Math.max(first.x, second.x)));
    const top = Math.floor(Math.min(first.y, second.y));
    const bottom = Math.min(page.height, Math.ceil(Math.max(first.y, second.y)));
    const crop = inkBounds(page, left, right, top, bottom);
    if (crop.points < 3) return null;
    const middle = (crop.top + crop.bottom) / 2;
    const line = page.lines.find(band => middle >= band.start && middle < band.end);
    const lineHeight = line ? line.end - line.start : crop.bottom - crop.top;
    const size = Math.max(lineHeight, (crop.end - crop.start) / 1.4);
    const baseline = line ? Math.min(crop.bottom, line.end - lineHeight * .07) : crop.bottom;
    return makeSample(page, crop, inkRGB, 55 / size, baseline);
  }

  function samples(page, transcription, allowed, inkRGB) {
    const result = new Map();
    page.lines.forEach((line, index) => {
      const lineHeight = line.end - line.start;
      const crops = [];
      for (const {letters, groups} of matchWords(line, transcription[index] ?? '')) {
        if (letters.length !== groups.length) continue;
        const lettersWithBounds = letters.map((letter, i) => {
          const {start, end} = groups[i];
          return {letter, ...inkBounds(page, start, end, line.start, line.end)};
        });
        const ambiguous = lettersWithBounds.some(({letter, start, end, top, bottom, points}) => {
          const width = (end - start) / lineHeight;
          const maxWidth = /[mMwW@%–—]/u.test(letter) ? 1.45 : 1.05;
          return points < 3 || width > maxWidth ||
            (/[\p{L}\p{N}]/u.test(letter) && (bottom - top < lineHeight * .29 || points < 6));
        });
        if (!ambiguous) crops.push(...lettersWithBounds.filter(({letter}) => allowed.includes(letter)));
      }

      // Letras sem descendentes indicam a posição da linha de base na foto.
      const bases = crops
        .filter(({letter}) => /^[A-Za-z0-9]$/u.test(letter.normalize('NFD')[0]) && !/[gjpqy]/u.test(letter))
        .map(({bottom}) => bottom).sort((a, b) => a - b);
      const baseline = bases[Math.floor(bases.length / 2)] ?? line.end;
      const scale = 55 / lineHeight;
      for (const crop of crops) {
        if (!result.has(crop.letter)) result.set(crop.letter, makeSample(page, crop, inkRGB, scale, baseline));
      }
    });
    return new Map(allowed.filter(letter => result.has(letter)).map(letter => [letter, result.get(letter)]));
  }

  return {prepare, modelInput, samples, manualSample};
})();
