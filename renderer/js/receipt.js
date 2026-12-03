/* Reads purchase date and price from receipts (PDF text layer or local OCR of photos)
   and fills them in when the item has none yet. */

const MONTHS_DE = { januar: 1, jan: 1, februar: 2, feb: 2, märz: 3, maerz: 3, mär: 3, april: 4, apr: 4, mai: 5, juni: 6, jun: 6, juli: 7, jul: 7,
  august: 8, aug: 8, september: 9, sep: 9, sept: 9, oktober: 10, okt: 10, november: 11, nov: 11, dezember: 12, dez: 12 };

const Receipt = {
  // ---------- Parsing ----------

  parseDate(text) {
    const now = isoDate(today());
    const found = [];
    const push = (y, m, d, idx) => {
      y = Number(y); m = Number(m); d = Number(d);
      if (y < 100) y += y > 70 ? 1900 : 2000;
      if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1985) return;
      const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (iso <= now) found.push({ iso, idx });
    };
    let m;
    const r1 = /\b(\d{1,2})[./](\d{1,2})[./](\d{2,4})\b/g;
    while ((m = r1.exec(text))) push(m[3], m[2], m[1], m.index);
    const r2 = /\b(\d{4})-(\d{2})-(\d{2})\b/g;
    while ((m = r2.exec(text))) push(m[1], m[2], m[3], m.index);
    const r3 = /\b(\d{1,2})\.?\s+(januar|februar|märz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember|jan|feb|mär|apr|jun|jul|aug|sept?|okt|nov|dez)\.?\s+(\d{4})\b/gi;
    while ((m = r3.exec(text))) push(m[3], MONTHS_DE[m[2].toLowerCase()], m[1], m.index);
    if (!found.length) return '';
    // prefer a date next to a keyword like "Rechnungsdatum", "Bestelldatum", "Datum"
    const key = /(rechnungs|bestell|kauf|liefer)?datum|date|vom\b/gi;
    let best = null;
    while ((m = key.exec(text))) {
      const near = found.filter((f) => f.idx >= m.index && f.idx - m.index < 40).sort((a, b) => a.idx - b.idx)[0];
      if (near) { best = near; break; }
    }
    return (best || found[0]).iso;
  },

  amounts(line) {
    const out = [];
    const re = /(?:€\s*)?(\d{1,3}(?:[.\s]\d{3})+|\d+)[,.](\d{2})(?!\d)\s*(?:€|eur)?/gi;
    let m;
    while ((m = re.exec(line))) {
      const v = Number(m[1].replace(/[.\s]/g, '') + '.' + m[2]);
      if (v > 0 && v < 20000) out.push(v);
    }
    return out;
  },

  parsePrice(text) {
    const lines = text.split(/\n/);
    const skip = /mwst|ust\b|umsatzsteuer|netto|steuer|rabatt|gutschein|versand(?!kostenfrei)|zwischensumme|gegeben|rückgeld|wechselgeld/i;
    const strong = /gesamtbetrag|gesamtsumme|rechnungsbetrag|endbetrag|zu zahlen|zahlbetrag|total|gesamt|summe|betrag|bezahlt/i;
    for (const rank of [/gesamtbetrag|rechnungsbetrag|endbetrag|zu zahlen|zahlbetrag|gesamtsumme/i, strong]) {
      for (let i = lines.length - 1; i >= 0; i--) {
        if (!rank.test(lines[i]) || skip.test(lines[i])) continue;
        const a = this.amounts(lines[i]).concat(i + 1 < lines.length ? this.amounts(lines[i + 1]) : []);
        if (a.length) return a[0];
      }
    }
    const all = lines.filter((l) => !skip.test(l)).flatMap((l) => this.amounts(l));
    return all.length ? Math.max(...all) : null;
  },

  // ---------- Applying ----------

  async scan(item, kind, files) {
    const wantDate = !item.purchaseDate, wantPrice = item.price == null || item.price === '';
    if (!wantDate && !wantPrice) return;
    let text = '';
    for (const f of files) {
      try {
        if (f.type !== 'pdf') toast('Beleg wird gelesen …');
        text += '\n' + (await window.api.attachText(f.file) || '');
      } catch (_) { /* unreadable file */ }
    }
    const date = wantDate ? this.parseDate(text) : '';
    const price = wantPrice ? this.parsePrice(text) : null;
    if (!date && price == null) { toast('Im Beleg wurden kein Datum und kein Betrag erkannt.'); return; }
    if (date) item.purchaseDate = date;
    if (price != null) item.price = price;
    Extras.save(item, kind);
    toast(`Aus dem Beleg übernommen: ${[date ? 'Kaufdatum ' + fmt.date(date) : '', price != null ? 'Kaufpreis ' + fmt.euro(price) : ''].filter(Boolean).join(', ')} – bitte kurz prüfen`);
  }
};

(function hookReceipt() {
  const origAction = Extras.action.bind(Extras);
  Extras.action = (name, el, item, kind) => {
    if (name !== 'att-add' || !item || kind === 'wish') return origAction(name, el, item, kind);
    const attKind = el.dataset.attKind;
    window.api.attachAdd(attKind).then((files) => {
      if (!files || !files.length) return;
      const added = new Date().toISOString();
      item.attachments = [...(item.attachments || []), ...files.map((f) => ({ ...f, kind: attKind, added }))];
      Extras.save(item, kind, false);
      toast(files.length === 1 ? 'Hinzugefügt' : `${files.length} Dateien hinzugefügt`);
      if (attKind === 'receipt') Receipt.scan(item, kind, files);
    });
    return true;
  };
})();
