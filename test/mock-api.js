// Ersatz für window.api, um die Oberfläche im normalen Browser zu testen
(function () {
  const covers = {};
  let db = null;
  try { db = JSON.parse(localStorage.getItem('mock.db')); } catch (_) {}
  window.__printed = [];
  window.api = {
    platform: new URLSearchParams(location.search).get('platform') || 'darwin',
    hasNativeMenu: false,
    loadDb: async () => db,
    saveDb: async (d) => { db = JSON.parse(JSON.stringify(d)); localStorage.setItem('mock.db', JSON.stringify(d)); return true; },
    appInfo: async () => ({ dataPath: '~/Library/Application Support/Spielregal', platform: 'darwin', version: '0.1.0' }),
    openDataFolder: async () => {},
    coverFromDataUrl: async (u) => { const n = 'c' + Math.random().toString(16).slice(2) + '.jpg'; covers[n] = u; return n; },
    chooseCover: async () => null,
    deleteCover: async (n) => { delete covers[n]; },
    coverUrl: (n) => covers[n] || '',
    labelsPdf: async (html, layout) => { window.__printed.push({ html, layout, kind: 'pdf' }); return true; },
    labelsPrint: async (html, layout) => { window.__printed.push({ html, layout, kind: 'print' }); return true; },
    exportBackup: async () => 'x.json',
    importBackup: async () => null,
    openExternal: async () => {},
    onMenu: () => {}
  };
  window.__covers = covers;
})();

// ---------- PDF report (simulation) ----------
window.api.reportPdf = async (html, name) => { window.__report = { html, name }; return true; };

// ---------- IGDB-Simulation ----------
(function () {
  let cfg = { clientId: '', hasSecret: false };
  // Simulated credentials live in memory only (never in browser storage)
  const swatch = (txt, hue) => {
    const c = document.createElement('canvas'); c.width = 264; c.height = 352;
    const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 264, 352);
    g.addColorStop(0, `hsl(${hue} 60% 45%)`); g.addColorStop(1, `hsl(${hue} 50% 15%)`);
    x.fillStyle = g; x.fillRect(0, 0, 264, 352); x.fillStyle = '#fff'; x.font = 'bold 26px sans-serif';
    txt.split(' ').forEach((w, i) => x.fillText(w.toUpperCase(), 18, 250 + i * 30));
    return c.toDataURL('image/jpeg', 0.8);
  };
  const ok = (data, ms = 250) => new Promise((r) => setTimeout(() => r({ ok: true, data }), ms));
  const need = () => (cfg.clientId && cfg.hasSecret) ? null : { ok: false, code: 'setup', message: 'IGDB ist noch nicht eingerichtet (Einstellungen → Online-Daten).' };
  const imgs = {};
  const img = (key, txt, hue) => { const u = 'https://images.igdb.com/igdb/image/upload/t_cover_big/' + key + '.jpg'; imgs[u] = swatch(txt, hue); return u; };
  const GAMES = [
    { igdbId: 1, title: 'Watch Dogs', year: 2014, releaseDate: '2014-05-27', publisher: 'Ubisoft', developer: 'Ubisoft Montreal', genre: 'Shooter / Adventure', series: 'Watch Dogs', usk: '18', platforms: ['PlayStation 4', 'PlayStation 3', 'PC', 'Xbox One', 'Xbox 360', 'Wii U'], type: 'Spiel', group: 'game', coverUrl: img('wd1', 'Watch Dogs', 200) },
    { igdbId: 2, title: 'Watch Dogs 2', year: 2016, releaseDate: '2016-11-15', publisher: 'Ubisoft', developer: 'Ubisoft Montreal', genre: 'Shooter / Adventure', series: 'Watch Dogs', usk: '18', platforms: ['PlayStation 4', 'PC', 'Xbox One'], type: 'Spiel', group: 'game', coverUrl: img('wd2', 'Watch Dogs 2', 330) },
    { igdbId: 3, title: 'Watch Dogs: Legion', year: 2020, releaseDate: '2020-10-29', publisher: 'Ubisoft', developer: 'Ubisoft Toronto', genre: 'Shooter / Adventure', series: 'Watch Dogs', usk: '18', platforms: ['PlayStation 5', 'PlayStation 4', 'PC', 'Xbox Series X|S', 'Xbox One'], type: 'Spiel', group: 'game', coverUrl: img('wd3', 'Watch Dogs Legion', 20) },
    { igdbId: 4, title: 'Watch Dogs: Bad Blood', year: 2016, releaseDate: '2016-12-13', publisher: 'Ubisoft', developer: 'Ubisoft Reflections', genre: '', series: 'Watch Dogs', usk: '', platforms: ['PlayStation 4', 'PC'], type: 'DLC', group: 'dlc', coverUrl: '' }
  ];
  for (const g of GAMES) g.thumbUrl = g.coverUrl;
  const PLATS = [{ igdbId: 167, name: 'PlayStation 5', platform: 'PlayStation 5', abbreviation: 'PS5', family: 'PlayStation', logoUrl: img('ps5', 'PS5', 230),
    versions: [{ name: 'PlayStation 5 Slim', logoUrl: img('ps5s', 'PS5 Slim', 230) }, { name: 'PlayStation 5 Pro', logoUrl: img('ps5p', 'PS5 Pro', 230) }] }];
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const REL = [
    ['Nebula Drift', 2, ['PlayStation 5', 'PC'], 'game', 'Spiel', 40], ['Ashen Crown: Frost Realm', 2, ['PlayStation 5', 'PlayStation 4'], 'dlc', 'Erweiterung', 12, 'Ashen Crown'],
    ['Kart Kingdom Deluxe', 9, ['Nintendo Switch 2'], 'game', 'Spiel', 88], ['Iron Saga – Collector’s Bundle', 15, ['PlayStation 5'], 'edition', 'Bundle / Edition', 5],
    ['Tiny Pixel Farm', 16, ['PC'], 'game', 'Spiel', 0], ['Starfall Odyssey', 34, ['PlayStation 5', 'Xbox Series X|S', 'PC'], 'game', 'Spiel', 150],
    ['Metro: Awakening Redux', 41, ['PlayStation 5', 'PlayStation 4'], 'game', 'Remaster', 33], ['Grand Theft Auto VI', 60, ['PlayStation 5', 'Xbox Series X|S'], 'game', 'Spiel', 999]
  ].map(([t, d, p, g, type, hype, parent], i) => ({ igdbId: 100 + i, title: t, date: day(d), platforms: p, group: g, type, hype, parent: parent || '', coverUrl: img('r' + i, t, (i * 47) % 360) }))
    .map((r) => ({ ...r, thumbUrl: r.coverUrl }));
  window.__igdbCalls = [];
  Object.assign(window.api, {
    igdbGetConfig: async () => ({ ...cfg }),
    igdbSetConfig: async (c) => { cfg = { clientId: c.clientId, hasSecret: cfg.hasSecret || !!c.clientSecret }; return cfg; },
    igdbTest: async () => need() || ok(true, 300),
    igdbSearchGames: async (q) => { window.__igdbCalls.push(q); return need() || ok(GAMES.filter((g) => g.title.toLowerCase().includes(q.toLowerCase().slice(0, 5)))); },
    igdbSearchPlatforms: async (q) => need() || ok(PLATS),
    igdbGameList: async (o) => {
      const mk = (id, title, year, platforms, publisher) => ({ igdbId: id, title, year, releaseDate: year + '-06-01', platforms, publisher, developer: publisher, genre: '', thumbUrl: '' });
      const LISTS = {
        'game boy': [mk(900, 'Tetris', 1989, ['Game Boy'], 'Nintendo'), mk(901, 'Super Mario Land', 1989, ['Game Boy'], 'Nintendo'),
          mk(902, "Kirby's Dream Land", 1992, ['Game Boy'], 'Nintendo'), mk(903, 'Mega Man: Dr. Wily’s Revenge', 1991, ['Game Boy'], 'Capcom'),
          mk(904, 'Pokémon Red Version', 1996, ['Game Boy'], 'Nintendo'), mk(905, 'Future Game', 2099, ['Game Boy'], 'Nintendo')],
        'the legend of zelda': [mk(950, "The Legend of Zelda: Link's Awakening", 1993, ['Game Boy'], 'Nintendo'),
          mk(951, 'The Legend of Zelda: Breath of the Wild', 2017, ['Nintendo Switch', 'Wii U'], 'Nintendo'),
          mk(952, 'The Legend of Zelda: Tears of the Kingdom', 2023, ['Nintendo Switch'], 'Nintendo')]
      };
      const list = LISTS[String(o.series || o.platform || '').toLowerCase()] || [];
      return need() || ok(o.series && o.platform ? list.filter((x) => x.platforms.includes(o.platform)) : list, 300);
    },
    igdbReleases: async (o) => need() || ok(REL.filter((r) => r.date <= o.to && r.platforms.some((p) => o.platforms.includes(p))), 500),
    coverFromUrl: async (u) => { const n = 'c' + Math.random().toString(16).slice(2) + '.jpg'; window.__covers[n] = imgs[u] || ''; return ok(n, 150); }
  });
  window.__rewriteImg = imgs;
})();

// ---------- Konten / eBay / Wikipedia (Simulation) ----------
(function () {
  const ok = (data, ms = 200) => new Promise((r) => setTimeout(() => r({ ok: true, data }), ms));
  const fail = (code, message) => Promise.resolve({ ok: false, code, message });
  let st = { psn: { connected: false, onlineId: '' }, xbox: { connected: false, gamertag: '' }, ebay: { appId: '', hasCert: false, configured: false } };
  // Simulated account state lives in memory only (never in browser storage)
  const persist = () => {};
  const PSN = [
    { source: 'psn', id: 'NPWR01', service: 'trophy2', name: 'Elden Ring', platforms: ['PlayStation 5'], icon: '', progress: 71, earned: { platinum: 0, gold: 4, silver: 5, bronze: 20 }, defined: { platinum: 1, gold: 6, silver: 8, bronze: 27 }, lastPlayed: '2026-11-05T20:00:00Z', playtime: 132.3 },
    { source: 'psn', id: 'NPWR02', service: 'trophy', name: 'The Last of Us™ Part II', platforms: ['PlayStation 4'], icon: '', progress: 100, earned: { platinum: 1, gold: 3, silver: 10, bronze: 15 }, defined: { platinum: 1, gold: 3, silver: 10, bronze: 15 }, lastPlayed: '2025-03-01T20:00:00Z', playtime: 41 },
    { source: 'psn', id: 'NPWR03', service: 'trophy2', name: "Marvel's Spider-Man 2", platforms: ['PlayStation 5'], icon: '', progress: 34, earned: { platinum: 0, gold: 1, silver: 4, bronze: 12 }, defined: { platinum: 1, gold: 5, silver: 10, bronze: 26 }, lastPlayed: '2026-10-12T20:00:00Z', playtime: 22.5 },
    { source: 'psn', id: 'NPWR04', service: 'trophy', name: 'Ghost of Tsushima DIRECTOR’S CUT', platforms: ['PlayStation 4'], icon: '', progress: 35, earned: { platinum: 0, gold: 0, silver: 3, bronze: 20 }, defined: { platinum: 1, gold: 3, silver: 12, bronze: 60 }, lastPlayed: '2026-01-01T20:00:00Z', playtime: 30 }
  ];
  const TROPHIES = Array.from({ length: 14 }, (_, i) => ({ id: 'psn:' + i, name: ['Elden Lord', 'Gefallener Fürst', 'Schildträger', 'Zauberer', 'Heiler', 'Legendärer Talisman', 'Legendäre Waffe', 'Malenia', 'Mohg', 'Radahn', 'Rennala', 'Rykard', 'Godrick', 'Margit'][i], detail: 'Beschreibung ' + i, kind: i === 0 ? 'platinum' : i < 3 ? 'gold' : i < 7 ? 'silver' : 'bronze', done: i > 5, hidden: false }));
  Object.assign(window.api, {
    accountsStatus: async () => JSON.parse(JSON.stringify(st)),
    psnConnect: async (n) => (String(n).length >= 64 ? (st.psn = { connected: true, onlineId: 'Kris1105' }, persist(), ok(st.psn, 400)) : fail('input', 'Das sieht nicht nach einem gültigen NPSSO-Code aus (64 Zeichen, nur Buchstaben und Ziffern).')),
    psnDisconnect: async () => { st.psn = { connected: false }; persist(); return st.psn; },
    psnTitles: async () => (st.psn.connected ? ok(PSN, 500) : fail('setup', 'PlayStation ist nicht verbunden.')),
    psnTrophies: async () => ok(TROPHIES, 300),
    xboxConnect: async () => fail('auth', 'OpenXBL lehnt den API-Schlüssel ab.'),
    xboxDisconnect: async () => ({ connected: false }),
    xboxTitles: async () => fail('setup', 'Xbox ist nicht verbunden.'),
    xboxTrophies: async () => ok([]),
    ebaySetConfig: async (c) => { st.ebay = { appId: c.appId, hasCert: st.ebay.hasCert || !!c.certId, configured: !!(c.appId && (st.ebay.hasCert || c.certId)) }; persist(); return st.ebay; },
    ebayTest: async () => ok(true),
    ebayEstimate: async (o) => {
      if (!st.ebay.configured) return fail('setup', 'eBay ist nicht eingerichtet.');
      const q = o.query || '';
      if (/zelda/i.test(q)) return ok({ value: null, count: 2, low: 50, high: 60, items: [{ id: 'z1', title: q, price: 50 }, { id: 'z2', title: q, price: 60 }], rejected: 1 }, 150);
      const ign = new Set(o.ignore || []);
      const base = 10 + (q.length % 30);
      const items = [0, 1, 2, 3, 4, 5].map((i) => ({ id: 'm' + i, title: q + ' Angebot ' + (i + 1) + (i === 5 ? ' New Edition' : ''), price: base + i * 4 + (i === 5 ? 80 : 0), url: 'https://www.ebay.de/itm/' + i, image: '', ignored: ign.has('m' + i) }));
      const on = items.filter((x) => !x.ignored).map((x) => x.price).sort((a, b) => a - b);
      const cut = Math.floor(on.length * 0.2), core = on.slice(cut, on.length - cut), m = Math.floor(core.length / 2);
      const value = core.length % 2 ? core[m] : (core[m - 1] + core[m]) / 2;
      return ok({ value, count: on.length, low: core[0], high: core.at(-1), items, rejected: 3 }, 150);
    },
    webFetch: async (url) => (/mariowiki|example/.test(url) ? ok({ url, html: `<html><body><nav><ul><li>Hauptseite</li></ul></nav>
      <h1>New Super Mario Bros.</h1><div id="toc"><ul><li>1 Welt 1</li></ul></div>
      <h2>Welt 1</h2><h3>Sternenmünzen</h3><ul><li>1-1 Sternenmünze 1</li><li>1-1 Sternenmünze 2</li><li>1-1 Sternenmünze 3</li></ul>
      <h3>Geheimausgänge</h3><ul><li>1-3 Geheimausgang</li></ul>
      <h2>Welt 2</h2><table><tr><th>Level</th><th>Münze</th></tr><tr><td>2-1</td><td>Sternenmünze 1</td></tr><tr><td>2-1</td><td>Sternenmünze 2</td></tr></table>
      <h2>Siehe auch</h2><ul><li>Super Mario Bros.</li></ul></body></html>` }, 200) : fail('network', 'Seite nicht erreichbar.')),
    attachAdd: async (kind) => (kind === 'receipt' ? [{ file: 'aaaa-1111.pdf', type: 'pdf', name: 'Rechnung MediaMarkt.pdf' }] : [{ file: 'bbbb-2222.jpg', type: 'image', name: 'disc.jpg' }, { file: 'cccc-3333.jpg', type: 'image', name: 'huelle.jpg' }]),
    attachOpen: async () => true,
    attachDelete: async () => true,
    commonsSearch: async (q) => ok([
      { title: 'Nintendo Game Boy Color FL', url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/x/PS5-slim.png/800px-PS5-slim.png', thumb: 'https://upload.wikimedia.org/wikipedia/commons/thumb/x/PS5-slim.png/800px-PS5-slim.png', width: 2000, height: 1500 },
      { title: 'Game Boy Color teal', url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/x/PS5-slim.png/800px-PS5-slim.png', thumb: 'https://upload.wikimedia.org/wikipedia/commons/thumb/x/PS5-slim.png/800px-PS5-slim.png', width: 1800, height: 1400 }
    ], 200),
    coverProduct: async (name) => { const n = 'p' + Math.random().toString(16).slice(2) + '.jpg'; window.__covers[n] = window.__covers[name]; return n; },
    wikiImage: async (names) => ok('https://upload.wikimedia.org/wikipedia/commons/thumb/x/PS5-slim.png/800px-PS5-slim.png', 150)
  });
  // Wikipedia-Foto simulieren
  const c = document.createElement('canvas'); c.width = 400; c.height = 300;
  const x = c.getContext('2d'); x.fillStyle = '#f2f2f2'; x.fillRect(0, 0, 400, 300); x.fillStyle = '#fff'; x.fillRect(170, 40, 60, 220); x.strokeStyle = '#222'; x.strokeRect(170, 40, 60, 220); x.fillStyle = '#111'; x.fillRect(190, 40, 20, 220);
  window.__rewriteImg['https://upload.wikimedia.org/wikipedia/commons/thumb/x/PS5-slim.png/800px-PS5-slim.png'] = c.toDataURL();
  const origCover = window.api.coverFromUrl;
  window.api.coverFromUrl = async (u) => {
    if (/wikimedia/.test(u)) { const n = 'w' + Math.random().toString(16).slice(2) + '.jpg'; window.__covers[n] = window.__rewriteImg[u]; return ok(n, 100); }
    return origCover(u);
  };
})();
