/* "Auswertung": statistics, value history chart, trophy wall, year in review and the insurance report (PDF) */

const INSIGHT_TABS = { stats: 'Statistik', value: 'Wertverlauf', wall: 'Trophäenvitrine', year: 'Jahresrückblick' };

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

  // ---------- Trophy cabinet ----------

  CUPS: { platinum: ['#8fb3dc', 'Platin'], gold: ['#e3b341', 'Gold'], silver: ['#b3b8c2', 'Silber'], bronze: ['#c27c4e', 'Bronze'] },

  cup(kind, size = 22) {
    const c = (this.CUPS[kind] || this.CUPS.bronze)[0];
    return `<svg class="cup" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v5.5a5 5 0 0 1-10 0V3z" fill="${c}"/><path d="M7 5H4.5a3 3 0 0 0 3 4.2M17 5h2.5a3 3 0 0 1-3 4.2" fill="none" stroke="${c}" stroke-width="1.6"/><path d="M11 13.4h2V17h-2z" fill="${c}"/><path d="M8 20.5h8v-2.2a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1z" fill="${c}"/><path d="M9 4.5v4" stroke="#fff" stroke-opacity=".45" stroke-width="1.3" stroke-linecap="round"/></svg>`;
  },

  linkedGames() { return Store.games.filter((g) => g.trophies && g.trophies.earned); },

  async refreshCabinet(btn) {
    const list = this.linkedGames().filter((g) => g.trophies.titleId && Object.values(g.trophies.earned).some((v) => v > 0));
    if (!list.length) return toast('Keine verknüpften Spiele mit Trophäen gefunden.');
    let n = 0, failed = 0;
    for (const g of list) {
      n++;
      if (btn) btn.innerHTML = `<span class="spinner"></span>${n} / ${list.length}`;
      try {
        const t = g.trophies;
        const all = t.source === 'xbox' ? await Online.call('xboxTrophies', t.titleId) : await Online.call('psnTrophies', t.titleId, t.service);
        const earned = all.filter((x) => x.done);
        const dates = earned.map((x) => String(x.earnedAt || '').slice(0, 10)).filter(Boolean).sort();
        const plat = earned.find((x) => x.kind === 'platinum');
        g.trophyDetail = {
          fetchedAt: new Date().toISOString(),
          platinumAt: plat && plat.earnedAt ? plat.earnedAt.slice(0, 10) : '',
          completeAt: Math.round(t.progress) >= 100 ? (dates.at(-1) || '') : '',
          firstAt: dates[0] || '', lastAt: dates.at(-1) || '',
          missing: all.length - earned.length,
          rare: earned.filter((x) => x.rate != null).sort((a, b) => a.rate - b.rate).slice(0, 3).map((x) => ({ name: x.name, kind: x.kind, rate: x.rate }))
        };
      } catch (_) { failed++; }
      await new Promise((r) => setTimeout(r, 200));
    }
    Store.save();
    App.renderContent();
    toast(failed ? `${list.length - failed} Spiele aktualisiert, ${failed} fehlgeschlagen` : `Vitrine aktualisiert (${list.length} Spiele)`);
  },

  wall() {
    const linked = this.linkedGames();
    const psn = linked.filter((g) => g.trophies.source !== 'xbox');
    const xbox = linked.filter((g) => g.trophies.source === 'xbox');
    const sum = (k) => psn.reduce((s, g) => s + (Number(g.trophies.earned[k]) || 0), 0);
    const gs = xbox.reduce((s, g) => s + (Number(g.trophies.earned.gamerscore) || 0), 0);
    const plats = psn.filter((g) => g.trophies.earned.platinum)
      .map((g) => ({ g, date: (g.trophyDetail && g.trophyDetail.platinumAt) || g.completedAt || '' }))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const xboxFull = xbox.filter((g) => Math.round(g.trophies.progress) >= 100)
      .map((g) => ({ g, date: (g.trophyDetail && g.trophyDetail.completeAt) || g.completedAt || '' }));
    const almost = linked.filter((g) => g.trophies.progress >= 80 && g.trophies.progress < 100).sort((a, b) => b.trophies.progress - a.trophies.progress);
    const rare = linked.flatMap((g) => ((g.trophyDetail && g.trophyDetail.rare) || []).map((r) => ({ ...r, g }))).sort((a, b) => a.rate - b.rate).slice(0, 6);
    const done = Store.games.filter((g) => g.status === 'completed' && !(g.trophies && (g.trophies.earned.platinum || g.trophies.progress >= 100)));
    const fetched = linked.some((g) => g.trophyDetail);
    if (!linked.length && !done.length) {
      return emptyState('trophy', 'Die Vitrine ist noch leer', 'Verbinde PlayStation oder Xbox in den Einstellungen – Trophäen, Platin und seltene Erfolge erscheinen dann hier. Durchgespielte Spiele stehen hier auch ohne Konto.');
    }
    // milestones from dated platinums (oldest first)
    const dated = plats.filter((p) => p.date).sort((a, b) => a.date.localeCompare(b.date));
    const miles = [];
    dated.forEach((p, i) => {
      const n = i + 1;
      if (n === 1) miles.push([p.date, 'Erstes Platin', p.g]);
      else if (n % 5 === 0) miles.push([p.date, `${n}. Platin`, p.g]);
      if (i > 0 && p.date.slice(0, 4) !== dated[i - 1].date.slice(0, 4)) miles.push([p.date, `Erstes Platin ${p.date.slice(0, 4)}`, p.g]);
    });
    const pedestal = ({ g, date }, kind) => `<div class="pedestal" data-item="game" data-id="${g.id}" data-goto="library" title="${h(g.title)}">
        <div class="cup-wrap">${this.cup(kind, 46)}</div>
        <div class="ped-cover">${coverInner(g.cover, g.title, '')}</div>
        <div class="t">${h(g.title)}</div><div class="muted small">${date ? fmt.date(date) : h(shortPlatform(g.platform || ''))}</div>
      </div>`;
    return `<div class="cab-head">
        <div class="cab-counts">
          ${psn.length ? ['platinum', 'gold', 'silver', 'bronze'].map((k) => `<div class="cab-count">${this.cup(k, 30)}<b>${fmt.num(sum(k))}</b><span>${this.CUPS[k][1]}</span></div>`).join('') : ''}
          ${xbox.length ? `<div class="cab-count"><span class="gs">G</span><b>${fmt.num(gs)}</b><span>Gamerscore</span></div>` : ''}
        </div>
        ${linked.length ? `<button class="btn" data-insight="cabinet-refresh" title="Lädt Datum und Seltenheit deiner Trophäen (dauert pro Spiel einen Moment)">${icon('refresh')}${fetched ? 'Vitrine aktualisieren' : 'Daten & Seltenheit laden'}</button>` : ''}
      </div>
      ${plats.length || xboxFull.length ? `<div class="sec-head"><h2>Platin & 100 %</h2><span class="muted small">${plats.length + xboxFull.length}</span></div>
        <div class="cabinet"><div class="cab-row">${plats.map((p) => pedestal(p, 'platinum')).join('')}${xboxFull.map((p) => pedestal(p, 'gold')).join('')}</div><div class="shelf-board"></div></div>` : ''}
      <div class="ins-grid two-col">
        ${rare.length ? this.panel('Deine seltensten Trophäen', 'sparkle', `<div class="rare-list">${rare.map((r) => `<div class="rare" data-item="game" data-id="${r.g.id}" data-goto="library">${this.cup(r.kind === 'platinum' || r.kind === 'gold' || r.kind === 'silver' ? r.kind : 'bronze', 24)}
            <div><b>${h(r.name)}</b><small>${h(r.g.title)}</small></div><span class="rate">${fmt.num(r.rate)} %</span></div>`).join('')}</div>
            <p class="muted small" style="margin:8px 0 0">Anteil aller Spieler, die diese Trophäe haben.</p>`)
          : linked.length ? this.panel('Deine seltensten Trophäen', 'sparkle', '<div class="muted small">Klicke oben auf „Daten & Seltenheit laden“, um zu sehen, welche Trophäen kaum jemand hat.</div>') : ''}
        ${this.panel('Fast geschafft', 'target', almost.length ? `<div class="almost">${almost.slice(0, 8).map((g) => {
            const t = g.trophies;
            const left = g.trophyDetail ? g.trophyDetail.missing : null;
            return `<div class="al" data-item="game" data-id="${g.id}" data-goto="library"><div class="t">${h(g.title)}</div>
              <div class="prog" style="--c:var(--accent)"><div class="bar"><i style="width:${t.progress}%"></i></div><span class="pc">${Math.round(t.progress)} %</span></div>
              ${left != null ? `<small class="muted">noch ${left} ${t.source === 'xbox' ? 'Erfolg' + (left === 1 ? '' : 'e') : 'Trophäe' + (left === 1 ? '' : 'n')}</small>` : ''}</div>`;
          }).join('')}</div>` : '<div class="muted small">Kein Spiel zwischen 80 und 99 %. Mit „Auf die Spielliste“ planst du deine nächste Jagd.</div>')}
        ${miles.length ? this.panel('Meilensteine', 'flag', `<div class="miles">${miles.reverse().map(([d, l, g]) => `<div class="mile" data-item="game" data-id="${g.id}" data-goto="library"><span class="dot"></span><div><b>${h(l)}</b><small>${h(g.title)} · ${fmt.date(d)}</small></div></div>`).join('')}</div>`) : ''}
      </div>
      ${done.length ? `<div class="sec-head"><h2>Durchgespielt</h2><span class="muted small">${done.length}</span></div>
        <div class="wall">${done.map((g) => `<div class="wall-item done" data-item="game" data-id="${g.id}" data-goto="library"><div class="cover">${coverInner(g.cover, g.title, g.platform)}<span class="wall-badge">✓</span></div>
          <div class="t">${h(g.title)}</div><div class="muted small">${h(shortPlatform(g.platform || ''))}${g.completedAt ? ' · ' + fmt.date(g.completedAt) : ''}</div></div>`).join('')}</div>` : ''}`;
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

  // ---------- Report (PDF) with selectable building blocks ----------

  REPORT_PARTS: {
    summary: 'Zusammenfassung (Kaufwert, Zeitwert, Differenz)',
    chart: 'Wertentwicklung als Grafik',
    stats: 'Statistik (Plattformen, Spielstand)',
    games: 'Spiele (physisch)',
    digital: 'Digitale Spiele',
    consoles: 'Konsolen',
    accessories: 'Zubehör & Sammlerstücke',
    photos: 'Zustandsfotos in der Liste',
    signature: 'Unterschriftszeile'
  },
  REPORT_COLS: {
    inventory: 'Inventar-Nr.', condition: 'Zustand / Ausführung', location: 'Lagerort',
    purchaseDate: 'Kaufdatum', price: 'Kaufpreis', value: 'Zeitwert', diff: 'Wertänderung'
  },
  REPORT_PRESETS: {
    insurance: { label: 'Versicherung', title: 'Versicherungsübersicht Spielesammlung',
      parts: ['summary', 'games', 'consoles', 'accessories', 'photos', 'signature'], cols: ['inventory', 'condition', 'purchaseDate', 'price', 'value'] },
    personal: { label: 'Für mich', title: 'Meine Spielesammlung',
      parts: ['summary', 'chart', 'stats', 'games', 'digital', 'consoles', 'accessories'], cols: ['inventory', 'condition', 'location', 'price', 'value', 'diff'] },
    list: { label: 'Inventarliste', title: 'Inventarliste',
      parts: ['games', 'consoles', 'accessories'], cols: ['inventory', 'condition', 'location'] }
  },

  reportOptions() {
    const saved = Store.settings.report || {};
    const p = this.REPORT_PRESETS[saved.preset] || this.REPORT_PRESETS.insurance;
    return { preset: saved.preset || 'insurance', title: saved.title || p.title, parts: saved.parts || p.parts, cols: saved.cols || p.cols };
  },

  openReport() {
    const o = this.reportOptions();
    const box = (name, val, label, on) => `<label class="check-line"><input type="checkbox" name="${name}" value="${val}" ${on ? 'checked' : ''}><span>${h(label)}</span></label>`;
    openModal({
      title: 'Bericht erstellen', subtitle: 'Wähle aus, was im PDF stehen soll', cls: 'wide',
      body: `<div class="field full"><span>Vorlage</span><div class="seg text report-presets">${Object.entries(this.REPORT_PRESETS).map(([k, p]) => `<button type="button" class="${o.preset === k ? 'on' : ''}" data-preset="${k}">${p.label}</button>`).join('')}</div></div>
        <div class="fields" style="margin-top:12px">${field('Titel', input('title', o.title), { full: true })}</div>
        <div class="report-cols">
          <div><div class="sub-label">Inhalt</div>${Object.entries(this.REPORT_PARTS).map(([k, l]) => box('parts', k, l, o.parts.includes(k))).join('')}</div>
          <div><div class="sub-label">Spalten der Listen</div>${Object.entries(this.REPORT_COLS).map(([k, l]) => box('cols', k, l, o.cols.includes(k))).join('')}</div>
        </div>`,
      footer: `<button class="btn" data-modal-cancel>Abbrechen</button><button class="btn primary" data-submit>${icon('download')}PDF erstellen</button>`,
      onMount: (el) => {
        let preset = o.preset;
        const setChecks = (name, list) => { for (const c of $$(`[name="${name}"]`, el)) c.checked = list.includes(c.value); };
        for (const b of $$('[data-preset]', el)) b.onclick = () => {
          preset = b.dataset.preset;
          const p = this.REPORT_PRESETS[preset];
          for (const x of $$('[data-preset]', el)) x.classList.toggle('on', x === b);
          el.querySelector('[name="title"]').value = p.title;
          setChecks('parts', p.parts); setChecks('cols', p.cols);
        };
        el.querySelector('[data-modal-cancel]').onclick = () => closeModal('cancel');
        el.querySelector('[data-submit]').onclick = async () => {
          const pick = (name) => $$(`[name="${name}"]`, el).filter((c) => c.checked).map((c) => c.value);
          const opts = { preset, title: el.querySelector('[name="title"]').value.trim() || 'Spielesammlung', parts: pick('parts'), cols: pick('cols') };
          Store.settings.report = opts;
          Store.save();
          closeModal('ok');
          await this.exportReport(opts);
        };
      }
    });
  },

  reportHtml(o = this.reportOptions()) {
    const has = (k) => o.parts.includes(k);
    const col = (k) => o.cols.includes(k);
    const now = today();
    const owner = 'Kristian Steinbeck';
    const esc = (v) => h(v == null ? '' : String(v));
    const money = (v) => (v == null || v === '' ? '–' : Number(v).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' }));
    const img = (name) => (name ? `<img src="${esc(window.api.coverUrl(name))}">` : '');
    const items = this.valuables();
    const total = items.reduce((s, [x]) => s + itemValue(x), 0);
    const totalPrice = items.reduce((s, [x]) => s + (Number(x.price) || 0), 0);
    const cond = (x, k) => [x.format === 'digital' ? 'Digital' + (x.store ? ' · ' + x.store : '') : CONDITION[x.condition]?.label,
      k === 'game' && x.edition && x.edition !== 'standard' ? EDITION[x.edition].label : k !== 'game' && x.edition ? x.edition : '',
      x.region ? REGION[x.region] : ''].filter(Boolean).join(' · ');
    const groups = [['games', 'game', 'Spiele (physisch)', Store.games.filter((g) => g.format !== 'digital')],
      ['digital', 'game', 'Digitale Spiele', Store.games.filter((g) => g.format === 'digital')],
      ['consoles', 'console', 'Konsolen', Store.consoles], ['accessories', 'accessory', 'Zubehör & Sammlerstücke', Store.accessories]];
    const head = ['<th class="pic"></th>', col('inventory') ? '<th>Inv.-Nr.</th>' : '', '<th>Bezeichnung</th>', col('condition') ? '<th>Zustand / Ausführung</th>' : '',
      col('location') ? '<th>Lagerort</th>' : '', col('purchaseDate') ? '<th>Kauf</th>' : '', col('price') ? '<th class="r">Kaufpreis</th>' : '',
      col('value') ? '<th class="r">Zeitwert</th>' : '', col('diff') ? '<th class="r">±</th>' : ''].join('');
    const section = ([key, k, title, list]) => {
      if (!has(key) || !list.length) return '';
      list = [...list].sort((a, b) => compareText(Inventory.label(a), Inventory.label(b)));
      const sum = list.reduce((s, x) => s + (x.format === 'digital' ? 0 : itemValue(x)), 0);
      return `<h2>${title} <span>${list.length} Stück${key === 'digital' ? '' : ' · ' + money(sum)}</span></h2>
        <table><thead><tr>${head}</tr></thead><tbody>${list.map((x) => {
          const photos = has('photos') ? (x.attachments || []).filter((a) => a.type === 'image' && a.kind !== 'receipt').slice(0, 4) : [];
          const receipts = (x.attachments || []).filter((a) => a.kind === 'receipt').length;
          const diff = x.value != null && x.price != null ? Number(x.value) - Number(x.price) : null;
          return `<tr><td class="pic">${img(x.cover)}</td>
            ${col('inventory') ? `<td class="mono">${esc(x.inventory)}</td>` : ''}
            <td><b>${esc(Inventory.label(x))}</b><small>${esc([x.platform, x.model, x.serial ? 'S/N ' + x.serial : ''].filter(Boolean).join(' · '))}</small>
              ${photos.length ? `<div class="ph">${photos.map((a) => img(a.file)).join('')}</div>` : ''}</td>
            ${col('condition') ? `<td>${esc(cond(x, k))}${receipts ? `<small>${receipts} Beleg${receipts === 1 ? '' : 'e'} vorhanden</small>` : ''}</td>` : ''}
            ${col('location') ? `<td>${esc(Inventory.locationText(x))}</td>` : ''}
            ${col('purchaseDate') ? `<td>${esc(x.purchaseDate ? fmt.date(x.purchaseDate) : '')}<small>${esc(x.seller || '')}</small></td>` : ''}
            ${col('price') ? `<td class="r">${money(x.price)}</td>` : ''}
            ${col('value') ? `<td class="r">${x.format === 'digital' ? '–' : `<b>${money(itemValue(x))}</b><small>${x.value != null ? (x.valueDate ? 'Schätzung ' + fmt.date(x.valueDate) : 'Schätzung') : 'Kaufpreis'}</small>`}</td>` : ''}
            ${col('diff') ? `<td class="r ${diff == null ? '' : diff >= 0 ? 'ok' : 'bad'}">${diff == null ? '–' : (diff >= 0 ? '+' : '') + money(diff)}</td>` : ''}</tr>`;
        }).join('')}</tbody></table>`;
    };
    const series = has('chart') ? this.valueSeries() : [];
    const statsBlock = () => {
      const games = Store.games;
      const rows = (entries) => entries.sort((a, b) => b[1] - a[1]).slice(0, 8).map(([l, v]) => `<tr><td>${esc(l)}</td><td class="r">${v}</td></tr>`).join('');
      return `<h2>Statistik</h2><div class="two"><table><thead><tr><th>Plattform</th><th class="r">Spiele</th></tr></thead><tbody>${rows(this.counts(games, (g) => g.platform || 'Ohne Plattform'))}</tbody></table>
        <table><thead><tr><th>Spielstand</th><th class="r">Spiele</th></tr></thead><tbody>${rows(this.counts(games, (g) => (STATUS[g.status] || STATUS.backlog).label))}</tbody></table></div>`;
    };
    return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${esc(o.title)}</title><style>
      :root { --accent: #5b62ea; --faint: #9a9aa2; --line: #e6e6ea; --muted: #6e6e76; --font: -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; }
      * { box-sizing: border-box; } body { font: 9.5px/1.35 var(--font); color: #1d1d1f; margin: 0; }
      h1 { font-size: 20px; margin: 0 0 2px; } .sub { color: #666; margin-bottom: 14px; }
      .sum { display: flex; gap: 10px; margin: 10px 0 16px; } .sum div { flex: 1; border: 1px solid #ddd; border-radius: 6px; padding: 8px 10px; }
      .sum b { display: block; font-size: 15px; margin-top: 2px; } .sum small { color: #666; }
      h2 { font-size: 13px; margin: 18px 0 6px; border-bottom: 1.5px solid #1d1d1f; padding-bottom: 3px; } h2 span { font-weight: 400; color: #666; font-size: 10px; margin-left: 6px; }
      table { width: 100%; border-collapse: collapse; } th { text-align: left; font-size: 8px; text-transform: uppercase; letter-spacing: .04em; color: #666; padding: 4px; border-bottom: 1px solid #ccc; }
      td { padding: 5px 4px; border-bottom: 1px solid #eee; vertical-align: top; } tr { page-break-inside: avoid; }
      td small { display: block; color: #777; font-size: 8px; } .r { text-align: right; white-space: nowrap; } .mono { font-family: Menlo, Consolas, monospace; font-size: 8.5px; white-space: nowrap; }
      .ok { color: #2f9e55; } .bad { color: #e0453a; }
      .pic { width: 34px; } .pic img { width: 30px; height: 38px; object-fit: cover; border-radius: 2px; }
      .ph { display: flex; gap: 3px; margin-top: 4px; } .ph img { width: 44px; height: 33px; object-fit: cover; border-radius: 2px; }
      .two { display: flex; gap: 16px; } .two table { flex: 1; }
      .line-chart { width: 100%; height: auto; } .line-chart .gl { stroke: #e6e6ea; } .line-chart .ax { fill: #6e6e76; font-size: 11px; }
      .legend { display: flex; gap: 14px; font-size: 9px; color: #666; } .legend i { display: inline-block; width: 12px; height: 3px; margin-right: 5px; vertical-align: middle; }
      .foot { margin-top: 18px; color: #666; font-size: 8.5px; border-top: 1px solid #ddd; padding-top: 8px; }
      .sign { margin-top: 30px; display: flex; gap: 40px; } .sign div { flex: 1; border-top: 1px solid #999; padding-top: 3px; color: #666; font-size: 8.5px; }
    </style></head><body>
      <h1>${esc(o.title)}</h1>
      <div class="sub">${esc(owner)} · Stand ${now.toLocaleDateString('de-DE', { day: '2-digit', month: 'long', year: 'numeric' })} · erstellt mit Spielregal</div>
      ${has('summary') ? `<div class="sum">
        <div><small>Zeitwert gesamt</small><b>${money(total)}</b></div>
        <div><small>Kaufwert gesamt (Investition)</small><b>${money(totalPrice)}</b></div>
        <div><small>Differenz</small><b class="${total >= totalPrice ? 'ok' : 'bad'}">${total >= totalPrice ? '+' : ''}${money(total - totalPrice)}</b></div>
        <div><small>Gegenstände (physisch)</small><b>${items.length}</b></div>
      </div>` : ''}
      ${has('chart') && series.length ? `<h2>Wertentwicklung</h2>${this.lineChart(series.map((p) => this.monthLabel(p.month)), [
        { name: 'Sammlungswert', color: '#5b62ea', values: series.map((p) => Math.round(p.value)) },
        { name: 'Kaufwert', color: '#9a9aa2', dash: true, values: series.map((p) => Math.round(p.spent)) }], { height: 220 })}` : ''}
      ${has('stats') ? statsBlock() : ''}
      ${groups.map(section).join('')}
      ${col('value') ? '<div class="foot">Zeitwert: letzte Marktwert-Schätzung (Median vergleichbarer eBay.de-Angebote) zum angegebenen Datum, sonst Kaufpreis. Digitale Spiele zählen nicht zum Wert.</div>' : ''}
      ${has('signature') ? '<div class="sign"><div>Ort, Datum</div><div>Unterschrift</div></div>' : ''}
    </body></html>`;
  },

  async exportReport(opts) {
    const o = opts || this.reportOptions();
    const name = `Spielregal-${(o.title || 'Bericht').replace(/[^\wäöüÄÖÜß -]+/g, '').trim().replace(/\s+/g, '-')}-${isoDate(today())}`;
    try {
      const ok = await window.api.reportPdf(this.reportHtml(o), name);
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
      <button class="btn" data-insight="report" title="PDF-Bericht für dich oder die Versicherung zusammenstellen">${icon('download')}Bericht</button>`;
  }
};

// ---------- Hooks ----------

(function hookInsights() {
  Views.insights = (state) => Insights.render(state);
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-insight-tab], [data-insight]');
    if (!t) return;
    if (t.dataset.insightTab) { App.state.insightTab = t.dataset.insightTab; App.savePrefs(); App.renderToolbar(); App.renderContent(); $('#content').scrollTop = 0; return; }
    if (t.dataset.insight === 'report') Insights.openReport();
    if (t.dataset.insight === 'cabinet-refresh') { t.disabled = true; Insights.refreshCabinet(t).finally(() => { t.disabled = false; }); }
  });
  document.addEventListener('change', (e) => {
    if (e.target.matches && e.target.matches('[data-insight-year]')) { App.state.insightYear = e.target.value; App.renderContent(); }
  });
})();
