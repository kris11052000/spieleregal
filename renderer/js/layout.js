/* Detail view layout (0.10.0): fixed set of building blocks per item type, hideable panels,
   condition & completeness with custom parts, purchase & value, photos, lending, inventory last.
   Also: drag-to-reorder manufacturer groups on the consoles page. */

const PANEL_LAYOUT = {
  game: [
    ['details', 'Details', 'info'],
    ['status', 'Spielstand', 'gamepad'],
    ['play', 'Spielzeit & Tagebuch', 'calendar'],
    ['trophies', 'Trophäen & Erfolge', 'star'],
    ['checklist', 'Checkliste', 'check'],
    ['condition', 'Zustand & Vollständigkeit', 'box'],
    ['purchase', 'Kauf & Wert', 'euro'],
    ['photos', 'Fotos', 'folder'],
    ['battery', 'Speicherbatterie', 'battery'],
    ['loan', 'Verleih', 'flag'],
    ['guides', 'Guides für 100 %', 'note'],
    ['notes', 'Notizen', 'note'],
    ['inventory', 'Lagerort & Inventar', 'qr']
  ],
  console: [
    ['details', 'Details', 'info'],
    ['profile', 'Steckbrief', 'gamepad'],
    ['maintenance', 'Wartung', 'wrench'],
    ['battery', 'Akku & Batterie', 'battery'],
    ['condition', 'Zustand & Vollständigkeit', 'box'],
    ['purchase', 'Kauf & Wert', 'euro'],
    ['photos', 'Fotos', 'folder'],
    ['loan', 'Verleih', 'flag'],
    ['notes', 'Notizen', 'note'],
    ['inventory', 'Lagerort & Inventar', 'qr']
  ],
  accessory: [
    ['details', 'Details', 'info'],
    ['condition', 'Zustand & Vollständigkeit', 'box'],
    ['purchase', 'Kauf & Wert', 'euro'],
    ['photos', 'Fotos', 'folder'],
    ['battery', 'Akku & Batterie', 'battery'],
    ['loan', 'Verleih', 'flag'],
    ['notes', 'Notizen', 'note'],
    ['inventory', 'Lagerort & Inventar', 'qr']
  ]
};

/** Parts that make an item "complete in box" – the condition is derived from them */
const CORE_PARTS = {
  game: { main: 'media', box: 'case', all: ['media', 'case', 'manual'] },
  console: { main: 'device', box: 'box', all: ['device', 'box', 'manual', 'power', 'cables', 'controller'] },
  accessory: { main: 'item', box: 'box', all: ['item', 'box', 'manual'] }
};

const MANUAL_CONDITIONS = ['sealed', 'damaged', 'digital'];

const Layout = {
  // ---------- Hidden panels ----------

  isHidden(kind, id) { return !!(Store.settings.panelHidden || {})[kind + ':' + id]; },

  setHidden(kind, id, hidden) {
    const map = { ...(Store.settings.panelHidden || {}) };
    if (hidden) map[kind + ':' + id] = true; else delete map[kind + ':' + id];
    Store.settings.panelHidden = map;
    Store.save();
  },

  // ---------- Condition & completeness ----------

  custom(x) { return Array.isArray(x.customParts) ? x.customParts : []; },

  deriveCondition(x, kind) {
    if (MANUAL_CONDITIONS.includes(x.condition)) return x.condition;
    const p = Inventory.parts(x, kind);
    const core = CORE_PARTS[kind];
    if (core.all.every((k) => p[k])) return 'cib';
    if (p[core.main] && p[core.box]) return 'boxed';
    return 'loose';
  },

  conditionPanel(x, kind) {
    if (kind === 'game' && x.format === 'digital') return null;
    const p = Inventory.parts(x, kind);
    const custom = this.custom(x);
    const s = Inventory.partsSummary(x, kind);
    const manual = MANUAL_CONDITIONS.includes(x.condition);
    const opts = Object.entries(CONDITION).filter(([k]) => k !== 'digital');
    return {
      extra: `<span class="muted">${s.have}/${s.total}</span>`,
      body: `<div class="cond-row">${conditionPill(x.condition)}
          <select class="select small" data-cond-select title="Zustand">
            <option value="auto" ${manual ? '' : 'selected'}>Automatisch aus den Teilen</option>
            ${opts.filter(([k]) => MANUAL_CONDITIONS.includes(k)).map(([k, c]) => `<option value="${k}" ${x.condition === k ? 'selected' : ''}>${c.label}</option>`).join('')}
          </select></div>
        <div class="parts">${PARTS[kind].map(([k, l]) => `<button class="part ${p[k] ? 'on' : ''}" data-action="part-toggle" data-part="${k}" title="${p[k] ? 'Vorhanden' : 'Fehlt'} – klicken zum Ändern">${p[k] ? icon('check') : icon('close')}${h(l)}</button>`).join('')}
          ${custom.map((c) => `<span class="part custom ${c.have ? 'on' : ''}"><button data-action="part-custom" data-part-id="${c.id}" title="${c.have ? 'Vorhanden' : 'Fehlt'} – klicken zum Ändern">${c.have ? icon('check') : icon('close')}${h(c.label)}</button><button class="x" data-action="part-custom-del" data-part-id="${c.id}" title="Teil entfernen">${icon('close')}</button></span>`).join('')}
        </div>
        <div class="part-add"><input class="input small" data-part-new placeholder="Eigenes Teil hinzufügen, z. B. Schutzhülle, Reverse-Cover" maxlength="60"><button class="btn small" data-action="part-add">${icon('plus')}</button></div>
        <p class="muted small" style="margin:8px 0 0">${manual ? 'Zustand von dir festgelegt.' : 'Der Zustand ergibt sich aus den Teilen: alles da = CIB, ohne Anleitung = OVP, nur Spiel/Gerät = Lose.'}</p>`
    };
  },

  // ---------- Purchase & value ----------

  attTile(a) {
    return `<div class="att">
      <button class="att-open" data-action="att-open" data-file="${h(a.file)}" title="${h(a.name || '')}">
        ${a.type === 'image' ? `<img src="${window.api.coverUrl(a.file)}" alt="">` : '<span class="att-pdf">PDF</span>'}
      </button>
      ${a.kind === 'receipt' ? `<span class="att-name">${h(a.name || 'Beleg')}</span>` : ''}
      <button class="icon-btn att-del" data-action="att-del" data-file="${h(a.file)}" title="Entfernen">${icon('close')}</button>
    </div>`;
  },

  purchasePanel(x, kind) {
    const rows = [];
    const add = (l, v) => { if (v) rows.push([l, v]); };
    add('Kaufdatum', x.purchaseDate ? fmt.date(x.purchaseDate) : '');
    add('Kaufpreis', x.price != null ? fmt.euro(x.price) : '');
    add('Gekauft bei', x.seller);
    if (x.warrantyUntil) add('Garantie', `${x.warrantyUntil < isoDate(today()) ? 'abgelaufen' : 'bis'} ${fmt.date(x.warrantyUntil)}`);
    const receipts = (x.attachments || []).filter((a) => a.kind === 'receipt' || a.type === 'pdf');
    const value = Blocks.value(x, kind);
    return {
      extra: receipts.length ? `<span class="muted" title="Belege">${icon('receipt')}${receipts.length}</span>` : '',
      body: `${rows.length ? factList(rows) : '<p class="muted small" style="margin:0 0 6px">Kaufdatum und -preis fehlen noch – im Editor eintragen oder einen Beleg hinzufügen, dann werden sie ausgelesen.</p>'}
        <div class="sub-label" style="margin-top:12px">Belege</div>
        ${receipts.length ? `<div class="att-grid docs">${receipts.map((a) => this.attTile(a)).join('')}</div>` : ''}
        <button class="btn small" style="margin-top:6px" data-action="att-add" data-att-kind="receipt">${icon('receipt')}Beleg hinzufügen</button>
        <div class="sub-label" style="margin-top:14px">Wert</div>
        ${value.body}`
    };
  },

  photosPanel(x) {
    const photos = (x.attachments || []).filter((a) => a.type === 'image' && a.kind !== 'receipt');
    return {
      extra: photos.length ? `<span class="muted">${photos.length}</span>` : '',
      body: `${photos.length ? `<div class="att-grid">${photos.map((a) => this.attTile(a)).join('')}</div>` : '<p class="muted small" style="margin:0 0 8px">Fotos vom Zustand – Disc, Hülle, Anleitung, Gerät.</p>'}
        <button class="btn small" style="margin-top:8px" data-action="att-add" data-att-kind="photo">${icon('plus')}Fotos hinzufügen</button>`
    };
  },

  loanPanel(x) {
    const hist = x.loanHistory || [];
    return { extra: x.loan ? `<span class="badge" style="--c:${Inventory.loanOverdue(x) ? 'var(--red)' : 'var(--orange)'}">verliehen</span>` : (hist.length ? `<span class="muted">${hist.length}×</span>` : ''), body: Inventory.loanBlock(x).replace('margin-top:12px', 'margin-top:0') };
  },

  inventoryPanel(x, kind) {
    const loc = Inventory.locationText(x);
    const label = Blocks.label(x, kind);
    return {
      body: `<div class="inv-loc ${loc ? '' : 'none'}">${icon('box')}<span>${loc ? h(loc) : 'Kein Lagerort – im Editor festlegen'}</span></div>
        <div class="inv-no"><span>Inventar-Nr.</span><b>${h(x.inventory || '–')}</b></div>
        ${label ? label.body : ''}`
    };
  },

  // ---------- Details: region, edition and variant belong here ----------

  wrapFacts(obj, kind) {
    const orig = obj.facts.bind(obj);
    const drop = new Set(['Zustand', 'Inventar-Nr.', 'Kaufpreis', 'Kaufdatum', 'Aktueller Wert']);
    obj.facts = (x) => {
      const f = orig(x).filter(([l]) => !drop.has(l));
      const extra = [];
      if (x.region) extra.push(['Region', REGION[x.region]]);
      if (kind === 'game' && x.variant) extra.push(['Variante / Auflage', VARIANT[x.variant]]);
      if (kind !== 'game' && x.variantNote) extra.push(['Besonderheit', x.variantNote]);
      const at = f.findIndex(([l]) => l === 'Edition' || l === 'Edition / Farbe');
      const pos = at >= 0 ? at + 1 : f.findIndex(([l]) => l === 'Format' || l === 'Seriennummer');
      f.splice(pos >= 0 ? pos : f.length, 0, ...extra);
      return f;
    };
  },

  // ---------- Panel rendering with hide/show ----------

  render(kind, item, renderers) {
    const defs = Object.fromEntries(PANEL_DEFS[kind].map(([id, title, ic]) => [id, { title, ic }]));
    const hidden = [];
    const html = PanelSystem.order(kind).map((id) => {
      const r = renderers[id] && renderers[id](item);
      if (!r) return '';
      const d = defs[id];
      if (this.isHidden(kind, id)) { hidden.push([id, r.title || d.title]); return ''; }
      const collapsed = PanelSystem.isCollapsed(kind, id);
      return `<section class="mpanel ${collapsed ? 'collapsed' : ''}" data-panel="${id}" data-panel-kind="${kind}">
        <header class="mpanel-head" draggable="true" title="Ziehen zum Verschieben">
          <span class="grip">${icon('grip')}</span>
          ${icon(r.icon || d.ic)}<span class="mpanel-title">${h(r.title || d.title)}</span>
          ${r.extra ? `<span class="mpanel-extra">${r.extra}</span>` : ''}
          <button class="icon-btn hide-btn" data-action="panel-hide" data-panel-id="${id}" title="Bereich ausblenden">${icon('eyeOff')}</button>
          <button class="icon-btn chev" data-action="panel-toggle" data-panel-id="${id}" title="${collapsed ? 'Ausklappen' : 'Einklappen'}">${icon('chevron')}</button>
        </header>
        ${collapsed ? '' : `<div class="mpanel-body">${r.body}</div>`}
      </section>`;
    }).join('');
    return html + (hidden.length ? `<div class="hidden-panels"><span>${icon('eyeOff')}Ausgeblendet:</span>${hidden.map(([id, t]) =>
      `<button class="chip" data-action="panel-show" data-panel-id="${id}" title="Wieder einblenden">${icon('eye')}${h(t)}</button>`).join('')}</div>` : '');
  },

  action(name, el, item, kind) {
    const k = kind === 'wish' ? null : kind;
    switch (name) {
      case 'panel-hide': this.setHidden(kind, el.dataset.panelId, true); App.renderInspector(); return true;
      case 'panel-show': this.setHidden(kind, el.dataset.panelId, false); App.renderInspector(); return true;
      case 'part-toggle': {
        if (!k || !item) return false;
        const p = { ...Inventory.parts(item, k) };
        p[el.dataset.part] = !p[el.dataset.part];
        item.parts = p;
        item.condition = this.deriveCondition(item, k);
        Extras.save(item, kind);
        return true;
      }
      case 'part-custom': {
        const c = this.custom(item).find((x) => x.id === el.dataset.partId);
        if (c) { c.have = !c.have; Extras.save(item, kind, false); }
        return true;
      }
      case 'part-custom-del':
        item.customParts = this.custom(item).filter((x) => x.id !== el.dataset.partId);
        Extras.save(item, kind, false);
        return true;
      case 'part-add': this.addCustom(item, kind, el.closest('.part-add').querySelector('[data-part-new]')); return true;
    }
    return false;
  },

  addCustom(item, kind, input) {
    const label = (input.value || '').trim();
    if (!label) { input.focus(); return; }
    item.customParts = [...this.custom(item), { id: uid(), label, have: true }];
    Extras.save(item, kind, false);
    setTimeout(() => { const n = $('#inspector [data-part-new]'); if (n) n.focus(); }, 30);
  }
};

// ---------- Hooks ----------

(function hookLayout() {
  for (const kind of Object.keys(PANEL_LAYOUT)) PANEL_DEFS[kind] = PANEL_LAYOUT[kind];
  PanelSystem.render = (kind, item, renderers) => Layout.render(kind, item, renderers);
  const origReset = PanelSystem.reset.bind(PanelSystem);
  PanelSystem.reset = () => { Store.settings.panelHidden = {}; origReset(); };

  const all = [[GameBlocks, 'game'], [ConsoleBlocks, 'console'], [AccessoryBlocks, 'accessory']];
  for (const [B, kind] of all) {
    B.condition = (x) => Layout.conditionPanel(x, kind);
    B.purchase = (x) => Layout.purchasePanel(x, kind);
    B.photos = (x) => Layout.photosPanel(x, kind);
    B.loan = (x) => Layout.loanPanel(x, kind);
    B.inventory = (x) => Layout.inventoryPanel(x, kind);
  }
  Layout.wrapFacts(Game, 'game');
  Layout.wrapFacts(Consoles, 'console');
  Layout.wrapFacts(Accessories, 'accessory');

  // Custom parts count towards completeness
  const origSummary = Inventory.partsSummary.bind(Inventory);
  Inventory.partsSummary = (x, kind) => {
    const s = origSummary(x, kind);
    const c = Layout.custom(x);
    return { have: s.have + c.filter((p) => p.have).length, total: s.total + c.length };
  };
  const origIncomplete = Inventory.isIncomplete.bind(Inventory);
  Inventory.isIncomplete = (x, kind) => origIncomplete(x, kind) || Layout.custom(x).some((p) => !p.have);

  const origAction = Extras.action.bind(Extras);
  Extras.action = (name, el, item, kind) => Layout.action(name, el, item, kind) || origAction(name, el, item, kind);

  // Condition select (automatic or a manual state)
  document.addEventListener('change', (e) => {
    const sel = e.target.closest && e.target.closest('[data-cond-select]');
    if (!sel) return;
    const item = App.current(), kind = App.kindOfView();
    if (!item) return;
    item.condition = sel.value === 'auto' ? 'cib' : sel.value;
    if (sel.value === 'auto') item.condition = Layout.deriveCondition(item, kind);
    Extras.save(item, kind);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || !e.target.matches || !e.target.matches('[data-part-new]')) return;
    e.preventDefault(); e.stopPropagation();
    const item = App.current();
    if (item) Layout.addCustom(item, App.kindOfView(), e.target);
  }, true);

  // Close the library filter popup when clicking elsewhere
  document.addEventListener('click', (e) => {
    if (!App.state.filterOpen || e.target.closest('.filter-wrap')) return;
    App.state.filterOpen = false;
    App.renderToolbar();
  });

  // Consoles: drag manufacturer groups to reorder them
  let dragBrand = null;
  document.addEventListener('dragstart', (e) => {
    const head = e.target.closest && e.target.closest('.brand-group > .group-head');
    if (!head) return;
    dragBrand = head.parentElement.dataset.brand;
    head.parentElement.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragBrand);
  });
  document.addEventListener('dragover', (e) => {
    if (!dragBrand) return;
    const g = e.target.closest && e.target.closest('.brand-group');
    if (!g) return;
    e.preventDefault();
    for (const x of $$('.brand-group.drop-target')) if (x !== g) x.classList.remove('drop-target');
    if (g.dataset.brand !== dragBrand) g.classList.add('drop-target');
  });
  document.addEventListener('drop', (e) => {
    if (!dragBrand) return;
    const g = e.target.closest && e.target.closest('.brand-group');
    if (!g || g.dataset.brand === dragBrand) return;
    e.preventDefault();
    const order = brandOrder().filter((b) => b !== dragBrand);
    order.splice(order.indexOf(g.dataset.brand), 0, dragBrand);
    Store.settings.brandOrder = order;
    Store.save();
    App.renderContent();
  });
  document.addEventListener('dragend', () => {
    if (!dragBrand) return;
    dragBrand = null;
    for (const x of $$('.brand-group')) x.classList.remove('dragging', 'drop-target');
  });

  // One-time: the panel set changed, so start from the new default order
  const origSave = Store.save.bind(Store);
  let migrated = false;
  Store.save = (d) => {
    if (!migrated && Store.data && !Store.settings.layout010) { Store.settings.panelOrder = {}; Store.settings.layout010 = true; migrated = true; }
    return origSave(d);
  };
  setTimeout(() => { if (Store.data && !Store.settings.layout010) { Store.save(); App.renderInspector(); } }, 1500);
})();
