/* Collector goals (complete sets, rule-based sets, series, custom lists), series tracker and duplicate detection */

const GOAL_MODES = {
  platform: { label: 'Komplett-Set', desc: 'Alle Spiele einer Plattform', icon: 'gamepad' },
  rules: { label: 'Nach Regeln', desc: 'z. B. nur Spiele von Nintendo für den Game Boy', icon: 'target' },
  series: { label: 'Spielereihe', desc: 'Alle Teile einer Reihe, optional nur für eine Plattform', icon: 'series' },
  custom: { label: 'Eigene Liste', desc: 'Titel selbst festlegen, einer pro Zeile', icon: 'list' }
};

const GOAL_FILTERS = { missing: 'Fehlt', have: 'Vorhanden', wish: 'Wunschliste', all: 'Alle', skip: 'Ausgeblendet' };
const GOAL_PAGE = 200;

function newGoal(fields = {}) {
  const now = new Date().toISOString();
  return {
    id: uid(), name: '', mode: 'platform', platform: '', series: '',
    rules: { publisher: '', developer: '', genre: '', yearFrom: null, yearTo: null },
    physicalOnly: false, includeUnreleased: false, customList: '',
    items: [], marks: {}, loadedAt: '', createdAt: now, updatedAt: now, ...fields
  };
}

const Collect = {
  loading: new Set(),

  // ---------- Matching ----------

  norm(s) { return Accounts.norm(s); },
  tok(s) { return Accounts.tokens(s).join(' '); },
  key(item) { return item.igdbId ? 'i' + item.igdbId : 'n:' + this.norm(item.title); },

  /** Lookup tables over the library and the wishlist (rebuilt per render, cheap) */
  index() {
    const add = (map, k, v) => { if (!k) return; if (!map.has(k)) map.set(k, []); map.get(k).push(v); };
    const idx = { igdb: new Map(), norm: new Map(), tok: new Map(), wish: new Map() };
    for (const g of Store.games) {
      if (g.igdbId) add(idx.igdb, g.igdbId, g);
      add(idx.norm, this.norm(g.title), g);
      add(idx.tok, this.tok(g.title), g);
    }
    for (const w of Store.wishlist) add(idx.wish, this.norm(w.title), w);
    return idx;
  },

  samePlatform(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); },

  ownedGames(goal, item, idx) {
    const found = new Set([...(idx.igdb.get(item.igdbId) || []), ...(idx.norm.get(this.norm(item.title)) || []), ...(idx.tok.get(this.tok(item.title)) || [])]);
    return [...found].filter((g) => {
      if (goal.physicalOnly && g.format === 'digital') return false;
      if (goal.platform) return this.samePlatform(g.platform, goal.platform);
      if (item.platforms && item.platforms.length && g.platform) return item.platforms.some((p) => this.samePlatform(p, g.platform));
      return true;
    });
  },

  state(goal, item, idx) {
    const mark = goal.marks[this.key(item)];
    if (mark === 'skip') return 'skip';
    if (mark === 'have' || this.ownedGames(goal, item, idx).length) return 'have';
    const wishes = idx.wish.get(this.norm(item.title)) || [];
    if (wishes.some((w) => !goal.platform || !w.platform || this.samePlatform(w.platform, goal.platform))) return 'wish';
    return 'missing';
  },

  stats(goal, idx = this.index()) {
    const s = { have: 0, wish: 0, missing: 0, skip: 0 };
    for (const it of goal.items) s[this.state(goal, it, idx)]++;
    const total = goal.items.length - s.skip;
    return { ...s, total, pct: total ? Math.round((s.have / total) * 100) : 0 };
  },

  describe(goal) {
    const r = goal.rules || {};
    const parts = [GOAL_MODES[goal.mode].label];
    if (goal.mode === 'series' && goal.series) parts.push(goal.series);
    if (goal.platform) parts.push(goal.platform);
    if (goal.mode === 'rules') {
      if (r.publisher) parts.push('Publisher: ' + r.publisher);
      if (r.developer) parts.push('Entwickler: ' + r.developer);
      if (r.genre) parts.push('Genre: ' + r.genre);
      if (r.yearFrom || r.yearTo) parts.push(`${r.yearFrom || '…'}–${r.yearTo || '…'}`);
    }
    if (goal.physicalOnly) parts.push('nur physisch');
    return parts.join(' · ');
  },

  // ---------- Duplicate detection ----------

  /** Games in the library with the same title on the same platform */
  duplicates(title, platform, excludeId) {
    const n = this.norm(title), t = this.tok(title);
    if (!n) return [];
    return Store.games.filter((g) => g.id !== excludeId
      && (this.norm(g.title) === n || (t && this.tok(g.title) === t))
      && (!platform || !g.platform || this.samePlatform(g.platform, platform)));
  },

  duplicateText(list) {
    return list.map((g) => [g.title, g.platform, g.format === 'digital' ? 'digital' : (CONDITION[g.condition]?.short || ''),
      g.edition && g.edition !== 'standard' ? EDITION[g.edition].label : '', g.inventory].filter(Boolean).join(' · ')).join('\n');
  },

  // ---------- Loading lists ----------

  applyRules(goal, list) {
    const r = goal.rules || {};
    const todayIso = isoDate(today());
    const words = (s) => String(s || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
    const pub = words(r.publisher), dev = words(r.developer), gen = words(r.genre);
    const hasAny = (text, ws) => !ws.length || ws.some((w) => String(text || '').toLowerCase().includes(w));
    return list.filter((it) => {
      if (!goal.includeUnreleased && (!it.releaseDate || it.releaseDate > todayIso)) return false;
      if (goal.mode !== 'rules') return true;
      if (!hasAny(it.publisher, pub) || !hasAny(it.developer, dev) || !hasAny(it.genre, gen)) return false;
      if (r.yearFrom && (!it.year || it.year < r.yearFrom)) return false;
      if (r.yearTo && (!it.year || it.year > r.yearTo)) return false;
      return true;
    });
  },

  async load(goal, { quiet = false } = {}) {
    if (goal.mode === 'custom') {
      const seen = new Set();
      goal.items = String(goal.customList || '').split('\n').map((l) => l.trim()).filter(Boolean)
        .filter((t) => { const k = this.norm(t); if (seen.has(k)) return false; seen.add(k); return true; })
        .map((title) => ({ title, platforms: goal.platform ? [goal.platform] : [] }));
      goal.loadedAt = new Date().toISOString();
      Store.save();
      this.rerender();
      return true;
    }
    if (!Online.configured) {
      toast('Für diese Liste braucht Spielregal die Online-Daten (Einstellungen → Online-Daten).');
      return false;
    }
    this.loading.add(goal.id);
    this.rerender();
    try {
      const list = await Online.call('igdbGameList', { platform: goal.platform, series: goal.mode === 'series' ? goal.series : '' });
      goal.items = this.applyRules(goal, list).map((it) => ({
        igdbId: it.igdbId, title: it.title, year: it.year, releaseDate: it.releaseDate,
        platforms: it.platforms, publisher: it.publisher, thumbUrl: it.thumbUrl
      }));
      goal.loadedAt = new Date().toISOString();
      goal.updatedAt = goal.loadedAt;
      Store.save();
      if (!quiet) toast(`${goal.items.length} Spiele geladen`);
      return true;
    } catch (err) {
      toast(err.message || 'Liste konnte nicht geladen werden.');
      return false;
    } finally {
      this.loading.delete(goal.id);
      this.rerender();
    }
  },

  rerender() {
    if (App.state.view === 'collect') { App.renderToolbar(); App.renderContent(); }
    else if (App.state.view === 'overview') App.renderContent();
  },

  // ---------- View ----------

  current() {
    const id = App.state.goalOpen;
    return id ? Store.goals.find((g) => g.id === id) || null : null;
  },

  toolbarInfo() {
    const g = this.current();
    if (g) {
      if (this.loading.has(g.id)) return { title: g.name, subtitle: 'Liste wird geladen …' };
      const s = this.stats(g);
      return { title: g.name, subtitle: `${s.have} von ${s.total} · ${s.pct} %` };
    }
    const n = Store.goals.length;
    return { title: 'Sammelziele', subtitle: n === 1 ? '1 Ziel' : `${n} Ziele` };
  },

  toolbar(state, title, search) {
    const g = this.current();
    if (g) {
      return `<button class="icon-btn" data-goal="back" title="Zurück zu allen Zielen">${icon('chevron', 'rot90')}</button>${title}${search('Titel suchen …')}
        <button class="btn" data-goal="reload" title="Liste neu laden" ${this.loading.has(g.id) ? 'disabled' : ''}>${icon('refresh')}Aktualisieren</button>
        <button class="btn" data-goal="edit">${icon('edit')}Bearbeiten</button>
        <button class="icon-btn" data-goal="delete" title="Ziel löschen">${icon('trash')}</button>`;
    }
    return `${title}<span style="flex:1"></span><button class="btn primary" data-goal="new">${icon('plus')}Sammelziel</button>`;
  },

  render(state) {
    const g = this.current();
    return g ? this.renderGoal(g, state) : this.renderList(state);
  },

  progressBar(pct, cls = '') {
    return `<div class="goal-bar ${cls}"><i style="width:${pct}%"></i></div>`;
  },

  goalCard(g, idx) {
    const loading = this.loading.has(g.id);
    const s = this.stats(g, idx);
    return `<button class="goal-card" data-goal="open" data-id="${g.id}">
      <div class="goal-head">${icon(GOAL_MODES[g.mode].icon)}<div><b>${h(g.name)}</b><small>${h(this.describe(g))}</small></div></div>
      ${loading ? '<div class="muted small">Liste wird geladen …</div>' : g.items.length ? `
        <div class="goal-num"><b>${s.pct} %</b><span>${s.have} von ${s.total}</span></div>
        ${this.progressBar(s.pct)}
        <div class="goal-foot"><span>${s.missing} fehlen</span>${s.wish ? `<span>${s.wish} auf der Wunschliste</span>` : ''}</div>`
        : '<div class="muted small">Noch keine Liste geladen.</div>'}
    </button>`;
  },

  seriesRows(idx) {
    const map = new Map();
    for (const g of Store.games) {
      const name = String(g.series || '').trim();
      if (!name) continue;
      const k = name.toLowerCase();
      if (!map.has(k)) map.set(k, { name, games: [], platforms: new Set() });
      const e = map.get(k);
      e.games.push(g);
      if (g.platform) e.platforms.add(shortPlatform(g.platform));
    }
    return [...map.values()].sort((a, b) => b.games.length - a.games.length || compareText(a.name, b.name)).map((e) => {
      const goal = Store.goals.find((x) => x.mode === 'series' && String(x.series).toLowerCase() === e.name.toLowerCase());
      const s = goal && goal.items.length ? this.stats(goal, idx) : null;
      return `<div class="series-row">
        <div class="series-name">${icon('series')}<div><b>${h(e.name)}</b><small>${e.games.length} Spiel${e.games.length === 1 ? '' : 'e'} · ${h([...e.platforms].join(', '))}</small></div></div>
        ${s ? `<div class="series-prog">${this.progressBar(s.pct, 'small')}<span>${s.have}/${s.total}</span></div>
          <button class="btn small" data-goal="open" data-id="${goal.id}">${s.missing ? `${s.missing} fehlen` : 'Komplett'}</button>`
          : goal ? `<span class="muted small">${this.loading.has(goal.id) ? 'wird geladen …' : 'keine Liste'}</span><button class="btn small" data-goal="open" data-id="${goal.id}">Öffnen</button>`
          : `<span class="muted small">Welche Teile fehlen?</span><button class="btn small" data-goal="track" data-series="${h(e.name)}">${icon('target')}Verfolgen</button>`}
      </div>`;
    }).join('');
  },

  renderList() {
    const idx = this.index();
    const goals = Store.goals;
    const series = this.seriesRows(idx);
    return `<div class="pad collect">
      ${goals.length ? `<div class="goal-grid">${goals.map((g) => this.goalCard(g, idx)).join('')}</div>`
        : `<div class="goal-intro">${icon('target')}<div><b>Was willst du komplett haben?</b>
            <p>Lege ein Sammelziel an – alle Spiele einer Plattform, nur bestimmte Publisher oder Jahrgänge, eine Spielereihe oder deine eigene Liste. Spielregal hakt ab, was du schon hast, und zeigt, was noch fehlt.</p>
            <div class="inline" style="gap:8px;flex-wrap:wrap">${Object.entries(GOAL_MODES).map(([k, m]) => `<button class="btn small" data-goal="new" data-mode="${k}">${icon(m.icon)}${m.label}</button>`).join('')}</div></div></div>`}
      <div class="sec-head"><h2>Reihen in deiner Sammlung</h2><span class="muted small">aus dem Feld „Spielereihe“</span></div>
      ${series ? `<div class="series-list">${series}</div>` : '<div class="muted small">Noch keine Spiele mit Spielereihe. Beim Anlegen über IGDB wird sie automatisch eingetragen.</div>'}
    </div>`;
  },

  renderGoal(g, state) {
    if (this.loading.has(g.id)) return `<div class="pad collect"><div class="goal-loading">${icon('refresh')}Liste wird von IGDB geladen …</div></div>`;
    const idx = this.index();
    const s = this.stats(g, idx);
    const filter = GOAL_FILTERS[state.goalFilter] ? state.goalFilter : 'missing';
    const q = state.search.trim().toLowerCase();
    const rows = g.items.map((it) => ({ it, st: this.state(g, it, idx) }))
      .filter(({ it, st }) => (filter === 'all' ? st !== 'skip' : st === filter) && (!q || it.title.toLowerCase().includes(q)));
    const limit = state.goalLimit || GOAL_PAGE;
    const counts = { missing: s.missing, have: s.have, wish: s.wish, all: s.total, skip: s.skip };
    return `<div class="pad collect">
      <div class="goal-top">
        <div class="goal-big"><b>${s.pct} %</b><span>${s.have} von ${s.total} · ${h(this.describe(g))}</span>${this.progressBar(s.pct, 'big')}</div>
        <div class="seg text goal-filter">${Object.entries(GOAL_FILTERS).filter(([k]) => k !== 'skip' || s.skip).map(([k, l]) => `<button class="${filter === k ? 'on' : ''}" data-goal="filter" data-f="${k}">${l} <span class="muted">${counts[k]}</span></button>`).join('')}</div>
        ${filter === 'missing' && s.missing && s.missing <= 50 ? `<button class="btn small" data-goal="wish-all">${icon('star')}Alle ${s.missing} auf die Wunschliste</button>` : ''}
      </div>
      ${!g.items.length ? emptyState('target', 'Keine Einträge', g.mode === 'custom' ? 'Unter „Bearbeiten“ kannst du Titel eintragen.' : 'Über „Aktualisieren“ wird die Liste geladen.')
        : !rows.length ? `<div class="muted" style="padding:24px 4px">${filter === 'missing' && !q ? 'Nichts fehlt – Ziel erreicht! 🎉' : 'Keine Einträge in dieser Ansicht.'}</div>`
        : `<div class="goal-list">${rows.slice(0, limit).map(({ it, st }) => this.row(g, it, st, idx)).join('')}</div>
          ${rows.length > limit ? `<button class="btn" style="margin-top:12px" data-goal="more">Weitere ${Math.min(GOAL_PAGE, rows.length - limit)} von ${rows.length - limit} anzeigen</button>` : ''}`}
    </div>`;
  },

  row(g, it, st, idx) {
    const key = h(this.key(it));
    const owned = st === 'have' ? this.ownedGames(g, it, idx) : [];
    const marked = g.marks[this.key(it)];
    const pill = { have: ['Vorhanden', 'var(--green)'], wish: ['Wunschliste', 'var(--orange)'], missing: ['Fehlt', 'var(--faint)'], skip: ['Ausgeblendet', 'var(--faint)'] }[st];
    let acts = '';
    if (st === 'have' && owned.length) acts = `<button class="btn small ghost" data-goal="game" data-gid="${owned[0].id}">Öffnen</button>`;
    else if (st === 'have') acts = `<button class="btn small ghost" data-goal="unmark" data-key="${key}" title="Markierung entfernen">Zurücksetzen</button>`;
    else if (st === 'skip') acts = `<button class="btn small ghost" data-goal="unmark" data-key="${key}">Einblenden</button>`;
    else {
      acts = `${st === 'missing' ? `<button class="btn small" data-goal="wish" data-key="${key}" title="Auf die Wunschliste">${icon('star')}Wunschliste</button>` : ''}
        <button class="btn small ghost" data-goal="mark" data-key="${key}" title="Ohne Eintrag in der Bibliothek als vorhanden markieren">${icon('check')}Habe ich</button>
        <button class="icon-btn" data-goal="skip" data-key="${key}" title="Ausblenden – zählt nicht zum Ziel">${icon('close')}</button>`;
    }
    return `<div class="goal-row st-${st}">
      <div class="goal-thumb">${it.thumbUrl ? `<img src="${h(it.thumbUrl)}" alt="" loading="lazy">` : icon('disc')}</div>
      <div class="goal-title"><b>${h(it.title)}</b><small>${h([it.year, it.publisher, !g.platform && it.platforms ? it.platforms.map(shortPlatform).slice(0, 4).join(', ') : ''].filter(Boolean).join(' · '))}${marked === 'have' ? ' · von dir markiert' : ''}</small></div>
      <span class="pill" style="--c:${pill[1]}">${pill[0]}</span>
      <div class="goal-acts">${acts}</div>
    </div>`;
  },

  // ---------- Actions ----------

  itemByKey(g, key) { return g.items.find((it) => this.key(it) === key); },

  addWish(g, it) {
    const platform = g.platform || bestPlatform(it.platforms || []);
    Store.wishlist.push(newWish({ title: it.title, platform, releaseDate: it.releaseDate || '', igdbId: it.igdbId, kind: 'game', notes: `Sammelziel: ${g.name}` }));
  },

  onClick(e) {
    const b = e.target.closest('[data-goal]');
    if (!b || b.disabled || e.target.closest('#overlay')) return;
    const act = b.dataset.goal;
    const s = App.state;
    const g = this.current();
    const done = () => { Store.save(); App.render(); };
    switch (act) {
      case 'open':
        s.goalOpen = b.dataset.id; s.goalLimit = GOAL_PAGE; s.search = '';
        if (s.view !== 'collect') { s.view = 'collect'; s.platform = ''; }
        $('#content').scrollTop = 0;
        return App.render();
      case 'back': s.goalOpen = null; s.search = ''; return App.render();
      case 'new': return openGoalEditor(null, { mode: b.dataset.mode || 'platform' });
      case 'track': {
        const goal = newGoal({ name: b.dataset.series, mode: 'series', series: b.dataset.series });
        Store.goals.push(goal);
        Store.save();
        s.goalOpen = goal.id; s.goalFilter = 'missing'; s.search = '';
        App.render();
        this.load(goal);
        return;
      }
      case 'filter': s.goalFilter = b.dataset.f; s.goalLimit = GOAL_PAGE; App.savePrefs(); return App.renderContent();
      case 'more': s.goalLimit = (s.goalLimit || GOAL_PAGE) + GOAL_PAGE; return App.renderContent();
    }
    if (!g) return;
    const it = b.dataset.key ? this.itemByKey(g, b.dataset.key) : null;
    switch (act) {
      case 'reload': return this.load(g);
      case 'edit': return openGoalEditor(g);
      case 'delete':
        return confirmDialog({ title: 'Sammelziel löschen?', text: `„${g.name}“ wird entfernt. Deine Spiele bleiben unverändert.` }).then((ok) => {
          if (!ok) return;
          Store.data.goals = Store.goals.filter((x) => x.id !== g.id);
          s.goalOpen = null;
          done();
        });
      case 'mark': if (it) g.marks[this.key(it)] = 'have'; return done();
      case 'skip': if (it) g.marks[this.key(it)] = 'skip'; return done();
      case 'unmark': if (it) delete g.marks[this.key(it)]; return done();
      case 'wish':
        if (!it) return;
        this.addWish(g, it);
        done();
        return toast(`„${it.title}“ auf der Wunschliste`);
      case 'wish-all': {
        const idx = this.index();
        const missing = g.items.filter((x) => this.state(g, x, idx) === 'missing');
        for (const x of missing) this.addWish(g, x);
        done();
        return toast(`${missing.length} Spiele auf die Wunschliste gesetzt`);
      }
      case 'game': return App.select('game', b.dataset.gid);
    }
  }
};

// ---------- Editor ----------

function openGoalEditor(existing, defaults = {}) {
  const isNew = !existing;
  const g = existing ? JSON.parse(JSON.stringify(existing)) : newGoal(defaults);
  const r = g.rules || {};
  const seriesNames = [...new Set(Store.games.map((x) => String(x.series || '').trim()).filter(Boolean))].sort(compareText);
  const ownPlatforms = [...new Set([...Store.games, ...Store.consoles].map((x) => x.platform).filter(Boolean))];
  const body = `
    <div class="field full"><span>Art des Ziels</span><div class="seg-field goal-modes">
      ${Object.entries(GOAL_MODES).map(([k, m]) => `<label><input type="radio" name="mode" value="${k}" ${g.mode === k ? 'checked' : ''}><span>${icon(m.icon)}${m.label}</span></label>`).join('')}
    </div><div class="muted small" data-mode-desc style="margin-top:6px"></div></div>
    <div class="fields" style="margin-top:12px">
      ${field('Name', input('name', g.name, { placeholder: 'z. B. Game Boy komplett', attrs: 'autocomplete="off"' }), { full: true })}
      <div class="field" data-for="series"><span>Spielereihe</span>${input('series', g.series, { placeholder: 'z. B. The Legend of Zelda', attrs: 'list="dl-goal-series" autocomplete="off"' })}</div>
      ${field('Plattform', input('platform', g.platform, { placeholder: 'z. B. Game Boy', attrs: 'list="platform-list" autocomplete="off"' }), { hint: `<div class="chips">${ownPlatforms.slice(0, 8).map((p) => `<button type="button" class="chip" data-pick-platform="${h(p)}">${h(shortPlatform(p))}</button>`).join('')}</div>` })}
      <div class="field" data-for="rules"><span>Publisher enthält</span>${input('publisher', r.publisher, { placeholder: 'z. B. Nintendo (mehrere mit Komma)' })}</div>
      <div class="field" data-for="rules"><span>Entwickler enthält</span>${input('developer', r.developer, { placeholder: 'z. B. Capcom, Konami' })}</div>
      <div class="field" data-for="rules"><span>Genre enthält</span>${input('genre', r.genre, { placeholder: 'z. B. Rollenspiel' })}</div>
      <div class="field" data-for="rules"><span>Erschienen von – bis</span><div class="inline">${input('yearFrom', r.yearFrom ?? '', { placeholder: 'JJJJ', attrs: 'inputmode="numeric" maxlength="4"' })}${input('yearTo', r.yearTo ?? '', { placeholder: 'JJJJ', attrs: 'inputmode="numeric" maxlength="4"' })}</div></div>
      <div class="field full" data-for="custom"><span>Titel (einer pro Zeile)</span><textarea name="customList" rows="8" placeholder="Super Mario Land&#10;Tetris&#10;Pokémon Rote Edition">${h(g.customList || '')}</textarea></div>
      <label class="field full check-line"><input type="checkbox" name="physicalOnly" ${g.physicalOnly ? 'checked' : ''}><span>Nur physische Spiele zählen als vorhanden</span></label>
      <label class="field full check-line" data-for="online"><input type="checkbox" name="includeUnreleased" ${g.includeUnreleased ? 'checked' : ''}><span>Auch angekündigte und unveröffentlichte Spiele aufnehmen</span></label>
    </div>
    <div class="muted small" data-online-note style="margin-top:10px"></div>
    <datalist id="dl-goal-series">${seriesNames.map((x) => `<option value="${h(x)}">`).join('')}</datalist>
    ${platformDatalist()}`;
  openModal({
    title: isNew ? 'Neues Sammelziel' : 'Sammelziel bearbeiten',
    body,
    footer: `<button class="btn" data-modal="cancel">Abbrechen</button><button class="btn primary" data-submit>${isNew ? 'Anlegen' : 'Sichern'}</button>`,
    onMount(el) {
      const val = (n) => el.querySelector(`[name="${n}"]`).value.trim();
      const mode = () => el.querySelector('[name="mode"]:checked').value;
      const submit = el.querySelector('[data-submit]');
      const sync = () => {
        const m = mode();
        for (const x of $$('[data-for]', el)) {
          const f = x.dataset.for;
          x.hidden = f === 'online' ? m === 'custom' : f !== m;
        }
        el.querySelector('[data-mode-desc]').textContent = GOAL_MODES[m].desc;
        el.querySelector('[data-online-note]').textContent = m !== 'custom' && !Online.configured
          ? 'Hinweis: Die Spieleliste kommt von IGDB – dafür müssen die Online-Daten in den Einstellungen eingerichtet sein.' : '';
        const ready = m === 'platform' || m === 'rules' ? !!val('platform') : m === 'series' ? !!val('series') : !!val('customList');
        submit.disabled = !ready;
      };
      for (const x of $$('input, textarea', el)) x.addEventListener('input', sync);
      for (const x of $$('[name="mode"]', el)) x.addEventListener('change', sync);
      for (const c of $$('[data-pick-platform]', el)) c.onclick = () => { el.querySelector('[name="platform"]').value = c.dataset.pickPlatform; sync(); };
      sync();
      el.querySelector('[data-modal="cancel"]').onclick = () => closeModal('cancel');
      submit.onclick = () => {
        if (submit.disabled) return;
        const f = readForm(el);
        const m = mode();
        const before = existing ? JSON.stringify([existing.mode, existing.platform, existing.series, existing.rules, existing.includeUnreleased, existing.customList]) : '';
        Object.assign(g, {
          mode: m, platform: val('platform'), series: m === 'series' ? val('series') : '',
          rules: m === 'rules' ? { publisher: val('publisher'), developer: val('developer'), genre: val('genre'), yearFrom: parseIntOrNull(f.yearFrom), yearTo: parseIntOrNull(f.yearTo) } : { publisher: '', developer: '', genre: '', yearFrom: null, yearTo: null },
          physicalOnly: el.querySelector('[name="physicalOnly"]').checked,
          includeUnreleased: m !== 'custom' && el.querySelector('[name="includeUnreleased"]').checked,
          customList: m === 'custom' ? f.customList : ''
        });
        g.name = val('name') || (m === 'series' ? g.series : m === 'custom' ? 'Eigene Liste' : `${g.platform} komplett`);
        g.updatedAt = new Date().toISOString();
        const changed = JSON.stringify([g.mode, g.platform, g.series, g.rules, g.includeUnreleased, g.customList]) !== before;
        let target = g;
        if (isNew) Store.goals.push(g);
        else { target = Store.goals.find((x) => x.id === existing.id); Object.assign(target, g); }
        Store.save();
        closeModal('ok');
        App.state.goalOpen = target.id;
        App.state.goalFilter = 'missing';
        App.state.search = '';
        App.setView('collect');
        if (isNew || changed || !target.items.length) Collect.load(target);
      };
    }
  });
}

// ---------- Duplicate warning in editors ----------

/** Shows a hint when the title is already in the library. Blocking: the first save only shows the warning. */
function mountDuplicateWarning(root, excludeId, blocking) {
  const box = root.querySelector('[data-dup]');
  const val = (n) => (root.querySelector(`[name="${n}"]`) || {}).value || '';
  const submit = root.querySelector('[data-submit]');
  const label = submit ? submit.textContent : '';
  let shown = '', confirmed = false;
  const check = () => {
    const list = Collect.duplicates(val('title'), val('platform').trim(), excludeId);
    const sig = list.map((g) => g.id).join(',');
    if (sig !== shown) { confirmed = false; if (submit && blocking) submit.textContent = label; }
    shown = sig;
    box.hidden = !list.length;
    if (list.length) {
      box.innerHTML = `${icon('alert')}<div><b>${list.length === 1 ? 'Schon in deiner Sammlung' : `${list.length}× schon in deiner Sammlung`}</b>
        ${list.slice(0, 3).map((g) => `<small>${h(Collect.duplicateText([g]))}</small>`).join('')}</div>`;
    }
    return list;
  };
  const t = debounce(check, 200);
  root.addEventListener('input', (e) => { if (e.target.name === 'title' || e.target.name === 'platform') t(); });
  root.addEventListener('click', () => setTimeout(check, 50));
  check();
  return {
    check,
    /** true = saving may continue */
    confirm() {
      const list = check();
      if (!list.length || confirmed) return true;
      confirmed = true;
      box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash');
      if (submit) submit.textContent = 'Trotzdem sichern';
      box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return false;
    }
  };
}

// ---------- Hooks ----------

Views.collect = (state) => Collect.render(state);
Online.gameList = (opts) => Online.call('igdbGameList', opts);

(function hookCollect() {
  document.addEventListener('click', (e) => Collect.onClick(e));

  Dashboard.register('goals', 'Sammelziele', 'target', () => {
    const idx = Collect.index();
    const list = Store.goals.filter((g) => g.items.length);
    return Dashboard.panel('goals', list.length ? `<div class="ov-list">${list.slice(0, 6).map((g) => {
      const s = Collect.stats(g, idx);
      return `<div class="dash-goal" data-goal="open" data-id="${g.id}"><div class="dg-t"><b>${h(g.name)}</b><span class="muted">${s.have}/${s.total} · ${s.pct} %</span></div>${Collect.progressBar(s.pct, 'small')}</div>`;
    }).join('')}</div>` : `<div class="muted">Noch kein Sammelziel. <button class="btn small" data-nav="collect" style="margin-left:6px">${icon('target')}Ziel anlegen</button></div>`);
  });

  // New dashboard cards in 0.8.0: add them once to layouts saved with an older version
  const origLayout = Dashboard.layout.bind(Dashboard);
  Dashboard.layout = function () {
    const st = Store.settings;
    if (!st.dash080) {
      if (Array.isArray(st.dashboard)) {
        for (const id of ['goals', 'batteries']) if (!st.dashboard.some((w) => w.id === id)) st.dashboard.push({ id, size: 'm' });
      }
      st.dash080 = true;
      Store.save();
    }
    return origLayout();
  };
  for (const id of ['goals', 'batteries']) DASH_DEFAULT.push({ id, size: 'm' });
})();
