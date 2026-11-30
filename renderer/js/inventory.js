/* Inventar: Lagerort, Vollständigkeit, Region/Variante, Kauf & Garantie, Verleih, Fotos & Belege */

const REGION = {
  '': '—',
  pal: 'PAL (Europa)',
  'ntsc-u': 'NTSC-U (USA)',
  'ntsc-j': 'NTSC-J (Japan)',
  asia: 'Asien',
  free: 'Regionfrei'
};

const VARIANT = {
  '': 'Standard',
  first: 'Erstauflage',
  platinum: 'Platinum',
  classics: 'Classics / Essentials',
  selects: 'Nintendo Selects',
  players: "Player's Choice",
  greatest: 'Greatest Hits',
  reprint: 'Neuauflage',
  misprint: 'Fehldruck',
  promo: 'Promo / Not for Resale',
  other: 'Sonstige'
};

const PARTS = {
  game: [['media', 'Spiel (Disc/Modul)'], ['case', 'Hülle / Box'], ['manual', 'Anleitung'], ['inlay', 'Inlays / Beilagen'], ['extras', 'Poster / Karten / Extras']],
  console: [['device', 'Konsole'], ['box', 'Karton (OVP)'], ['manual', 'Anleitung'], ['power', 'Netzteil'], ['cables', 'Kabel (AV/HDMI)'], ['controller', 'Controller'], ['insert', 'Inlays / Styropor']],
  accessory: [['item', 'Artikel'], ['box', 'Karton'], ['manual', 'Anleitung']]
};

const KIND_STORE = { game: 'games', console: 'consoles', accessory: 'accessories' };

const Inventory = {
  /** Vollständigkeit: gespeichert oder aus dem Zustand abgeleitet */
  parts(x, kind) {
    if (x.parts) return x.parts;
    const keys = PARTS[kind].map((p) => p[0]);
    const all = Object.fromEntries(keys.map((k) => [k, true]));
    switch (x.condition) {
      case 'sealed': return all;
      case 'cib': return { ...all, extras: false };
      case 'boxed': return { ...all, manual: false, extras: false };
      case 'loose': case 'damaged': return Object.fromEntries(keys.map((k, i) => [k, i === 0]));
      default: return all;
    }
  },

  partsSummary(x, kind) {
    const p = this.parts(x, kind);
    const list = PARTS[kind];
    return { have: list.filter(([k]) => p[k]).length, total: list.length };
  },

  /** Fehlt ein wichtiger Bestandteil? (Extras wie Poster zählen nicht) */
  isIncomplete(x, kind) {
    const p = this.parts(x, kind);
    return PARTS[kind].filter(([k]) => k !== 'extras' && k !== 'insert').some(([k]) => !p[k]);
  },

  locationText(x) { return [x.location, x.locationSlot].filter(Boolean).join(' · '); },

  allItems() {
    return [...Store.games.map((x) => [x, 'game']), ...Store.consoles.map((x) => [x, 'console']), ...Store.accessories.map((x) => [x, 'accessory'])];
  },

  distinct(field) {
    return [...new Set(this.allItems().map(([x]) => String(x[field] || '').trim()).filter(Boolean))].sort(compareText);
  },

  borrowers() {
    const names = new Set();
    for (const [x] of this.allItems()) {
      if (x.loan && x.loan.to) names.add(x.loan.to);
      for (const l of x.loanHistory || []) if (l.to) names.add(l.to);
    }
    return [...names].sort(compareText);
  },

  loanOverdue(x) { return !!(x.loan && x.loan.due && x.loan.due < isoDate(today())); },

  loaned() { return this.allItems().filter(([x]) => x.loan); },

  warrantySoon() {
    const limit = isoDate(new Date(Date.now() + 30 * 86400000));
    const now = isoDate(today());
    return this.allItems().filter(([x]) => x.warrantyUntil && x.warrantyUntil >= now && x.warrantyUntil <= limit);
  },

  label(x) { return x.title || x.name || 'Eintrag'; },

  // ---------- Editor ----------

  fieldset(x, kind) {
    const p = this.parts(x, kind);
    const dl = (id, values) => `<datalist id="${id}">${values.map((v) => `<option value="${h(v)}">`).join('')}</datalist>`;
    return `<fieldset class="fs" ${kind === 'game' ? 'data-when="physical"' : ''}><legend>Inventar & Herkunft</legend><div class="fields">
      ${field('Lagerort', input('location', x.location, { placeholder: 'z. B. Regal Wohnzimmer', attrs: 'list="dl-locations" autocomplete="off"' }))}
      ${field('Fach / Position', input('locationSlot', x.locationSlot, { placeholder: 'z. B. Fach 3, links' }))}
      ${field('Region', select('region', REGION, x.region || ''))}
      ${kind === 'game' ? field('Variante / Auflage', select('variant', VARIANT, x.variant || '')) : field('Variante / Besonderheit', input('variantNote', x.variantNote, { placeholder: 'z. B. HDMI-Mod, Fehldruck' }))}
      ${field('Gekauft bei', input('seller', x.seller, { placeholder: 'z. B. MediaMarkt, eBay, Flohmarkt', attrs: 'list="dl-sellers" autocomplete="off"' }))}
      ${field('Garantie bis', input('warrantyUntil', x.warrantyUntil, { type: 'date' }))}
      <div class="field full"><span>Vollständigkeit</span><div class="part-checks">
        ${PARTS[kind].map(([k, l]) => `<label class="part-check"><input type="checkbox" name="parts" value="${k}" ${p[k] ? 'checked' : ''}><span>${h(l)}</span></label>`).join('')}
      </div></div>
    </div>${dl('dl-locations', this.distinct('location'))}${dl('dl-sellers', this.distinct('seller'))}</fieldset>`;
  },

  apply(x, f, kind) {
    x.location = (f.location || '').trim();
    x.locationSlot = (f.locationSlot || '').trim();
    x.region = f.region || '';
    if (kind === 'game') x.variant = f.variant || ''; else x.variantNote = (f.variantNote || '').trim();
    x.seller = (f.seller || '').trim();
    x.warrantyUntil = f.warrantyUntil || '';
    const chosen = new Set(f.parts || []);
    const parts = Object.fromEntries(PARTS[kind].map(([k]) => [k, chosen.has(k)]));
    // Nur speichern, wenn es vom Zustand abweicht – sonst folgt es dem Zustand
    const derived = this.parts({ condition: x.condition }, kind);
    x.parts = PARTS[kind].every(([k]) => !!derived[k] === parts[k]) ? null : parts;
  },

  // ---------- Detailansicht ----------

  panel(x, kind) {
    if (kind === 'game' && x.format === 'digital') {
      return x.loan || x.seller ? { body: this.loanBlock(x) } : null;
    }
    const p = this.parts(x, kind);
    const s = this.partsSummary(x, kind);
    const loc = this.locationText(x);
    const rows = [];
    if (x.region) rows.push(['Region', REGION[x.region]]);
    if (kind === 'game' && x.variant) rows.push(['Variante', VARIANT[x.variant]]);
    if (kind !== 'game' && x.variantNote) rows.push(['Besonderheit', x.variantNote]);
    if (x.seller) rows.push(['Gekauft bei', x.seller]);
    if (x.warrantyUntil) {
      const past = x.warrantyUntil < isoDate(today());
      rows.push(['Garantie', `${past ? 'abgelaufen' : 'bis'} ${fmt.date(x.warrantyUntil)}`]);
    }
    return {
      extra: `<span class="muted">${s.have}/${s.total}</span>`,
      body: `<div class="inv-loc ${loc ? '' : 'empty'}">${icon('box')}<span>${loc ? h(loc) : 'Kein Lagerort – im Editor festlegen'}</span></div>
        <div class="sub-label" style="margin-top:12px">Vollständigkeit</div>
        <div class="parts">${PARTS[kind].map(([k, l]) => `<button class="part ${p[k] ? 'on' : ''}" data-action="part-toggle" data-part="${k}" title="${p[k] ? 'Vorhanden' : 'Fehlt'} – klicken zum Ändern">${p[k] ? icon('check') : icon('close')}${h(l)}</button>`).join('')}</div>
        ${rows.length ? `<dl class="facts" style="margin-top:12px">${rows.map(([l, v]) => `<dt>${h(l)}</dt><dd>${h(v)}</dd>`).join('')}</dl>` : ''}
        ${this.loanBlock(x)}`
    };
  },

  loanBlock(x) {
    const hist = x.loanHistory || [];
    if (x.loan) {
      const over = this.loanOverdue(x);
      return `<div class="loan ${over ? 'over' : ''}">
        <div>${icon(over ? 'alert' : 'flag')}<span>Verliehen an <b>${h(x.loan.to)}</b> seit ${fmt.date(x.loan.since)}${x.loan.due ? ` · ${over ? 'überfällig seit' : 'zurück bis'} ${fmt.date(x.loan.due)}` : ''}</span></div>
        ${x.loan.note ? `<small>${h(x.loan.note)}</small>` : ''}
        <button class="btn small" data-action="loan-return">${icon('check')}Zurückbekommen</button>
      </div>`;
    }
    return `<div class="inline" style="margin-top:12px;align-items:center;gap:10px">
      <button class="btn small" data-action="loan-start">${icon('flag')}Verleihen …</button>
      ${hist.length ? `<span class="muted small">${hist.length}× verliehen, zuletzt an ${h(hist.at(-1).to)}</span>` : ''}
    </div>`;
  },

  filesPanel(x) {
    const list = x.attachments || [];
    const photos = list.filter((a) => a.type === 'image' && a.kind !== 'receipt');
    const docs = list.filter((a) => a.type === 'pdf' || a.kind === 'receipt');
    const tile = (a) => `<div class="att">
      <button class="att-open" data-action="att-open" data-file="${h(a.file)}" title="${h(a.name || '')}">
        ${a.type === 'image' ? `<img src="${window.api.coverUrl(a.file)}" alt="">` : `<span class="att-pdf">PDF</span>`}
      </button>
      ${a.kind === 'receipt' ? `<span class="att-name">${h(a.name || 'Beleg')}</span>` : ''}
      <button class="icon-btn att-del" data-action="att-del" data-file="${h(a.file)}" title="Entfernen">${icon('close')}</button>
    </div>`;
    return {
      extra: list.length ? `<span class="muted">${list.length}</span>` : '',
      body: `${photos.length ? `<div class="sub-label">Zustandsfotos</div><div class="att-grid">${photos.map(tile).join('')}</div>` : ''}
        ${docs.length ? `<div class="sub-label" style="margin-top:${photos.length ? 12 : 0}px">Belege</div><div class="att-grid docs">${docs.map(tile).join('')}</div>` : ''}
        ${list.length ? '' : '<p class="muted" style="margin:0 0 8px;font-size:12px">Fotos vom Zustand (Disc, Hülle, Anleitung …) und Kaufbelege als Bild oder PDF.</p>'}
        <div class="inline" style="margin-top:10px">
          <button class="btn small" data-action="att-add" data-att-kind="photo">${icon('plus')}Fotos</button>
          <button class="btn small" data-action="att-add" data-att-kind="receipt">${icon('note')}Beleg</button>
        </div>`
    };
  },

  // ---------- Aktionen ----------

  action(name, el, item, kind) {
    if (!item) return false;
    const k = kind === 'wish' ? null : kind;
    switch (name) {
      case 'part-toggle': {
        if (!k) return false;
        const p = { ...this.parts(item, k) };
        p[el.dataset.part] = !p[el.dataset.part];
        item.parts = p;
        Extras.save(item, kind, false);
        return true;
      }
      case 'loan-start': this.openLoan(item, kind); return true;
      case 'loan-return': {
        item.loanHistory = [...(item.loanHistory || []), { ...item.loan, returned: isoDate(today()) }].slice(-50);
        const who = item.loan.to;
        item.loan = null;
        Extras.save(item, kind);
        toast(`Von ${who} zurück`);
        return true;
      }
      case 'att-add':
        window.api.attachAdd(el.dataset.attKind).then((files) => {
          if (!files || !files.length) return;
          const added = new Date().toISOString();
          item.attachments = [...(item.attachments || []), ...files.map((f) => ({ ...f, kind: el.dataset.attKind, added }))];
          Extras.save(item, kind, false);
          toast(files.length === 1 ? 'Hinzugefügt' : `${files.length} Dateien hinzugefügt`);
        });
        return true;
      case 'att-open': window.api.attachOpen(el.dataset.file); return true;
      case 'att-del': {
        const file = el.dataset.file;
        confirmDialog({ title: 'Datei entfernen?', text: 'Das Foto bzw. der Beleg wird aus Spielregal gelöscht.', ok: 'Entfernen' }).then((ok) => {
          if (!ok) return;
          item.attachments = (item.attachments || []).filter((a) => a.file !== file);
          window.api.attachDelete(file);
          Extras.save(item, kind, false);
        });
        return true;
      }
    }
    return false;
  },

  openLoan(item, kind) {
    const due = isoDate(new Date(Date.now() + 28 * 86400000));
    openModal({
      title: 'Verleihen', subtitle: this.label(item), cls: 'narrow',
      body: `<div class="fields">
        ${field('An wen?', input('to', '', { placeholder: 'Name', attrs: 'list="dl-borrowers" autocomplete="off" autofocus' }), { full: true })}
        ${field('Seit', input('since', isoDate(today()), { type: 'date' }))}
        ${field('Zurück bis (optional)', input('due', due, { type: 'date' }))}
        ${field('Notiz', input('note', '', { placeholder: 'optional, z. B. mit Anleitung' }), { full: true })}
      </div><datalist id="dl-borrowers">${this.borrowers().map((n) => `<option value="${h(n)}">`).join('')}</datalist>`,
      footer: '<button class="btn" data-modal-cancel>Abbrechen</button><button class="btn primary" data-submit>Verleihen</button>',
      onMount: (el) => {
        el.querySelector('[data-modal-cancel]').onclick = () => closeModal('cancel');
        el.querySelector('[data-submit]').onclick = () => {
          const f = readForm(el);
          const to = (f.to || '').trim();
          if (!to) { el.querySelector('[name="to"]').focus(); return; }
          item.loan = { to, since: f.since || isoDate(today()), due: f.due || '', note: (f.note || '').trim() };
          closeModal('ok');
          Extras.save(item, kind);
          toast(`An ${to} verliehen`);
        };
      }
    });
  },

  // ---------- Übersicht ----------

  overviewPanel() {
    const loans = this.loaned().sort((a, b) => String(a[0].loan.due || '9999').localeCompare(String(b[0].loan.due || '9999')));
    const warranty = this.warrantySoon();
    const goto = { game: 'library', console: 'consoles', accessory: 'accessories' };
    return `<div class="panel"><h3>${icon('flag')}Verliehen &amp; Garantie</h3>
      ${loans.length || warranty.length ? `<div class="ov-list">
        ${loans.slice(0, 8).map(([x, k]) => {
          const over = this.loanOverdue(x);
          return `<div class="state ${over ? 'warn' : 'ok'}" data-item="${k}" data-id="${x.id}" data-goto="${goto[k]}">${icon(over ? 'alert' : 'flag')}<div><b style="color:var(--text)">${h(this.label(x))}</b><small>bei ${h(x.loan.to)}${x.loan.due ? ` · ${over ? 'überfällig seit' : 'zurück bis'} ${fmt.date(x.loan.due)}` : ` · seit ${fmt.date(x.loan.since)}`}</small></div></div>`;
        }).join('')}
        ${warranty.map(([x, k]) => `<div class="state warn" data-item="${k}" data-id="${x.id}" data-goto="${goto[k]}">${icon('alert')}<div><b style="color:var(--text)">${h(this.label(x))}</b><small>Garantie endet ${fmt.relative(x.warrantyUntil)}</small></div></div>`).join('')}
      </div>` : '<div class="muted">Nichts verliehen. Über „Verleihen …“ in der Detailansicht behältst du den Überblick.</div>'}
    </div>`;
  }
};

// ---------- Einhängen in bestehende Bereiche ----------

(function hookInventory() {
  // Neue Bereiche in der Detailansicht (nach „Details“)
  for (const kind of ['game', 'console', 'accessory']) {
    const defs = PANEL_DEFS[kind];
    const i = defs.findIndex((d) => d[0] === 'details') + 1;
    defs.splice(i, 0, ['inventory', 'Inventar & Herkunft', 'box']);
    defs.splice(defs.findIndex((d) => d[0] === 'notes'), 0, ['files', 'Fotos & Belege', 'folder']);
  }
  GameBlocks.inventory = (x) => Inventory.panel(x, 'game');
  ConsoleBlocks.inventory = (x) => Inventory.panel(x, 'console');
  AccessoryBlocks.inventory = (x) => Inventory.panel(x, 'accessory');
  GameBlocks.files = ConsoleBlocks.files = AccessoryBlocks.files = (x) => Inventory.filesPanel(x);

  // Suche: Lagerort, Händler und Ausleiher mit durchsuchen
  for (const obj of [Game, Consoles, Accessories]) {
    const orig = obj.matches.bind(obj);
    obj.matches = (x, q) => orig(x, q) || [x.location, x.locationSlot, x.seller, x.loan && x.loan.to, x.variantNote]
      .some((v) => String(v || '').toLowerCase().includes(q));
  }

  // Aktionen
  const origAction = Extras.action.bind(Extras);
  Extras.action = (name, el, item, kind) => Inventory.action(name, el, item, kind) || origAction(name, el, item, kind);
})();
