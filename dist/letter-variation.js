const glyphSampleLimit = 4;

function glyphSamples(glyph) {
  return [glyph, ...(glyph.variants ?? [])];
}

const sampleImages = new WeakMap();

function glyphPNG(image) {
  if (!sampleImages.has(image)) sampleImages.set(image, image.toDataURL());
  return sampleImages.get(image);
}

function combineGlyphSamples(existing, incoming) {
  if (!existing) return incoming;
  const unique = glyphSamples(existing).slice(0, glyphSampleLimit);
  for (const candidate of glyphSamples(incoming)) {
    if (unique.length === glyphSampleLimit) break;
    if (unique.some(sample => sample.baseline === candidate.baseline && glyphPNG(sample.image) === glyphPNG(candidate.image))) continue;
    unique.push(candidate);
  }
  const {image, baseline} = unique[0];
  return {image, baseline, variants: unique.slice(1)};
}

function variationValue(position, character, channel) {
  let value = Math.imul(position + 1, 0x9e3779b1) ^ Math.imul(character.codePointAt(0), 0x85ebca6b) ^ channel;
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return ((value ^ (value >>> 16)) >>> 0) / 0xffffffff * 2 - 1;
}
