/* Console profile ("Steckbrief") and battery reminders for consoles, accessories and cartridges */

const BATTERY = {
  '': { label: 'Keine / nicht relevant' },
  rechargeable: { label: 'Akku (fest verbaut)', action: 'Geladen', due: 'Laden fällig', interval: 6, hint: 'Lithium-Akkus bei Lagerung alle paar Monate auf ca. 50–60 % laden, damit sie nicht tiefentladen.' },
  replaceable: { label: 'Batterien (wechselbar)', action: 'Geprüft', due: 'Batterien prüfen', interval: 6, hint: 'Bei längerer Lagerung Batterien herausnehmen – auslaufende Batterien zerstören die Kontakte.' },
  save: { label: 'Speicherbatterie (im Modul)', action: 'Geprüft', due: 'Spielstand prüfen', interval: 12, hint: 'Knopfzellen in Modulen halten 10–20 Jahre. Regelmäßig prüfen, ob Spielstände noch gespeichert werden.' },
  clock: { label: 'Uhren-/CMOS-Batterie', action: 'Gewechselt', due: 'Batterie wechseln', interval: 24, hint: 'Hält Datum, Uhrzeit oder Einstellungen. Leer = Uhrzeit geht verloren oder Fehlermeldung beim Start.' }
};

const RECHARGEABLE_PLATFORMS = ['nintendo switch 2', 'nintendo switch', 'nintendo 3ds', 'nintendo ds', 'psp', 'ps vita', 'steam deck'];
const AA_PLATFORMS = ['game boy', 'game boy color', 'game boy advance', 'game gear'];
// Cartridge systems where some modules keep save games on a coin cell
const CART_PLATFORMS = ['game boy', 'game boy color', 'game boy advance', 'nes', 'snes', 'nintendo 64', 'mega drive', 'master system', 'game gear'];

const Hardware = {
  // ---------- Batteries ----------

  /** Suggested battery type for items that have none set yet */
  suggestBattery(x, kind) {
    if (x.battery) return x.battery.kind || '';
    const p = String(x.platform || x.name || '').toLowerCase();
    if (kind === 'console') {
      if (RECHARGEABLE_PLATFORMS.includes(p)) return 'rechargeable';
      if (AA_PLATFORMS.includes(p)) return 'replaceable';
    }
    if (kind === 'accessory' && (x.type === 'controller' || x.type === 'headset' || x.type === 'vr')) return 'rechargeable';
    return '';
  },

  hasBattery(x) { return !!(x && x.battery && x.battery.kind); },

  batteryBase(x) {
    const b = x.battery;
    return b.last || x.purchaseDate || String(x.createdAt || '').slice(0, 10);
  },

  batteryDue(x) {
    if (!this.hasBattery(x) || !x.battery.interval) return '';
    const base = this.batteryBase(x);
    return base ? addMonths(base, x.battery.interval) : '';
  },

  batteryIsDue(x) {
    const d = this.batteryDue(x);
    return !!d && d <= isoDate(today());
  },

  batteryText(x) {
    const info = BATTERY[x.battery.kind];
    const due = this.batteryDue(x);
    if (!due) return info.label;
    if (this.batteryIsDue(x)) return `${info.due} (${fmt.relative(due)})`;
    return `${info.due} ${fmt.relative(due)}`;
  },

  batteryItems() {
    return Inventory.allItems().filter(([x]) => this.hasBattery(x));
  },

  dueBatteries() {
    return this.batteryItems().filter(([x]) => this.batteryIsDue(x));
  },

  batteryFieldset(x, kind) {
    const b = x.battery || {};
    const current = this.suggestBattery(x, kind);
    const opts = Object.fromEntries(Object.entries(BATTERY).map(([k, v]) => [k, v.label]));
    const off = kind === 'game' && !current && !CART_PLATFORMS.includes(String(x.platform || '').toLowerCase());
    return `<fieldset class="fs ${off ? 'off' : ''}" ${kind === 'game' ? 'data-when="physical" data-batt-game' : ''}><legend>${kind === 'game' ? 'Speicherbatterie' : 'Akku &amp; Batterie'}</legend><div class="fields">
      ${field('Art', select('battKind', opts, current))}
      ${field('Erinnern alle (Monate)', input('battInterval', b.interval ?? (BATTERY[current] || {}).interval ?? '', { placeholder: 'z. B. 6', attrs: 'inputmode="numeric" maxlength="3"' }))}
      ${field('Zuletzt geladen / gewechselt', input('battLast', b.last || '', { type: 'date' }))}
      ${field('Typ / Notiz', input('battNote', b.note, { placeholder: 'z. B. CR2025, 2× AA' }))}
      <div class="field full batt-hint" data-batt-hint>${h((BATTERY[current] || {}).hint || 'Spielregal erinnert dich, wenn ein Akku geladen oder eine Batterie geprüft werden sollte.')}</div>
    </div></fieldset>`;
  },

  applyBattery(x, f) {
    const kind = f.battKind || '';
    if (!kind) { x.battery = x.battery && x.battery.log && x.battery.log.length ? { ...x.battery, kind: '' } : null; return; }
    const interval = parseInt(f.battInterval, 10);
    x.battery = {
      ...(x.battery || {}),
      kind,
      interval: Number.isFinite(interval) && interval > 0 ? interval : BATTERY[kind].interval,
      last: f.battLast || '',
      note: (f.battNote || '').trim(),
      log: (x.battery && x.battery.log) || []
    };
  },

  batteryPanel(x) {
    if (!this.hasBattery(x)) return null;
    const b = x.battery, info = BATTERY[b.kind];
    const due = this.batteryIsDue(x);
    const log = [...(b.log || [])].reverse().slice(0, 5);
    return {
      extra: due ? '<span class="warn">fällig</span>' : '',
      body: `<div class="state ${due ? 'warn' : 'ok'}">${icon(due ? 'alert' : 'battery')}
          <div><b style="color:var(--text)">${h(this.batteryText(x))}</b><small>${h(info.label)}${b.note ? ' · ' + h(b.note) : ''} · alle ${b.interval} Monate</small></div></div>
        <button class="btn small" style="margin-top:10px" data-action="battery-done">${icon('check')}Heute ${info.action.toLowerCase()}</button>
        ${log.length ? `<div class="batt-log">${log.map((l) => `<div><span>${fmt.date(l.date)}</span><span class="muted">${h(l.action)}</span></div>`).join('')}</div>` : ''}
        <p class="muted small" style="margin:10px 0 0">${h(info.hint)}</p>`
    };
  },

  // ---------- Console profile ----------

  platformOf(c) { return String(c.platform || c.name || '').trim(); },

  profileFieldset(c) {
    return `<fieldset class="fs"><legend>Steckbrief</legend><div class="fields">
      ${field('Farbe / Design', input('color', c.color, { placeholder: 'z. B. Glacier, Pokémon X/Y Rot' }))}
      ${field('Firmware / Systemversion', input('firmware', c.firmware, { placeholder: 'z. B. 11.17.0-50E' }))}
      ${field('Speicher', input('storage', c.storage, { placeholder: 'z. B. 1 TB SSD, 32 GB SD' }))}
      ${field('Herstellungsdatum', input('madeDate', c.madeDate, { placeholder: 'z. B. 03/2004 (Typenschild)' }))}
      ${field('Umbauten & Mods', input('mods', c.mods, { placeholder: 'z. B. IPS-Display, USB-C-Akku, HDMI-Mod' }), { full: true })}
    </div></fieldset>`;
  },

  applyProfile(c, f) {
    for (const k of ['color', 'firmware', 'storage', 'madeDate', 'mods']) c[k] = (f[k] || '').trim();
  },

  profilePanel(c) {
    const p = this.platformOf(c).toLowerCase();
    const same = (x) => String(x.platform || '').trim().toLowerCase() === p;
    const games = Store.games.filter(same);
    const acc = Store.accessories.filter(same);
    const physical = games.filter((g) => g.format !== 'digital');
    const done = games.filter((g) => g.status === 'completed').length;
    const hours = games.reduce((s, g) => s + (Number(g.playtime) || 0), 0);
    const value = itemValue(c) + physical.reduce((s, g) => s + itemValue(g), 0) + acc.reduce((s, a) => s + itemValue(a), 0);
    const last = games.filter((g) => g.lastPlayed).sort((a, b) => String(b.lastPlayed).localeCompare(String(a.lastPlayed)))[0];
    const goals = Store.goals.filter((g) => String(g.platform || '').toLowerCase() === p);
    const rows = [];
    const add = (l, v) => { if (v) rows.push([l, v]); };
    add('Farbe / Design', c.color);
    add('Firmware', c.firmware);
    add('Speicher', c.storage);
    add('Hergestellt', c.madeDate);
    add('Umbauten', c.mods);
    add('Region', c.region ? REGION[c.region] : '');
    if (this.hasBattery(c)) add('Akku / Batterie', BATTERY[c.battery.kind].label + (c.battery.note ? ' · ' + c.battery.note : ''));
    const tile = (v, l) => `<div class="pf-tile"><b>${v}</b><small>${l}</small></div>`;
    return {
      body: `<div class="pf-tiles">
          ${tile(games.length, `Spiel${games.length === 1 ? '' : 'e'}${games.length ? ` · ${physical.length} physisch` : ''}`)}
          ${tile(acc.length, 'Zubehör')}
          ${tile(games.length ? Math.round((done / games.length) * 100) + ' %' : '–', 'durchgespielt')}
          ${tile(hours ? fmt.num(Math.round(hours)) + ' h' : '–', 'Spielzeit')}
          ${tile(fmt.euroRound(value), 'Wert inkl. Spiele')}
        </div>
        ${rows.length ? `<dl class="facts" style="margin-top:12px">${rows.map(([l, v]) => `<dt>${h(l)}</dt><dd>${h(v)}</dd>`).join('')}</dl>`
          : '<p class="muted small" style="margin:10px 0 0">Farbe, Firmware, Speicher und Umbauten kannst du im Editor unter „Steckbrief“ eintragen.</p>'}
        ${last ? `<div class="muted small" style="margin-top:10px">Zuletzt gespielt: <b style="color:var(--text)">${h(last.title)}</b> · ${fmt.relative(String(last.lastPlayed).slice(0, 10))}</div>` : ''}
        ${goals.map((g) => { const s = Collect.stats(g); return `<div class="pf-goal" data-goal="open" data-id="${g.id}">${icon('target')}<span>${h(g.name)}</span><span class="muted">${s.have}/${s.total}</span></div>`; }).join('')}
        ${games.length ? `<button class="btn small" style="margin-top:10px" data-platform="${h(c.platform || c.name)}">${icon('library')}Spiele anzeigen</button>` : ''}`
    };
  },

  action(name, el, item, kind) {
    if (name !== 'battery-done' || !item || !this.hasBattery(item)) return false;
    const date = isoDate(today());
    item.battery.last = date;
    item.battery.log = [...(item.battery.log || []), { date, action: BATTERY[item.battery.kind].action }].slice(-30);
    Extras.save(item, kind);
    toast(`${BATTERY[item.battery.kind].action} – nächste Erinnerung ${fmt.relative(this.batteryDue(item))}`);
    return true;
  }
};

// ---------- Hooks ----------

(function hookHardware() {
  // Panels
  PANEL_DEFS.console.splice(1, 0, ['profile', 'Steckbrief', 'gamepad']);
  for (const kind of ['game', 'console', 'accessory']) {
    const defs = PANEL_DEFS[kind];
    const after = defs.findIndex((d) => d[0] === (kind === 'console' ? 'maintenance' : 'inventory')) + 1;
    defs.splice(after, 0, ['battery', 'Akku & Batterie', 'battery']);
  }
  ConsoleBlocks.profile = (c) => Hardware.profilePanel(c);
  GameBlocks.battery = ConsoleBlocks.battery = AccessoryBlocks.battery = (x) => Hardware.batteryPanel(x);

  // Editor fields (appended to the inventory fieldset)
  const origFieldset = Inventory.fieldset.bind(Inventory);
  Inventory.fieldset = (x, kind) => (kind === 'console' ? Hardware.profileFieldset(x) : '') + origFieldset(x, kind) + Hardware.batteryFieldset(x, kind);
  const origApply = Inventory.apply.bind(Inventory);
  Inventory.apply = (x, f, kind) => {
    origApply(x, f, kind);
    if (kind === 'console') Hardware.applyProfile(x, f);
    Hardware.applyBattery(x, f);
  };

  // Live hint when the battery type changes in an editor
  document.addEventListener('change', (e) => {
    if (!e.target.matches || !e.target.matches('[name="battKind"]')) return;
    const root = e.target.closest('.modal');
    const info = BATTERY[e.target.value] || {};
    const hint = root && root.querySelector('[data-batt-hint]');
    if (hint) hint.textContent = info.hint || 'Keine Erinnerung.';
    const iv = root && root.querySelector('[name="battInterval"]');
    if (iv && info.interval) iv.value = info.interval;
  });

  // Games: the battery section only appears for cartridge systems
  document.addEventListener('input', (e) => {
    if (!e.target.matches || !e.target.matches('.modal [name="platform"]')) return;
    const fs = e.target.closest('.modal').querySelector('[data-batt-game]');
    if (!fs) return;
    const set = fs.querySelector('[name="battKind"]').value;
    fs.classList.toggle('off', !set && !CART_PLATFORMS.includes(e.target.value.trim().toLowerCase()));
  });

  // Search: colour, firmware and mods
  const origMatch = Consoles.matches.bind(Consoles);
  Consoles.matches = (c, q) => origMatch(c, q) || [c.color, c.firmware, c.mods, c.storage].some((v) => String(v || '').toLowerCase().includes(q));

  const origAction = Extras.action.bind(Extras);
  Extras.action = (name, el, item, kind) => Hardware.action(name, el, item, kind) || origAction(name, el, item, kind);

  Dashboard.register('batteries', 'Akkus & Batterien', 'battery', () => {
    const goto = { game: 'library', console: 'consoles', accessory: 'accessories' };
    const list = Hardware.batteryItems().sort((a, b) => Hardware.batteryDue(a[0]).localeCompare(Hardware.batteryDue(b[0])));
    return Dashboard.panel('batteries', list.length ? `<div class="ov-list">${list.slice(0, 7).map(([x, k]) => {
      const d = Hardware.batteryIsDue(x);
      return `<div class="state ${d ? 'warn' : 'ok'}" data-item="${k}" data-id="${x.id}" data-goto="${goto[k]}">${icon(d ? 'alert' : 'battery')}<div><b style="color:var(--text)">${h(Inventory.label(x))}</b><small>${h(Hardware.batteryText(x))}</small></div></div>`;
    }).join('')}</div>` : '<div class="muted">Bei Konsolen, Controllern und Modulen kannst du im Editor unter „Akku &amp; Batterie“ eine Erinnerung einrichten.</div>');
  });
})();
