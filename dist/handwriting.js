// Limpa o papel e recorta letras nas posições detectadas pelo reconhecedor.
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
      lines.push(band);
    }
    return {mask, width, height, lines};
  }

  function inkAt(page, x, y, slope, middle) {
    const row = Math.round(y + slope * (x - middle));
    return row >= 0 && row < page.height ? page.mask[row * page.width + x] : 0;
  }

  function inkBounds(page, left, right, start, end, slope = 0, middle = 0) {
    let minX = right, maxX = left, top = end, bottom = start;
    let points = 0;
    for (let y = start; y < end; y++) {
      for (let x = left; x < right; x++) {
        if (!inkAt(page, x, y, slope, middle)) continue;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
        points++;
      }
    }
    return {start: minX, end: maxX, top, bottom, points, slope, middle};
  }

  function makeSample(page, {start, end, top, bottom, slope, middle}, inkRGB, scale, baseline) {
    const original = canvas(end - start, bottom - top);
    const ctx = original.getContext('2d');
    const pixels = ctx.createImageData(original.width, original.height);
    for (let y = top; y < bottom; y++) {
      for (let x = start; x < end; x++) {
        const alpha = inkAt(page, x, y, slope, middle);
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

  function locateSamples(page, part) {
    const tokens = part.tokens.filter(token => token.letter.trim());
    const projection = new Uint32Array(part.right - part.left);
    const slope = part.slope ?? 0;
    const middle = (part.left + part.right) / 2;
    for (let y = part.top; y < part.bottom; y++) {
      for (let x = part.left; x < part.right; x++) {
        if (inkAt(page, x, y, slope, middle)) projection[x - part.left]++;
      }
    }
    const boundaries = [part.left];
    for (let i = 1; i < tokens.length; i++) {
      const previous = tokens[i - 1].x;
      const next = tokens[i].x;
      const center = (previous + next) / 2;
      const radius = (next - previous) * .34;
      let best = Math.max(boundaries.at(-1) + 1, Math.round(center));
      let cost = Infinity;
      for (let x = Math.max(boundaries.at(-1) + 1, Math.ceil(center - radius)); x <= center + radius; x++) {
        const ink = projection[x - part.left] ?? Infinity;
        const weighted = ink + (Math.abs(x - center) / Math.max(1, radius)) * 1.5;
        if (weighted < cost) {
          best = x;
          cost = weighted;
        }
      }
      boundaries.push(Math.min(part.right, best));
    }
    boundaries.push(part.right);
    return tokens.map((token, i) => {
      const left = boundaries[i], right = boundaries[i + 1];
      const cut = Math.max(
        i ? projection[left - part.left] ?? 0 : 0,
        i + 1 < tokens.length ? projection[right - part.left] ?? 0 : 0,
      );
      return {...token, cut, ...inkBounds(page, left, right, part.top, part.bottom, slope, middle)};
    });
  }

  function alignEdits(located, letters) {
    if (letters.length === located.length) {
      return located.map((crop, i) => ({...crop, letter: letters[i], corrected: letters[i] !== crop.letter}));
    }
    // Depois de inserir ou apagar caracteres, preserve somente associações de letras iguais.
    const matches = Array.from({length: located.length + 1}, () => new Uint16Array(letters.length + 1));
    for (let i = located.length - 1; i >= 0; i--) {
      for (let j = letters.length - 1; j >= 0; j--) {
        matches[i][j] = located[i].letter === letters[j]
          ? 1 + matches[i + 1][j + 1] : Math.max(matches[i + 1][j], matches[i][j + 1]);
      }
    }
    const crops = [];
    let i = 0, j = 0;
    while (i < located.length && j < letters.length) {
      if (located[i].letter === letters[j]) {
        crops.push(located[i++]);
        j++;
      } else if (matches[i + 1][j] >= matches[i][j + 1]) i++;
      else j++;
    }
    return crops;
  }

  function samples(page, recognition, transcription, allowed, inkRGB) {
    const result = new Map();

    recognition.forEach((parts, index) => {
      const letters = Array.from((transcription[index] ?? '').normalize('NFC')).filter(letter => letter.trim());
      const located = parts.flatMap(part => locateSamples(page, part));
      if (!located.length) return;
      const lineHeight = Math.max(...parts.map(part => part.bottom - part.top));
      const crops = alignEdits(located, letters);
      const bases = crops
        .filter(({letter, score, points}) => score >= .55 && points >= 4 &&
          /^[A-Za-z0-9]$/u.test(letter.normalize('NFD')[0]) && !/[gjpqy]/u.test(letter))
        .map(({bottom}) => bottom).sort((a, b) => a - b);
      const baseline = bases[Math.floor(bases.length / 2)] ?? Math.max(...parts.map(part => part.bottom));
      const scale = 55 / lineHeight;
      for (const crop of crops) {
        if (!allowed.includes(crop.letter) || (!crop.corrected && crop.score < .47) || crop.points < 3) continue;
        const width = crop.end - crop.start;
        const height = crop.bottom - crop.top;
        const alphanumeric = /[\p{L}\p{Nd}]/u.test(crop.letter);
        if (width > lineHeight * 1.3 || (alphanumeric && (height < lineHeight * .23 || crop.points < 5))) continue;
        const crossing = crop.cut / lineHeight;
        const suggested = !crop.corrected && (
          (crop.score >= .86 && crossing <= Math.max(1 / lineHeight, .055)) ||
          (crop.agreed && crop.score >= .77 && crossing <= .145)
        );
        const confidence = (crop.corrected ? .75 : crop.score) - crossing * .9 + (suggested ? .20 : 0);
        const choices = result.get(crop.letter) ?? [];
        if (choices.length >= 3 && confidence <= choices.at(-1).confidence) continue;
        const glyph = makeSample(page, crop, inkRGB, scale, baseline);
        choices.push({glyph, confidence, suggested});
        choices.sort((a, b) => b.confidence - a.confidence);
        choices.length = Math.min(choices.length, 3);
        result.set(crop.letter, choices);
      }
    });
    return new Map(allowed.filter(letter => result.has(letter)).map(letter => {
      const [best, ...alternates] = result.get(letter);
      return [letter, {...best.glyph, suggested: best.suggested, variants: alternates.map(candidate => candidate.glyph)}];
    }));
  }

  return {prepare, samples, manualSample};
})();
