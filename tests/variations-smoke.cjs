const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

(async () => {
  const types = {'.woff2':'font/woff2','.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
  const server = http.createServer((req, res) => {
    const file = path.basename(new URL(req.url, 'http://localhost').pathname) || 'index.html';
    const ext = path.extname(file);
    const location = path.join(__dirname, '../dist', file);
    if (!types[ext] || !fs.existsSync(location)) return res.writeHead(404).end();
    res.writeHead(200, {'Content-Type': types[ext] + '; charset=utf-8'}).end(fs.readFileSync(location));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({executablePath: process.env.TRACO_CHROMIUM, args:['--no-sandbox','--disable-crashpad-for-testing','--no-zygote','--single-process']});
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const page = await browser.newPage({viewport:{width:1440,height:1000}, colorScheme:'light'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({contentType:'text/css', body:''}));
    await page.goto(base + '/#step1');
    await page.evaluate(() => {
      const image = canvas(240,120);
      const ctx = image.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0,0,240,120);
      ctx.strokeStyle = '#151515';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(25,90); ctx.lineTo(52,28); ctx.lineTo(80,89);
      ctx.moveTo(37,65); ctx.lineTo(69,65);
      ctx.moveTo(144,85); ctx.lineTo(172,33); ctx.lineTo(208,79);
      ctx.moveTo(154,69); ctx.lineTo(196,60);
      ctx.stroke();
      manuscriptImage = image;
      manuscriptPage = handwriting.prepare(image);
      manualPhoto.width = image.width;
      manualPhoto.height = image.height;
      byId('manualSamples').hidden = false;
      updateManualCrop();
      calibrationEvent('review');
    });
    await page.locator('#manualSamples summary').click();
    const photo = page.locator('#manualPhoto');
    for (const [left, right] of [[12,92],[131,219]]) {
      const bounds = await photo.boundingBox();
      await photo.click({position:{x:bounds.width * left / 240,y:bounds.height * 15 / 120}});
      await photo.click({position:{x:bounds.width * right / 240,y:bounds.height * 103 / 120}});
      await page.locator('#manualLetter').fill('A');
      await page.locator('#addCrop').click();
    }
    assert.equal(await page.locator('#sampleGrid .sample-card').count(),2);
    await page.locator('#applySamples').click();
    assert.equal(await page.evaluate(() => captureFont()[0].variants.length),1);
    await page.locator('#fontName').fill('Minha caligrafia dinâmica');
    await page.getByRole('button',{name:'Salvar fonte atual'}).click();
    await page.waitForFunction(() => byId('calibrationSaveStatus').textContent.includes('salva neste navegador'));
    await page.locator('#projectName').fill('Projeto com variantes');
    await page.locator('#draft').fill('AAAAAAAAA AAAAAAAA');
    await page.waitForFunction(() => byId('pages').firstElementChild);
    await page.locator('#variationSettings summary').click();
    const pixels = () => page.locator('#pages canvas').first().evaluate(canvas => canvas.toDataURL());
    const uniform = await pixels();
    await page.locator('#variationMode').selectOption('natural');
    await page.waitForFunction(previous => byId('pages').firstElementChild.toDataURL() !== previous, uniform);
    const natural = await pixels();
    await page.evaluate(() => render());
    assert.equal(await pixels(),natural);
    await page.locator('#variationMode').selectOption('custom');
    for (const id of ['variationTilt','variationBaseline','variationSize','variationSpacing','variationInk']) {
      if (['variationTilt','variationInk'].includes(id)) await page.locator('#'+id+'Slider').fill('0');
      else await page.locator('#'+id).selectOption('0');
    }
    await page.evaluate(() => render());
    await page.locator('#variationSamples').selectOption('on');
    await page.evaluate(() => render());
    const alternateOnly = await pixels();
    assert.notEqual(alternateOnly,uniform);
    await page.locator('#variationSamples').selectOption('off');
    await page.waitForFunction(previous => byId('pages').firstElementChild.toDataURL() === previous,uniform);
    await page.locator('#variationMode').selectOption('natural');
    await page.getByText('Salvo neste navegador.',{exact:true}).waitFor();
    await page.goto(base+'/#projetos');
    await page.reload();
    await page.getByRole('button',{name:/Continuar · Projeto com variantes/}).click();
    await page.waitForURL('**/#step2');
    assert.equal(await page.locator('#variationMode').inputValue(),'natural');
    assert.equal(await page.evaluate(() => captureFont()[0].variants.length),1);
    assert.equal(await pixels(),natural);
    const pngDownload = page.waitForEvent('download');
    await page.locator('#png').click();
    const png = await pngDownload;
    assert.equal(fs.readFileSync(await png.path()).toString('base64'),natural.split(',')[1]);
    await page.locator('.editor-bar a[href="#step1"]').click();
    await page.locator('#glyphPreview summary').click();
    const primary = await page.evaluate(() => captureFont()[0].png);
    await page.getByRole('button',{name:'Tornar principal: A, alternativa 1',exact:true}).click();
    const promoted = await page.evaluate(() => captureFont()[0]);
    assert.equal(promoted.variants[0].png,primary);
    await page.getByRole('button',{name:'Remover amostra 2 de A',exact:true}).click();
    assert.equal(await page.evaluate(() => captureFont()[0].variants),undefined);
    const library = await page.evaluate(() => savedFonts().find(font => font.name === 'Minha caligrafia dinâmica').samples[0]);
    assert.equal(library.variants.length,1);
    const normalized = await page.evaluate(() => {
      function stroke(opacity) {
        const image = canvas(15, 18);
        const context = image.getContext('2d');
        context.globalAlpha = opacity;
        context.fillRect(3, 3, 8, 12);
        return evenInk(image, [24, 35, 56]).getContext('2d').getImageData(6, 6, 1, 1).data[3];
      }
      return [stroke(.25), stroke(.95)];
    });
    assert.deepEqual(normalized,[255,255]);
    await page.evaluate(() => {
      byId('draft').value = 'ÁÁ';
      render();
    });
    assert.equal(await page.locator('#missing').textContent(),'');
    const strokeTest = await page.evaluate(() => {
      function ring(thickness) {
        const image = canvas(60, 60);
        const context = image.getContext('2d');
        context.lineWidth = thickness;
        context.beginPath();
        context.ellipse(30, 30, 14, 18, 0, 0, Math.PI * 2);
        context.stroke();
        return image;
      }
      const thin = ring(4);
      const thick = ring(11);
      const target = document.createElement('div');
      const rendered = [];
      const native = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
        if (this.canvas.parentElement === target) rendered.push(inkStrokeWidth(source));
        return native.call(this, source, ...args);
      };
      try {
        render({target, text:'aooo', samples:new Map([
          ['a',{image:thin,baseline:48}], ['o',{image:thick,baseline:48}],
          ['c',{image:thin,baseline:48}],
        ])});
      } finally {
        CanvasRenderingContext2D.prototype.drawImage = native;
      }
      return {thin:inkStrokeWidth(thin), thick:inkStrokeWidth(thick), rendered};
    });
    assert.ok(strokeTest.thick > strokeTest.thin * 2);
    assert.equal(strokeTest.rendered[0],strokeTest.thin);
    assert.ok(strokeTest.rendered[1] < strokeTest.thick * .8);
    assert.deepEqual(strokeTest.rendered.slice(1),Array(3).fill(strokeTest.rendered[1]));
    assert.deepEqual(errors,[]);
    console.log('OK: dois recortes manuais do mesmo caractere, alternância, modos, reabertura e PNG idêntico à prévia.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
