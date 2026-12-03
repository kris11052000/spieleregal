// UI tests: runs the renderer in Chromium with a mocked main process (test/mock-api.js).
// Usage: node test/ui.test.js   (set CHROME_PATH to use a system Chrome instead of Playwright's)
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };

function testPage() {
  return fs.readFileSync(path.join(root, 'renderer/index.html'), 'utf8').replace(
    '<script src="vendor/qrcode.js"></script>',
    '<script src="../test/mock-api.js"></script>\n  <script src="vendor/qrcode.js"></script>\n  <script src="../test/img-rewrite.js"></script>'
  );
}

function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    if (url === '/renderer/test.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(testPage()); }
    const file = path.join(root, url);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

const results = [];
async function test(name, fn) {
  const t0 = Date.now();
  try { await fn(); results.push([true, name, Date.now() - t0]); console.log(`  ✔ ${name}`); }
  catch (err) { results.push([false, name]); console.log(`  ✖ ${name}\n      ${String(err.message).split('\n').join('\n      ')}`); }
}

(async () => {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/renderer/test.html`;
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] } : {});
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const wait = (ms = 150) => page.waitForTimeout(ms);
  const setStatusFilter = async (v) => {
    if (await page.$eval('.filter-pop', (e) => e.hidden)) { await page.click('[data-action="filter-toggle"]'); await page.waitForTimeout(100); }
    await page.selectOption('[data-pref="statusFilter"]', v);
    await page.waitForTimeout(150);
  };
  const ev = (fn, arg) => page.evaluate(fn, arg);

  console.log('Spielregal UI tests');

  await test('app starts and loads sample data', async () => {
    await page.goto(base);
    await ev(() => localStorage.clear());
    await page.reload(); await wait(300);
    await page.click('[data-action="sample"]'); await wait(200);
    assert.ok(await ev(() => Store.games.length) >= 5);
  });

  await test('library shows cards with badges below the title', async () => {
    await ev(() => App.command('view:library')); await wait();
    assert.ok(await page.$$eval('#content .card', (e) => e.length) >= 5);
    assert.ok(await page.$$eval('#content .card .badges', (e) => e.length) >= 5);
    assert.equal(await page.$$eval('#content .cover .usk', (e) => e.length), 0, 'no badges on the cover');
  });

  await test('search filters the library', async () => {
    await page.fill('#search', 'elden'); await wait(300);
    assert.equal(await page.$$eval('#content .card', (e) => e.length), 1);
    await page.fill('#search', ''); await wait(300);
  });

  await test('create a game with exact release date', async () => {
    await page.click('[data-action="new"]'); await wait(200);
    await page.fill('[name="title"]', 'Testspiel'); await wait(900);
    await page.fill('[name="releaseDate"]', '2022-02-25');
    await page.click('[data-submit]'); await wait(200);
    const g = await ev(() => Store.games.find((x) => x.title === 'Testspiel'));
    assert.ok(g, 'game saved');
    assert.equal(g.releaseDate, '2022-02-25');
    assert.equal(g.year, 2022);
    assert.match(g.inventory, /^SP-\d{4}$/);
  });

  const eldenId = await ev(() => Store.games.find((g) => g.title === 'Elden Ring').id);

  await test('detail view shows modular panels incl. inventory and files', async () => {
    await ev((id) => App.select('game', id), eldenId); await wait();
    const panels = await page.$$eval('#inspector .mpanel', (e) => e.map((x) => x.dataset.panel));
    for (const p of ['details', 'status', 'checklist', 'condition', 'purchase', 'photos', 'loan', 'inventory']) assert.ok(panels.includes(p), `panel ${p}`);
    assert.equal(panels[0], 'details');
    assert.equal(panels.at(-1), 'inventory', 'inventory is always last');
  });

  await test('inventory fields: location, region, variant, completeness', async () => {
    await page.click('#inspector [data-action="edit"]'); await wait(200);
    await page.fill('[name="location"]', 'Regal Wohnzimmer');
    await page.fill('[name="locationSlot"]', 'Fach 3');
    await page.selectOption('[name="region"]', 'ntsc-u');
    await page.selectOption('[name="variant"]', 'first');
    await page.uncheck('[name="parts"][value="manual"]');
    await page.click('[data-submit]'); await wait(200);
    const g = await ev((id) => Store.find('games', id), eldenId);
    assert.equal(g.location, 'Regal Wohnzimmer');
    assert.equal(g.region, 'ntsc-u');
    assert.equal(g.variant, 'first');
    assert.equal(g.parts.manual, false);
    await setStatusFilter('incomplete');
    assert.equal(await page.$$eval('#content .card', (e) => e.length), 1);
    await setStatusFilter('loc:Regal Wohnzimmer');
    assert.equal(await page.$$eval('#content .card', (e) => e.length), 1);
    await setStatusFilter('');
  });

  await test('lending and returning', async () => {
    await page.click('#inspector [data-action="loan-start"]'); await wait(200);
    await page.fill('.modal [name="to"]', 'Max');
    await page.fill('.modal [name="due"]', '2020-01-01');
    await page.click('.modal [data-submit]'); await wait(200);
    assert.equal(await ev((id) => Store.find('games', id).loan.to, eldenId), 'Max');
    assert.match(await page.$eval('#inspector .loan', (e) => e.className), /over/, 'overdue');
    await page.click('#inspector [data-action="loan-return"]'); await wait(200);
    const g = await ev((id) => Store.find('games', id), eldenId);
    assert.equal(g.loan, null);
    assert.equal(g.loanHistory.length, 1);
  });

  await test('photos and receipts', async () => {
    await page.click('#inspector [data-action="att-add"][data-att-kind="photo"]'); await wait(200);
    await page.click('#inspector [data-action="att-add"][data-att-kind="receipt"]'); await wait(200);
    assert.equal(await ev((id) => Store.find('games', id).attachments.length, eldenId), 3);
  });

  await test('checklist sections: section checkbox checks all items', async () => {
    await page.selectOption('[data-check-section]', '__new');
    await page.fill('[data-check-new]', 'Welt 1'); await page.keyboard.press('Enter'); await wait();
    for (const t of ['Level 1-1', 'Level 1-2', 'Geheimausgang']) { await page.fill('[data-check-new]', t); await page.keyboard.press('Enter'); await wait(80); }
    await page.fill('[data-check-new]', 'Welt 2 > Level 2-1'); await page.keyboard.press('Enter'); await wait();
    const groups = await ev((id) => Store.find('games', id).checklist.map((c) => c.group), eldenId);
    assert.deepEqual([...new Set(groups)], ['Welt 1', 'Welt 2']);
    await page.click('.ck-sec [data-action="check-group-toggle"][data-group="Welt 1"]'); await wait();
    assert.ok(await ev((id) => Store.find('games', id).checklist.filter((c) => c.group === 'Welt 1').every((c) => c.done), eldenId));
  });

  await test('checklist import from a web page', async () => {
    await page.click('#inspector [data-action="check-import"]'); await wait(200);
    await page.fill('[data-imp-url]', 'https://www.mariowiki.com/test');
    await page.click('[data-imp-load]'); await wait(500);
    assert.ok(await page.$$eval('[data-imp-item]', (e) => e.length) >= 5);
    await page.click('.modal [data-submit]'); await wait(200);
  });

  await test('eBay estimate with preview and deselection', async () => {
    await ev(async () => { await window.api.ebaySetConfig({ appId: 'a', certId: 'b' }); });
    await page.click('#inspector [data-action="value-estimate"]'); await wait(500);
    assert.ok(await page.$$eval('.pv-item', (e) => e.length) >= 5);
    await page.click('.pv-item:last-child input'); await wait();
    await page.click('.modal [data-submit]'); await wait(200);
    const g = await ev((id) => Store.find('games', id), eldenId);
    assert.ok(g.value > 0);
    assert.equal(g.priceIgnore.length, 1);
    assert.equal(g.valueHistory.length, 1);
  });

  await test('consoles are grouped by manufacturer and sortable', async () => {
    await ev(() => {
      for (const [n, p, y] of [['Game Boy', 'Game Boy', 1989], ['Wii U', 'Wii U', 2012], ['Xbox 360 S', 'Xbox 360', 2010]]) Store.consoles.push(newConsole({ name: n, platform: p, year: y }));
      Store.save(); App.command('view:consoles');
    });
    await wait(200);
    const heads = await page.$$eval('#content .group-head h2', (e) => e.map((x) => x.textContent));
    assert.deepEqual(heads, ['Nintendo', 'PlayStation', 'Xbox']);
    await page.selectOption('[data-pref="consoleSort"]', 'year'); await wait();
    assert.deepEqual(await page.$$eval('#content .group:first-child .card .t', (e) => e.map((x) => x.textContent)), ['Game Boy', 'Wii U']);
  });

  await test('dashboard can be customized and is persisted', async () => {
    await ev(() => App.command('view:overview')); await wait(200);
    await page.click('[data-dash="edit"]'); await wait(200);
    await page.click('.dash-card[data-widget="platforms"] [data-dash="remove"]'); await wait();
    await page.click('.dash-add [data-dash="add"][data-id="pick"]'); await wait();
    // resize the value card by dragging its corner: snaps to the 12-column grid
    const box = await (await page.$('.dash-card[data-widget="value"] .dash-resize')).boundingBox();
    await page.mouse.move(box.x + 8, box.y + 8); await page.mouse.down();
    await page.mouse.move(box.x - 400, box.y + 120, { steps: 6 }); await page.mouse.up(); await wait(200);
    const v = await ev(() => Store.settings.dashboard.find((w) => w.id === 'value'));
    assert.ok(v.w >= 3 && v.w < 12, `width snapped to grid (${v.w})`);
    assert.ok(v.h >= 4, `height set (${v.h})`);
    await page.click('[data-dash="edit"]'); await wait();
    await page.reload(); await wait(400);
    await ev(() => App.command('view:overview')); await wait(300);
    const ids = await page.$$eval('.dash-card[data-widget]', (e) => e.map((x) => `${x.dataset.widget}:${x.dataset.w}:${x.dataset.h || 'auto'}`));
    assert.ok(!ids.some((x) => x.startsWith('platforms')));
    assert.ok(ids.includes('pick:6:auto'));
    assert.ok(ids.includes(`value:${v.w}:${v.h}`));
    assert.ok(await page.$eval('.dash-card[data-widget="pick"]', (e) => /span \d+/.test(e.style.gridRow)), 'auto height measured');
  });

  await test('settings open on every tab incl. info', async () => {
    for (const tab of ['general', 'igdb', 'accounts', 'prices', 'data', 'info']) {
      await ev((t) => openSettings(t), tab); await wait(250);
      assert.ok(await page.$eval(`[data-pane="${tab}"]`, (e) => !e.hidden), `tab ${tab}`);
      await ev(() => closeModal('cancel')); await wait(100);
    }
    await ev(() => openSettings('info')); await wait(250);
    assert.match(await page.$eval('[data-pane="info"]', (e) => e.textContent), /Kristian Steinbeck/);
    await ev(() => closeModal('cancel'));
  });

  // ---------- 0.8.0: collecting ----------

  await test('duplicate warning when adding a game that is already owned', async () => {
    await ev(() => App.command('view:library')); await wait();
    const before = await ev(() => Store.games.length);
    await page.click('[data-action="new"]'); await wait(200);
    await page.fill('[name="title"]', 'Elden Ring');
    await page.fill('[name="platform"]', 'PlayStation 5'); await wait(400);
    assert.ok(await page.$eval('[data-dup]', (e) => !e.hidden), 'warning visible');
    await page.click('[data-submit]'); await wait(200);
    assert.equal(await page.$eval('[data-submit]', (e) => e.textContent.trim()), 'Trotzdem sichern');
    assert.equal(await ev(() => Store.games.length), before, 'not saved on first click');
    await page.fill('[name="platform"]', 'PlayStation 4'); await wait(400);
    assert.ok(await page.$eval('[data-dup]', (e) => e.hidden), 'other platform is no duplicate');
    await page.click('[data-modal="cancel"]'); await wait(150);
  });

  await test('collector goal from a custom list', async () => {
    await ev(() => App.command('view:collect')); await wait(200);
    await page.click('[data-goal="new"][data-mode="custom"]'); await wait(200);
    await page.fill('[name="name"]', 'PS-Klassiker');
    await page.fill('[name="customList"]', 'Elden Ring\nGhost of Tsushima\nBloodborne\nBloodborne');
    await page.click('.modal [data-submit]'); await wait(300);
    const s = await ev(() => Collect.stats(Store.goals[0]));
    assert.equal(s.total, 3, 'duplicates in the list are merged');
    assert.equal(s.have, 2);
    const wishes = await ev(() => Store.wishlist.length);
    await page.click('.goal-row [data-goal="wish"]'); await wait(200);
    assert.equal(await ev(() => Store.wishlist.length), wishes + 1);
    assert.equal(await ev(() => Collect.stats(Store.goals[0]).wish), 1);
    await page.click('[data-goal="back"]'); await wait(150);
    assert.equal(await page.$$eval('.goal-card', (e) => e.length), 1);
  });

  await test('rule-based goal loads the platform list from IGDB', async () => {
    await ev(async () => { await window.api.igdbSetConfig({ clientId: 'x', clientSecret: 'y' }); await Online.refresh(); });
    await ev(() => { const g = newGame({ title: 'Tetris', platform: 'Game Boy' }); Store.games.push(g); Store.save(); });
    await page.click('[data-goal="new"]'); await wait(200);
    await page.click('label:has([name="mode"][value="rules"])');
    await page.fill('[name="platform"]', 'Game Boy');
    await page.fill('[name="publisher"]', 'Nintendo');
    await page.fill('[name="name"]', 'Game Boy – nur Nintendo');
    await page.click('.modal [data-submit]'); await wait(700);
    const g = await ev(() => Store.goals.find((x) => x.mode === 'rules'));
    assert.deepEqual(g.items.map((x) => x.title), ['Tetris', 'Super Mario Land', "Kirby's Dream Land", 'Pokémon Red Version'], 'Capcom and unreleased filtered');
    assert.equal(await ev(() => Collect.stats(Store.goals.find((x) => x.mode === 'rules')).have), 1);
    await page.click('.goal-row [data-goal="skip"]'); await wait();
    await page.click('.goal-row [data-goal="mark"]'); await wait();
    const s = await ev(() => Collect.stats(Store.goals.find((x) => x.mode === 'rules')));
    assert.equal(s.total, 3);
    assert.equal(s.have, 2);
    await page.click('[data-goal="back"]'); await wait(150);
  });

  await test('series tracker shows series and tracks missing parts', async () => {
    const names = await page.$$eval('.series-row .series-name b', (e) => e.map((x) => x.textContent));
    assert.ok(names.includes('The Legend of Zelda'));
    await page.click('[data-goal="track"][data-series="The Legend of Zelda"]'); await wait(700);
    const s = await ev(() => Collect.stats(Store.goals.find((x) => x.mode === 'series')));
    assert.equal(s.total, 3);
    assert.equal(s.have, 1);
    await page.click('[data-goal="back"]'); await wait(150);
    const zelda = await page.$$eval('.series-row', (rows) => rows.map((r) => r.textContent).find((t) => t.includes('Zelda')));
    assert.match(zelda, /1\/3/);
    assert.match(zelda, /2 fehlen/);
  });

  await test('console profile and battery reminder', async () => {
    const id = await ev(() => Store.consoles.find((c) => c.platform === 'PlayStation 5').id);
    await ev((x) => App.select('console', x), id); await wait(200);
    assert.ok(await page.$('#inspector .mpanel[data-panel="profile"] .pf-tiles'), 'profile panel');
    assert.equal(await page.$('#inspector .mpanel[data-panel="battery"]'), null, 'no battery panel yet');
    await page.click('#inspector [data-action="edit"]'); await wait(200);
    await page.fill('[name="color"]', 'Weiß');
    await page.selectOption('[name="battKind"]', 'clock');
    await page.fill('[name="battLast"]', '2020-01-01');
    await page.click('[data-submit]'); await wait(200);
    const c = await ev((x) => Store.find('consoles', x), id);
    assert.equal(c.color, 'Weiß');
    assert.equal(c.battery.kind, 'clock');
    assert.equal(c.battery.interval, 24);
    assert.ok(await ev((x) => Hardware.batteryIsDue(Store.find('consoles', x)), id), 'due');
    await page.click('#inspector [data-action="battery-done"]'); await wait(200);
    assert.ok(!(await ev((x) => Hardware.batteryIsDue(Store.find('consoles', x)), id)), 'no longer due');
    assert.equal(await ev((x) => Store.find('consoles', x).battery.log.length, id), 1);
  });

  await test('dashboard shows collector goals and batteries', async () => {
    await ev(() => App.command('view:overview')); await wait(200);
    assert.ok(await page.$('.dash-card[data-widget="goals"] .dash-goal'));
    assert.ok(await page.$('.dash-card[data-widget="batteries"] .state'));
    await page.click('.dash-card[data-widget="goals"] .dash-goal'); await wait(200);
    assert.equal(await ev(() => App.state.view), 'collect');
    assert.ok(await page.$('.goal-top'));
    await ev(() => { App.state.goalOpen = null; });
  });

  // ---------- 0.9.0: playing & insights ----------

  const elden = await ev(() => Store.games.find((g) => g.title === 'Elden Ring').id);

  await test('rating with stars, badge and sort', async () => {
    await ev((id) => { App.command('view:library'); App.select('game', id); }, elden); await wait(200);
    await page.click('#inspector [data-action="rate"][data-rate="4"]'); await wait();
    assert.equal(await ev((id) => Store.find('games', id).rating, elden), 4);
    assert.ok(await page.$('#content .card.sel .badge.rating'), 'rating badge on the card');
    await page.selectOption('[data-pref="sort"]', 'rating'); await wait();
    assert.equal(await page.$eval('#content .card .t', (e) => e.textContent), 'Elden Ring');
    await page.selectOption('[data-pref="sort"]', 'title'); await wait();
  });

  await test('play timer and diary', async () => {
    const before = await ev((id) => Number(Store.find('games', id).playtime) || 0, elden);
    await page.click('#inspector [data-action="timer-start"]'); await wait(200);
    assert.ok(await page.$('#sidebar .timer-chip'), 'running timer in the sidebar');
    await ev((id) => { Store.find('games', id).timer = new Date(Date.now() - 90 * 60000).toISOString(); App.renderInspector(); }, elden); await wait();
    await page.click('#inspector [data-action="timer-stop"]'); await wait(200);
    assert.equal(await page.$eval('.modal [name="minutes"]', (e) => e.value), '90');
    await page.fill('.modal [name="note"]', 'Malenia besiegt');
    await page.click('.modal [data-submit]'); await wait(200);
    const g = await ev((id) => Store.find('games', id), elden);
    assert.equal(g.timer, null);
    assert.equal(g.sessions.length, 1);
    assert.equal(g.sessions[0].note, 'Malenia besiegt');
    assert.equal(Math.round((g.playtime - before) * 10) / 10, 1.5);
    assert.match(await page.$eval('#inspector .diary', (e) => e.textContent), /Malenia besiegt/);
    assert.equal(await page.$('#sidebar .timer-chip'), null);
  });

  await test('play queue in the inspector, library filter and dashboard', async () => {
    await page.click('#inspector [data-action="queue-toggle"]'); await wait(200);
    assert.deepEqual(await ev(() => Store.settings.queue), [elden]);
    await setStatusFilter('queue');
    assert.equal(await page.$$eval('#content .card', (e) => e.length), 1);
    await setStatusFilter('');
    await ev(() => App.command('view:overview')); await wait(200);
    assert.ok(await page.$('.dash-card[data-widget="queue"] .q-item'));
  });

  await test('shelf view shows one spine per game', async () => {
    await ev(() => App.command('view:library')); await wait();
    await page.click('[data-layout="shelf"]'); await wait(200);
    const n = await ev(() => Store.games.length);
    assert.equal(await page.$$eval('#content .spine', (e) => e.length), n);
    assert.ok(await page.$$eval('#content .shelf', (e) => e.length) >= 2, 'one shelf per platform');
    await page.click('#content .spine'); await wait(200);
    assert.ok(await page.$('#inspector .insp'), 'click selects the game');
    await page.click('[data-layout="grid"]'); await wait();
  });

  await test('insights: statistics, value chart, trophy wall and year in review', async () => {
    await ev(() => App.command('view:insights')); await wait(200);
    assert.ok(await page.$$eval('.insights .tiles .tile', (e) => e.length) >= 5);
    assert.ok(await page.$$eval('.insights .bars', (e) => e.length) >= 4);
    await page.click('[data-insight-tab="value"]'); await wait(200);
    assert.ok(await page.$('.insights svg.line-chart polyline'), 'value chart drawn');
    await page.click('[data-insight-tab="wall"]'); await wait(200);
    const wall = await page.$$eval('.wall-item .t', (e) => e.map((x) => x.textContent));
    assert.ok(wall.includes('The Last of Us Part II'), 'completed game on the wall');
    await page.click('[data-insight-tab="year"]'); await wait(200);
    assert.match(await page.$eval('.yr-head h2', (e) => e.textContent), new RegExp(String(new Date().getFullYear())));
    assert.match(await page.$eval('.insights', (e) => e.textContent), /Elden Ring/);
  });

  await test('report builder: insurance preset and custom selection', async () => {
    await page.click('[data-insight="report"]'); await wait(250);
    await page.click('.modal [data-preset="insurance"]');
    await page.click('.modal [data-submit]'); await wait(300);
    let r = await ev(() => window.__report);
    assert.ok(r && r.html.includes('Versicherungsübersicht'));
    const inv = await ev(() => Store.consoles[0].inventory);
    assert.ok(r.html.includes(inv), 'console inventory number in the report');
    assert.ok(!r.html.includes('<h2>Digitale Spiele'), 'no digital section');
    assert.ok(r.html.includes('Unterschrift'));
    await ev(() => { Store.games.push(newGame({ title: 'Astro Bot', platform: 'PlayStation 5', format: 'digital', store: 'PlayStation Store' })); Store.save(); });
    await page.click('[data-insight="report"]'); await wait(250);
    await page.click('.modal [data-preset="personal"]');
    await page.uncheck('.modal [name="cols"][value="inventory"]');
    await page.click('.modal [data-submit]'); await wait(300);
    r = await ev(() => window.__report);
    assert.ok(r.html.includes('Wertentwicklung') && r.html.includes('<svg'), 'value chart');
    assert.ok(r.html.includes('<h2>Digitale Spiele'));
    assert.ok(!r.html.includes('Inv.-Nr.'), 'column removed');
    assert.equal(await ev(() => Store.settings.report.preset), 'personal');
  });

  // ---------- 0.10.0 ----------

  await test('trophy cabinet with platinum, rare trophies and refresh', async () => {
    await ev(() => {
      const g = Store.games.find((x) => x.title === 'Elden Ring');
      g.trophies = { source: 'psn', titleId: 'NPWR22810_00', service: 'trophy2', progress: 100, earned: { platinum: 1, gold: 2, silver: 4, bronze: 30 }, defined: { platinum: 1, gold: 2, silver: 4, bronze: 30 } };
      Store.save(); App.state.insightTab = 'wall'; App.command('view:insights');
    }); await wait(250);
    assert.ok(await page.$('.cab-count'), 'trophy counts');
    assert.equal(await page.$$eval('.cabinet .pedestal', (e) => e.length), 1);
    await page.click('[data-insight="cabinet-refresh"]'); await wait(1200);
    const d = await ev(() => Store.games.find((x) => x.title === 'Elden Ring').trophyDetail);
    assert.equal(d.platinumAt, '2025-01-10');
    assert.equal(d.rare[0].rate, 2.1);
    assert.ok(await page.$('.rare-list .rare'), 'rarest trophies');
  });

  await test('detail view: condition from parts, custom parts, hide and show panels', async () => {
    await ev((id) => { App.command('view:library'); App.select('game', id); }, elden); await wait(200);
    await ev(() => { const g = App.current(); g.condition = 'cib'; g.parts = null; Store.save(); App.renderInspector(); }); await wait();
    await page.click('#inspector [data-action="part-toggle"][data-part="manual"]'); await wait(200);
    assert.equal(await ev(() => App.current().condition), 'boxed', 'no manual = OVP');
    await page.click('#inspector [data-action="part-toggle"][data-part="case"]'); await wait(200);
    assert.equal(await ev(() => App.current().condition), 'loose');
    await page.fill('#inspector [data-part-new]', 'Schutzhülle'); await page.keyboard.press('Enter'); await wait(200);
    assert.equal(await ev(() => App.current().customParts[0].label), 'Schutzhülle');
    await page.click('#inspector [data-panel="photos"] [data-action="panel-hide"]'); await wait(200);
    assert.equal(await page.$('#inspector [data-panel="photos"]'), null, 'photos hidden');
    await page.click('#inspector .hidden-panels [data-action="panel-show"][data-panel-id="photos"]'); await wait(200);
    assert.ok(await page.$('#inspector [data-panel="photos"]'), 'photos shown again');
    const facts = await page.$eval('#inspector [data-panel="details"]', (e) => e.textContent);
    assert.ok(!/Inventar-Nr\./.test(facts), 'inventory number not in details');
  });

  await test('receipt fills in purchase date and price', async () => {
    await ev(() => { const g = App.current(); g.purchaseDate = ''; g.price = null; Store.save(); App.renderInspector(); }); await wait();
    await page.click('#inspector [data-action="att-add"][data-att-kind="receipt"]'); await wait(400);
    const g = await ev(() => App.current());
    assert.equal(g.purchaseDate, '2025-03-14');
    assert.equal(g.price, 49.99);
  });

  await test('accent colour and theme are saved', async () => {
    await ev(() => openSettings('general')); await wait(250);
    await page.click('.modal [data-accent="#2f9e55"]'); await wait();
    await page.click('.modal [data-theme-set="dark"]'); await wait();
    assert.equal(await ev(() => Store.settings.accent), '#2f9e55');
    assert.equal(await ev(() => Store.settings.theme), 'dark');
    assert.match(await ev(() => document.getElementById('theme-accent').textContent), /#2f9e55/);
    await ev(() => closeModal('cancel')); await wait();
    await ev(() => Theme.set({ accent: '#5b62ea', theme: 'system' }));
  });

  await test('consoles: manufacturer groups can be reordered', async () => {
    await ev(() => App.command('view:consoles')); await wait(200);
    const before = await page.$$eval('.brand-group', (e) => e.map((x) => x.dataset.brand));
    await page.dragAndDrop(`.brand-group[data-brand="${before.at(-1)}"] > .group-head`, `.brand-group[data-brand="${before[0]}"] > .group-head`); await wait(250);
    const after = await page.$$eval('.brand-group', (e) => e.map((x) => x.dataset.brand));
    assert.equal(after[0], before.at(-1));
  });

  await test('no uncaught errors in the page', async () => {
    assert.deepEqual(errors, []);
  });

  await browser.close();
  server.close();

  const failed = results.filter((r) => !r[0]);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
  process.exit(failed.length ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
