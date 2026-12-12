const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

(async () => {
  let updatePublished = false;
  const types = {'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
  const server = http.createServer((req, res) => {
    const file = path.basename(new URL(req.url, 'http://localhost').pathname) || 'index.html';
    if (new URL(req.url, 'http://localhost').pathname === '/index.html') return res.writeHead(307, {Location:'/'}).end();
    const ext = path.extname(file);
    const location = path.join(__dirname, '../dist', file);
    if (!types[ext] || !fs.existsSync(location)) return res.writeHead(404).end();
    let body = fs.readFileSync(location);
    if (file === 'service-worker.js' && updatePublished) body = body.toString().replace('${prefix}v7','${prefix}v8').replace('    await self.skipWaiting();','');
    res.writeHead(200, {'Content-Type': types[ext], 'Cache-Control':'no-store'}).end(body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({executablePath: process.env.TRACO_CHROMIUM, args:['--no-sandbox','--disable-crashpad-for-testing','--no-zygote','--single-process']});
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const page = await browser.newPage({viewport:{width:1440,height:1000}, colorScheme:'light'});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({contentType:'text/css', body:''}));
    await page.goto(base+'/#configuracoes');
    await page.getByText('Studio pronto para uso offline neste navegador.',{exact:true}).waitFor();
    await page.goto(base+'/#step1');
    await page.reload();
    await page.locator('#sourceMode').waitFor({state:'visible'});
    const manifest = await (await page.request.get(base+'/manifest.webmanifest')).json();
    assert.equal(manifest.display,'standalone');
    for (const icon of manifest.icons) {
      const response = await page.request.get(base+'/'+icon.src);
      assert.ok(response.ok());
      assert.equal((await response.body()).readUInt32BE(16),Number(icon.sizes.split('x')[0]));
    }

    await page.goto(base+'/#step1');
    await page.evaluate(() => {
      const image = canvas(15,20);
      image.getContext('2d').fillRect(3,4,7,13);
      activateGlyphs([['A',{image,baseline:17}]]);
    });
    await page.locator('.editor-bar a[href="#step2"]:visible').click();
    await page.locator('#projectName').fill('Projeto local');
    await page.locator('#draft').fill('Primeiro texto.');
    await page.getByText('Salvo neste navegador.',{exact:true}).waitFor();
    await page.context().setOffline(true);
    await page.goto(base+'/#projetos');
    await page.reload();
    await page.getByRole('button',{name:/Continuar · Projeto local/}).click();
    await page.waitForURL('**/#step2');
    assert.equal(await page.locator('#draft').inputValue(),'Primeiro texto.');
    await page.locator('#draft').fill('Trabalho offline.');
    await page.getByText('Salvo neste navegador.',{exact:true}).waitFor();
    const download = page.waitForEvent('download');
    await page.locator('#png').click();
    assert.equal((await download).suggestedFilename(),'Traco-Pagina-1.png');
    await page.goto(base+'/#biblioteca');
    await page.getByRole('button',{name:'Criar modelo de papel'}).waitFor();
    await page.goto(base+'/#cadernos');
    await page.getByRole('button',{name:'Criar caderno'}).waitFor();
    await page.goto(base+'/#configuracoes');
    await page.getByText('Você está offline. As ferramentas locais estão disponíveis.',{exact:true}).waitFor();
    await page.goto(base+'/#step1');
    const fakePhoto = await page.evaluate(() => {
      const image = canvas(160,200);
      image.getContext('2d').fillRect(2,4,50,70);
      return image.toDataURL().split(',')[1];
    });
    await page.getByRole('button',{name:'1. Preparar',exact:true}).click();
    await page.locator('#goCapture').click();
    await page.locator('#file').setInputFiles({name:'foto.png',mimeType:'image/png',buffer:Buffer.from(fakePhoto,'base64')});
    await page.getByText(/Sem conexão para a leitura automática/).waitFor();
    await page.getByRole('button',{name:'Recortar letras manualmente'}).click();
    await page.locator('#manualSamples canvas').waitFor({state:'visible'});

    await page.context().setOffline(false);
    await page.goto(base+'/#step2');
    await page.locator('#draft').fill('Texto que deve sobreviver à atualização.');
    updatePublished = true;
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await page.getByText('Uma atualização do Traço Studio está disponível.',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Atualizar agora'}).click();
    await page.waitForFunction(async () => (await caches.keys()).some(name => name.endsWith(':v8'))
      && !(await caches.keys()).some(name => name.endsWith(':v7')));
    await page.goto(base+'/#projetos');
    await page.getByRole('button',{name:/Continuar · Projeto local/}).click();
    assert.equal(await page.locator('#draft').inputValue(),'Texto que deve sobreviver à atualização.');
    assert.deepEqual(errors,[]);
    console.log('OK: manifesto, ícones, cache, edição e exportação offline, recorte manual e atualização com projeto salvo.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
