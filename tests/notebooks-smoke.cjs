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
    await page.goto(base);
    await page.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open('traco-projects', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('projects', {keyPath:'id'});
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const transaction = db.transaction('projects', 'readwrite');
        const sample = canvas(15, 20);
        sample.getContext('2d').fillRect(3, 4, 7, 13);
        transaction.objectStore('projects').add({
          id:'legacy', name:'Projeto anterior', text:'Uma folha anterior à migração.',
          samples:[{character:'a', baseline:17, png:sample.toDataURL()}], versions:[],
          settings:{pageModel:'a4', paper:'plain', size:'22', pageOrientation:'landscape'}, updated:1,
        });
        transaction.oncomplete = () => { db.close(); resolve(); };
        transaction.onabort = () => reject(transaction.error);
      };
    }));
    await page.goto(base+'/#projetos');
    await page.getByRole('button',{name:/Continuar · Projeto anterior/}).click();
    await page.waitForURL('**/#step2');
    await page.goto(base+'/#cadernos');
    await page.getByText('Crie seu primeiro caderno', {exact:false}).waitFor();
    // O editor preserva a fonte ativa quando a navegação muda apenas o hash.
    await page.getByRole('button',{name:'Criar caderno',exact:true}).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Título').fill('Caderno de estudos');
    await dialog.getByLabel('Categoria').fill('Escola');
    await dialog.getByLabel('Capa').selectOption('forest');
    await dialog.getByRole('button',{name:'Salvar caderno'}).click();
    await page.getByText('Caderno criado.', {exact:true}).waitFor();
    assert.equal(await page.locator('#openNotebookTitle').getAttribute('data-cover'),'forest');
    await page.locator('#divisionName').fill('Matemática');
    await page.getByRole('button',{name:'Adicionar divisória'}).click();
    await page.getByRole('heading',{name:'Matemática',exact:true}).waitFor();
    const general = page.locator('.notebook-division').filter({has:page.getByRole('heading',{name:'Geral',exact:true})});
    await general.getByLabel('Adicionar documento existente').selectOption('legacy');
    await general.getByRole('button',{name:'Adicionar documento em Geral'}).click();
    await page.getByRole('button',{name:'Abrir página Projeto anterior'}).waitFor();
    await page.getByRole('button',{name:'Nova página em Geral'}).click();
    await page.waitForURL('**/#step2');
    await page.locator('#projectName').fill('Equações');
    await page.locator('#draft').fill('Minha equação favorita.');
    await page.getByText('Salvo neste navegador.',{exact:true}).waitFor();
    await page.locator('.editor-bar a[href="#cadernos"]').click();
    const second = page.getByRole('button',{name:'Abrir página Equações'});
    await second.waitFor();
    await page.getByRole('button',{name:'Subir página Equações'}).click();
    await page.getByText('Ordem atualizada.',{exact:true}).waitFor();
    assert.equal(await general.locator('.notebook-page').first().getByRole('button').first().textContent(),'Equações');
    await page.getByRole('button',{name:'Favorita: Equações'}).click();
    await page.getByText('Página favoritada.',{exact:true}).waitFor();
    await page.getByRole('checkbox',{name:'Mostrar páginas favoritas'}).check();
    assert.equal(await page.locator('.notebook-page').count(),1);
    await page.getByRole('checkbox',{name:'Mostrar páginas favoritas'}).uncheck();
    const target = page.getByLabel('Mover Equações para outra divisória');
    await target.selectOption({label:'Matemática'});
    await page.getByText('Página movida.',{exact:true}).waitFor();
    const math = page.locator('.notebook-division').filter({has:page.getByRole('heading',{name:'Matemática',exact:true})});
    assert.equal(await math.locator('.notebook-page').count(),1);
    await page.reload();
    await page.locator('#notebookSearch').fill('equação favorita');
    await page.getByRole('button',{name:'Abrir caderno Caderno de estudos'}).click();
    await page.locator('#notebookSearch').fill('');
    assert.equal(await math.locator('.notebook-page').count(),1);
    await page.getByRole('button',{name:'Duplicar caderno'}).click();
    await page.getByRole('heading',{name:'Caderno de estudos (cópia)'}).waitFor();
    const copies = await page.evaluate(async () => {
      const [books, projects] = await studioTransaction(['notebooks','projects'],'readonly', stores =>
        [stores.notebooks.getAll(), stores.projects.getAll()]);
      return {books, projects:projects.map(({id,text}) => ({id,text}))};
    });
    assert.equal(copies.books.length,2);
    const ids = copies.books.flatMap(book => book.divisions.flatMap(division => division.pages.map(page => page.projectId)));
    assert.equal(new Set(ids).size,4);
    assert.equal(copies.projects.filter(project => project.text === 'Minha equação favorita.').length,2);

    page.once('dialog', confirmation => confirmation.accept());
    await page.getByRole('button',{name:'Excluir caderno',exact:true}).click();
    await page.getByText('Caderno excluído. Os documentos foram mantidos.',{exact:true}).waitFor();
    assert.equal(await page.evaluate(async () => (await studioTransaction(['projects'],'readonly', stores => stores.projects.getAll())).length),4);
    await page.getByRole('button',{name:'Abrir caderno Caderno de estudos'}).click();
    await page.setViewportSize({width:320,height:850});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.evaluate(() => { window.print = () => { window.notebookPrintInvoked = true; }; });
    await page.getByRole('button',{name:'Salvar caderno em PDF'}).click();
    await page.waitForFunction(() => window.notebookPrintInvoked);
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('#notebookPrint canvas:visible').count(),2);
    const pdf = await page.pdf({preferCSSPageSize:true, printBackground:true, timeout:10000});
    assert.equal(pdf.subarray(0, 5).toString(),'%PDF-');
    const pdfSource = pdf.toString('latin1');
    assert.equal(pdfSource.match(/\/Type\s*\/Page\b/g)?.length,2);
    const paperSizes = new Set(pdfSource.match(/\/MediaBox\s*\[[^\]]+\]/g));
    assert.equal(paperSizes.size,2);
    assert.deepEqual(errors,[]);
    console.log('OK: migração do IndexedDB, capas, divisórias, ordem, favoritos, pesquisa, cópia independente, exclusão e PDF.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
