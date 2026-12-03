/* Appearance: light / dark / system and a freely selectable accent colour */

const ACCENTS = {
  '#5b62ea': 'Indigo (Standard)', '#2f7cf6': 'Blau', '#0ea5a4': 'Türkis', '#2f9e55': 'Grün',
  '#ea7a1e': 'Orange', '#e0453a': 'Rot', '#e04a8f': 'Pink', '#8b5cf6': 'Violett', '#5c6370': 'Graphit'
};
const THEMES = { system: 'Wie System', light: 'Hell', dark: 'Dunkel' };

const Theme = {
  accent() { return /^#[0-9a-f]{6}$/i.test(Store.settings.accent || '') ? Store.settings.accent : '#5b62ea'; },
  mode() { return THEMES[Store.settings.theme] ? Store.settings.theme : 'system'; },

  apply() {
    const c = this.accent();
    let el = document.getElementById('theme-accent');
    if (!el) { el = document.createElement('style'); el.id = 'theme-accent'; document.head.appendChild(el); }
    el.textContent = c.toLowerCase() === '#5b62ea' ? '' : `
      :root { --accent: ${c}; --accent-text: color-mix(in srgb, ${c} 84%, black); --accent-soft: color-mix(in srgb, ${c} 13%, transparent); --accent-line: color-mix(in srgb, ${c} 50%, transparent); }
      @media (prefers-color-scheme: dark) { :root { --accent: color-mix(in srgb, ${c} 82%, white); --accent-text: color-mix(in srgb, ${c} 58%, white); --accent-soft: color-mix(in srgb, ${c} 18%, transparent); --accent-line: color-mix(in srgb, ${c} 55%, transparent); } }`;
    if (window.api.setTheme) window.api.setTheme(this.mode()).catch(() => {});
  },

  settingsMarkup() {
    const c = this.accent(), m = this.mode();
    return `<fieldset class="fs"><legend>Darstellung</legend>
      <div class="field full"><span>Erscheinungsbild</span>
        <div class="seg text theme-seg">${Object.entries(THEMES).map(([k, l]) => `<button type="button" class="${m === k ? 'on' : ''}" data-theme-set="${k}">${l}</button>`).join('')}</div></div>
      <div class="field full" style="margin-top:12px"><span>Akzentfarbe</span>
        <div class="swatches">${Object.entries(ACCENTS).map(([hex, l]) => `<button type="button" class="swatch ${c.toLowerCase() === hex ? 'on' : ''}" style="--sw:${hex}" data-accent="${hex}" title="${l}"></button>`).join('')}
          <label class="swatch custom ${ACCENTS[c.toLowerCase()] ? '' : 'on'}" title="Eigene Farbe" style="--sw:${c}"><input type="color" value="${c}" data-accent-custom>${icon('palette')}</label>
        </div></div>
    </fieldset>`;
  },

  set(patch) {
    Object.assign(Store.settings, patch);
    Store.save();
    this.apply();
    for (const b of $$('[data-theme-set]')) b.classList.toggle('on', b.dataset.themeSet === this.mode());
    for (const b of $$('[data-accent]')) b.classList.toggle('on', b.dataset.accent === this.accent().toLowerCase());
    const custom = $('.swatch.custom');
    if (custom) { custom.classList.toggle('on', !ACCENTS[this.accent().toLowerCase()]); custom.style.setProperty('--sw', this.accent()); }
  }
};

(function hookTheme() {
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('[data-theme-set], [data-accent]');
    if (!t) return;
    if (t.dataset.themeSet) Theme.set({ theme: t.dataset.themeSet });
    else Theme.set({ accent: t.dataset.accent });
  });
  document.addEventListener('input', (e) => {
    if (e.target.matches && e.target.matches('[data-accent-custom]')) Theme.set({ accent: e.target.value });
  });
  const wait = setInterval(() => { if (Store.data) { clearInterval(wait); Theme.apply(); } }, 50);
})();
