// Localiza os quatro selos roxos e compara seus números na perspectiva da grade.
function findCalibrationCorners(source, template, rows) {
  const scale = Math.min(1, 950 / Math.max(source.width, source.height));
  const reduced = canvas(Math.round(source.width * scale), Math.round(source.height * scale));
  const ctx = reduced.getContext('2d', {willReadFrequently: true});
  ctx.drawImage(source, 0, 0, reduced.width, reduced.height);
  const {width, height, data} = ctx.getImageData(0, 0, reduced.width, reduced.height);
  const mask = new Uint8Array(width * height);
  const purple = (pixels, offset) => pixels[offset + 3] > 150
    && pixels[offset + 2] - pixels[offset + 1] > 28
    && pixels[offset + 1] < pixels[offset] * .8
    && pixels[offset + 2] - pixels[offset] > 16;
  for (let i = 0; i < mask.length; i++) mask[i] = Number(purple(data, i * 4));

  const markers = [];
  const queue = new Int32Array(mask.length);
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start]) continue;
    mask[start] = 0;
    queue[0] = start;
    let count = 1;
    let left = width, right = 0, top = height, bottom = 0;
    for (let index = 0; index < count; index++) {
      const point = queue[index];
      const x = point % width;
      const y = Math.floor(point / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      const neighbors = [x > 0 ? point - 1 : -1, x < width - 1 ? point + 1 : -1, point - width, point + width];
      for (const next of neighbors) {
        if (!mask[next]) continue;
        mask[next] = 0;
        queue[count++] = next;
      }
    }
    const w = right - left + 1;
    const h = bottom - top + 1;
    const density = count / (w * h);
    if (Math.min(w, h) >= 9 && Math.max(w, h) <= Math.min(width, height) * .09
      && w / h >= .56 && w / h <= 1.8 && density >= .55 && density <= .88) {
      markers.push({x: (left + right) / 2, y: (top + bottom) / 2, count});
    }
  }

  if (markers.length < 4) return null;
  const ordered = markers.sort((a, b) => b.count - a.count).slice(0, 4);
  const center = ordered.reduce((sum, point) => ({x: sum.x + point.x / 4, y: sum.y + point.y / 4}), {x: 0, y: 0});
  ordered.sort((a, b) => Math.atan2(a.y - center.y, a.x - center.x) - Math.atan2(b.y - center.y, b.x - center.x));
  const convex = ordered.every((a, i) => {
    const b = ordered[(i + 1) % 4];
    const c = ordered[(i + 2) % 4];
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) > width * height * .05;
  });
  if (!convex) return null;

  const gridWidth = columns * cellWidth;
  const gridHeight = rows * cellHeight;
  const reference = template.getContext('2d');
  const locations = [[0, 0], [gridWidth, 0], [gridWidth, gridHeight], [0, gridHeight]];
  const patches = locations.map(([x, y]) => reference.getImageData(60 + x - 8, 256 + y - 8, 17, 17).data);
  const candidates = ordered.map((_, i) => {
    const points = [...ordered.slice(i), ...ordered.slice(0, i)];
    const project = gridProjection(points);
    let mismatch = 0;
    for (const [index, [x, y]] of locations.entries()) {
      for (let dy = -8; dy <= 8; dy++) {
        for (let dx = -8; dx <= 8; dx++) {
          const [sx, sy] = project((x + dx) / gridWidth, (y + dy) / gridHeight);
          const px = Math.round(sx);
          const py = Math.round(sy);
          const offset = ((dy + 8) * 17 + dx + 8) * 4;
          const observed = px >= 0 && px < width && py >= 0 && py < height
            && purple(data, (py * width + px) * 4);
          if (observed !== purple(patches[index], offset)) mismatch++;
        }
      }
    }
    return {points, mismatch};
  }).sort((a, b) => a.mismatch - b.mismatch);
  const [best, alternative] = candidates;
  if (best.mismatch > 170 || alternative.mismatch - best.mismatch < 35) return null;
  return best.points.map(({x, y}) => ({x: x * source.width / width, y: y * source.height / height}));
}
