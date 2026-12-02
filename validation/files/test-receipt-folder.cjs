// Browser integration test. Pass a built Atlas HTML file, e.g. node test-receipt-folder.cjs index.html.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const assert = require('node:assert/strict');
let playwright;
try { playwright = require('playwright'); }
catch { playwright = require(path.join(process.env.USERPROFILE, '.cache', 'codex-runtimes',
  'codex-primary-runtime', 'dependencies', 'node', 'node_modules', 'playwright')); }

async function buildControls(page, url, side) {
  await page.goto(url);
  return page.evaluate(async side => {
    const target = document.createElement('main');
    target.id = 'finder-test'; document.body.replaceChildren(target);
    const ids = ['noah','biscuit','centi','anis','scarlet','jackal','blanc','noir','rapunzel','noise'];
    const units = new Map(window.ARENA_DATA.units.map(u => [u.id, u]));
    const attacker = {lineup:ids.slice(0,5)}, defender = {lineup:ids.slice(5)};
    const rows = defender.lineup.map(id => ({id,owned:true}));
    if (side === 'attack') {
      const transfer = window.ArenaSimHandoff.build({mode:'rookie',lane:1,attacker,defender});
      window.ArenaAttackTrials.create('rookie', [[transfer]]).mount(target);
    } else {
      window.ArenaTrialUI.create({mode:'rookie',plans:[{name:'Plan',teams:[defender]}],
        rivals:[{label:'Rival',teams:[attacker]}],rows,units,onPlan() {}}).show(target,0);
    }
    return {schema:'arena-atlas.synergy-results.v1',provider:'synergy-ex-s',
      page:'https://nikke-synergy.com/arena-ex-s_en',durationSeconds:90,
      attack:attacker.lineup.map(id => units.get(id).name),defense:defender.lineup.map(id => units.get(id).name),
      configId:'sha256:'+'1'.repeat(64),batches:[{id:'12345678-9abc-4def-abcd-123456789abc',
        at:'2026-12-01T10:00:00.000Z',defenseWins:6,attackWins:4}]};
  }, side);
}

(async () => {
  const html = await fs.readFile(process.argv[2] || path.join(__dirname,'fixture.html'));
  const server = http.createServer((req,res) => {
    if (req.url !== '/') { res.writeHead(404); res.end(); return; }
    res.setHeader('content-type','text/html; charset=utf-8'); res.end(html);
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await playwright.chromium.launch({headless:true,
    executablePath:process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : undefined)});
  const temp = await fs.mkdtemp(path.join(os.tmpdir(),'arena-receipt-folder-'));
  try {
    const context = await browser.newContext({serviceWorkers:'block'});
    await context.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort());
    await context.addInitScript(() => {
      window.pickCalls = 0;
      window.showDirectoryPicker = async options => {
        if (options.mode !== 'read' || options.startIn !== 'downloads') throw Error('Wrong picker options');
        window.pickCalls++;
        return (await navigator.storage.getDirectory()).getDirectoryHandle('Results', {create:true});
      };
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6500);
    const receipt = await buildControls(page, url, 'attack');
    const validName = 'arena-atlas-exs-12345678.json';
    await page.evaluate(async ({receipt, validName}) => {
      const directory = await (await navigator.storage.getDirectory()).getDirectoryHandle('Results',{create:true});
      const nested = await directory.getDirectoryHandle('nested',{create:true});
      async function write(dir, name, contents) {
        const handle = await dir.getFileHandle(name,{create:true}), writer = await handle.createWritable();
        await writer.write(contents); await writer.close();
      }
      await write(directory,validName,JSON.stringify(receipt));
      await write(directory,'arena-atlas-exs-swap.json',JSON.stringify({...receipt,attack:receipt.defense,defense:receipt.attack}));
      await write(directory,'arena-atlas-exs-bad.json','{');
      await write(directory,'arena-atlas-exs-large.json','x'.repeat(257*1024));
      await write(directory,'unrelated.json',JSON.stringify(receipt));
      await write(nested,'arena-atlas-exs-nested.json',JSON.stringify(receipt));
    }, {receipt,validName});
    await page.locator('[data-find-receipts]').click();
    await page.locator('[data-receipt-confirm]').waitFor();
    assert.match(await page.locator('#finder-test').innerText(),/1 matching receipt found/);
    assert.equal(await page.evaluate(()=>window.pickCalls),1);
    assert.ok(await page.locator('[data-receipt-add]').isDisabled());
    await page.locator('[data-receipt-confirm]').check();
    await page.locator('[data-receipt-add]').click();
    assert.match(await page.locator('[data-attack-scores]').innerText(),/4\/10 attack wins/);
    await page.locator('[data-find-receipts]').click();
    await page.getByText('No new matching receipts found. Already recorded: 1.').waitFor();
    assert.equal(await page.evaluate(()=>window.pickCalls),1);

    const defense = await context.newPage();
    defense.setDefaultTimeout(6500);
    await buildControls(defense, url,'defense');
    const local = defense.locator('[data-duel-folder]');
    await local.getByText('Remembered folder: Results').waitFor();
    await local.getByRole('button',{name:'Find results'}).click();
    await defense.locator('[data-receipt-confirm]').check();
    await defense.locator('[data-receipt-add]').click();
    await defense.getByText('1 saved batch · 6 defense wins / 4 rival wins').waitFor();
    assert.equal(await defense.evaluate(()=>window.pickCalls),0);
    await buildControls(defense,url,'defense');
    await local.getByText('Remembered folder: Results').waitFor();
    await defense.evaluate(()=>{
      FileSystemHandle.prototype.queryPermission=async()=>'denied';
      FileSystemHandle.prototype.requestPermission=async()=>'denied';
    });
    await local.getByRole('button',{name:'Find results'}).click();
    await local.getByText(/Access to the remembered folder was denied/).waitFor();
    await local.getByRole('button',{name:'Forget folder'}).click();
    await local.getByText('Folder connection forgotten.').waitFor();
    await page.waitForFunction(()=>document.querySelector('[data-receipt-connection]').textContent==='');
    await buildControls(defense,url,'defense');
    await defense.waitForFunction(()=>!document.querySelector('[data-duel-folder] [data-find-receipts]').disabled);
    assert.equal(await local.locator('[data-receipt-connection]').innerText(),'');
    assert.ok(await defense.locator('[data-trial-receipt-file]').isVisible());
    await fs.writeFile(path.join(temp,validName),JSON.stringify(receipt));
    await fs.writeFile(path.join(temp,'unrelated.json'),JSON.stringify(receipt));
    const fallback = await context.newPage();
    await buildControls(fallback,url,'attack');
    await fallback.evaluate(()=>{window.showDirectoryPicker=undefined;});
    const picker = fallback.waitForEvent('filechooser');
    await fallback.locator('[data-find-receipts]').click();
    await (await picker).setFiles(temp);
    await fallback.locator('[data-receipt-confirm]').waitFor();
    assert.match(await fallback.locator('#finder-test').innerText(),/1 matching receipt found/);

    const manual = await context.newPage();
    await buildControls(manual,url,'defense');
    await manual.locator('[data-trial-receipt-file]').setInputFiles({name:'renamed-result.json',
      mimeType:'application/json',buffer:Buffer.from(JSON.stringify(receipt))});
    const form = manual.locator('[data-trial-receipt-form]');
    await form.getByRole('checkbox').check();
    await form.getByRole('button',{name:'Add 1 batch'}).click();
    await manual.getByText('1 saved batch · 6 defense wins / 4 rival wins').waitFor();
    await manual.evaluate(async () => {
      const root=await navigator.storage.getDirectory(), directory=await root.getDirectoryHandle('many',{create:true});
      for (let i=0;i<121;i++) await directory.getFileHandle('arena-atlas-exs-'+i+'.json',{create:true});
      window.showDirectoryPicker=async()=>directory;
    });
    await manual.locator('[data-board-folder] [data-find-receipts]').click();
    await manual.getByText(/Scan limit reached/).waitFor();
    console.log('Verified exact attack and selected-defense review, skipped wrong and duplicate files, IndexedDB handle across pages/reload, denied permission, synchronized forget, folder fallback, manual receipt import and scan limits.');
  } finally {
    await browser.close(); await new Promise(resolve=>server.close(resolve));
    await fs.rm(temp,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
