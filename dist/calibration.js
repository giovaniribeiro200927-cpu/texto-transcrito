(() => {
  const steps = [...document.querySelectorAll('[data-calibration-step]')];
  const panels = [...document.querySelectorAll('[data-calibration-panel]')];
  const phrase = byId('calibrationPhrase');
  const preview = byId('calibrationPreview');
  const missing = byId('calibrationMissing');
  let previewFrame;

  function renderPhrase() {
    const samples = new Map();
    for (const input of byId('sampleGrid').querySelectorAll('input:checked')) {
      const card = input.closest('.sample-card');
      const label = validLetter(card.querySelector('.sample-letter').value);
      if (label) samples.set(label, combineGlyphSamples(samples.get(label), reviewedGlyph(card)));
    }
    if (!samples.size && glyphs.size) {
      for (const [character, glyph] of glyphs) samples.set(character, glyph);
    }
    const unavailable = [...new Set([...phrase.value.normalize('NFC')]
      .filter(character => character.trim() && !samples.has(character)))];
    missing.textContent = unavailable.length
      ? `Sem amostra nesta frase: ${unavailable.join(' ')}. A prévia usa a fonte de apoio.`
      : 'Todas as letras desta frase têm amostra.';
    render({target: preview, text: phrase.value, samples, demoVariation: 'natural'});
  }

  function schedulePhrase() {
    cancelAnimationFrame(previewFrame);
    previewFrame = requestAnimationFrame(renderPhrase);
  }

  function showStep(step, moveFocus = false) {
    for (const button of steps) {
      const active = button.dataset.calibrationStep === step;
      if (active) {
        button.disabled = false;
        button.setAttribute('aria-current', 'step');
        if (moveFocus && byId('step1').getClientRects().length) button.focus({preventScroll: true});
      } else {
        button.removeAttribute('aria-current');
      }
    }
    byId('goManual').hidden = !manuscriptImage;
    if (step === 'process') {
      const thumbnail = byId('capturePreview');
      thumbnail.hidden = !captureSource || byId('sourceMode').value !== 'manuscript';
      if (!thumbnail.hidden) {
        const scale = Math.min(1, 450 / Math.max(captureSource.width, captureSource.height));
        thumbnail.width = Math.max(1, Math.round(captureSource.width * scale));
        thumbnail.height = Math.max(1, Math.round(captureSource.height * scale));
        thumbnail.getContext('2d').drawImage(captureSource, 0, 0, thumbnail.width, thumbnail.height);
      }
    }
    byId('processingQuality').textContent = byId('photoQuality').hidden ? '' : byId('photoQuality').textContent;
    for (const panel of panels) panel.hidden = panel.dataset.calibrationPanel !== step;
    if (step === 'review') schedulePhrase();
  }

  for (const button of steps) {
    button.addEventListener('click', () => showStep(button.dataset.calibrationStep));
  }
  document.addEventListener('traco:calibration', ({detail}) => {
    if (['prepare', 'capture'].includes(detail)) {
      steps.find(button => button.dataset.calibrationStep === 'process').disabled = true;
      steps.find(button => button.dataset.calibrationStep === 'review').disabled = true;
    }
    showStep(detail, detail !== 'capture');
  });
  document.addEventListener('traco:sample-selection', () => {
    if (!preview.closest('[hidden]')) schedulePhrase();
  });
  byId('goCapture').onclick = () => showStep('capture', true);
  byId('goManual').onclick = () => {
    byId('manualSamples').open = true;
    showStep('review', true);
  };
  phrase.addEventListener('input', schedulePhrase);
  byId('sampleGrid').addEventListener('input', schedulePhrase);
})();
