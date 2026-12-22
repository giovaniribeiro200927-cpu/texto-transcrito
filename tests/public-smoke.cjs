const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

(async () => {
  const types = {'.woff2':'font/woff2','.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.txt':'text/plain','.xml':'application/xml','.webmanifest':'application/manifest+json'};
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
    const canonical = 'https://trancrtext.healthlife.app.br/';
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),canonical);
    assert.equal(JSON.parse(await page.locator('script[type="application/ld+json"]').textContent()).url,canonical);
    const image = await page.locator('meta[property="og:image"]').getAttribute('content');
    assert.ok((await page.request.get(base + new URL(image).pathname)).ok());
    const sitemap = await (await page.request.get(base+'/sitemap.xml')).text();
    assert.ok(sitemap.includes(canonical+'privacidade.html'));
    const robots = await (await page.request.get(base+'/robots.txt')).text();
    assert.ok(robots.includes(canonical+'sitemap.xml'));

    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id),'skipContent');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id),'landingMain');
    await page.setViewportSize({width:320,height:850});
    await page.getByRole('button',{name:'Menu',exact:true}).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('link',{name:'Como funciona'}).focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement.parentElement.id === 'como-funciona');
    await page.getByRole('link',{name:'Privacidade',exact:true}).click();
    await page.getByRole('heading',{name:'Política de privacidade',exact:true}).waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.goto(base+'/#step1');
    await page.locator('#sourceMode').selectOption('template');
    await page.locator('#goCapture').click();
    const imageData = await page.evaluate(() => {
      const image = canvas(160,200);
      image.getContext('2d').fillRect(1,1,100,100);
      return image.toDataURL().split(',')[1];
    });
    await page.locator('#file').setInputFiles({name:'grade.png',mimeType:'image/png',buffer:Buffer.from(imageData,'base64')});
    const canvas = page.locator('#photo');
    await canvas.focus();
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    const marked = await page.evaluate(() => corners.map(({x,y}) => [x,y]));
    assert.equal(marked.length,2);
    assert.ok(Math.abs(marked[0][0]-60)<1 && Math.abs(marked[1][0]-62)<1);
    assert.deepEqual(errors,[]);
    console.log('OK: SEO, compartilhamento, privacidade, navegação por teclado e marcação de cantos.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
