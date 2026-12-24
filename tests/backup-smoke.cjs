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
    await page.goto(base+'/#configuracoes');
    await page.evaluate(async () => {
      const image = canvas(15,20);
      image.getContext('2d').fillRect(3,4,7,13);
      const png = image.toDataURL();
      const samples = [{character:'A', baseline:17, png, variants:[{baseline:18, png}]}];
      const figure = {id:'7b07d45f-cc99-4dfd-be74-7a154c82702e', uri:png, width:50, align:'center', name:'Imagem da versão'};
      const version = {name:'Projeto de teste', text:'Versão inicial\n' + documentImages.marker(figure.id),
        settings:{pageModel:'a4'}, samples, figures:[figure], updated:1};
      localStorage.setItem(projectFolderCatalogKey, JSON.stringify(['Rascunhos']));
      const project = {...version, id:'project-test', text:'Documento recuperável', figures:[], updated:2, versions:[version], folder:'Estudos', tags:['Revisão'], favorite:true, trashedAt:3};
      const book = {
        id:'book-test', name:'Caderno de teste', cover:'forest', category:'Escola', updated:2,
        divisions:[{id:'division-test', name:'Geral', pages:[{projectId:project.id, favorite:true}]}],
      };
      await studioTransaction(['projects','notebooks'],'readwrite', stores =>
        [stores.projects.add(project), stores.notebooks.add(book)]);
      localStorage.setItem(fontLibraryKey, JSON.stringify([{name:'Minha letra', samples}]));
      localStorage.setItem(settingsKey, JSON.stringify({pageModel:'dots'}));
      localStorage.setItem('traco.theme.v1','dark');
      localStorage.setItem('traco.paper-library.v1', JSON.stringify({
        models:[{id:'custom-test', name:'Meu papel', settings:{pageModel:'a4'}}],
        favorites:['custom-test','a4'],
      }));
    });
    const download = page.waitForEvent('download');
    await page.getByRole('button',{name:'Baixar backup'}).click();
    const file = await download;
    const data = fs.readFileSync(await file.path());
    const exported = JSON.parse(data);
    assert.equal(exported.projects.length,1);
    const fresh = base.replace('127.0.0.1','localhost');
    await page.goto(fresh+'/#configuracoes');
    assert.equal(await page.evaluate(() => localStorage.getItem(fontLibraryKey)),null);
    const picker = page.locator('#studioBackupFile');
    const confirm = page.getByRole('button',{name:'Restaurar dados',exact:true});
    const load = buffer => picker.setInputFiles({name:'backup.json', mimeType:'application/json', buffer});

    const invalid = structuredClone(exported);
    invalid.notebooks[0].divisions[0].pages[0].projectId = 'missing';
    await load(Buffer.from(JSON.stringify(invalid)));
    await page.getByText(/dados inválidos ou incompatíveis/).waitFor();
    assert.equal(await confirm.isVisible(),false);

    await load(data);
    await confirm.waitFor();
    await page.getByRole('button',{name:'Cancelar',exact:true}).click();
    assert.equal(await page.evaluate(async () => (await studioTransaction(['projects'],'readonly', stores => stores.projects.getAll())).length),0);
    await load(data);
    await confirm.click();
    await page.getByText(/Backup restaurado/).waitFor();
    await page.getByRole('button',{name:'Recarregar configurações'}).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    const restored = await page.evaluate(async () => {
      const [projects, notebooks] = await studioTransaction(['projects','notebooks'],'readonly',
        stores => [stores.projects.getAll(), stores.notebooks.getAll()]);
      return {projects, notebooks, fonts:savedFonts(), paper:JSON.parse(localStorage.getItem('traco.paper-library.v1'))};
    });
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem(projectFolderCatalogKey))), ['Rascunhos']);
    assert.equal(restored.projects[0].folder, 'Estudos');
    assert.deepEqual(restored.projects[0].tags, ['Revisão']);
    assert.equal(restored.projects[0].favorite, true);
    assert.equal(restored.projects[0].trashedAt, 3);
    assert.ok(restored.projects[0].versions[0].text.startsWith('Versão inicial'));
    assert.equal(restored.projects[0].versions[0].figures[0].name,'Imagem da versão');
    assert.equal(restored.notebooks[0].divisions[0].pages[0].projectId,'project-test');
    assert.equal(restored.fonts[0].samples[0].variants[0].baseline,18);
    assert.ok(restored.paper.favorites.includes('custom-test'));

    await page.evaluate(async () => {
      await studioTransaction(['projects'],'readwrite', stores => {
        const read = stores.projects.get('project-test');
        read.onsuccess = () => stores.projects.put({...read.result, text:'Edição local'});
        return read;
      });
      localStorage.setItem(settingsKey, JSON.stringify({pageModel:'college'}));
    });
    for (let attempt=0; attempt<2; attempt++) {
      await load(data);
      await confirm.click();
      await page.getByText(/Backup restaurado/).waitFor();
    }
    const merged = await page.evaluate(async () => {
      const [projects, notebooks] = await studioTransaction(['projects','notebooks'],'readonly',
        stores => [stores.projects.getAll(), stores.notebooks.getAll()]);
      return {projects, notebooks, preference:JSON.parse(localStorage.getItem(settingsKey)).pageModel};
    });
    assert.deepEqual(merged.projects.map(project => project.text).sort(),['Documento recuperável','Edição local']);
    const copy = merged.projects.find(project => project.text === 'Documento recuperável');
    assert.ok(merged.notebooks.some(book => book.divisions[0].pages[0].projectId === copy.id));
    assert.equal(merged.notebooks.length,2);
    assert.equal(merged.preference,'college');
    const quotaBackup = structuredClone(exported);
    quotaBackup.fonts[0].name = 'Fonte que não deve sobrar';
    quotaBackup.paper.models[0].id = 'custom-quota';
    quotaBackup.paper.models[0].name = 'Modelo que excede a cota';
    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key,value) {
        if (key === 'traco.paper-library.v1') throw new DOMException('Limite simulado', 'QuotaExceededError');
        return original.call(this,key,value);
      };
    });
    await load(Buffer.from(JSON.stringify(quotaBackup)));
    await confirm.click();
    await page.getByText('O navegador não conseguiu concluir a operação de backup.',{exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(() => savedFonts().map(font => font.name)),['Minha letra']);
    assert.deepEqual(errors,[]);
    console.log('OK: backup, recuperação em origem limpa, versões e variantes, validação, conflitos e reimportação.');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
