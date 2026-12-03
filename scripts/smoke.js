// Starts the real Electron app with an empty profile and checks that the UI loads.
// Usage: npm run test:smoke   (on Linux CI wrapped in xvfb-run)
const { spawnSync } = require('child_process');
const args = ['.'];
if (process.platform === 'linux') args.push('--no-sandbox', '--disable-gpu');
// cli.js downloads the Electron binary on first use (Electron 42+)
const r = spawnSync(process.execPath, [require.resolve('electron/cli.js'), ...args], { env: { ...process.env, SPIELREGAL_SMOKE: '1' }, encoding: 'utf8', timeout: 200000 });
process.stdout.write(r.stdout || '');
process.stderr.write((r.stderr || '').split('\n').filter((l) => /SMOKE|Error/i.test(l)).join('\n'));
const ok = r.status === 0 && /SMOKE OK/.test(r.stdout || '');
console.log(ok ? '\nSmoke test passed' : `\nSmoke test failed (exit ${r.status}${r.error ? ', ' + r.error.message : ''})`);
process.exit(ok ? 0 : 1);
