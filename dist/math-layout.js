const mathLayout = (() => {
  const maxLength = 280;
  const symbols = {
    alpha:'α', beta:'β', gamma:'γ', delta:'δ', Delta:'Δ', theta:'θ', lambda:'λ', mu:'μ',
    pi:'π', sigma:'σ', omega:'ω', Omega:'Ω', infty:'∞', sum:'∑', int:'∫', lim:'lim',
    times:'×', div:'÷', cdot:'·', pm:'±', le:'≤', ge:'≥', ne:'≠', approx:'≈',
    rightarrow:'→', leftrightarrow:'↔', equilibrium:'⇌', in:'∈', degree:'°',
  };

  function parse(source) {
    if (!source.trim() || source.length > maxLength || /[\n\r↡]/u.test(source)) {
      throw new Error('Digite uma expressão de uma linha com até 280 caracteres.');
    }
    let position = 0;
    function group(depth) {
      if (source[position] !== '{') throw new Error('Use chaves para agrupar os termos da expressão.');
      position++;
      const result = sequence(depth + 1);
      if (source[position++] !== '}') throw new Error('Feche todas as chaves da expressão.');
      if (!result.items.length) throw new Error('Preencha os grupos da expressão.');
      return result;
    }

    function matrix(depth) {
      if (source[position++] !== '{') throw new Error('Use chaves para agrupar a tabela.');
      const rows = [[]];
      while (position < source.length) {
        const cells = rows.at(-1);
        const cell = sequence(depth + 1, true);
        if (!cell.items.length) throw new Error('Preencha todas as células da tabela.');
        cells.push(cell);
        if (rows.length > 5 || cells.length > 5) throw new Error('A tabela pode ter até cinco linhas e cinco colunas.');
        const separator = source[position++];
        if (separator === ';') rows.push([]);
        else if (separator === '}') {
          if (rows.some(row => row.length !== rows[0].length)) throw new Error('Use a mesma quantidade de colunas em todas as linhas.');
          return {type:'matrix', rows};
        } else if (separator !== '&') break;
      }
      throw new Error('Feche a tabela com uma chave.');
    }

    function atom(depth) {
      const char = source[position];
      if (char === '{') return group(depth);
      if (char !== '\\') {
        if (!char || char === '}' || char === '^' || char === '_') throw new Error('Há um termo incompleto na expressão.');
        const value = String.fromCodePoint(source.codePointAt(position));
        position += value.length;
        return {type:'text', value};
      }
      position++;
      const command = source.slice(position).match(/^[a-zA-Z]+/u)?.[0];
      if (!command) throw new Error('Há um comando matemático incompleto.');
      position += command.length;
      if (command === 'frac') return {type:'fraction', top:group(depth), bottom:group(depth)};
      if (command === 'sqrt') return {type:'root', body:group(depth)};
      if (command === 'root') return {type:'root', index:group(depth), body:group(depth)};
      if (command === 'matrix') return matrix(depth);
      if (command === 'flow') return {type:'flow', first:group(depth), second:group(depth)};
      if (Object.hasOwn(symbols, command)) return {type:'text', value:symbols[command]};
      throw new Error(`Comando desconhecido: \\${command}.`);
    }

    function sequence(depth, inMatrix = false) {
      if (depth > 8) throw new Error('A expressão tem muitos níveis de agrupamento.');
      const items = [];
      const separators = inMatrix ? '}&;' : '}';
      while (position < source.length && !separators.includes(source[position])) {
        if (source[position] === '^' || source[position] === '_') {
          if (!items.length || items.at(-1).value?.trim() === '') throw new Error('Escreva a base antes do expoente ou índice.');
          const previous = items.pop();
          const key = source[position++] === '^' ? 'top' : 'bottom';
          const script = previous.type === 'script' ? previous : {type:'script', base:previous};
          if (script[key]) throw new Error('Agrupe o expoente ou índice com chaves.');
          script[key] = atom(depth);
          items.push(script);
        } else {
          items.push(atom(depth));
        }
      }
      return {type:'sequence', items};
    }
    const result = sequence(0);
    if (position !== source.length) throw new Error('Há uma chave sem abertura na expressão.');
    return result;
  }

  function measure(context, tree, size) {
    const measureAt = (node, factor = 1) => measure(context, node, size * factor);
    const box = (width, ascent, descent, draw) => ({width, ascent, descent, draw});
    function rule(ctx, x1, y1, x2, y2) {
      ctx.lineWidth = Math.max(.8, size * .055);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    if (tree.type === 'text') {
      const font = `${size}px Georgia, "Times New Roman", serif`;
      context.save();
      context.font = font;
      const metrics = context.measureText(tree.value);
      context.restore();
      return box(metrics.width + size * .035, Math.max(size * .58, metrics.actualBoundingBoxAscent || 0),
        Math.max(size * .13, metrics.actualBoundingBoxDescent || 0), (ctx,x,y) => {
          ctx.font = font;
          ctx.fillText(tree.value, x, y);
        });
    }
    if (tree.type === 'sequence') {
      const children = tree.items.map(node => measureAt(node));
      return box(children.reduce((sum, node) => sum + node.width, 0),
        Math.max(0, ...children.map(node => node.ascent)), Math.max(0, ...children.map(node => node.descent)),
        (ctx, x, y) => {
          for (const child of children) {
            child.draw(ctx, x, y);
            x += child.width;
          }
        });
    }
    if (tree.type === 'fraction') {
      const top = measureAt(tree.top, .76);
      const bottom = measureAt(tree.bottom, .76);
      const width = Math.max(top.width, bottom.width) + size * .32;
      const bar = -size * .24;
      const up = bar - size * .14 - top.descent;
      const down = bar + size * .15 + bottom.ascent;
      return box(width, top.ascent - up, down + bottom.descent, (ctx,x,y) => {
        rule(ctx,x,y + bar,x + width,y + bar);
        top.draw(ctx,x + (width-top.width)/2,y + up);
        bottom.draw(ctx,x + (width-bottom.width)/2,y + down);
      });
    }
    if (tree.type === 'root') {
      const body = measureAt(tree.body);
      const index = tree.index && measureAt(tree.index, .48);
      const offset = Math.max(size * .56, index?.width + size * .30 || 0);
      const bar = -body.ascent - size * .16;
      const width = offset + body.width + size * .12;
      const indexY = bar + size * .12;
      return box(width, Math.max(-bar, index ? index.ascent - indexY : 0), Math.max(body.descent, size * .08), (ctx,x,y) => {
        ctx.lineWidth = Math.max(.8, size * .055);
        ctx.beginPath();
        ctx.moveTo(x + offset - size * .54, y - size * .23);
        ctx.lineTo(x + offset - size * .39, y - size * .28);
        ctx.lineTo(x + offset - size * .24, y + size * .08);
        ctx.lineTo(x + offset, y + bar);
        ctx.lineTo(x + width, y + bar);
        ctx.stroke();
        index?.draw(ctx,x,y + indexY);
        body.draw(ctx,x + offset,y);
      });
    }
    if (tree.type === 'script') {
      const base = measureAt(tree.base);
      const top = tree.top && measureAt(tree.top, .64);
      const bottom = tree.bottom && measureAt(tree.bottom, .64);
      const up = -base.ascent * .56 - (top?.descent ?? 0);
      const down = base.descent + size * .18;
      return box(base.width + Math.max(top?.width ?? 0, bottom?.width ?? 0),
        Math.max(base.ascent, top ? top.ascent - up : 0), Math.max(base.descent, bottom ? down + bottom.descent : 0),
        (ctx,x,y) => {
          base.draw(ctx,x,y);
          top?.draw(ctx,x + base.width,y + up);
          bottom?.draw(ctx,x + base.width,y + down);
        });
    }

    if (tree.type === 'flow') {
      const first = measureAt(tree.first);
      const second = measureAt(tree.second);
      const pad = size * .25;
      const gap = size * 1.6;
      const ascent = Math.max(first.ascent, second.ascent) + pad;
      const descent = Math.max(first.descent, second.descent) + pad;
      const leftWidth = first.width + 2 * pad;
      const rightWidth = second.width + 2 * pad;
      return box(leftWidth + gap + rightWidth, ascent, descent, (ctx, x, y) => {
        const right = x + leftWidth + gap;
        const axis = y + (descent - ascent) / 2;
        ctx.lineWidth = Math.max(.8, size * .055);
        ctx.strokeRect(x, y - ascent, leftWidth, ascent + descent);
        ctx.strokeRect(right, y - ascent, rightWidth, ascent + descent);
        rule(ctx, x + leftWidth + pad, axis, right - pad, axis);
        rule(ctx, right - pad, axis, right - 2 * pad, axis - pad);
        rule(ctx, right - pad, axis, right - 2 * pad, axis + pad);
        first.draw(ctx, x + pad, y);
        second.draw(ctx, right + pad, y);
      });
    }

    const rows = tree.rows.map(row => row.map(cell => measureAt(cell, .86)));
    const widths = rows[0].map((_, col) => Math.max(...rows.map(row => row[col].width)) + size * .46);
    const heights = rows.map(row => ({
      ascent: Math.max(...row.map(cell => cell.ascent)) + size * .2,
      descent: Math.max(...row.map(cell => cell.descent)) + size * .2,
    }));
    const width = widths.reduce((sum, value) => sum + value, 0);
    const height = heights.reduce((sum, row) => sum + row.ascent + row.descent, 0);
    const ascent = height / 2 + size * .22;
    return box(width, ascent, height - ascent, (ctx,x,y) => {
      let top = y - ascent;
      let left = x;
      for (const column of widths) {
        rule(ctx,left,top,left,top + height);
        left += column;
      }
      rule(ctx,left,top,left,top + height);
      for (const [row, cells] of rows.entries()) {
        rule(ctx,x,top,x + width,top);
        left = x;
        for (const [col, cell] of cells.entries()) {
          cell.draw(ctx,left + (widths[col] - cell.width) / 2,top + heights[row].ascent);
          left += widths[col];
        }
        top += heights[row].ascent + heights[row].descent;
      }
      rule(ctx,x,top,x + width,top);
    });
  }
  return {parse, measure, maxLength};
})();
