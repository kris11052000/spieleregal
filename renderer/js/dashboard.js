/* Übersicht als frei anpassbares Dashboard: Karten verschieben, Größe ändern, entfernen, hinzufügen */

const DASH_SIZES = { s: ['S', 'Klein (⅓)'], m: ['M', 'Mittel (½)'], l: ['L', 'Groß (⅔)'], xl: ['XL', 'Volle Breite'] };
// Snap grid: 12 columns, rows of 8 px + 16 px gap (24 px steps); minimum card size 3 columns × 6 rows
const DASH_GRID = { cols: 12, row: 8, gap: 16, minW: 3, minH: 6, maxH: 160 };
const SIZE_COLS = { s: 4, m: 6, l: 8, xl: 12 };

const DASH_DEFAULT = [
  { id: 'stats', size: 'xl' },
  { id: 'value', size: 'xl' },
  { id: 'playing', size: 'm' },
  { id: 'maintenance', size: 'm' },
  { id: 'upcoming', size: 'm' },
  { id: 'loans', size: 'm' },
  { id: 'platforms', size: 'm' }
];

const Dashboard = {
  widgets: {},

  register(id, title, iconName, render, defaultSize = 'm') {
    this.widgets[id] = { id, title, icon: iconName, render, defaultSize };
  },

  layout() {
    const saved = Store.settings.dashboard;
    const list = Array.isArray(saved) ? saved : DASH_DEFAULT;
    return list.filter((w) => this.widgets[w.id]).map((w) => ({
      id: w.id,
      w: Math.min(DASH_GRID.cols, Math.max(DASH_GRID.minW, Number(w.w) || SIZE_COLS[w.size] || 6)),
      h: w.h ? Math.min(DASH_GRID.maxH, Math.max(DASH_GRID.minH, Number(w.h))) : null
    }));
  },

  setLayout(list) {
    Store.settings.dashboard = list.map(({ id, w, h }) => (h ? { id, w, h } : { id, w }));
    Store.save();
  },

  /** Cards without a fixed height get one that fits their content */
  measure() {
    const g = DASH_GRID;
    for (const card of $$('.dash-card.auto-h')) {
      const body = card.querySelector('.dash-body');
      const inner = body && (body.firstElementChild || body);
      const tools = card.querySelector('.dash-tools');
      const natural = (inner ? inner.scrollHeight : card.scrollHeight) + (tools ? tools.offsetHeight + 8 : 0);
      const rows = Math.max(g.minH, Math.ceil((natural + g.gap) / (g.row + g.gap)));
      card.style.gridRow = `span ${card.classList.contains('dash-add') ? Math.ceil((card.scrollHeight + g.gap) / (g.row + g.gap)) : rows}`;
    }
  },

  get editing() { return !!App.state.dashEdit; },

  render() {
    const ctx = this.context();
    const edit = this.editing;
    const layout = this.layout();
    const cards = layout.map((w) => {
      const def = this.widgets[w.id];
      let inner;
      try { inner = def.render(ctx, w); } catch (err) { inner = `<div class="muted">Karte konnte nicht geladen werden.</div>`; }
      return `<section class="dash-card ${w.h ? '' : 'auto-h'} ${w.w <= 4 ? 'narrow' : ''} ${edit ? 'editing' : ''}" data-widget="${w.id}" data-w="${w.w}" ${w.h ? `data-h="${w.h}"` : ''}
          style="grid-column: span ${w.w};${w.h ? ` grid-row: span ${w.h};` : ''}" ${edit ? 'draggable="true"' : ''}>
        ${edit ? `<div class="dash-tools">
          <span class="dash-grip" title="Ziehen zum Verschieben">${icon('grip')}</span>
          <b>${h(def.title)}</b>
          ${w.h ? `<button class="btn ghost small" data-dash="autoh" title="Höhe wieder an den Inhalt anpassen">Höhe auto</button>` : ''}
          <button class="icon-btn" data-dash="remove" title="Karte entfernen">${icon('close')}</button>
        </div>` : ''}
        <div class="dash-body">${inner}</div>
        ${edit ? '<span class="dash-resize" title="Ziehen, um die Größe zu ändern (rastet ein)"></span><span class="dash-size-hint"></span>' : ''}
      </section>`;
    }).join('');
    const hidden = Object.values(this.widgets).filter((w) => !layout.some((x) => x.id === w.id));
    const adder = edit ? `<section class="dash-card dash-add auto-h" style="grid-column: span 12">
      <div class="dash-add-head"><b>Karten hinzufügen</b><button class="btn ghost small" data-dash="reset">${icon('refresh')}Standard wiederherstellen</button></div>
      ${hidden.length ? `<div class="dash-add-list">${hidden.map((w) => `<button class="btn small" data-dash="add" data-id="${w.id}">${icon('plus')}${h(w.title)}</button>`).join('')}</div>`
        : '<div class="muted small">Alle Karten sind schon auf der Übersicht.</div>'}
    </section>` : '';
    return `<div class="pad"><div class="dash ${edit ? 'is-editing' : ''}">${cards}${adder}</div>
      ${!layout.length && !edit ? emptyState('overview', 'Übersicht ist leer', 'Über „Anpassen“ oben rechts kannst du Karten hinzufügen.') : ''}</div>`;
  },

  context() {
    const games = Store.games, consoles = Store.consoles, wishes = Store.wishlist;
    const todayIso = isoDate(today());
    return {
      games, consoles, wishes, todayIso,
      cv: collectionValue(),
      active: games.filter((g) => g.status === 'active').sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))),
      upcoming: wishes.filter((w) => w.releaseDate && w.releaseDate >= todayIso).sort((a, b) => a.releaseDate.localeCompare(b.releaseDate)),
      maint: consoles.filter((c) => Consoles.nextDue(c)).sort((a, b) => Consoles.nextDue(a).localeCompare(Consoles.nextDue(b)))
    };
  },

  panel(id, body) {
    const w = this.widgets[id];
    return `<div class="panel"><h3>${icon(w.icon)}${h(w.title)}</h3>${body}</div>`;
  },

  bars(entries, max = 8) {
    const list = entries.sort((a, b) => b[1] - a[1] || compareText(a[0], b[0])).slice(0, max);
    const top = list.length ? list[0][1] : 1;
    return list.length
      ? `<div class="bars">${list.map(([p, n]) => `<div class="b"><span>${h(p)}</span><div class="track"><i style="width:${Math.max(4, (n / top) * 100)}%"></i></div><span>${n}</span></div>`).join('')}</div>`
      : '';
  },

  // ---------- Bearbeiten ----------

  onClick(e) {
    const b = e.target.closest('[data-dash]');
    if (!b) return;
    const act = b.dataset.dash;
    if (act === 'edit') { App.state.dashEdit = !App.state.dashEdit; App.render(); return; }
    if (act === 'reroll') { App.state.dashPrev = App.state.dashPick; App.state.dashPick = null; App.renderContent(); return; }
    const card = b.closest('[data-widget]');
    let list = this.layout().map((w) => ({ ...w }));
    if (act === 'autoh' && card) {
      const w = list.find((x) => x.id === card.dataset.widget);
      if (w) w.h = null;
    } else if (act === 'remove' && card) {
      list = list.filter((x) => x.id !== card.dataset.widget);
    } else if (act === 'add') {
      list.push({ id: b.dataset.id, w: SIZE_COLS[this.widgets[b.dataset.id].defaultSize] || 6, h: null });
    } else if (act === 'reset') {
      list = DASH_DEFAULT.map((w) => ({ id: w.id, w: SIZE_COLS[w.size] || 6, h: null }));
    } else return;
    this.setLayout(list);
    App.renderContent();
  },

  bindResize(root) {
    const g = DASH_GRID;
    root.addEventListener('pointerdown', (e) => {
      const handle = e.target.closest && e.target.closest('.dash-resize');
      if (!handle) return;
      e.preventDefault();
      const card = handle.closest('.dash-card');
      const grid = card.parentElement;
      const start = { x: e.clientX, y: e.clientY, w: card.offsetWidth, h: card.offsetHeight };
      const colW = (grid.clientWidth - g.gap * (g.cols - 1)) / g.cols;
      const hint = card.querySelector('.dash-size-hint');
      let size = { w: Number(card.dataset.w), h: Number(card.dataset.h) || Math.round((start.h + g.gap) / (g.row + g.gap)) };
      card.classList.add('resizing');
      handle.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const w = Math.min(g.cols, Math.max(g.minW, Math.round((start.w + ev.clientX - start.x + g.gap) / (colW + g.gap))));
        const h = Math.min(g.maxH, Math.max(g.minH, Math.round((start.h + ev.clientY - start.y + g.gap) / (g.row + g.gap))));
        if (w === size.w && h === size.h && card.style.gridRow) return;
        size = { w, h };
        card.style.gridColumn = `span ${w}`;
        card.style.gridRow = `span ${h}`;
        card.classList.remove('auto-h');
        if (hint) hint.textContent = `${Math.round((w / g.cols) * 100)} % breit`;
      };
      const up = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        card.classList.remove('resizing');
        const list = this.layout();
        const item = list.find((x) => x.id === card.dataset.widget);
        if (item) { item.w = size.w; item.h = size.h; this.setLayout(list); }
        App.renderContent();
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
    });
  },

  bindDrag(root) {
    let dragId = null;
    const clear = () => $$('.dash-card', root).forEach((c) => c.classList.remove('drop-before', 'drop-after', 'dragging'));
    root.addEventListener('dragstart', (e) => {
      const card = e.target.closest && e.target.closest('.dash-card[draggable="true"]');
      if (!card) return;
      dragId = card.dataset.widget;
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', dragId); } catch (_) { /* egal */ }
    });
    root.addEventListener('dragover', (e) => {
      if (!dragId) return;
      const card = e.target.closest && e.target.closest('.dash-card[data-widget]');
      if (!card || card.dataset.widget === dragId) return;
      e.preventDefault();
      const r = card.getBoundingClientRect();
      const before = e.clientY < r.top + r.height / 2 && (e.clientX < r.left + r.width * 0.75) || e.clientX < r.left + r.width / 3;
      clear();
      card.classList.add(before ? 'drop-before' : 'drop-after');
      $(`.dash-card[data-widget="${dragId}"]`, root)?.classList.add('dragging');
    });
    root.addEventListener('drop', (e) => {
      if (!dragId) return;
      const card = e.target.closest && e.target.closest('.dash-card[data-widget]');
      e.preventDefault();
      if (card && card.dataset.widget !== dragId) {
        const before = card.classList.contains('drop-before');
        const list = this.layout().map((w) => ({ ...w }));
        const from = list.findIndex((x) => x.id === dragId);
        const [moved] = list.splice(from, 1);
        let to = list.findIndex((x) => x.id === card.dataset.widget);
        if (!before) to++;
        list.splice(to, 0, moved);
        this.setLayout(list);
      }
      dragId = null;
      clear();
      App.renderContent();
    });
    root.addEventListener('dragend', () => { dragId = null; clear(); });
  }
};

// ---------- Karten ----------

Dashboard.register('stats', 'Kennzahlen', 'chart', (c) => {
  const done = c.games.filter((g) => g.status === 'completed').length;
  const due = c.consoles.filter((x) => Consoles.isDue(x)).length;
  const platforms = new Set(c.games.map((g) => g.platform).filter(Boolean)).size;
  const tile = (nav, ic, v, l, sub) => `<button class="tile" ${nav ? `data-nav="${nav}"` : ''}>${icon(ic)}<div class="v">${v}</div><div class="l">${l}</div><div class="c">${sub}</div></button>`;
  return `<div class="tiles">
    ${tile('library', 'library', c.games.length, 'Spiele', `${platforms} Plattform${platforms === 1 ? '' : 'en'}`)}
    ${tile('library', 'play', c.active.length, 'Am Spielen', `${c.games.length ? Math.round((done / c.games.length) * 100) : 0} % erledigt`)}
    ${tile('consoles', 'gamepad', c.consoles.length, 'Konsolen', due ? `<span class="warn">${due} Wartung fällig</span>` : 'alle gewartet')}
    ${tile('wishlist', 'star', c.wishes.length, 'Wunschliste', c.upcoming.length ? `${c.upcoming.length} mit Termin` : 'keine Termine')}
    ${tile('', 'euro', fmt.euroRound(c.cv.current), 'Sammlungswert', `Kaufwert ${fmt.euroRound(c.cv.purchase)}`)}
  </div>`;
}, 'xl');

Dashboard.register('value', 'Sammlungswert', 'euro', (c) => Dashboard.panel('value', `
  <div class="value-row">
    ${[['Spiele (physisch)', c.games.filter((g) => g.format !== 'digital')], ['Konsolen', c.consoles], ['Zubehör & Sammlerstücke', Store.accessories]]
      .map(([l, list]) => `<div><small>${l}</small><b>${fmt.euroRound(list.reduce((s, x) => s + itemValue(x), 0))}</b><span class="muted" style="font-size:11px">${list.length} Eintr${list.length === 1 ? 'ag' : 'äge'}</span></div>`).join('')}
    <div><small>Gesamt</small><b style="font-size:20px">${fmt.euroRound(c.cv.current)}</b><span class="${c.cv.current >= c.cv.purchase ? 'ok' : 'bad'}" style="font-size:11px">${c.cv.current >= c.cv.purchase ? '+' : ''}${fmt.euroRound(c.cv.current - c.cv.purchase)} ggü. Kaufpreis</span></div>
  </div>
  <div class="inline" style="margin-top:12px;align-items:center;gap:12px;flex-wrap:wrap">
    <button class="btn small" data-action="value-all">${icon('search')}Alle Werte über eBay schätzen</button>
    <span class="muted" style="font-size:12px">${c.cv.estimated} von ${c.cv.total} Einträgen haben einen aktuellen Wert, sonst zählt der Kaufpreis.</span>
  </div>`).replace('<div class="panel">', '<div class="panel value-panel">'), 'xl');

Dashboard.register('playing', 'Gerade am Spielen', 'play', (c) => Dashboard.panel('playing',
  c.active.length ? `<div class="ov-list">${c.active.slice(0, 6).map((g) => `
    <div class="ov-item" data-item="game" data-id="${g.id}" data-goto="library">
      <div class="cover thumb">${coverInner(g.cover, g.title, '')}</div>
      <div style="min-width:0"><div class="t">${h(g.title)}</div>${progressBar(g)}</div>
      <span></span></div>`).join('')}</div>` : '<div class="muted">Kein Spiel als „Am Spielen“ markiert.</div>'));

Dashboard.register('maintenance', 'Wartung', 'wrench', (c) => Dashboard.panel('maintenance',
  c.maint.length ? `<div class="ov-list">${c.maint.slice(0, 6).map((x) => {
    const d = Consoles.isDue(x);
    return `<div class="state ${d ? 'warn' : 'ok'}" data-item="console" data-id="${x.id}" data-goto="consoles">${icon(d ? 'alert' : 'seal')}<div><b style="color:var(--text)">${h(x.name)}</b><small>${h(Consoles.statusText(x))}</small></div></div>`;
  }).join('')}</div>` : `<div class="muted">${c.consoles.length ? 'Keine Wartungserinnerungen gesetzt.' : 'Noch keine Konsolen erfasst.'}</div>`));

Dashboard.register('upcoming', 'Demnächst auf der Wunschliste', 'calendar', (c) => Dashboard.panel('upcoming',
  c.upcoming.length ? `<div class="ov-list">${c.upcoming.slice(0, 6).map((w) => `
    <div style="display:flex;justify-content:space-between;gap:10px" data-item="wish" data-id="${w.id}" data-goto="wishlist"><span class="t" style="font-weight:560">${h(w.title)}</span><span class="muted">${fmt.relative(w.releaseDate)}</span></div>`).join('')}</div>`
    : '<div class="muted">Trage bei Wünschen ein Erscheinungsdatum ein, um sie hier zu sehen.</div>'));

Dashboard.register('loans', 'Verliehen & Garantie', 'flag', () => Inventory.overviewPanel());

Dashboard.register('platforms', 'Nach Plattform', 'chart', (c) => {
  const counts = {};
  for (const g of c.games) { const k = g.platform || 'Ohne Plattform'; counts[k] = (counts[k] || 0) + 1; }
  return Dashboard.panel('platforms', Dashboard.bars(Object.entries(counts)) || '<div class="muted">Noch keine Spiele.</div>');
});

Dashboard.register('recent', 'Zuletzt hinzugefügt', 'plus', () => {
  const goto = { game: 'library', console: 'consoles', accessory: 'accessories' };
  const list = Inventory.allItems().sort((a, b) => String(b[0].createdAt || '').localeCompare(String(a[0].createdAt || ''))).slice(0, 6);
  return Dashboard.panel('recent', list.length ? `<div class="ov-list">${list.map(([x, k]) => `
    <div class="ov-item" data-item="${k}" data-id="${x.id}" data-goto="${goto[k]}">
      <div class="cover thumb ${k === 'game' ? '' : 'landscape'}">${coverInner(x.cover, Inventory.label(x), '')}</div>
      <div style="min-width:0"><div class="t">${h(Inventory.label(x))}</div><div class="muted small">${h(x.platform || '')}${x.createdAt ? ' · ' + fmt.relative(String(x.createdAt).slice(0, 10)) : ''}</div></div>
      <span></span></div>`).join('')}</div>` : '<div class="muted">Noch nichts erfasst.</div>');
});

Dashboard.register('incomplete', 'Unvollständig', 'box', () => {
  const goto = { game: 'library', console: 'consoles', accessory: 'accessories' };
  const list = Inventory.allItems().filter(([x, k]) => !(k === 'game' && x.format === 'digital') && Inventory.isIncomplete(x, k));
  return Dashboard.panel('incomplete', list.length ? `<div class="ov-list">${list.slice(0, 7).map(([x, k]) => {
    const p = Inventory.parts(x, k);
    const missing = PARTS[k].filter(([key]) => key !== 'extras' && key !== 'insert' && !p[key]).map(([, l]) => l.replace(/ \(.*\)/, ''));
    return `<div class="state warn" data-item="${k}" data-id="${x.id}" data-goto="${goto[k]}">${icon('box')}<div><b style="color:var(--text)">${h(Inventory.label(x))}</b><small>Fehlt: ${h(missing.join(', '))}</small></div></div>`;
  }).join('')}${list.length > 7 ? `<div class="muted small">+ ${list.length - 7} weitere – Filter „Unvollständig“ in der Bibliothek</div>` : ''}</div>`
    : '<div class="muted">Alles komplett – oder noch keine Vollständigkeit erfasst.</div>');
});

Dashboard.register('locations', 'Nach Lagerort', 'box', () => {
  const counts = {};
  for (const [x, k] of Inventory.allItems()) {
    if (k === 'game' && x.format === 'digital') continue;
    const l = x.location || 'Ohne Lagerort';
    counts[l] = (counts[l] || 0) + 1;
  }
  return Dashboard.panel('locations', Dashboard.bars(Object.entries(counts)) || '<div class="muted">Noch nichts erfasst.</div>');
});

Dashboard.register('status', 'Spielstand', 'play', (c) => {
  const counts = {};
  for (const g of c.games) { const l = (STATUS[g.status] || STATUS.backlog).label; counts[l] = (counts[l] || 0) + 1; }
  return Dashboard.panel('status', Dashboard.bars(Object.entries(counts)) || '<div class="muted">Noch keine Spiele.</div>');
});

Dashboard.register('pick', 'Was spiele ich als Nächstes?', 'dice', (c) => {
  const pool = c.games.filter((g) => g.status === 'backlog' || g.status === 'paused');
  if (!pool.length) return Dashboard.panel('pick', '<div class="muted">Kein ungespieltes oder pausiertes Spiel im Backlog.</div>');
  let g = pool.find((x) => x.id === App.state.dashPick);
  if (!g) {
    const choices = pool.length > 1 ? pool.filter((x) => x.id !== App.state.dashPrev) : pool;
    g = choices[Math.floor(Math.random() * choices.length)];
    App.state.dashPick = g.id;
  }
  return Dashboard.panel('pick', `<div class="ov-item" data-item="game" data-id="${g.id}" data-goto="library">
      <div class="cover thumb">${coverInner(g.cover, g.title, '')}</div>
      <div style="min-width:0"><div class="t">${h(g.title)}</div><div class="muted small">${h(g.platform || '')}${g.genre ? ' · ' + h(g.genre) : ''} · ${(STATUS[g.status] || STATUS.backlog).label}</div></div>
      <span></span></div>
    <button class="btn small" data-dash="reroll" style="margin-top:10px">${icon('refresh')}Anderes Spiel</button>
    <span class="muted small" style="margin-left:8px">aus ${pool.length} Spielen im Backlog</span>`);
});

// ---------- Einhängen ----------

Views.overview = () => { requestAnimationFrame(() => Dashboard.measure()); return Dashboard.render(); };

(function hookDashboard() {
  document.addEventListener('click', (e) => Dashboard.onClick(e));
  const content = document.getElementById('content');
  if (content) { Dashboard.bindDrag(content); Dashboard.bindResize(content); }
  window.addEventListener('resize', debounce(() => { if (App.state.view === 'overview') Dashboard.measure(); }, 120));
})();
