// Os pesos são baixados uma vez. A imagem é lida dentro do navegador.
let model;

async function loadModel() {
  const {env, pipeline, RawImage} = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js');
  env.allowLocalModels = false;
  env.backends.onnx.wasm.numThreads = 1;
  const recognize = await pipeline('image-to-text', 'Xenova/trocr-small-handwritten', {
    revision: '02bea33ca09a70e2e2d91140a7e6e1a729606a5b',
    device: 'wasm',
    dtype: 'q8',
  });
  return {recognize, RawImage};
}

self.onmessage = async ({data: {lines}}) => {
  try {
    model ??= loadModel().catch(error => {
      model = undefined;
      throw error;
    });
    const {recognize, RawImage} = await model;
    const transcription = [];
    for (const [index, line] of lines.entries()) {
      self.postMessage({progress: index + 1, total: lines.length});
      const [{generated_text}] = await recognize(new RawImage(line.data, line.width, line.height, 3), {
        max_new_tokens: 100,
      });
      transcription.push(generated_text.replace(/\s+/gu, ' ').trim());
    }
    self.postMessage({transcription});
  } catch (error) {
    console.error('Traço: falha no reconhecimento local', error);
    self.postMessage({failed: true});
  }
};
