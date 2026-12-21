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
    await page.goto(base+'/#step1');
    const encoded = await page.evaluate(() => {
      const glyph = canvas(15,20);
      glyph.getContext('2d').fillRect(3,4,7,13);
      activateGlyphs([['A',{image:glyph,baseline:17}]]);
      const photo = canvas(80,60);
      const context = photo.getContext('2d');
      context.fillStyle = '#ed2224';
      context.fillRect(0,0,80,60);
      return photo.toDataURL().split(',')[1];
    });
    await page.locator('.editor-bar a[href="#step2"]:visible').click();
    await page.locator('#projectName').fill('Projeto ilustrado');
    await page.locator('#documentImagesPanel summary').click();
    await page.locator('#documentImageFile').setInputFiles({name:'Figura.png',mimeType:'image/png',buffer:Buffer.from(encoded,'base64')});
    await page.getByText('Imagem inserida.',{exact:true}).waitFor();
    await page.locator('#documentImageName').fill('Retângulo vermelho');
    await page.locator('#documentImageWidth').selectOption('25');
    await page.locator('#documentImageAlign').selectOption('right');
    await page.getByRole('button',{name:'Selecionar marca no texto'}).click();
    assert.match(await page.locator('#draft').evaluate(input => input.value.slice(input.selectionStart,input.selectionEnd)),/^⟦imagem:/u);
    await page.getByRole('button',{name:'Remover imagem',exact:true}).click();
    assert.equal(await page.locator('#documentImage option').count(),1);
    await page.locator('#undoText').click();
    assert.equal(await page.locator('#documentImage option').count(),2);
    await page.getByText('Salvo neste navegador.',{exact:true}).waitFor();
    await page.goto(base+'/#projetos');
    await page.reload();
    await page.getByRole('button',{name:/Continuar · Projeto ilustrado/}).click();
    await page.waitForURL('**/#step2');
    const sample = await page.evaluate(() => {
      const paper = byId('pages').firstElementChild;
      const pixel = [...paper.getContext('2d').getImageData(paper.width*.82, paper.height*.1, 1, 1).data];
      return {pixel, record:documentImages.snapshot()[0], png:paper.toDataURL()};
    });
    assert.deepEqual(sample.pixel,[237,34,36,255]);
    assert.equal(sample.record.width,25);
    assert.equal(sample.record.align,'right');
    assert.equal(sample.record.name,'Retângulo vermelho');
    const download = page.waitForEvent('download');
    await page.locator('#png').click();
    const file = await download;
    assert.equal(fs.readFileSync(await file.path()).toString('base64'),sample.png.split(',')[1]);
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('#pages canvas').first().isVisible(),true);
    assert.deepEqual(errors,[]);
    console.log('OK: imagem, seleção, alinhamento, desfazer, persistência, PNG e prévia de impressão.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
