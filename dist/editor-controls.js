(() => {
  const main = byId('visualEditorControls');
  const preview = byId('settingsPreview');
  const formatter = new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 1});
  const steps = {
    size: value => `${value} px`,
    letterSpacing: value => `${formatter.format(Number(value) * Number(byId('size').value))} px`,
    lineSpacing: value => `${formatter.format(Number(value) * Number(byId('size').value))} px`,
    wordSpacing: value => `${formatter.format(Number(value) * 100)}%`,
    pageMargin: (value, label) => value === 'model'
      ? `${pageModels[byId('pageModel').value].margin} mm · modelo` : label,
    variationTilt: (_, label) => label,
    variationInk: (_, label) => label,
  };
  const topFields = ['size', 'letterSpacing', 'inkColor', 'paper'];
  const updates = [];

  function addControl(id, build) {
    const select = byId(id);
    const original = select.closest('label');
    const title = original.querySelector('.settings-label').textContent;
    const container = document.createElement('div');
    container.className = 'visual-control';
    const options = [...select.options];
    const set = value => {
      if (select.value === value) return;
      select.value = value;
      select.dispatchEvent(new Event('change', {bubbles:true}));
    };
    build({container, select, title, options, set});
    if (topFields.includes(id)) main.append(container);
    else original.after(container);
    original.hidden = true;
  }

  function slider(id) {
    addControl(id, ({container, select, title, options, set}) => {
      const header = document.createElement('div');
      header.className = 'control-heading';
      const label = document.createElement('label');
      const range = document.createElement('input');
      range.type = 'range';
      range.id = `${id}Slider`;
      range.min = '0';
      range.max = String(options.length - 1);
      range.step = '1';
      label.htmlFor = range.id;
      label.textContent = title;
      const current = document.createElement('span');
      current.className = 'control-value';
      current.setAttribute('aria-hidden','true');
      header.append(label, current);
      container.append(header, range);
      updates.push(() => {
        range.value = String(select.selectedIndex);
        const value = steps[id](select.value, select.selectedOptions[0].textContent);
        current.textContent = value;
        range.setAttribute('aria-valuetext', value);
        range.style.setProperty('--range-progress', `${select.selectedIndex / (options.length - 1) * 100}%`);
      });
      range.addEventListener('input', () => set(options[Number(range.value)].value));
    });
  }

  function choices(id, palette = false) {
    addControl(id, ({container, select, title, options, set}) => {
      const label = document.createElement('span');
      label.className = 'control-title';
      label.textContent = title;
      label.id = `${id}ChoiceLabel`;
      const group = document.createElement('div');
      group.className = palette ? 'editor-palette' : 'editor-paper-choices';
      group.setAttribute('role','group');
      group.setAttribute('aria-labelledby', label.id);
      container.append(label, group);
      const buttons = options.map(option => {
        const button = document.createElement('button');
        button.type = 'button';
        button.title = option.textContent;
        if (palette) {
          button.className = 'ink-swatch';
          button.style.setProperty('--swatch-color', `rgb(${inkColors[option.value].join(' ')})`);
          button.setAttribute('aria-label', option.textContent);
        } else {
          button.textContent = option.textContent;
        }
        button.onclick = () => set(option.value);
        group.append(button);
        return button;
      });
      updates.push(() => {
        for (const [index, button] of buttons.entries()) {
          button.setAttribute('aria-pressed', String(index === select.selectedIndex));
        }
      });
    });
  }

  slider('size');
  slider('letterSpacing');
  choices('inkColor', true);
  choices('paper');
  for (const id of ['pageMargin','lineSpacing','wordSpacing','variationTilt','variationInk']) slider(id);

  function sync() {
    for (const update of updates) update();
  }

  function paintSettingsPreview() {
    const page = byId('pages').children[Number(byId('activePage').value) - 1];
    if (!page) return;
    const width = Math.min(page.width, 560);
    const crop = Math.min(page.height, Math.round(page.width * .58));
    preview.width = width;
    preview.height = Math.round(crop * width / page.width);
    preview.getContext('2d').drawImage(page, 0, 0, page.width, crop, 0, 0, width, preview.height);
    preview.hidden = false;
  }

  for (const id of [...Object.keys(steps), 'inkColor', 'paper', 'pageModel']) byId(id).addEventListener('change', sync);
  document.addEventListener('traco:page-rendered', () => {
    sync();
    paintSettingsPreview();
  });
  sync();
  main.hidden = false;
})();
