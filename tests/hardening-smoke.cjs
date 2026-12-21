const { chromium, firefox, webkit } = require('playwright');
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
    const headers = {
      'Content-Type':types[ext], 'X-Content-Type-Options':'nosniff',
      'Cache-Control':'no-cache',
    };
    if (ext === '.html') Object.assign(headers, {
      'Content-Security-Policy':"frame-ancestors 'self'",
      'Referrer-Policy':'strict-origin-when-cross-origin',
      'Permissions-Policy':'camera=(self), microphone=(), geolocation=()',
    });
    res.writeHead(200, headers).end(fs.readFileSync(location));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const engine = process.env.TRACO_WEBKIT === '1' ? webkit : process.env.TRACO_FIREFOX === '1' ? firefox : chromium;
  const browser = engine !== chromium ? await engine.launch() : await chromium.launch({executablePath: process.env.TRACO_CHROMIUM, args:['--no-sandbox','--disable-crashpad-for-testing','--no-zygote','--single-process']});
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const page = await browser.newPage({viewport:{width:1440,height:1000}, colorScheme:'light'});
    const violations = [];
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.exposeFunction('recordViolation', directive => violations.push(directive));
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', event => recordViolation(event.effectiveDirective));
    });
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({contentType:'text/css', body:''}));
    const landing = await page.goto(base+'/#constructor');
    assert.equal(landing.headers()['content-security-policy'],"frame-ancestors 'self'");
    assert.equal(landing.headers()['x-content-type-options'],'nosniff');
    await page.getByRole('heading',{name:/O futuro da escrita/}).waitFor();
    await page.goto(base+'/#step1');
    assert.match(await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content'),/default-src 'none'/);
    await page.locator('#goCapture').click();
    await page.locator('#file').setInputFiles({
      name:'desenho.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    });
    await page.getByText('Escolha uma foto, como JPEG ou PNG.',{exact:true}).waitFor();
    await page.locator('#file').setInputFiles({
      name:'foto.png',mimeType:'image/png',buffer:Buffer.alloc(25 * 1024 * 1024 + 1),
    });
    await page.getByText('A foto excede 25 MB. Reduza o tamanho do arquivo.',{exact:true}).waitFor();
    await page.evaluate(() => {
      const image = canvas(15,20);
      image.getContext('2d').fillRect(3,4,7,13);
      activateGlyphs([['A',{image,baseline:17}]]);
    });
    await page.locator('.editor-bar a[href="#step2"]:visible').click();
    await page.locator('#projectName').fill('Projeto em revisão');
    await page.locator('#draft').fill('Texto original.');
    await page.getByText('Salvo neste navegador.',{exact:true}).waitFor();
    const metrics = await page.evaluate(() => {
      const prototype = CanvasRenderingContext2D.prototype;
      const original = prototype.measureText;
      let measurements = 0;
      prototype.measureText = function (...args) {
        measurements++;
        return original.apply(this,args);
      };
      try {
        byId('draft').value = 'bbbb '.repeat(900);
        render();
        return {measurements, pages:byId('pages').children.length};
      } finally {
        prototype.measureText = original;
      }
    });
    assert.ok(metrics.pages > 1);
    assert.ok(metrics.measurements <= metrics.pages + 3);
    await page.evaluate(() => {
      const nativePut = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (...args) {
        if (this.name === 'projects') throw new DOMException('Falha de disco simulada','QuotaExceededError');
        return nativePut.apply(this,args);
      };
      window.restorePut = () => { IDBObjectStore.prototype.put = nativePut; };
    });
    await page.locator('#draft').fill('Texto durante a falha.');
    await page.getByText('O navegador não conseguiu salvar este projeto.',{exact:true}).waitFor();
    await page.getByRole('link',{name:'Novo projeto',exact:true}).click();
    assert.equal(await page.locator('#draft').inputValue(),'Texto durante a falha.');
    await page.waitForFunction(() => byId('projectStatus').textContent.includes('não conseguiu'));
    await page.evaluate(() => window.restorePut());
    assert.equal(await page.evaluate(() => studioProjects.flushProject()),true);
    await page.goto(base+'/#projetos');
    await page.reload();
    await page.getByRole('button',{name:/Continuar · Projeto em revisão/}).click();
    assert.equal(await page.locator('#draft').inputValue(),'Texto durante a falha.');
    const exportEvent = page.waitForEvent('download');
    await page.locator('#png').click();
    const png = fs.readFileSync(await (await exportEvent).path());
    assert.equal(png.subarray(1,4).toString(),'PNG');
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('#studioNav').isVisible(),false);
    assert.equal(await page.locator('#pages canvas').first().isVisible(),true);
    assert.deepEqual(violations,[]);
    assert.deepEqual(errors,[]);
    console.log(`OK (${engine.name()}): CSP, validação de fotos, escrita após falha de armazenamento e ${metrics.measurements} medições em ${metrics.pages} páginas.`);
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
