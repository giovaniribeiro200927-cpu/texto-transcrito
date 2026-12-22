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
    const axe = require('axe-core');
    const failures = [];
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({contentType:'text/css', body:''}));
    async function audit(name) {
      await page.evaluate(axe.source);
      const violations = await page.evaluate(async () => (await axe.run({
        runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice']},
      })).violations.map(({id,nodes}) => ({id,nodes:nodes.map(node => ({target:node.target,detail:node.failureSummary}))})));
      if (violations.length) failures.push({name,violations});
    }
    await page.goto(base);
    await audit('Página inicial clara');
    await page.locator('#landing .theme-toggle').click();
    await audit('Página inicial escura');
    await page.setViewportSize({width:320,height:850});
    await audit('Página inicial móvel');
    await page.goto(base+'/#studio');
    await page.getByRole('button',{name:'Buscar ferramentas'}).click();
    await audit('Central de comandos');
    await page.keyboard.press('Escape');
    await page.goto(base+'/#projetos');
    await page.getByRole('button',{name:'Lixeira',exact:true}).click();
    await audit('Lixeira');
    await page.goto(base+'/#biblioteca');
    await page.getByRole('heading',{name:'Biblioteca de modelos',exact:true}).waitFor();
    await audit('Biblioteca');
    await page.getByRole('button',{name:'Criar modelo de papel'}).click();
    await audit('Diálogo do papel');
    await page.getByRole('button',{name:'Fechar',exact:true}).click();
    await page.goto(base+'/#configuracoes');
    await page.locator('#defaultSettings').waitFor({state:'visible'});
    await audit('Configurações');
    await page.goto(base+'/#historico');
    await page.locator('#historyPanel').waitFor({state:'visible'});
    await audit('Histórico');
    await page.goto(base+'/#cadernos');
    await page.getByRole('heading',{name:'Cadernos digitais',exact:true}).waitFor();
    await audit('Cadernos');
    await page.goto(base+'/#step1');
    await page.locator('#goCapture').click();
    await audit('Captura');
    await page.evaluate(() => {
      const image = canvas(15,20);
      image.getContext('2d').fillRect(3,4,7,13);
      activateGlyphs([['A',{image,baseline:17}]]);
    });
    await page.goto(base+'/#step2');
    await page.locator('#draft').waitFor({state:'visible'});
    await page.locator('#mathPanel summary').click();
    await audit('Editor com matemática');
    await page.goto(base+'/#documento');
    await page.getByRole('button',{name:'Mais opções de exportação'}).click();
    await audit('Diálogo de exportação');
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:1440,height:1000});
    await page.goto(base+'/#personalizar');
    await page.locator('#editorProperties').waitFor({state:'visible'});
    await audit('Editor em três colunas');
    await page.goto(base+'/privacidade.html');
    await audit('Política de privacidade');
    assert.deepEqual(failures,[]);
    console.log('OK: 15 verificações de acessibilidade com axe-core.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(JSON.stringify(error.actual ?? error.message,null,2)); process.exit(1); });
