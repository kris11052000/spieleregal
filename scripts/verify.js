// Pre-build check: fails the build if a file the app loads is missing from the repository.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const missing = [];
const check = (rel, from) => {
  if (!fs.existsSync(path.join(root, rel))) missing.push(`${rel}  (referenced in ${from})`);
};

// Scripts and stylesheets loaded by the renderer
const html = fs.readFileSync(path.join(root, 'renderer/index.html'), 'utf8');
for (const m of html.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g)) {
  if (!/^(https?:|data:)/.test(m[1])) check(path.join('renderer', m[1]), 'renderer/index.html');
}

// Local modules required by the main process
for (const file of ['main.js', 'preload.js', 'services.js', 'igdb.js', 'imagefit.js']) {
  if (!fs.existsSync(path.join(root, file))) { missing.push(`${file}  (main process)`); continue; }
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  for (const m of src.matchAll(/require\('\.\/([^']+)'\)/g)) check(m[1].endsWith('.js') ? m[1] : m[1] + '.js', file);
}

// Files listed for packaging
const pkg = require(path.join(root, 'package.json'));
for (const f of (pkg.build && pkg.build.files) || []) {
  if (!f.includes('*') && !f.startsWith('!')) check(f, 'package.json build.files');
}

if (missing.length) {
  console.error('\n✖ Build stopped – missing files:\n  ' + missing.join('\n  ') + '\n');
  process.exit(1);
}
console.log(`✔ All files present (version ${pkg.version})`);
