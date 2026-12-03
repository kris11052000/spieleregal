// Minimal text extraction from PDF files (receipts): inflates content streams and collects
// the strings drawn with Tj/TJ. Works for most shop invoices; returns '' when nothing is found.
const zlib = require('zlib');

function decodeLiteral(s) {
  return s.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, c) => {
    if (/^[0-7]+$/.test(c)) return String.fromCharCode(parseInt(c, 8));
    return { n: '\n', r: '\r', t: '\t', b: '', f: '', '(': '(', ')': ')', '\\': '\\' }[c];
  });
}

function textFromContent(content) {
  const out = [];
  let line = '';
  const re = /\((?:\\.|[^\\)])*\)|\[(?:[^\]\\]|\\.)*\]\s*TJ|T\*|Td|TD|'|ET/g;
  let m;
  while ((m = re.exec(content))) {
    const tok = m[0];
    if (tok === 'T*' || tok === 'Td' || tok === 'TD' || tok === "'" || tok === 'ET') {
      if (line.trim()) out.push(line.trim());
      line = '';
    } else if (tok.startsWith('[')) {
      const parts = tok.match(/\((?:\\.|[^\\)])*\)|-?\d+(?:\.\d+)?/g) || [];
      for (const p of parts) {
        if (p.startsWith('(')) line += decodeLiteral(p.slice(1, -1));
        else if (Number(p) < -200) line += ' ';
      }
    } else {
      line += decodeLiteral(tok.slice(1, -1));
    }
  }
  if (line.trim()) out.push(line.trim());
  return out.join('\n');
}

function pdfText(buf) {
  const src = buf.toString('latin1');
  const texts = [];
  const re = /<<([\s\S]*?)>>\s*stream\r?\n/g;
  let m;
  while ((m = re.exec(src))) {
    const start = m.index + m[0].length;
    const end = src.indexOf('endstream', start);
    if (end < 0) break;
    const raw = Buffer.from(src.slice(start, end), 'latin1');
    let data = null;
    if (/FlateDecode/.test(m[1])) {
      try { data = zlib.inflateSync(raw); } catch (_) {
        try { data = zlib.inflateSync(raw.subarray(0, raw.length - 2)); } catch (__) { data = null; }
      }
    } else if (!/Filter/.test(m[1])) data = raw;
    if (data) {
      const s = data.toString('latin1');
      if (/\bBT\b/.test(s)) texts.push(textFromContent(s));
    }
    re.lastIndex = end;
  }
  return texts.filter(Boolean).join('\n').slice(0, 20000);
}

module.exports = { pdfText };
