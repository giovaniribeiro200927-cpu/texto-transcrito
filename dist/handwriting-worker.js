// Inferência local dos modelos PP-OCRv5 mobile (Apache-2.0, PaddlePaddle).
const runtime = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const models = 'https://huggingface.co/nakamura196/ppocrv5-mobile-web-onnx/resolve/dc7e2271c00d961a4c0a38dcebe23beb735ba33e/';
let engine;

async function loadEngine() {
  const ort = await import(runtime + 'ort.wasm.min.mjs');
  ort.env.wasm.wasmPaths = runtime;
  ort.env.wasm.numThreads = 1;
  const options = {executionProviders: ['wasm'], logSeverityLevel: 3};
  const [detector, reader, dictionary] = await Promise.all([
    ort.InferenceSession.create(models + 'PP-OCRv5_mobile_det.onnx', options),
    ort.InferenceSession.create(models + 'latin_PP-OCRv5_mobile_rec.onnx', options),
    fetch(models + 'latin_PP-OCRv5_mobile_rec.dict.json').then(response => {
      if (!response.ok) throw new Error('Dicionário indisponível');
      return response.json();
    }),
  ]);
  return {ort, detector, reader, alphabet: ['', ...dictionary, ' ']};
}

// Estima o papel ao redor de cada ponto para recuperar escrita sob sombras.
function enhancePhoto(image) {
  const {width, height} = image;
  const enhanced = new OffscreenCanvas(width, height);
  const ctx = enhanced.getContext('2d');
  const source = image.getContext('2d').getImageData(0, 0, width, height);
  const rgba = source.data;
  const stride = width + 1;
  const integral = new Uint32Array(stride * (height + 1));
  const gray = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const offset = index * 4;
      const alpha = rgba[offset + 3] / 255;
      gray[index] = 255 + (rgba[offset] * .299 + rgba[offset + 1] * .587 + rgba[offset + 2] * .114 - 255) * alpha;
      row += gray[index];
      integral[(y + 1) * stride + x + 1] = row + integral[y * stride + x + 1];
    }
  }
  const radius = Math.max(10, Math.min(36, Math.round(width / 28)));
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - radius);
    const bottom = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - radius);
      const right = Math.min(width, x + radius + 1);
      const background = (integral[bottom * stride + right] - integral[bottom * stride + left]
        - integral[top * stride + right] + integral[top * stride + left]) / ((right - left) * (bottom - top));
      const index = y * width + x;
      const difference = (background - gray[index]) * (245 / Math.max(85, background));
      const value = 255 - Math.min(255, Math.max(0, difference - 5) * 2.15);
      rgba.fill(value, index * 4, index * 4 + 3);
      rgba[index * 4 + 3] = 255;
    }
  }
  ctx.putImageData(source, 0, 0);
  return enhanced;
}

async function run(ort, session, image, box, width, height, drawnWidth, detection) {
  const target = new OffscreenCanvas(width, height);
  const ctx = target.getContext('2d', {willReadFrequently: true});
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, width, height);
  const scaleX = drawnWidth / (box.right - box.left);
  const scaleY = height / (box.bottom - box.top);
  const slope = box.slope ?? 0;
  const middle = (box.left + box.right) / 2;
  ctx.beginPath();
  ctx.rect(0, 0, drawnWidth, height);
  ctx.clip();
  ctx.setTransform(scaleX, -slope * scaleY, 0, scaleY, -box.left * scaleX, (slope * middle - box.top) * scaleY);
  ctx.drawImage(image, 0, 0);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const area = width * height;
  const data = new Float32Array(area * 3);
  const means = detection ? [.485, .456, .406] : [.5, .5, .5];
  const deviations = detection ? [.229, .224, .225] : [.5, .5, .5];
  for (let channel = 0; channel < 3; channel++) {
    for (let i = 0; i < area; i++) {
      const pixel = rgba[i * 4 + 2 - channel];
      // O modelo de leitura espera zero na área de preenchimento após a imagem.
      if (!detection && i % width >= drawnWidth) continue;
      data[channel * area + i] = (pixel / 255 - means[channel]) / deviations[channel];
    }
  }
  const input = new ort.Tensor('float32', data, [1, 3, height, width]);
  const results = await session.run({[session.inputNames[0]]: input});
  input.dispose();
  return results[session.outputNames[0]];
}

function textRegions(scores, width, height, image) {
  const seen = new Uint8Array(scores.length);
  const queue = new Int32Array(scores.length);
  const boxes = [];
  const cutoff = .30;
  for (let position = 0; position < scores.length; position++) {
    if (seen[position] || scores[position] < cutoff) continue;
    seen[position] = 1;
    queue[0] = position;
    let end = 1, sum = 0, sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
    let left = width, right = 0, top = height, bottom = 0;
    for (let start = 0; start < end; start++) {
      const pixel = queue[start];
      const x = pixel % width, y = Math.floor(pixel / width);
      left = Math.min(left, x); right = Math.max(right, x + 1);
      top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
      sum += scores[pixel];
      sumX += x;
      sumY += y;
      sumXY += x * y;
      sumXX += x * x;
      for (const neighbor of [
        x > 0 ? pixel - 1 : -1, x + 1 < width ? pixel + 1 : -1, pixel - width, pixel + width,
      ]) {
        if (neighbor < 0 || neighbor >= scores.length || seen[neighbor] || scores[neighbor] < cutoff) continue;
        seen[neighbor] = 1;
        queue[end++] = neighbor;
      }
    }
    const bodyHeight = bottom - top;
    if (end < 12 || bodyHeight < 3 || right - left < 4 || sum / end < .50) continue;
    const variance = sumXX - sumX * sumX / end;
    const tilt = variance > 0 && right - left > bodyHeight * 2.5
      ? Math.max(-.20, Math.min(.20, (sumXY - sumX * sumY / end) / variance)) : 0;
    const middle = (left + right) / 2;
    if (Math.abs(tilt) >= .015) {
      top = height;
      bottom = 0;
      for (let i = 0; i < end; i++) {
        const pixel = queue[i];
        const y = Math.floor(pixel / width) - tilt * (pixel % width - middle);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
    }
    const pad = Math.max(2, (bottom - top) * .50);
    const scaleX = image.width / width;
    const scaleY = image.height / height;
    const sourceLeft = Math.max(0, Math.floor((left - pad) * scaleX));
    const sourceRight = Math.min(image.width, Math.ceil((right + pad) * scaleX));
    const slope = Math.abs(tilt) >= .015 ? tilt * scaleY / scaleX : 0;
    const shift = slope * ((sourceLeft + sourceRight) / 2 - middle * scaleX);
    boxes.push({
      left: sourceLeft,
      right: sourceRight,
      top: Math.max(0, Math.floor((top - pad) * scaleY + shift)),
      bottom: Math.min(image.height, Math.ceil((bottom + pad) * scaleY + shift)),
      slope,
    });
  }
  return boxes;
}

function sortLines(boxes) {
  const lines = [];
  for (const box of boxes.sort((a, b) => a.top - b.top)) {
    const middle = (box.top + box.bottom) / 2;
    const height = box.bottom - box.top;
    let match, best = Infinity;
    for (const line of lines) {
      const distance = Math.abs(middle - line.middle);
      if (distance > Math.min(height, line.height) * .52 || distance >= best) continue;
      match = line;
      best = distance;
    }
    if (match) match.boxes.push(box);
    else lines.push({middle, height, boxes: [box]});
  }
  return lines.sort((a, b) => a.middle - b.middle).map(line => line.boxes.sort((a, b) => a.left - b.left));
}

function decode(output, alphabet, box, width, drawnWidth) {
  const [, time, classes] = output.dims;
  if (alphabet.length !== classes) throw new Error('Dicionário incompatível com o modelo');
  const tokens = [];
  let previous = 0;
  for (let step = 0; step < time; step++) {
    const x = (step + .5) * width / time;
    if (x >= drawnWidth) break;
    let winner = 0, score = output.data[step * classes];
    for (let i = 1; i < classes; i++) {
      const probability = output.data[step * classes + i];
      if (probability > score) {
        winner = i;
        score = probability;
      }
    }
    if (winner) {
      const candidate = {letter: alphabet[winner], score, x: box.left + x * (box.right - box.left) / drawnWidth};
      if (winner !== previous) tokens.push(candidate);
      else if (candidate.score > tokens.at(-1).score) tokens[tokens.length - 1] = candidate;
    }
    previous = winner;
  }
  while (tokens[0]?.letter === ' ') tokens.shift();
  while (tokens.at(-1)?.letter === ' ') tokens.pop();
  const letters = tokens.filter(token => token.letter.trim());
  if (!letters.length || letters.reduce((sum, token) => sum + token.score, 0) / letters.length < .47) return [];
  return tokens.map(token => {
    const unreadable = token.letter === '□' || token.letter === '�';
    return {
      ...token,
      letter: unreadable ? '?' : token.letter,
      uncertain: unreadable || Boolean(token.letter.trim() && token.score < .30),
    };
  });
}

function overlapping(a, b) {
  const x = Math.max(a.left, b.left);
  const right = Math.min(a.right, b.right);
  if (right - x < Math.min(a.right - a.left, b.right - b.left) * .45) return false;
  const mid = (x + right) / 2;
  const middleY = part => (part.top + part.bottom) / 2 + part.slope * (mid - (part.left + part.right) / 2);
  return Math.abs(middleY(a) - middleY(b)) < Math.min(a.bottom - a.top, b.bottom - b.top) * .55;
}

async function findRegions(ort, detector, image) {
  const ratio = Math.min(1, 1280 / Math.max(image.width, image.height));
  const width = Math.max(32, Math.round(image.width * ratio / 32) * 32);
  const height = Math.max(32, Math.round(image.height * ratio / 32) * 32);
  const bounds = {left: 0, top: 0, right: image.width, bottom: image.height};
  const prediction = await run(ort, detector, image, bounds, width, height, width, true);
  const [, , outHeight, outWidth] = prediction.dims;
  const regions = textRegions(prediction.data, outWidth, outHeight, image);
  prediction.dispose();
  return regions;
}

function quality(tokens) {
  const letters = tokens.filter(token => token.letter.trim());
  if (!letters.length) return -Infinity;
  const evidence = letters.reduce((sum, token) => sum + token.score, 0);
  return evidence / letters.length + Math.log1p(letters.length) * .055;
}

async function readRegion(ort, reader, alphabet, images, box) {
  const drawnWidth = Math.min(1536, Math.max(16, Math.round(48 * (box.right - box.left) / (box.bottom - box.top))));
  const width = Math.max(64, Math.ceil(drawnWidth / 16) * 16);
  const readings = [];
  for (const image of images) {
    const output = await run(ort, reader, image, box, width, 48, drawnWidth, false);
    readings.push(decode(output, alphabet, box, width, drawnWidth));
    output.dispose();
  }
  const [raw, enhanced] = readings;
  if (!enhanced) return raw;
  const enhancedWins = quality(enhanced) > quality(raw) + .012;
  const preferred = enhancedWins ? enhanced : raw;
  const other = enhancedWins ? raw : enhanced;
  return preferred.map((token, index) => {
    const leftGap = index ? token.x - preferred[index - 1].x : Infinity;
    const rightGap = index + 1 < preferred.length ? preferred[index + 1].x - token.x : Infinity;
    const tolerance = Math.max(2, Math.min(leftGap, rightGap, (box.bottom - box.top) * .45) * .48);
    // Concordância só conta se ambas as leituras situam o mesmo caractere no mesmo ponto.
    const agreed = token.score >= .62 && other.some(candidate =>
      candidate.score >= .62 && candidate.letter === token.letter && Math.abs(candidate.x - token.x) <= tolerance);
    return {...token, agreed};
  });
}

function rotatePhoto(source, angle) {
  if (!angle) return source;
  const sideways = angle % 180 !== 0;
  const target = new OffscreenCanvas(sideways ? source.height : source.width, sideways ? source.width : source.height);
  const ctx = target.getContext('2d');
  ctx.translate(target.width / 2, target.height / 2);
  ctx.rotate(angle * Math.PI / 180);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return target;
}

async function orient(ort, detector, reader, alphabet, image) {
  let best;
  for (const angle of [0, 180, 90, 270]) {
    const source = rotatePhoto(image, angle);
    const regions = await findRegions(ort, detector, source);
    const candidates = regions.filter(box => box.right - box.left >= 1.4 * (box.bottom - box.top))
      .sort((a, b) => (b.right - b.left) - (a.right - a.left)).slice(0, 3);
    let evidence = 0;
    for (const box of candidates) {
      const tokens = await readRegion(ort, reader, alphabet, [source], box);
      evidence += tokens.reduce((sum, token) =>
        sum + (/\p{L}/u.test(token.letter) ? token.score ** 3 : 0), 0);
    }
    if (!best || evidence > best.evidence * 1.08) best = {source, angle, evidence, regions};
  }
  return best;
}

self.onmessage = async ({data: {photo}}) => {
  try {
    engine ??= loadEngine().catch(error => {
      engine = undefined;
      throw error;
    });
    const {ort, detector, reader, alphabet} = await engine;
    const input = new OffscreenCanvas(photo.width, photo.height);
    input.getContext('2d', {willReadFrequently: true}).putImageData(new ImageData(photo.data, photo.width, photo.height), 0, 0);
    self.postMessage({detecting: true});
    const {source: image, angle, regions} = await orient(ort, detector, reader, alphabet, input);
    const enhanced = enhancePhoto(image);
    const recovered = await findRegions(ort, detector, enhanced);
    for (const box of recovered) {
      if (!regions.some(region => overlapping(region, box))) regions.push(box);
    }
    const lines = sortLines(regions);
    if (lines.length > 60 || regions.length > 200) {
      self.postMessage({tooMany: true});
      return;
    }
    const recognition = [];
    for (const [index, boxes] of lines.entries()) {
      self.postMessage({progress: index + 1, total: lines.length});
      const parts = [];
      for (const box of boxes) {
        const tokens = await readRegion(ort, reader, alphabet, [image, enhanced], box);
        if (tokens.length) parts.push({...box, tokens});
      }
      if (parts.length) recognition.push(parts);
    }
    self.postMessage({recognition, angle});
  } catch (error) {
    console.error('Traço: falha no reconhecimento local', error);
    self.postMessage({failed: true});
  }
};
