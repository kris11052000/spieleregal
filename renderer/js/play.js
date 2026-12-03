/* Playing: ratings, play timer and diary, play queue ("up next"), completion dates and the shelf view */

const SPINE_CODES = {
  'game boy': 'GB', 'game boy color': 'GBC', 'game boy advance': 'GBA', 'gamecube': 'GC', 'nintendo 64': 'N64', 'nes': 'NES', 'snes': 'SNES',
  'nintendo ds': 'DS', 'nintendo 3ds': '3DS', 'wii': 'Wii', 'wii u': 'Wii U', 'nintendo switch': 'Switch', 'nintendo switch 2': 'Switch 2',
  'playstation': 'PS1', 'playstation 2': 'PS2', 'playstation 3': 'PS3', 'playstation 4': 'PS4', 'playstation 5': 'PS5', 'psp': 'PSP', 'ps vita': 'Vita',
  'xbox': 'Xbox', 'xbox 360': '360', 'xbox one': 'One', 'xbox series x|s': 'Series', 'mega drive': 'MD', 'master system': 'SMS', 'game gear': 'GG', 'dreamcast': 'DC', 'pc': 'PC'
};
const spineCode = (p) => SPINE_CODES[String(p || '').toLowerCase()] || shortPlatform(p || '').slice(0, 6);

const BRAND_COLORS = { Sony: '#2a5bd7', Nintendo: '#e4000f', Microsoft: '#107c10', Sega: '#1c4fa0', PC: '#55606e', Sonstige: '#7a7a85' };

const Play = {
  tick: null,

  // ---------- Rating (1–5 stars) ----------

  stars(g, interactive = true) {
    const r = Number(g.rating) || 0;
    return `<span class="stars ${interactive ? 'rate' : ''}" title="${r ? `${r} von 5 Sternen` : 'Noch nicht bewertet'}">${[1, 2, 3, 4, 5].map((n) =>
      interactive ? `<button class="star ${n <= r ? 'on' : ''}" data-action="rate" data-rate="${n}" title="${n} Stern${n === 1 ? '' : 'e'}">★</button>`
        : `<span class="star ${n <= r ? 'on' : ''}">★</span>`).join('')}</span>`;
  },

  // ---------- Timer & diary ----------

  running() { return Store.games.find((g) => g.timer) || null; },

  elapsedMin(g) { return g.timer ? Math.max(0, Math.round((Date.now() - new Date(g.timer).getTime()) / 60000)) : 0; },

  duration(min) {
    const m = Math.round(min || 0);
    return m < 60 ? `${m} Min.` : `${Math.floor(m / 60)} Std. ${String(m % 60).padStart(2, '0')} Min.`;
  },

  clock(min) { const m = Math.round(min || 0); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; },

  start(g) {
    const other = this.running();
    if (other && other.id !== g.id) this.finish(other, '');
    g.timer = new Date().toISOString();
    if (g.status === 'backlog' || g.status === 'paused') g.status = 'active';
    this.ensureTick();
  },

  /** Ends the running session and logs it in the diary */
  finish(g, note) {
    const minutes = this.elapsedMin(g);
    const date = isoDate(new Date(g.timer));
    g.timer = null;
    this.addSession(g, { date, minutes, note });
    return minutes;
  },

  addSession(g, { date, minutes, note }) {
    g.sessions = [...(g.sessions || []), { id: uid(), date, minutes: Math.max(0, Math.round(minutes || 0)), note: (note || '').trim() }];
    if (minutes > 0) g.playtime = Math.round(((Number(g.playtime) || 0) + minutes / 60) * 10) / 10;
    if (!g.lastPlayed || date > String(g.lastPlayed).slice(0, 10)) g.lastPlayed = date;
  },

  ensureTick() {
    if (this.tick) return;
    this.tick = setInterval(() => {
      const g = this.running();
      if (!g) { clearInterval(this.tick); this.tick = null; return; }
      for (const el of $$('[data-timer-clock]')) el.textContent = this.clock(this.elapsedMin(g));
    }, 15000);
  },

  playPanel(g) {
    const sessions = [...(g.sessions || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const total = sessions.reduce((s, x) => s + (x.minutes || 0), 0);
    const open = App.state.diaryAll === g.id;
    const shown = open ? sessions : sessions.slice(0, 5);
    return {
      extra: sessions.length ? `<span class="muted">${sessions.length}</span>` : '',
      body: `${g.timer
          ? `<div class="timer on">${icon('play')}<div><b data-timer-clock>${this.clock(this.elapsedMin(g))}</b><small>läuft seit ${new Date(g.timer).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr</small></div>
              <button class="btn small primary" data-action="timer-stop">${icon('pause')}Beenden</button></div>`
          : `<div class="inline" style="gap:8px;flex-wrap:wrap"><button class="btn small" data-action="timer-start">${icon('play')}Spielsitzung starten</button>
              <button class="btn small ghost" data-action="session-add">${icon('plus')}Eintrag</button></div>`}
        ${sessions.length ? `<div class="sub-label" style="margin-top:12px">Tagebuch · ${this.duration(total)} erfasst</div>
          <div class="diary">${shown.map((s) => `<div class="entry">
            <div class="d">${fmt.date(s.date)}<span class="muted">${s.minutes ? ' · ' + this.duration(s.minutes) : ''}</span>
              <button class="icon-btn" data-action="session-del" data-session="${s.id}" title="Eintrag löschen">${icon('close')}</button></div>
            ${s.note ? `<div class="n">${h(s.note)}</div>` : ''}</div>`).join('')}</div>
          ${sessions.length > 5 ? `<button class="btn small ghost" data-action="diary-all">${open ? 'Weniger anzeigen' : `Alle ${sessions.length} Einträge`}</button>` : ''}`
        : '<p class="muted small" style="margin:10px 0 0">Starte eine Sitzung, wenn du spielst – Spielzeit und „Zuletzt gespielt“ werden automatisch eingetragen, Notizen landen im Tagebuch.</p>'}`
    };
  },

  openSession(g, { stop = false } = {}) {
    const minutes = stop ? this.elapsedMin(g) : 60;
    openModal({
      title: stop ? 'Spielsitzung beenden' : 'Tagebucheintrag', subtitle: g.title, cls: 'narrow',
      body: `<div class="fields">
        ${field('Datum', input('date', stop ? isoDate(new Date(g.timer)) : isoDate(today()), { type: 'date' }))}
        ${field('Dauer (Minuten)', input('minutes', minutes, { attrs: 'inputmode="numeric"' }))}
        <label class="field full"><span>Notiz (optional)</span><textarea name="note" rows="4" placeholder="z. B. Boss in Kapitel 3 besiegt, nächstes Mal: Nebenquests"></textarea></label>
      </div>`,
      footer: `<button class="btn" data-modal-cancel>${stop ? 'Weiterspielen' : 'Abbrechen'}</button><button class="btn primary" data-submit>${stop ? 'Beenden & eintragen' : 'Eintragen'}</button>`,
      onMount: (el) => {
        el.querySelector('[data-modal-cancel]').onclick = () => closeModal('cancel');
        el.querySelector('[data-submit]').onclick = () => {
          const f = readForm(el);
          const min = Math.max(0, parseInt(f.minutes, 10) || 0);
          if (stop) g.timer = null;
          this.addSession(g, { date: f.date || isoDate(today()), minutes: min, note: f.note });
          closeModal('ok');
          Extras.save(g, 'game');
          toast(min ? `${this.duration(min)} eingetragen` : 'Eintrag gespeichert');
        };
      }
    });
  },

  // ---------- Play queue ----------

  queue() {
    const ids = Store.settings.queue || [];
    return ids.map((id) => Store.find('games', id)).filter(Boolean);
  },

  inQueue(g) { return (Store.settings.queue || []).includes(g.id); },

  toggleQueue(g) {
    const q = Store.settings.queue || [];
    Store.settings.queue = q.includes(g.id) ? q.filter((x) => x !== g.id) : [...q, g.id];
    Store.save();
  },

  moveQueue(id, dir) {
    const q = [...(Store.settings.queue || [])];
    const i = q.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= q.length) return;
    [q[i], q[j]] = [q[j], q[i]];
    Store.settings.queue = q;
    Store.save();
  },

  // ---------- Completion date ----------

  /** Remembers when a game was finished (used by the year in review) */
  stampCompletion() {
    const now = isoDate(today());
    for (const g of Store.games) {
      if (g.status === 'completed' && !g.completedAt) g.completedAt = now;
      else if (g.status !== 'completed' && g.completedAt) g.completedAt = '';
    }
  },

  migrateCompletion() {
    if (Store.settings.completed090) return;
    for (const g of Store.games) {
      if (g.status === 'completed' && !g.completedAt) g.completedAt = String(g.lastPlayed || g.updatedAt || g.createdAt || '').slice(0, 10);
    }
    Store.settings.completed090 = true;
  },

  // ---------- Shelf view ----------

  spine(g, state) {
    const maker = manufacturerFor(g.platform) || 'Sonstige';
    const hue = hueFor(g.title);
    const thin = /game boy|nes|snes|nintendo 64|mega drive|master system|game gear|ds|3ds/i.test(g.platform || '') && !/playstation/i.test(g.platform || '');
    const digital = g.format === 'digital';
    return `<div class="spine ${thin ? 'thin' : ''} ${digital ? 'digital' : ''} ${state.selected.game === g.id ? 'sel' : ''}" data-item="game" data-id="${g.id}"
        style="--band:${BRAND_COLORS[maker] || BRAND_COLORS.Sonstige};--bg:hsl(${hue} 28% 30%);--bg2:hsl(${hue} 34% 18%)" title="${h(g.title)}${g.platform ? ' · ' + h(g.platform) : ''}">
      <span class="band">${h(spineCode(g.platform))}</span>
      <span class="spine-t">${h(g.title)}</span>
      ${g.rating ? `<span class="spine-r">${'★'.repeat(g.rating)}</span>` : ''}
      <span class="pop">${coverInner(g.cover, g.title, g.platform)}</span>
    </div>`;
  },

  shelf(state) {
    const list = Views.filteredGames(state);
    if (!list.length) return emptyState('search', 'Keine Treffer', 'Passe Suche oder Filter an.');
    const groups = groupGames(list, state.group === 'off' ? 'platform' : state.group);
    return `<div class="pad shelf-view">${groups.map((gr) => `
      <div class="shelf">
        <div class="shelf-head"><h2>${h(gr.title || 'Ohne Angabe')}</h2><span class="n">${gr.items.length}</span></div>
        <div class="shelf-row">${gr.items.map((g) => this.spine(g, state)).join('')}</div>
        <div class="shelf-board"></div>
      </div>`).join('')}</div>`;
  },

  action(name, el, item, kind) {
    if (kind !== 'game' || !item) return false;
    switch (name) {
      case 'rate': {
        const n = Number(el.dataset.rate);
        item.rating = item.rating === n ? null : n;
        Extras.save(item, kind);
        return true;
      }
      case 'timer-start':
        this.start(item);
        Extras.save(item, kind);
        toast(`Spielsitzung für „${item.title}“ gestartet`);
        return true;
      case 'timer-stop': this.openSession(item, { stop: true }); return true;
      case 'session-add': this.openSession(item); return true;
      case 'session-del': {
        const s = (item.sessions || []).find((x) => x.id === el.dataset.session);
        if (!s) return true;
        confirmDialog({ title: 'Eintrag löschen?', text: `Tagebucheintrag vom ${fmt.date(s.date)}${s.minutes ? ` (${this.duration(s.minutes)})` : ''} wird entfernt. Die Spielzeit bleibt unverändert.`, ok: 'Löschen' }).then((ok) => {
          if (!ok) return;
          item.sessions = item.sessions.filter((x) => x.id !== s.id);
          Extras.save(item, kind, false);
        });
        return true;
      }
      case 'diary-all': App.state.diaryAll = App.state.diaryAll === item.id ? null : item.id; App.renderInspector(); return true;
      case 'queue-toggle': {
        this.toggleQueue(item);
        App.render();
        toast(this.inQueue(item) ? `„${item.title}“ steht auf deiner Spielliste` : 'Von der Spielliste genommen');
        return true;
      }
    }
    return false;
  }
};

// ---------- Hooks ----------

(function hookPlay() {
  SORTS.rating = 'Bewertung';
  SORTS.lastPlayed = 'Zuletzt gespielt';
  const origSort = sortGames;
  sortGames = function (list, key) {
    if (key === 'rating') return [...list].sort((a, b) => ((b.rating || 0) - (a.rating || 0)) || compareText(a.title, b.title));
    if (key === 'lastPlayed') return [...list].sort((a, b) => String(b.lastPlayed || '').localeCompare(String(a.lastPlayed || '')) || compareText(a.title, b.title));
    return origSort(list, key);
  };

  // Status panel: rating, play queue button
  const origStatus = GameBlocks.status;
  GameBlocks.status = (g) => {
    const r = origStatus(g);
    r.body = `<div class="rate-row"><span class="muted small">Bewertung</span>${Play.stars(g)}</div>` + r.body
      + `<button class="btn small ${Play.inQueue(g) ? '' : 'ghost'}" style="margin-top:10px" data-action="queue-toggle">${icon(Play.inQueue(g) ? 'check' : 'plus')}${Play.inQueue(g) ? 'Auf der Spielliste' : 'Auf die Spielliste'}</button>`;
    return r;
  };
  const i = PANEL_DEFS.game.findIndex((d) => d[0] === 'status') + 1;
  PANEL_DEFS.game.splice(i, 0, ['play', 'Spielzeit & Tagebuch', 'calendar']);
  GameBlocks.play = (g) => Play.playPanel(g);

  // Card badge for ratings
  const origBadges = gameBadges;
  gameBadges = function (g) {
    return origBadges(g) + (g.rating ? `<span class="badge rating" title="${g.rating} von 5 Sternen">★ ${g.rating}</span>` : '');
  };

  // Shelf layout
  const origLibrary = Views.library.bind(Views);
  Views.library = (state) => (state.layout === 'shelf' && Store.games.length ? Play.shelf(state) : origLibrary(state));
  const origToolbar = Views.toolbar.bind(Views);
  Views.toolbar = (state, info) => origToolbar(state, info).replace(
    `data-layout="list" title="Liste">${icon('list')}</button>`,
    `data-layout="list" title="Liste">${icon('list')}</button><button class="${state.layout === 'shelf' ? 'on' : ''}" data-layout="shelf" title="Regal">${icon('library')}</button>`);

  // Running timer in the sidebar
  const origSidebar = Views.sidebar.bind(Views);
  Views.sidebar = (state) => {
    const g = Play.running();
    const chip = g ? `<button class="timer-chip" data-item="game" data-id="${g.id}" data-goto="library" title="Laufende Spielsitzung">${icon('play')}<span>${h(g.title)}</span><b data-timer-clock>${Play.clock(Play.elapsedMin(g))}</b></button>` : '';
    return origSidebar(state).replace('<div class="side-bottom">', `<div class="side-bottom">${chip}`);
  };

  // Completion date on every save
  const origSave = Store.save.bind(Store);
  Store.save = (delayed) => {
    if (Store.data) { Play.migrateCompletion(); Play.stampCompletion(); }
    return origSave(delayed);
  };

  const origAction = Extras.action.bind(Extras);
  Extras.action = (name, el, item, kind) => Play.action(name, el, item, kind) || origAction(name, el, item, kind);

  // Dashboard: play queue
  Dashboard.register('queue', 'Als Nächstes spielen', 'play', () => {
    const q = Play.queue();
    return Dashboard.panel('queue', q.length ? `<div class="ov-list queue">${q.map((g, n) => `
      <div class="q-item">
        <span class="q-n">${n + 1}</span>
        <div class="cover thumb" data-item="game" data-id="${g.id}" data-goto="library">${coverInner(g.cover, g.title, '')}</div>
        <div style="min-width:0" data-item="game" data-id="${g.id}" data-goto="library"><div class="t">${h(g.title)}</div><div class="muted small">${h(g.platform || '')}${g.status === 'active' ? ' · am Spielen' : ''}</div></div>
        <span class="q-acts">
          <button class="icon-btn" data-queue="up" data-id="${g.id}" title="Nach oben" ${n === 0 ? 'disabled' : ''}>${icon('chevron', 'rot180')}</button>
          <button class="icon-btn" data-queue="down" data-id="${g.id}" title="Nach unten" ${n === q.length - 1 ? 'disabled' : ''}>${icon('chevron')}</button>
          <button class="icon-btn" data-queue="remove" data-id="${g.id}" title="Von der Liste nehmen">${icon('close')}</button>
        </span></div>`).join('')}</div>`
      : '<div class="muted">Deine Spielliste ist leer. In der Detailansicht eines Spiels kannst du es mit „Auf die Spielliste“ einplanen.</div>');
  });
  DASH_DEFAULT.splice(3, 0, { id: 'queue', size: 'm' });
  const origLayout = Dashboard.layout.bind(Dashboard);
  Dashboard.layout = function () {
    const st = Store.settings;
    if (!st.dash090) {
      if (Array.isArray(st.dashboard) && !st.dashboard.some((w) => w.id === 'queue')) st.dashboard.splice(Math.min(3, st.dashboard.length), 0, { id: 'queue', size: 'm' });
      st.dash090 = true;
      Store.save();
    }
    return origLayout();
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-queue]');
    if (!b || b.disabled) return;
    const id = b.dataset.id;
    if (b.dataset.queue === 'remove') Store.settings.queue = (Store.settings.queue || []).filter((x) => x !== id);
    else Play.moveQueue(id, b.dataset.queue === 'up' ? -1 : 1);
    Store.save();
    App.renderContent();
  });

  // Library filter "on the play queue"
  const origFiltered = Views.filteredGames.bind(Views);
  Views.filteredGames = (state) => {
    if (state.statusFilter !== 'queue') return origFiltered(state);
    const ids = Store.settings.queue || [];
    return origFiltered({ ...state, statusFilter: '' }).filter((g) => ids.includes(g.id)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  };
  const origTb = Views.toolbar;
  Views.toolbar = (state, info) => origTb(state, info).replace(
    '<option value="loaned"',
    `<option value="queue" ${state.statusFilter === 'queue' ? 'selected' : ''}>Auf der Spielliste</option>\n            <option value="loaned"`);

  setTimeout(() => { if (Store.data && Play.running()) Play.ensureTick(); }, 2000);
})();
