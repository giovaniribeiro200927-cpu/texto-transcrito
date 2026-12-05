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

async function run(ort, session, image, box, width, height, drawnWidth, detection) {
  const target = new OffscreenCanvas(width, height);
  const ctx = target.getContext('2d', {willReadFrequently: true});
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, box.left, box.top, box.right - box.left, box.bottom - box.top, 0, 0, drawnWidth, height);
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
    let end = 1, sum = 0;
    let left = width, right = 0, top = height, bottom = 0;
    for (let start = 0; start < end; start++) {
      const pixel = queue[start];
      const x = pixel % width, y = Math.floor(pixel / width);
      left = Math.min(left, x); right = Math.max(right, x + 1);
      top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
      sum += scores[pixel];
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
    const padX = Math.max(2, bodyHeight * .48);
    const padY = Math.max(2, bodyHeight * .50);
    boxes.push({
      left: Math.max(0, Math.floor((left - padX) * image.width / width)),
      right: Math.min(image.width, Math.ceil((right + padX) * image.width / width)),
      top: Math.max(0, Math.floor((top - padY) * image.height / height)),
      bottom: Math.min(image.height, Math.ceil((bottom + padY) * image.height / height)),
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

self.onmessage = async ({data: {photo}}) => {
  try {
    engine ??= loadEngine().catch(error => {
      engine = undefined;
      throw error;
    });
    const {ort, detector, reader, alphabet} = await engine;
    const image = new OffscreenCanvas(photo.width, photo.height);
    image.getContext('2d').putImageData(new ImageData(photo.data, photo.width, photo.height), 0, 0);
    self.postMessage({detecting: true});
    const ratio = Math.min(1, 1280 / Math.max(image.width, image.height));
    const width = Math.max(32, Math.round(image.width * ratio / 32) * 32);
    const height = Math.max(32, Math.round(image.height * ratio / 32) * 32);
    const bounds = {left: 0, top: 0, right: image.width, bottom: image.height};
    const prediction = await run(ort, detector, image, bounds, width, height, width, true);
    const [, , outHeight, outWidth] = prediction.dims;
    const regions = textRegions(prediction.data, outWidth, outHeight, image);
    prediction.dispose();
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
        const drawnWidth = Math.min(1536, Math.max(16, Math.round(48 * (box.right - box.left) / (box.bottom - box.top))));
        const width = Math.max(64, Math.ceil(drawnWidth / 16) * 16);
        const output = await run(ort, reader, image, box, width, 48, drawnWidth, false);
        const tokens = decode(output, alphabet, box, width, drawnWidth);
        output.dispose();
        if (tokens.length) parts.push({...box, tokens});
      }
      if (parts.length) recognition.push(parts);
    }
    self.postMessage({recognition});
  } catch (error) {
    console.error('Traço: falha no reconhecimento local', error);
    self.postMessage({failed: true});
  }
};
