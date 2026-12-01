/* "Auswertung": statistics, value history chart, trophy wall, year in review and the insurance report (PDF) */

const INSIGHT_TABS = { stats: 'Statistik', value: 'Wertverlauf', wall: 'Trophäenwand', year: 'Jahresrückblick' };

const Insights = {
  // ---------- Data helpers ----------

  /** Physical items that count towards the collection value */
  valuables() {
    return [
      ...Store.games.filter((g) => g.format !== 'digital').map((x) => [x, 'game']),
      ...Store.consoles.map((x) => [x, 'console']),
      ...Store.accessories.map((x) => [x, 'accessory'])
    ];
  },

  acquired(x) { return String(x.purchaseDate || x.createdAt || '').slice(0, 10); },

  /** Value of one item on a given day: last known estimate, else purchase price */
  valueAt(x, day, latest = false) {
    if (latest) return itemValue(x);
    const hist = (x.valueHistory || []).filter((v) => v.date && v.date <= day).sort((a, b) => a.date.localeCompare(b.date));
    if (hist.length) return Number(hist.at(-1).value) || 0;
    if (x.value != null && x.valueDate && x.valueDate <= day) return Number(x.value) || 0;
    return Number(x.price) || 0;
  },

  /** Month-end series of collection value and money spent */
  valueSeries() {
    const items = this.valuables().map(([x]) => x);
    const starts = items.map((x) => this.acquired(x)).filter(Boolean).sort();
    if (!starts.length) return [];
    const out = [];
    const end = today();
    const d = new Date(starts[0].slice(0, 7) + '-01T00:00:00');
    while (d <= end) {
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
      const day = isoDate(last > end ? end : last);
      const owned = items.filter((x) => { const a = this.acquired(x); return a && a <= day; });
      const latest = last >= end;
      out.push({
        month: day.slice(0, 7),
        value: owned.reduce((s, x) => s + this.valueAt(x, day, latest), 0),
        spent: owned.reduce((s, x) => s + (Number(x.price) || 0), 0),
        count: owned.length
      });
      d.setMonth(d.getMonth() + 1);
    }
    return out;
  },

  counts(list, keyFn) {
    const c = {};
    for (const x of list) for (const k of [].concat(keyFn(x)).filter(Boolean)) c[k] = (c[k] || 0) + 1;
    return Object.entries(c);
  },

  sumBy(list, keyFn, valFn) {
    const c = {};
    for (const x of list) { const k = keyFn(x); if (k) c[k] = (c[k] || 0) + valFn(x); }
    return Object.entries(c);
  },

  monthLabel(m) {
    const [y, mo] = m.split('-');
    return ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'][Number(mo) - 1] + ' ' + y.slice(2);
  },

  // ---------- Small chart helpers ----------

  bars(entries, { max = 10, fmtVal = (v) => fmt.num(v), sort = true } = {}) {
    const list = (sort ? entries.sort((a, b) => b[1] - a[1] || compareText(a[0], b[0])) : entries).slice(0, max);
    if (!list.length) return '<div class="muted small">Noch keine Daten.</div>';
    const top = Math.max(...list.map((x) => x[1])) || 1;
    return `<div class="bars">${list.map(([l, v]) => `<div class="b"><span title="${h(l)}">${h(l)}</span><div class="track"><i style="width:${Math.max(3, (v / top) * 100)}%"></i></div><span>${fmtVal(v)}</span></div>`).join('')}</div>`;
  },

  /** Line chart (SVG) – series: [{ name, color, values: [number] }], labels: [string] */
  lineChart(labels, series, { height = 260 } = {}) {
    const W = 820, H = height, L = 64, R = 16, T = 16, B = 30;
    const all = series.flatMap((s) => s.values);
    const maxV = Math.max(10, ...all);
    const step = this.niceStep(maxV / 4);
    const top = Math.ceil(maxV / step) * step;
    const x = (i) => L + (labels.length < 2 ? (W - L - R) / 2 : (i * (W - L - R)) / (labels.length - 1));
    const y = (v) => T + (1 - v / top) * (H - T - B);
    const grid = [];
    for (let v = 0; v <= top + 0.001; v += step) {
      grid.push(`<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" class="ax">${fmt.euroRound(v)}</text>`);
    }
    const every = Math.max(1, Math.ceil(labels.length / 10));
    const xl = labels.map((l, i) => ((i % every === 0 && labels.length - 1 - i >= every / 2) || i === labels.length - 1) ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="ax">${h(l)}</text>` : '').join('');
    const lines = series.map((s) => {
      const pts = s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
      const lastI = s.values.length - 1;
      return `<polyline points="${pts}" fill="none" style="stroke:${s.color}" stroke-width="2.2" stroke-linejoin="round" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/>
        ${s.values.length === 1 ? `<circle cx="${x(0)}" cy="${y(s.values[0])}" r="3.5" style="fill:${s.color}"/>` : ''}
        <circle cx="${x(lastI)}" cy="${y(s.values[lastI])}" r="3.5" style="fill:${s.color}"/>`;
    }).join('');
    const hover = labels.map((l, i) => `<rect x="${x(i) - (W - L - R) / Math.max(1, labels.length - 1) / 2}" y="${T}" width="${(W - L - R) / Math.max(1, labels.length - 1)}" height="${H - T - B}" fill="transparent"><title>${h(l)}\n${series.map((s) => `${s.name}: ${fmt.euroRound(s.values[i])}`).join('\n')}</title></rect>`).join('');
    return `<svg class="line-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img">${grid.join('')}${xl}${lines}${hover}</svg>
      <div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${h(s.name)}</span>`).join('')}</div>`;
  },

  niceStep(raw) {
    const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
    const n = raw / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
  },

  panel(title, iconName, body, cls = '') {
    return `<div class="panel ${cls}"><h3>${icon(iconName)}${h(title)}</h3>${body}</div>`;
  },

  tile(v, l, sub = '') {
    return `<div class="tile"><div class="v">${v}</div><div class="l">${l}</div>${sub ? `<div class="c">${sub}</div>` : ''}</div>`;
  },

  // ---------- Tabs ----------

  render(state) {
    const tab = INSIGHT_TABS[state.insightTab] ? state.insightTab : 'stats';
    if (!Store.games.length && !Store.consoles.length) {
      return emptyState('chart', 'Noch nichts auszuwerten', 'Sobald Spiele und Konsolen erfasst sind, erscheinen hier Statistik, Wertverlauf, Trophäenwand und Jahresrückblick.');
    }
    return `<div class="pad insights">${this[tab](state)}</div>`;
  },

  stats() {
    const games = Store.games;
    const physical = games.filter((g) => g.format !== 'digital');
    const done = games.filter((g) => g.status === 'completed').length;
    const hours = games.reduce((s, g) => s + (Number(g.playtime) || 0), 0);
    const rated = games.filter((g) => g.rating);
    const spent = [...games, ...Store.consoles, ...Store.accessories].reduce((s, x) => s + (Number(x.price) || 0), 0);
    const year = (x) => this.acquired(x).slice(0, 4);
    const purchased = [...games, ...Store.consoles, ...Store.accessories].filter((x) => x.purchaseDate);
    return `
      <div class="tiles">
        ${this.tile(games.length, 'Spiele', `${physical.length} physisch · ${games.length - physical.length} digital`)}
        ${this.tile(Store.consoles.length + Store.accessories.length, 'Hardware & Extras', `${Store.consoles.length} Konsole${Store.consoles.length === 1 ? '' : 'n'} · ${Store.accessories.length} Zubehör`)}
        ${this.tile(games.length ? Math.round((done / games.length) * 100) + ' %' : '–', 'durchgespielt', `${done} von ${games.length}`)}
        ${this.tile(hours ? fmt.num(Math.round(hours)) + ' h' : '–', 'Spielzeit', hours ? `≈ ${fmt.num(Math.round(hours / 24))} Tage` : '')}
        ${this.tile(rated.length ? '★ ' + fmt.num(rated.reduce((s, g) => s + g.rating, 0) / rated.length) : '–', 'Ø Bewertung', `${rated.length} bewertet`)}
        ${this.tile(fmt.euroRound(spent), 'ausgegeben', 'Summe der Kaufpreise')}
      </div>
      <div class="ins-grid">
        ${this.panel('Spiele nach Plattform', 'gamepad', this.bars(this.counts(games, (g) => g.platform || 'Ohne Plattform')))}
        ${this.panel('Genres', 'puzzle', this.bars(this.counts(games, (g) => String(g.genre || '').split('/').map((x) => x.trim())), { max: 10 }))}
        ${this.panel('Erscheinungsjahre', 'calendar', this.bars(this.counts(games.filter((g) => g.year), (g) => `${Math.floor(g.year / 5) * 5}–${Math.floor(g.year / 5) * 5 + 4}`).sort((a, b) => b[0].localeCompare(a[0])), { sort: false, max: 12 }))}
        ${this.panel('Käufe pro Jahr', 'cart', purchased.length ? this.bars(this.sumBy(purchased, year, (x) => Number(x.price) || 0).sort((a, b) => b[0].localeCompare(a[0])), { sort: false, fmtVal: (v) => fmt.euroRound(v) }) : '<div class="muted small">Trage Kaufdaten ein, um deine Käufe pro Jahr zu sehen.</div>')}
        ${this.panel('Spielstand', 'play', this.bars(this.counts(games, (g) => (STATUS[g.status] || STATUS.backlog).label)))}
        ${this.panel('Meistgespielt', 'star', this.bars(games.filter((g) => g.playtime).map((g) => [g.title, Number(g.playtime)]), { max: 8, fmtVal: (v) => fmt.num(Math.round(v)) + ' h' }))}
        ${this.panel('Publisher', 'library', this.bars(this.counts(games, (g) => String(g.publisher || '').split(',')[0].trim()), { max: 8 }))}
        ${this.panel('Bewertungen', 'star', rated.length ? this.bars([5, 4, 3, 2, 1].map((n) => ['★'.repeat(n), rated.filter((g) => g.rating === n).length]), { sort: false }) : '<div class="muted small">Bewerte Spiele in der Detailansicht mit 1–5 Sternen.</div>')}
      </div>`;
  },

  value() {
    const series = this.valueSeries();
    const items = this.valuables();
    const withDiff = items.filter(([x]) => x.price != null && x.value != null).map(([x, k]) => [x, k, Number(x.value) - Number(x.price)]);
    const winners = [...withDiff].sort((a, b) => b[2] - a[2]).filter((r) => r[2] > 0).slice(0, 8);
    const losers = [...withDiff].sort((a, b) => a[2] - b[2]).filter((r) => r[2] < 0).slice(0, 5);
    const cur = series.at(-1);
    const yearAgo = series.at(-13);
    const row = ([x, k, d]) => `<tr data-item="${k}" data-id="${x.id}" data-goto="${{ game: 'library', console: 'consoles', accessory: 'accessories' }[k]}">
      <td>${h(Inventory.label(x))}<small>${h(x.platform || '')}</small></td><td class="num">${fmt.euro(x.price)}</td><td class="num">${fmt.euro(x.value)}</td>
      <td class="num ${d >= 0 ? 'ok' : 'bad'}">${d >= 0 ? '+' : ''}${fmt.euro(d)}</td></tr>`;
    return `
      <div class="tiles">
        ${this.tile(fmt.euroRound(cur ? cur.value : 0), 'Sammlungswert heute')}
        ${this.tile(fmt.euroRound(cur ? cur.spent : 0), 'Kaufwert')}
        ${this.tile(cur ? `<span class="${cur.value >= cur.spent ? 'ok' : 'bad'}">${cur.value >= cur.spent ? '+' : ''}${fmt.euroRound(cur.value - cur.spent)}</span>` : '–', 'Differenz')}
        ${this.tile(yearAgo ? `<span class="${cur.value >= yearAgo.value ? 'ok' : 'bad'}">${cur.value >= yearAgo.value ? '+' : ''}${fmt.euroRound(cur.value - yearAgo.value)}</span>` : '–', 'in 12 Monaten')}
      </div>
      ${this.panel('Wertverlauf der Sammlung', 'chart', series.length
        ? this.lineChart(series.map((p) => this.monthLabel(p.month)), [
          { name: 'Sammlungswert', color: 'var(--accent)', values: series.map((p) => Math.round(p.value)) },
          { name: 'Kaufwert', color: 'var(--faint)', dash: true, values: series.map((p) => Math.round(p.spent)) }])
          + '<p class="muted small" style="margin:8px 0 0">Monatsende-Werte. Ohne eBay-Schätzung zählt der Kaufpreis; ab der ersten Schätzung zählt der geschätzte Wert. Je öfter du schätzt, desto genauer wird die Kurve.</p>'
        : '<div class="muted small">Trage Kaufdaten und -preise ein, damit der Verlauf berechnet werden kann.</div>', 'wide')}
      <div class="ins-grid two-col">
        ${this.panel('Größte Wertsteigerung', 'euro', winners.length ? `<table class="ins-table"><thead><tr><th>Eintrag</th><th class="num">Kauf</th><th class="num">Wert</th><th class="num">±</th></tr></thead><tbody>${winners.map(row).join('')}</tbody></table>` : '<div class="muted small">Noch keine Einträge mit Wertsteigerung.</div>')}
        ${this.panel('Wertverlust', 'euro', losers.length ? `<table class="ins-table"><thead><tr><th>Eintrag</th><th class="num">Kauf</th><th class="num">Wert</th><th class="num">±</th></tr></thead><tbody>${losers.map(row).join('')}</tbody></table>` : '<div class="muted small">Kein Eintrag hat an Wert verloren.</div>')}
      </div>`;
  },

  wall() {
    const games = Store.games;
    const plat = games.filter((g) => g.trophies && g.trophies.earned && g.trophies.earned.platinum);
    const full = games.filter((g) => !plat.includes(g) && g.trophies && Math.round(g.trophies.progress) >= 100);
    const done = games.filter((g) => !plat.includes(g) && !full.includes(g) && g.status === 'completed');
    const tile = (g, badge, cls) => `<div class="wall-item ${cls}" data-item="game" data-id="${g.id}" data-goto="library">
      <div class="cover">${coverInner(g.cover, g.title, g.platform)}<span class="wall-badge">${badge}</span></div>
      <div class="t">${h(g.title)}</div><div class="muted small">${h(shortPlatform(g.platform || ''))}${g.completedAt ? ' · ' + fmt.date(g.completedAt) : ''}</div></div>`;
    const section = (title, list, badge, cls) => list.length ? `<div class="sec-head"><h2>${title}</h2><span class="muted small">${list.length}</span></div>
      <div class="wall">${list.map((g) => tile(g, badge, cls)).join('')}</div>` : '';
    if (!plat.length && !full.length && !done.length) {
      return emptyState('star', 'Die Wand ist noch leer', 'Platin-Trophäen, 100-%-Erfolge und durchgespielte Spiele erscheinen hier – verbinde PlayStation oder Xbox in den Einstellungen, damit Trophäen automatisch kommen.');
    }
    return `<div class="tiles">
        ${this.tile(plat.length, 'Platin-Trophäen')}${this.tile(full.length, '100 % Erfolge')}${this.tile(done.length + plat.length + full.length, 'durchgespielt gesamt')}
      </div>
      ${section('Platin', plat, '🏆 Platin', 'platinum')}${section('100 % Erfolge', full, '100 %', 'full')}${section('Durchgespielt', done, '✓', 'done')}`;
  },

  years() {
    const ys = new Set([String(today().getFullYear())]);
    for (const x of [...Store.games, ...Store.consoles, ...Store.accessories]) {
      const a = this.acquired(x).slice(0, 4); if (a) ys.add(a);
      if (x.completedAt) ys.add(x.completedAt.slice(0, 4));
      for (const s of x.sessions || []) if (s.date) ys.add(s.date.slice(0, 4));
    }
    return [...ys].sort().reverse();
  },

  year(state) {
    const years = this.years();
    const Y = years.includes(String(state.insightYear)) ? String(state.insightYear) : years[0];
    const inY = (d) => String(d || '').startsWith(Y);
    const all = [...Store.games.map((x) => [x, 'game']), ...Store.consoles.map((x) => [x, 'console']), ...Store.accessories.map((x) => [x, 'accessory'])];
    const bought = all.filter(([x]) => inY(this.acquired(x)));
    const spent = bought.reduce((s, [x]) => s + (Number(x.price) || 0), 0);
    const completed = Store.games.filter((g) => inY(g.completedAt)).sort((a, b) => String(a.completedAt).localeCompare(String(b.completedAt)));
    const sessions = Store.games.flatMap((g) => (g.sessions || []).filter((s) => inY(s.date)).map((s) => [g, s]));
    const minutes = sessions.reduce((s, [, x]) => s + (x.minutes || 0), 0);
    const byGame = this.sumBy(sessions, ([g]) => g.id, ([, s]) => s.minutes || 0).sort((a, b) => b[1] - a[1]);
    const played = Store.games.filter((g) => inY(g.lastPlayed) || (g.sessions || []).some((s) => inY(s.date)));
    const topPlat = this.counts(bought.filter(([, k]) => k === 'game').map(([x]) => x), (g) => g.platform).sort((a, b) => b[1] - a[1])[0];
    const series = this.valueSeries();
    const endY = series.filter((p) => p.month.startsWith(Y)).at(-1);
    const endPrev = series.filter((p) => p.month < Y + '-01').at(-1);
    const best = [...completed].filter((g) => g.rating).sort((a, b) => b.rating - a.rating)[0];
    const kinds = { game: 'Spiele', console: 'Konsolen', accessory: 'Zubehör & Extras' };
    const mini = (g) => `<div class="yr-game" data-item="game" data-id="${g.id}" data-goto="library"><div class="cover thumb">${coverInner(g.cover, g.title, '')}</div><span>${h(g.title)}</span></div>`;
    return `
      <div class="yr-head"><h2>Dein Jahr ${Y}</h2>
        <select class="select" data-insight-year>${years.map((y) => `<option ${y === Y ? 'selected' : ''}>${y}</option>`).join('')}</select></div>
      <div class="tiles">
        ${this.tile(bought.length, 'neu in der Sammlung', Object.entries(kinds).map(([k, l]) => { const n = bought.filter(([, kk]) => kk === k).length; return n ? `${n} ${n === 1 ? { game: 'Spiel', console: 'Konsole', accessory: 'Zubehörteil' }[k] : l}` : ''; }).filter(Boolean).join(' · ') || 'nichts gekauft')}
        ${this.tile(fmt.euroRound(spent), 'ausgegeben')}
        ${this.tile(completed.length, 'durchgespielt')}
        ${this.tile(minutes ? fmt.num(Math.round(minutes / 60)) + ' h' : played.length, minutes ? 'erfasste Spielzeit' : 'Spiele gespielt', minutes ? `${sessions.length} Sitzungen` : '')}
        ${this.tile(endY && endPrev ? `<span class="${endY.value >= endPrev.value ? 'ok' : 'bad'}">${endY.value >= endPrev.value ? '+' : ''}${fmt.euroRound(endY.value - endPrev.value)}</span>` : endY ? fmt.euroRound(endY.value) : '–', endY && endPrev ? 'Wertentwicklung' : 'Sammlungswert')}
      </div>
      <div class="ins-grid two-col">
        ${this.panel('Durchgespielt', 'done', completed.length ? `<div class="yr-list">${completed.map(mini).join('')}</div>` : '<div class="muted small">In diesem Jahr noch nichts als „Erledigt“ markiert.</div>')}
        ${this.panel('Am meisten gespielt', 'play', byGame.length
          ? this.bars(byGame.slice(0, 6).map(([id, m]) => [Store.find('games', id)?.title || '–', m]), { fmtVal: (v) => Play.duration(v) })
          : played.length ? `<div class="yr-list">${played.slice(0, 8).map(mini).join('')}</div>` : '<div class="muted small">Starte Spielsitzungen, um hier deine Spielzeit zu sehen.</div>')}
        ${this.panel('Neu in der Sammlung', 'plus', bought.length ? `<div class="yr-list">${bought.slice(0, 12).map(([x, k]) => `<div class="yr-game" data-item="${k}" data-id="${x.id}" data-goto="${{ game: 'library', console: 'consoles', accessory: 'accessories' }[k]}"><div class="cover thumb ${k === 'game' ? '' : 'landscape'}">${coverInner(x.cover, Inventory.label(x), '')}</div><span>${h(Inventory.label(x))}</span></div>`).join('')}</div>${bought.length > 12 ? `<div class="muted small">+ ${bought.length - 12} weitere</div>` : ''}` : '<div class="muted small">Keine Käufe mit Datum in diesem Jahr.</div>')}
        ${this.panel('Highlights', 'sparkle', `<dl class="facts">
          ${topPlat ? `<dt>Lieblingsplattform</dt><dd>${h(topPlat[0])} (${topPlat[1]} Spiel${topPlat[1] === 1 ? '' : 'e'} gekauft)</dd>` : ''}
          ${best ? `<dt>Bestes Spiel</dt><dd>${h(best.title)} ${'★'.repeat(best.rating)}</dd>` : ''}
          ${byGame[0] ? `<dt>Längste Spielzeit</dt><dd>${h(Store.find('games', byGame[0][0])?.title || '')} · ${Play.duration(byGame[0][1])}</dd>` : ''}
          ${bought.length ? `<dt>Teuerster Kauf</dt><dd>${(() => { const t = [...bought].sort((a, b) => (Number(b[0].price) || 0) - (Number(a[0].price) || 0))[0][0]; return `${h(Inventory.label(t))} · ${fmt.euro(t.price)}`; })()}</dd>` : ''}
          <dt>Spiele gespielt</dt><dd>${played.length}</dd>
        </dl>`)}
      </div>`;
  },

  // ---------- Insurance report (PDF) ----------

  reportHtml() {
    const items = this.valuables();
    const now = today();
    const owner = 'Kristian Steinbeck';
    const groups = [['game', 'Spiele (physisch)'], ['console', 'Konsolen'], ['accessory', 'Zubehör & Sammlerstücke']];
    const total = items.reduce((s, [x]) => s + itemValue(x), 0);
    const totalPrice = items.reduce((s, [x]) => s + (Number(x.price) || 0), 0);
    const esc = (v) => h(v == null ? '' : String(v));
    const money = (v) => (v == null || v === '' ? '–' : Number(v).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' }));
    const img = (name) => (name ? `<img src="${esc(window.api.coverUrl(name))}">` : '');
    const cond = (x, k) => [CONDITION[x.condition]?.label, k === 'game' && x.edition && x.edition !== 'standard' ? EDITION[x.edition].label : x.edition && k !== 'game' ? x.edition : '', x.region ? REGION[x.region] : ''].filter(Boolean).join(' · ');
    const section = ([k, title]) => {
      const list = items.filter(([, kk]) => kk === k).map(([x]) => x).sort((a, b) => compareText(Inventory.label(a), Inventory.label(b)));
      if (!list.length) return '';
      const sum = list.reduce((s, x) => s + itemValue(x), 0);
      return `<h2>${title} <span>${list.length} Stück · ${money(sum)}</span></h2>
        <table><thead><tr><th class="pic"></th><th>Inv.-Nr.</th><th>Bezeichnung</th><th>Zustand / Ausführung</th><th>Kauf</th><th class="r">Kaufpreis</th><th class="r">Zeitwert</th></tr></thead><tbody>
        ${list.map((x) => {
          const photos = (x.attachments || []).filter((a) => a.type === 'image' && a.kind !== 'receipt').slice(0, 4);
          const receipts = (x.attachments || []).filter((a) => a.kind === 'receipt').length;
          return `<tr><td class="pic">${img(x.cover)}</td><td class="mono">${esc(x.inventory)}</td>
            <td><b>${esc(Inventory.label(x))}</b><small>${esc([x.platform, x.model, x.serial ? 'S/N ' + x.serial : ''].filter(Boolean).join(' · '))}</small>
              ${photos.length ? `<div class="ph">${photos.map((a) => img(a.file)).join('')}</div>` : ''}</td>
            <td>${esc(cond(x, k))}${receipts ? `<small>${receipts} Beleg${receipts === 1 ? '' : 'e'} vorhanden</small>` : ''}</td>
            <td>${esc(x.purchaseDate ? fmt.date(x.purchaseDate) : '')}<small>${esc(x.seller || '')}</small></td>
            <td class="r">${money(x.price)}</td>
            <td class="r"><b>${money(itemValue(x))}</b><small>${x.value != null ? (x.valueDate ? 'Schätzung ' + fmt.date(x.valueDate) : 'Schätzung') : 'Kaufpreis'}</small></td></tr>`;
        }).join('')}</tbody></table>`;
    };
    return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Versicherungsübersicht</title><style>
      * { box-sizing: border-box; } body { font: 9.5px/1.35 -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; color: #1d1d1f; margin: 0; }
      h1 { font-size: 20px; margin: 0 0 2px; } .sub { color: #666; margin-bottom: 14px; }
      .sum { display: flex; gap: 10px; margin: 10px 0 16px; } .sum div { flex: 1; border: 1px solid #ddd; border-radius: 6px; padding: 8px 10px; }
      .sum b { display: block; font-size: 15px; margin-top: 2px; } .sum small { color: #666; }
      h2 { font-size: 13px; margin: 18px 0 6px; border-bottom: 1.5px solid #1d1d1f; padding-bottom: 3px; } h2 span { font-weight: 400; color: #666; font-size: 10px; margin-left: 6px; }
      table { width: 100%; border-collapse: collapse; } th { text-align: left; font-size: 8px; text-transform: uppercase; letter-spacing: .04em; color: #666; padding: 4px; border-bottom: 1px solid #ccc; }
      td { padding: 5px 4px; border-bottom: 1px solid #eee; vertical-align: top; } tr { page-break-inside: avoid; }
      td small { display: block; color: #777; font-size: 8px; } .r { text-align: right; white-space: nowrap; } .mono { font-family: Menlo, Consolas, monospace; font-size: 8.5px; white-space: nowrap; }
      .pic { width: 34px; } .pic img { width: 30px; height: 38px; object-fit: cover; border-radius: 2px; }
      .ph { display: flex; gap: 3px; margin-top: 4px; } .ph img { width: 44px; height: 33px; object-fit: cover; border-radius: 2px; }
      .foot { margin-top: 18px; color: #666; font-size: 8.5px; border-top: 1px solid #ddd; padding-top: 8px; }
      .sign { margin-top: 30px; display: flex; gap: 40px; } .sign div { flex: 1; border-top: 1px solid #999; padding-top: 3px; color: #666; font-size: 8.5px; }
    </style></head><body>
      <h1>Versicherungsübersicht Spielesammlung</h1>
      <div class="sub">${esc(owner)} · Stand ${now.toLocaleDateString('de-DE', { day: '2-digit', month: 'long', year: 'numeric' })} · erstellt mit Spielregal</div>
      <div class="sum">
        <div><small>Zeitwert gesamt</small><b>${money(total)}</b></div>
        <div><small>Kaufwert gesamt</small><b>${money(totalPrice)}</b></div>
        <div><small>Anzahl Gegenstände</small><b>${items.length}</b></div>
        <div><small>Mit Fotos / Belegen</small><b>${items.filter(([x]) => (x.attachments || []).length).length}</b></div>
      </div>
      ${groups.map(section).join('')}
      <div class="foot">Zeitwert: letzte Marktwert-Schätzung (Median vergleichbarer eBay.de-Angebote) zum angegebenen Datum, sonst Kaufpreis. Digitale Spiele sind nicht enthalten. Fotos zeigen den dokumentierten Zustand; Kaufbelege sind in Spielregal hinterlegt und können auf Anfrage vorgelegt werden.</div>
      <div class="sign"><div>Ort, Datum</div><div>Unterschrift</div></div>
    </body></html>`;
  },

  async exportReport() {
    const name = `Spielregal-Versicherungsbericht-${isoDate(today())}`;
    try {
      const ok = await window.api.reportPdf(this.reportHtml(), name);
      if (ok) toast('Bericht als PDF gesichert');
    } catch (err) { toast('PDF konnte nicht erstellt werden: ' + err.message); }
  },

  toolbarInfo(state) {
    const tab = INSIGHT_TABS[state.insightTab] ? state.insightTab : 'stats';
    return { title: 'Auswertung', subtitle: INSIGHT_TABS[tab] };
  },

  toolbar(state, title) {
    const tab = INSIGHT_TABS[state.insightTab] ? state.insightTab : 'stats';
    return `${title}<span style="flex:1"></span>
      <div class="seg text">${Object.entries(INSIGHT_TABS).map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-insight-tab="${k}">${l}</button>`).join('')}</div>
      <button class="btn" data-insight="report" title="Liste aller physischen Gegenstände mit Wert, Fotos und Belegen">${icon('download')}Versicherungsbericht</button>`;
  }
};

// ---------- Hooks ----------

(function hookInsights() {
  Views.insights = (state) => Insights.render(state);
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-insight-tab], [data-insight]');
    if (!t) return;
    if (t.dataset.insightTab) { App.state.insightTab = t.dataset.insightTab; App.savePrefs(); App.renderToolbar(); App.renderContent(); $('#content').scrollTop = 0; return; }
    if (t.dataset.insight === 'report') Insights.exportReport();
  });
  document.addEventListener('change', (e) => {
    if (e.target.matches && e.target.matches('[data-insight-year]')) { App.state.insightYear = e.target.value; App.renderContent(); }
  });
})();
