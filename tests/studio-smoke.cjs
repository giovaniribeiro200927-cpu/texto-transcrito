const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

(async () => {
  const types = {'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml'};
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
    await page.goto(base);
    await page.getByRole('heading',{name:'Sua letra. Suas ideias. Infinitas possibilidades.'}).waitFor();
    const before = await page.locator('#demoPaper canvas').first().evaluate(canvas => canvas.toDataURL());
    await page.locator('#demoText').fill('Uma frase nova.');
    await page.waitForFunction(previous => document.querySelector('#demoPaper canvas').toDataURL() !== previous, before);
    assert.equal(await page.locator('#draft').inputValue(), '');
    await page.locator('#landing .theme-toggle').click();
    await page.reload();
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await page.locator('#landing .start').click();
    await page.getByRole('heading',{name:'Seu espaço de escrita'}).waitFor();
    await page.locator('#studioNav a[href="#digitalizar"]').click();
    await page.locator('#replacementPanel').waitFor({state:'visible'});
    assert.equal(await page.locator('#step2').isVisible(),false);
    await page.goto(base + '/#configuracoes');
    await page.locator('#default-pageModel').selectOption('dots');
    await page.getByRole('button',{name:'Salvar como padrão'}).click();
    await page.goto(base + '/#step1');
    assert.equal(await page.locator('#cameraFile').getAttribute('capture'), 'environment');
    const darkPhoto = await page.evaluate(() => {
      const photo = canvas(160, 200);
      photo.getContext('2d').fillRect(0, 0, photo.width, photo.height);
      return photo.toDataURL().split(',')[1];
    });
    await page.locator('#sourceMode').selectOption('template');
    await page.locator('#cameraFile').setInputFiles({name:'escura.png', mimeType:'image/png', buffer:Buffer.from(darkPhoto, 'base64')});
    await page.waitForFunction(() => byId('photoQuality').textContent.includes('parece escura'));
    await page.locator('#alignment').waitFor({state:'visible'});
    const transfer = await page.evaluateHandle(encoded => {
      const data = new DataTransfer();
      data.items.add(new File([Uint8Array.from(atob(encoded), char => char.charCodeAt(0))], 'enviada.png', {type:'image/png'}));
      return data;
    }, darkPhoto);
    await page.locator('#captureZone').dispatchEvent('drop', {dataTransfer:transfer});
    await page.waitForFunction(() => !byId('photoQuality').hidden && byId('photoQuality').textContent.includes('baixa resolução'));
    await transfer.dispose();
    await page.evaluate(() => {
      const image = canvas(16,20);
      image.getContext('2d').fillRect(4,5,7,10);
      activateGlyphs([['A',{image,baseline:16}]]);
    });
    await page.locator('#savedFontPanel summary').click();
    await page.locator('#fontName').fill('Teste do Studio');
    await page.getByRole('button',{name:'Salvar fonte atual'}).click();
    await page.locator('#projectName').fill('Relatório piloto');
    await page.locator('#draft').fill('A minha folha.');
    await page.getByText('Salvo neste navegador.',{exact:true}).waitFor();
    const download = page.waitForEvent('download');
    await page.locator('#png').click();
    assert.equal((await download).suggestedFilename(),'Traco-Pagina-1.png');
    await page.waitForFunction(async () => (await sheetHistory('readonly',store=>store.getAll())).length === 1);
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('#studioNav').isVisible(),false);
    assert.equal(await page.locator('#pages canvas').first().isVisible(),true);
    await page.emulateMedia({media:'screen'});
    await page.goto(base + '/#projetos');
    await page.reload();
    await page.getByRole('button',{name:/Continuar · Relatório piloto/}).click();
    await page.waitForURL('**/#step2');
    assert.equal(await page.locator('#draft').inputValue(),'A minha folha.');
    assert.equal(await page.locator('#pageModel').inputValue(),'dots');
    assert.equal(await page.evaluate(() => glyphs.get('A').baseline),16);
    await page.locator('#studioNav a[href="#novo"]').click();
    await page.waitForURL('**/#step2');
    assert.equal(await page.locator('#draft').inputValue(),'');
    await page.locator('#studioNav a[href="#historico"]').click();
    await page.getByRole('button',{name:/A minha folha.*PNG/}).waitFor();
    await page.locator('#studioNav a[href="#fontes"]').click();
    await page.getByRole('button',{name:'Teste do Studio'}).waitFor();
    await page.locator('#studioNav a[href="#biblioteca"]').click();
    await page.locator('#lobbySearch').fill('pontilhado');
    assert.equal(await page.locator('#lobbyOptions a:visible').count(),1);
    for (const width of [320,393,768,1024,1440,2560]) {
      await page.setViewportSize({width,height:900});
      for (const hash of ['inicio','studio','biblioteca','step1','documento']) {
        await page.goto(base+'/#'+hash);
        await page.waitForFunction(() => document.fonts.status === 'loaded');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), width+' #'+hash);
      }
    }
    await page.setViewportSize({width:393,height:850});
    await page.goto(base+'/#inicio');
    await page.getByRole('button',{name:'Menu',exact:true}).click();
    await page.getByRole('link',{name:'Como funciona'}).click();
    await page.waitForURL('**/#como-funciona');
    await page.locator('#marketingNav').waitFor({state:'hidden'});
    await page.goto(base+'/#studio');
    const menu = page.getByRole('button',{name:'Menu do Studio'});
    await menu.click();
    await page.locator('#studioNav a[href="#ajuda"]').focus();
    await page.keyboard.press('Escape');
    assert.equal(await menu.getAttribute('aria-expanded'),'false');
    assert.equal(await menu.evaluate(element => element === document.activeElement),true);
    await page.goto(base+'/#projetos');
    await page.getByRole('button',{name:/Continuar · Relatório piloto/}).click();
    await page.waitForURL('**/#step2');
    const pdf = await page.pdf({preferCSSPageSize:true, printBackground:true, timeout:10000});
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    assert.deepEqual(errors,[]);
    console.log('OK: landing, demo, tema, navegação, digitalização, projeto e fonte persistidos, histórico, PNG, impressão CSS e seis larguras sem overflow.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
