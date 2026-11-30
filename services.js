// Spielregal – PSN, Xbox (OpenXBL), eBay-Wertschätzung, Wikipedia-Bilder
// PSN und Xbox sind inoffizielle Schnittstellen und können sich jederzeit ändern.

const fs = require('fs');

class ServiceError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    Object.assign(this, extra);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function jsonStore(file) {
  return {
    load() { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return {}; } },
    save(obj) { fs.writeFileSync(file, JSON.stringify(obj, null, 1), { encoding: 'utf8', mode: 0o600 }); }
  };
}

/** ISO-8601-Dauer (PT123H45M10S) → Stunden */
function durationHours(s) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/.exec(String(s || ''));
  if (!m) return null;
  const [, d, hh, mm, ss] = m.map((x) => Number(x) || 0);
  return Math.round(((d * 24) + hh + mm / 60 + ss / 3600) * 10) / 10;
}

// =====================================================================
// PlayStation Network
// =====================================================================

const PSN = {
  clientId: '09515159-7237-4370-9b40-3806e67c0891',
  basic: 'MDk1MTUxNTktNzIzNy00MzcwLTliNDAtMzgwNmU2N2MwODkxOnVjUGprYTV0bnRCMktxc1A=',
  redirect: 'com.scee.psxandroid.scecompcall://redirect',
  scope: 'psn:mobile.v2.core psn:clientapp',
  auth: 'https://ca.account.sony.com/api/authz/v3/oauth',
  api: 'https://m.np.playstation.com/api'
};

const PSN_PLATFORM = { PS5: 'PlayStation 5', PS4: 'PlayStation 4', PS3: 'PlayStation 3', PSVITA: 'PS Vita', PSPC: 'PC' };

function createPsn({ configFile, fetchImpl, getNoRedirect }) {
  const store = jsonStore(configFile);
  let access = null;

  async function tokenRequest(params) {
    let res;
    try {
      res = await fetchImpl(PSN.auth + '/token', {
        method: 'POST',
        headers: { Authorization: 'Basic ' + PSN.basic, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ ...params, token_format: 'jwt' }).toString()
      });
    } catch (_) {
      throw new ServiceError('network', 'Keine Verbindung zu PlayStation – Internet prüfen.');
    }
    if (!res.ok) return null;
    return res.json();
  }

  function remember(t) {
    const now = Date.now();
    access = { token: t.access_token, expires: now + (Number(t.expires_in) || 3600) * 1000 };
    const cfg = store.load();
    cfg.refreshToken = t.refresh_token || cfg.refreshToken;
    cfg.refreshExpires = t.refresh_token_expires_in ? now + Number(t.refresh_token_expires_in) * 1000 : cfg.refreshExpires;
    store.save(cfg);
  }

  /** NPSSO → Zugangstoken (einmalig beim Verbinden) */
  async function connect(npsso) {
    npsso = String(npsso || '').trim();
    // Nutzer kopiert manchmal das ganze JSON {"npsso":"…"}
    const m = /"npsso"\s*:\s*"([^"]+)"/.exec(npsso);
    if (m) npsso = m[1];
    if (!/^[A-Za-z0-9]{40,100}$/.test(npsso)) throw new ServiceError('input', 'Das sieht nicht nach einem gültigen NPSSO-Code aus (64 Zeichen, nur Buchstaben und Ziffern).');
    const url = PSN.auth + '/authorize?' + new URLSearchParams({
      access_type: 'offline', client_id: PSN.clientId, response_type: 'code', scope: PSN.scope, redirect_uri: PSN.redirect
    }).toString();
    let res;
    try {
      res = await getNoRedirect(url, { Cookie: 'npsso=' + npsso });
    } catch (_) {
      throw new ServiceError('network', 'Keine Verbindung zu PlayStation – Internet prüfen.');
    }
    const loc = res.headers.location || '';
    const code = /[?&]code=([^&]+)/.exec(loc);
    if (!code) throw new ServiceError('auth', 'PlayStation hat den NPSSO-Code abgelehnt. Bitte neu anmelden und einen frischen Code holen.');
    const t = await tokenRequest({ code: decodeURIComponent(code[1]), redirect_uri: PSN.redirect, grant_type: 'authorization_code' });
    if (!t || !t.access_token) throw new ServiceError('auth', 'Anmeldung bei PlayStation fehlgeschlagen.');
    remember(t);
    const me = await get('/userProfile/v1/internal/users/me/profiles').catch(() => null);
    const cfg = store.load();
    cfg.onlineId = (me && me.onlineId) || cfg.onlineId || '';
    cfg.connectedAt = new Date().toISOString();
    store.save(cfg);
    return status();
  }

  async function token() {
    if (access && access.expires > Date.now() + 60000) return access.token;
    const cfg = store.load();
    if (!cfg.refreshToken) throw new ServiceError('setup', 'PlayStation ist nicht verbunden (Einstellungen → Konten).');
    const t = await tokenRequest({ refresh_token: cfg.refreshToken, grant_type: 'refresh_token', scope: PSN.scope });
    if (!t || !t.access_token) throw new ServiceError('auth', 'Die PlayStation-Anmeldung ist abgelaufen. Bitte unter Einstellungen → Konten neu verbinden.');
    remember(t);
    return access.token;
  }

  async function get(path) {
    const t = await token();
    let res;
    try {
      res = await fetchImpl(PSN.api + path, { headers: { Authorization: 'Bearer ' + t, 'Accept-Language': 'de-DE', Accept: 'application/json' } });
    } catch (_) {
      throw new ServiceError('network', 'Keine Verbindung zu PlayStation.');
    }
    if (res.status === 401) { access = null; throw new ServiceError('auth', 'PlayStation-Anmeldung abgelaufen – bitte neu verbinden.'); }
    if (!res.ok) throw new ServiceError('http', 'PlayStation-Fehler ' + res.status);
    return res.json();
  }

  async function titles() {
    const list = [];
    for (let offset = 0; offset < 4000; offset += 800) {
      const r = await get(`/trophy/v1/users/me/trophyTitles?limit=800&offset=${offset}`);
      list.push(...(r.trophyTitles || []));
      if (!r.nextOffset || (r.trophyTitles || []).length < 800) break;
    }
    // Spielzeit aus der Spieleliste (nur PS4/PS5)
    const played = [];
    try {
      for (let offset = 0; offset < 2000; offset += 200) {
        const r = await get(`/gamelist/v2/users/me/titles?categories=ps4_game,ps5_native_game&limit=200&offset=${offset}`);
        played.push(...(r.titles || []));
        if (!r.nextOffset || (r.titles || []).length < 200) break;
      }
    } catch (_) { /* Spielzeit ist optional */ }
    const norm = (s) => String(s || '').toLowerCase().replace(/[™®©]/g, '').replace(/[^a-z0-9äöüß]+/g, ' ').trim();
    const byName = new Map(played.map((p) => [norm(p.name || p.localizedName), p]));

    return list.map((t) => {
      const plats = String(t.trophyTitlePlatform || '').split(',').map((p) => PSN_PLATFORM[p.trim()]).filter(Boolean);
      const play = byName.get(norm(t.trophyTitleName));
      const def = t.definedTrophies || {};
      const earned = t.earnedTrophies || {};
      return {
        source: 'psn',
        id: t.npCommunicationId,
        service: t.npServiceName || (plats.includes('PlayStation 5') ? 'trophy2' : 'trophy'),
        name: String(t.trophyTitleName || '').replace(/[™®]/g, '').trim(),
        platforms: plats,
        icon: t.trophyTitleIconUrl || '',
        progress: Number(t.progress) || 0,
        earned: { platinum: earned.platinum || 0, gold: earned.gold || 0, silver: earned.silver || 0, bronze: earned.bronze || 0 },
        defined: { platinum: def.platinum || 0, gold: def.gold || 0, silver: def.silver || 0, bronze: def.bronze || 0 },
        lastPlayed: (play && play.lastPlayedDateTime) || t.lastUpdatedDateTime || '',
        playtime: play ? durationHours(play.playDuration) : null
      };
    });
  }

  async function trophies(id, service) {
    const svc = service === 'trophy2' ? 'trophy2' : 'trophy';
    const [defs, mine] = await Promise.all([
      get(`/trophy/v1/npCommunicationIds/${encodeURIComponent(id)}/trophyGroups/all/trophies?npServiceName=${svc}`),
      get(`/trophy/v1/users/me/npCommunicationIds/${encodeURIComponent(id)}/trophyGroups/all/trophies?npServiceName=${svc}`)
    ]);
    const earned = new Map((mine.trophies || []).map((t) => [t.trophyId, t]));
    return (defs.trophies || []).map((t) => {
      const e = earned.get(t.trophyId) || {};
      return {
        id: 'psn:' + t.trophyId,
        name: t.trophyName || (t.trophyHidden ? 'Geheime Trophäe' : 'Trophäe ' + t.trophyId),
        detail: t.trophyDetail || '',
        kind: t.trophyType || 'bronze',
        done: !!e.earned,
        hidden: !!t.trophyHidden
      };
    });
  }

  function status() {
    const cfg = store.load();
    const valid = !!cfg.refreshToken && (!cfg.refreshExpires || cfg.refreshExpires > Date.now());
    return { connected: valid, onlineId: cfg.onlineId || '', expires: cfg.refreshExpires || null };
  }

  function disconnect() { access = null; store.save({}); return status(); }

  return { connect, titles, trophies, status, disconnect };
}

// =====================================================================
// Xbox über OpenXBL (xbl.io)
// =====================================================================

function xboxPlatform(devices) {
  const d = (devices || []).map(String);
  const out = [];
  if (d.some((x) => /XboxSeries|Scarlett/i.test(x))) out.push('Xbox Series X|S');
  if (d.some((x) => /^XboxOne$|Durango/i.test(x))) out.push('Xbox One');
  if (d.some((x) => /Xbox360/i.test(x))) out.push('Xbox 360');
  if (d.some((x) => /^PC$|Win32/i.test(x))) out.push('PC');
  return out;
}

function createXbox({ configFile, fetchImpl }) {
  const store = jsonStore(configFile);

  async function get(path, key) {
    key = key || store.load().apiKey;
    if (!key) throw new ServiceError('setup', 'Xbox ist nicht verbunden (Einstellungen → Konten).');
    let res;
    try {
      res = await fetchImpl('https://xbl.io/api/v2' + path, {
        headers: { 'X-Authorization': key, Accept: 'application/json', 'Accept-Language': 'de-DE' }
      });
    } catch (_) {
      throw new ServiceError('network', 'Keine Verbindung zu OpenXBL.');
    }
    if (res.status === 401 || res.status === 403) throw new ServiceError('auth', 'OpenXBL lehnt den API-Schlüssel ab.');
    if (res.status === 429) throw new ServiceError('limit', 'OpenXBL-Limit erreicht (150 Anfragen pro Stunde). Bitte später erneut versuchen.');
    if (!res.ok) throw new ServiceError('http', 'OpenXBL-Fehler ' + res.status);
    return res.json();
  }

  async function connect(key) {
    key = String(key || '').trim();
    if (key.length < 20) throw new ServiceError('input', 'Bitte den API-Schlüssel von xbl.io einfügen.');
    const me = await get('/account', key);
    const user = (me && (me.profileUsers || [])[0]) || {};
    const setting = (n) => ((user.settings || []).find((s) => s.id === n) || {}).value || '';
    store.save({ apiKey: key, gamertag: setting('Gamertag') || setting('GameDisplayName') || '', connectedAt: new Date().toISOString() });
    return status();
  }

  async function titles() {
    const r = await get('/achievements');
    return (r.titles || []).map((t) => {
      const a = t.achievement || {};
      return {
        source: 'xbox',
        id: String(t.titleId),
        name: String(t.name || '').replace(/[™®]/g, '').trim(),
        platforms: xboxPlatform(t.devices),
        icon: t.displayImage || '',
        progress: Number(a.progressPercentage) || 0,
        earned: { achievements: a.currentAchievements || 0, gamerscore: a.currentGamerscore || 0 },
        defined: { achievements: a.totalAchievements || 0, gamerscore: a.totalGamerscore || 0 },
        lastPlayed: (t.titleHistory && t.titleHistory.lastTimePlayed) || '',
        playtime: null
      };
    }).filter((t) => t.defined.achievements > 0 || t.lastPlayed);
  }

  async function trophies(titleId) {
    const r = await get('/achievements/title/' + encodeURIComponent(titleId));
    return (r.achievements || []).map((a) => {
      const gs = ((a.rewards || []).find((x) => x.type === 'Gamerscore') || {}).value;
      return {
        id: 'xbox:' + a.id,
        name: a.name || 'Erfolg',
        detail: a.description || a.lockedDescription || '',
        kind: gs ? gs + 'G' : 'erfolg',
        done: a.progressState === 'Achieved',
        hidden: !!a.isSecret
      };
    });
  }

  function status() {
    const cfg = store.load();
    return { connected: !!cfg.apiKey, gamertag: cfg.gamertag || '' };
  }

  function disconnect() { store.save({}); return status(); }

  return { connect, titles, trophies, status, disconnect };
}

// =====================================================================
// eBay: Wert aus aktuellen Angeboten schätzen (Browse API, ebay.de)
// =====================================================================

// eBay-Kategorien (eBay.de): Videospiele, Konsolen, Zubehör
const EBAY_CATEGORY = { game: '139973', console: '139971', accessory: '54968' };

// Wörter, die auf falsche Angebote hindeuten (ganze Wörter/Wortgruppen)
const DEFAULT_EXCLUDE = {
  game: ['defekt', 'bastler', 'leerhülle', 'leerhuelle', 'nur hülle', 'nur huelle', 'nur cover', 'ohne spiel', 'nur anleitung', 'nur box', 'konsole', 'console', 'konvolut', 'sammlung'],
  console: ['defekt', 'bastler', 'ersatzteil', 'ersatzteile', 'leerhülle', 'nur hülle', 'nur karton', 'nur ovp', 'ovp leer', 'leerkarton', 'nur verpackung',
    'skin', 'folie', 'aufkleber', 'tasche', 'schutzhülle', 'gehäuse', 'shell', 'spiel', 'modul', 'cartridge', 'nur controller', 'ladekabel', 'netzteil', 'konvolut'],
  accessory: ['defekt', 'bastler', 'ersatzteil', 'nur karton', 'leerkarton', 'konvolut']
};

function normPhrase(s) { return normWords(s).join(' '); }
function normWords(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss').replace(/[^a-z0-9äöü]+/g, ' ').trim().split(' ').filter(Boolean);
}

/** Median aus der Mitte der Preise (ohne die billigsten und teuersten 20 %) */
function summarize(prices) {
  prices = [...prices].sort((a, b) => a - b);
  if (prices.length < 3) return { value: null, count: prices.length, low: prices[0] || null, high: prices.at(-1) || null };
  const cut = Math.floor(prices.length * 0.2);
  const core = prices.slice(cut, prices.length - cut);
  const mid = Math.floor(core.length / 2);
  const median = core.length % 2 ? core[mid] : (core[mid - 1] + core[mid]) / 2;
  return { value: Math.round(median * 100) / 100, count: prices.length, low: core[0], high: core.at(-1) };
}

function createEbay({ configFile, fetchImpl }) {
  const store = jsonStore(configFile);
  let token = null;

  async function getToken(cfg) {
    if (!cfg.appId || !cfg.certId) throw new ServiceError('setup', 'eBay ist nicht eingerichtet (Einstellungen → Preise).');
    if (token && token.appId === cfg.appId && token.expires > Date.now() + 60000) return token.value;
    let res;
    try {
      res = await fetchImpl('https://api.ebay.com/identity/v1/oauth2/token', {
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + Buffer.from(cfg.appId + ':' + cfg.certId).toString('base64'),
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope')
      });
    } catch (_) {
      throw new ServiceError('network', 'Keine Verbindung zu eBay.');
    }
    if (!res.ok) {
      let detail = '';
      try {
        const e = await res.json();
        detail = [e.error, e.error_description].filter(Boolean).join(': ');
      } catch (_) { /* keine Details */ }
      let hint = 'App ID und Cert ID (Production) prüfen.';
      if (/invalid_client/i.test(detail)) hint = 'App ID und Cert ID passen nicht zusammen oder das Production-Keyset ist (noch) nicht freigeschaltet.';
      else if (/unauthorized_client/i.test(detail)) hint = 'Das Production-Keyset ist bei eBay noch nicht freigeschaltet (Account-Deletion-Ausnahme gespeichert? Freischaltung kann einige Stunden dauern).';
      else if (/invalid_scope/i.test(detail)) hint = 'Dem Keyset fehlt die Berechtigung für die Browse-API.';
      else if (res.status >= 500) hint = 'eBay hat gerade ein Problem – später erneut versuchen.';
      throw new ServiceError('auth', `eBay lehnt ab (HTTP ${res.status}${detail ? ' – ' + detail : ''}). ${hint}`);
    }
    const j = await res.json();
    token = { value: j.access_token, expires: Date.now() + (Number(j.expires_in) || 7200) * 1000, appId: cfg.appId };
    return token.value;
  }

  /**
   * Schätzt den Marktwert aus aktuellen Sofortkauf-Angeboten auf ebay.de.
   * opts: query, condition ('new' | 'used'), kind ('game' | 'console' | 'accessory'),
   *       required[], excluded[], ignore[] (Angebots-IDs, die nicht zählen sollen)
   */
  async function estimate(opts) {
    const { query, condition, kind = '', required = [], excluded = [], ignore = [] } = opts || {};
    if (!query || !String(query).trim()) throw new ServiceError('input', 'Kein Suchbegriff.');
    const cfg = store.load();
    const t = await getToken(cfg);
    const conditionIds = condition === 'new' ? '1000' : '3000|2750|4000|5000|6000';
    const category = EBAY_CATEGORY[kind] || '';

    const search = async (withCategory) => {
      const params = new URLSearchParams({
        q: query,
        limit: '100',
        filter: `buyingOptions:{FIXED_PRICE},conditionIds:{${conditionIds}},itemLocationCountry:DE,priceCurrency:EUR`
      });
      if (withCategory && category) params.set('category_ids', category);
      let res;
      try {
        res = await fetchImpl('https://api.ebay.com/buy/browse/v1/item_summary/search?' + params.toString(), {
          headers: { Authorization: 'Bearer ' + t, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_DE', 'Accept-Language': 'de-DE' }
        });
      } catch (_) {
        throw new ServiceError('network', 'Keine Verbindung zu eBay.');
      }
      if (!res.ok) {
        let detail = '';
        try { const e = await res.json(); detail = ((e.errors || [])[0] || {}).longMessage || ((e.errors || [])[0] || {}).message || ''; } catch (_) { /* egal */ }
        throw new ServiceError('http', 'eBay-Fehler ' + res.status + (detail ? ' – ' + detail : ''));
      }
      const j = await res.json();
      return j.itemSummaries || [];
    };

    let raw = await search(true);
    if (!raw.length && category) raw = await search(false);   // Kategorie zu eng → ohne versuchen

    const qWords = normWords(query).filter((w) => w.length > 2);
    const req = required.map(normPhrase).filter(Boolean);
    const exc = [...new Set([...(DEFAULT_EXCLUDE[kind] || DEFAULT_EXCLUDE.game), ...excluded].map(normPhrase))].filter(Boolean);
    const ign = new Set(ignore);
    const items = [];
    let rejected = 0;
    for (const i of raw) {
      const price = Number(i.price && i.price.value);
      if (!Number.isFinite(price) || price <= 0) continue;
      const title = ' ' + normWords(i.title).join(' ') + ' ';
      const hits = qWords.filter((w) => title.includes(' ' + w + ' ') || title.includes(w)).length;
      const ok = hits >= Math.ceil(qWords.length * 0.6)
        && req.every((w) => title.includes(' ' + w + ' ') || title.includes(w))
        && !exc.some((w) => title.includes(' ' + w + ' '));
      if (!ok) { rejected++; continue; }
      items.push({
        id: i.itemId, title: i.title, price, url: i.itemWebUrl || '',
        image: (i.image && i.image.imageUrl) || (i.thumbnailImages && i.thumbnailImages[0] && i.thumbnailImages[0].imageUrl) || '',
        ignored: ign.has(i.itemId)
      });
    }
    items.sort((a, b) => a.price - b.price);
    return { ...summarize(items.filter((x) => !x.ignored).map((x) => x.price)), items, rejected };
  }

  function saveConfig({ appId, certId }) {
    const cur = store.load();
    store.save({ appId: String(appId ?? cur.appId ?? '').trim(), certId: certId === undefined ? cur.certId : String(certId).trim() });
    token = null;
    return status();
  }

  function status() {
    const c = store.load();
    return { appId: c.appId || '', hasCert: !!c.certId, configured: !!(c.appId && c.certId) };
  }

  async function test() {
    await getToken(store.load());
    await estimate({ query: 'Mario Kart Switch', condition: 'used' });
    return true;
  }

  return { estimate, saveConfig, status, test };
}

// =====================================================================
// Wikipedia: Produktfoto für Konsolen
// =====================================================================

async function wikipediaImage(fetchImpl, names) {
  for (const lang of ['de', 'en']) {
    for (const name of names.filter(Boolean)) {
      try {
        const res = await fetchImpl(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name.replace(/ /g, '_'))}`, {
          headers: { Accept: 'application/json', 'Api-User-Agent': 'Spielregal/0.3 (Sammlungsverwaltung)' }
        });
        if (!res.ok) continue;
        const j = await res.json();
        const orig = j.originalimage || {};
        const thumb = j.thumbnail || {};
        let src = '';
        if (orig.source && (orig.width || 0) <= 1600) src = orig.source;
        else if (thumb.source && (orig.width || 0) >= 800) src = thumb.source.replace(/\/(\d+)px-/, '/800px-');
        else src = thumb.source || orig.source || '';
        if (src && /upload\.wikimedia\.org/.test(src) && !/logo|\.svg/i.test(src)) return src;
      } catch (_) { /* nächster Versuch */ }
      await sleep(50);
    }
  }
  return '';
}

/** Produktfotos auf Wikimedia Commons suchen */
async function commonsSearch(fetchImpl, query) {
  if (!query.trim()) return [];
  const params = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrlimit: '36',
    gsrsearch: query + ' filetype:bitmap', prop: 'imageinfo', iiprop: 'url|size|mime', iiurlwidth: '1600'
  });
  const res = await fetchImpl('https://commons.wikimedia.org/w/api.php?' + params, {
    headers: { Accept: 'application/json', 'Api-User-Agent': 'Spielregal/0.5 (Sammlungsverwaltung)', 'User-Agent': 'Spielregal/0.5 (Sammlungsverwaltung)' }
  });
  if (!res.ok) throw new ServiceError('network', 'Wikimedia Commons ist nicht erreichbar (' + res.status + ').');
  const j = await res.json();
  const pages = Object.values((j.query && j.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
  const out = [];
  for (const p of pages) {
    const ii = (p.imageinfo || [])[0];
    if (!ii || !/jpeg|png|webp/.test(ii.mime || '')) continue;
    if ((ii.width || 0) < 300 || (ii.height || 0) < 200) continue;
    const big = ii.thumburl || ii.url;
    const thumb = /\/\d+px-/.test(big) ? big.replace(/\/\d+px-/, '/360px-') : big;
    out.push({
      title: p.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, '').replace(/[_-]+/g, ' '),
      url: big, thumb, width: ii.width, height: ii.height
    });
  }
  return out;
}

module.exports = { summarize, normWords, commonsSearch, createPsn, createXbox, createEbay, wikipediaImage, durationHours, xboxPlatform, ServiceError };
