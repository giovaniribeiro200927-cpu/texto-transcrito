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
    await page.evaluate(() => {
      const image = canvas(20,24);
      image.getContext('2d').fillRect(5,6,10,12);
      activateGlyphs([['A',{image,baseline:18}]]);
    });
    await page.locator('.editor-bar a[href="#step2"]:visible').click();
    await page.locator('#projectName').fill('Atividade científica');
    await page.locator('#draft').fill('A primeira↡A segunda↡A terceira↡A quarta');
    await page.getByRole('button',{name:'Mais opções de exportação'}).click();
    const dialog = page.getByRole('dialog');
    await page.locator('#exportPages').fill('8');
    const submit = page.locator('#submitExport');
    await submit.click();
    await page.getByText('O papel escolhido tem 4 página(s). Confira o intervalo.',{exact:true}).waitFor();
    await page.locator('#exportName').fill('Minha atividade');
    await page.locator('#exportPages').fill('4,2');
    await page.locator('#exportOrientation').selectOption('landscape');
    await page.locator('#exportTransparent').check();
    const zipDownload = page.waitForEvent('download');
    await submit.click();
    const zip = await zipDownload;
    assert.equal(zip.suggestedFilename(),'Minha atividade.zip');
    const archive = fs.readFileSync(await zip.path());
    const contents = [];
    let offset = 0;
    while (archive.readUInt32LE(offset) === 0x04034b50) {
      const length = archive.readUInt32LE(offset+18);
      const nameLength = archive.readUInt16LE(offset+26);
      const name = archive.subarray(offset+30,offset+30+nameLength).toString();
      offset += 30+nameLength;
      contents.push([name,archive.subarray(offset,offset+length)]);
      offset += length;
    }
    assert.deepEqual(contents.map(([name]) => name),['Minha atividade-pagina-2.png','Minha atividade-pagina-4.png']);
    const png = contents[0][1];
    assert.equal(png.toString('ascii',1,4),'PNG');
    assert.equal(png.readUInt32BE(16),1754);
    assert.equal(png.readUInt32BE(20),1240);
    const phys = png.indexOf('pHYs');
    assert.equal(png.readUInt32BE(phys+4),5906);
    const decoded = await page.evaluate(async encoded => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + encoded;
      await image.decode();
      const ctx = canvas(image.width,image.height).getContext('2d');
      ctx.drawImage(image,0,0);
      return ctx.getImageData(0,0,1,1).data[3];
    },png.toString('base64'));
    assert.equal(decoded,0);
    await page.locator('#exportFormat').selectOption('jpeg');
    await page.locator('#jpegQuality').selectOption('.75');
    await page.locator('#exportResolution').selectOption('300');
    await page.locator('#exportPages').fill('2');
    const jpgDownload = page.waitForEvent('download');
    await submit.click();
    const jpg = await jpgDownload;
    assert.equal(jpg.suggestedFilename(),'Minha atividade.jpg');
    const jpeg = fs.readFileSync(await jpg.path());
    assert.equal(jpeg.readUInt16BE(0),0xffd8);
    assert.equal(jpeg.readUInt16BE(14),300);
    assert.equal(await page.locator('#pageOrientation').inputValue(),'portrait');
    await page.waitForFunction(async () => (await sheetHistory('readonly', store => store.getAll()))
      .some(item => item.format === 'JPEG' && item.settings.pageOrientation === 'landscape'));
    await page.setViewportSize({width:320,height:850});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('#exportFormat').selectOption('pdf');
    await page.locator('#exportResolution').selectOption('96');
    await page.locator('#exportPages').fill('2-3');
    await page.evaluate(() => { window.print = () => { window.exportPrintInvoked = true; }; });
    await submit.click();
    await dialog.waitFor({state:'hidden'});
    await page.waitForFunction(() => window.exportPrintInvoked);
    assert.equal(await page.title(),'Minha atividade');
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('#documentExportPrint canvas:visible').count(),2);
    const pdf = await page.pdf({preferCSSPageSize:true, printBackground:true, timeout:10000});
    assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length,2);
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    assert.ok(!(await page.title()).includes('Minha atividade'));
    assert.deepEqual(errors,[]);
    console.log('OK: seleção de páginas, ZIP, PNG transparente, tamanho e DPI, JPEG, PDF e impressão.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
