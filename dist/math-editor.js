(() => {
  const mode = byId('mathMode');
  const kind = byId('mathKind');
  const first = byId('mathFirst');
  const second = byId('mathSecond');
  const preview = byId('mathFormulaPreview');
  const feedback = byId('mathFeedback');
  const editor = byId('draft');
  const definitions = {
    equation: ['Expressão', '', 'Ex.: x^{2} + y^{2} = 25 ou 2H_{2} + O_{2} → 2H_{2}O'],
    fraction: ['Numerador', 'Denominador', 'Ex.: x+1 no numerador e 2 no denominador.'],
    root: ['Radicando', 'Índice da raiz (opcional)', 'Deixe o índice vazio para uma raiz quadrada.'],
    power: ['Base', 'Expoente', 'Ex.: 2 na base e n+1 no expoente.'],
    subscript: ['Base', 'Índice inferior', 'Ex.: H na base e 2 no índice.'],
    flow: ['Texto da primeira caixa', 'Texto da segunda caixa', 'Cria duas caixas ligadas por uma seta.'],
    matrix: ['Células da tabela', '', 'Separe colunas com & e linhas com ;. Ex.: 1&2;3&4'],
  };
  let activeField = first;

  function expression() {
    const a = first.value.trim();
    const b = second.hidden ? '' : second.value.trim();
    if (!a || (second.required && !b)) return '';
    switch (kind.value) {
      case 'fraction': return `\\frac{${a}}{${b}}`;
      case 'root': return b ? `\\root{${b}}{${a}}` : `\\sqrt{${a}}`;
      case 'power': return `{${a}}^{${b}}`;
      case 'subscript': return `{${a}}_{${b}}`;
      case 'flow': return `\\flow{${a}}{${b}}`;
      case 'matrix': return `\\matrix{${a}}`;
      default: return a;
    }
  }

  function updatePreview() {
    feedback.textContent = '';
    preview.hidden = true;
    const source = expression();
    if (!source) return;
    try {
      const ctx = preview.getContext('2d');
      const layout = mathLayout.measure(ctx, mathLayout.parse(source), 28);
      const scale = Math.min(1, 520 / layout.width, 240 / (layout.ascent + layout.descent));
      preview.width = Math.ceil(layout.width * scale + 20);
      preview.height = Math.ceil((layout.ascent + layout.descent) * scale + 20);
      ctx.fillStyle = '#fffefa';
      ctx.fillRect(0, 0, preview.width, preview.height);
      ctx.translate(10, 10);
      ctx.scale(scale, scale);
      ctx.strokeStyle = ctx.fillStyle = '#172b51';
      layout.draw(ctx, 0, layout.ascent);
      preview.hidden = false;
    } catch (error) {
      feedback.textContent = error.message;
    }
  }

  function updateKind() {
    const [label, secondLabel, hint] = definitions[kind.value];
    byId('mathFirstLabel').textContent = label;
    byId('mathSecondLabel').textContent = secondLabel;
    byId('mathSecondLabel').hidden = second.hidden = !secondLabel;
    second.required = Boolean(secondLabel && kind.value !== 'root');
    byId('mathInline').disabled = ['matrix','flow'].includes(kind.value);
    byId('mathHint').textContent = hint;
    if (second.hidden) activeField = first;
    updatePreview();
  }

  for (const [symbol, label] of [
    ['α','alfa'], ['β','beta'], ['θ','teta'], ['π','pi'], ['Σ','sigma'], ['∞','infinito'],
    ['×','vezes'], ['÷','dividido por'], ['±','mais ou menos'], ['≤','menor ou igual'],
    ['≥','maior ou igual'], ['≠','diferente'], ['→','seta de reação'], ['⇌','equilíbrio químico'], ['°','graus'],
  ]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = symbol;
    button.setAttribute('aria-label', `Inserir ${label}`);
    button.onclick = () => {
      const field = activeField;
      if (field.value.length - (field.selectionEnd - field.selectionStart) + symbol.length > field.maxLength) return;
      field.setRangeText(symbol, field.selectionStart, field.selectionEnd, 'end');
      field.focus();
      updatePreview();
    };
    byId('mathSymbols').append(button);
  }
  kind.addEventListener('change', updateKind);
  for (const field of [first, second]) {
    field.addEventListener('focus', () => { activeField = field; });
    field.addEventListener('input', updatePreview);
  }

  byId('mathForm').onsubmit = event => {
    event.preventDefault();
    const source = expression();
    try {
      mathLayout.parse(source);
    } catch (error) {
      feedback.textContent = error.message;
      return;
    }
    const {selectionStart: start, selectionEnd: end, value} = editor;
    const before = start > 0 && value[start - 1] !== '\n' ? '\n' : '';
    const after = end < value.length && value[end] === '\n' ? '' : '\n';
    const block = byId('mathInline').checked && !['matrix','flow'].includes(kind.value)
      ? `\\(${source}\\)` : `${before}\\[${source}\\]${after}`;
    if (value.length - (end - start) + block.length > editor.maxLength) {
      feedback.textContent = 'A expressão excede o limite de caracteres do documento.';
      return;
    }
    if (mode.value === 'off') {
      mode.value = 'on';
      mode.dispatchEvent(new Event('change', {bubbles: true}));
    }
    editor.setRangeText(block, start, end, 'end');
    editor.dispatchEvent(new Event('input', {bubbles: true}));
    editor.focus();
    feedback.textContent = 'Expressão inserida no documento.';
  };
  updateKind();
})();
