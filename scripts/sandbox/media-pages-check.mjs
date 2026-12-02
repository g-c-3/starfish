// media-pages-check.mjs — videoplayer.js, textrender.js and setpages.js after their strings moved to the table (Decision 632): every label,
// hint and line reads word for word as the previous hard-coded text. Needs esbuild and jsdom (setup.sh).
// Run from the repo root: node scripts/sandbox/media-pages-check.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mp-'));
const dom = new JSDOM('<body></body>', { pretendToBeVisual: true });
for (const k of ['document', 'window', 'HTMLElement', 'Node', 'MutationObserver', 'Event']) globalThis[k] = dom.window[k];
const bundle = (name) => { execFileSync('npx', ['esbuild', `src/js/${name}.js`, '--bundle', '--format=esm', '--loader:.css=empty', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
const vp = await bundle('videoplayer');
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.log(`FAIL ${label}\n  got  ${JSON.stringify(a)}\n  want ${JSON.stringify(b)}`); } };

// ---- videoplayer in a DOM
const stage = document.createElement('div'); document.body.appendChild(stage);
const video = document.createElement('video'); stage.appendChild(video);
let failed = null;
const player = vp.attachVideoPlayer(stage, video, { onFail: (m) => { failed = m; } });
const labels = [...stage.querySelectorAll('button, input')].map((e) => e.getAttribute('aria-label')).filter(Boolean);
same('video labels', labels, ['Back 10 seconds', 'Play', 'Forward 10 seconds', 'Seek', 'Speed', 'Loop', 'Mute', 'Fit or fill', 'Full screen']);
const fit = [...stage.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Fit or fill');
same('fit text', fit.textContent, 'Fit'); fit.click(); same('fill text', fit.textContent, 'Fill'); fit.click(); same('fit again', fit.textContent, 'Fit');
const flashText = () => (stage.querySelector('.vp-hud') || {}).textContent;
const loop = [...stage.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Loop');
loop.click(); same('loop on', flashText(), 'Loop on'); loop.click(); same('loop off', flashText(), 'Loop off');
const skips = [...stage.querySelectorAll('.vp-skip')]; skips[1].click(); same('skip forward', flashText(), '+10 s'); skips[0].click(); same('skip back', flashText(), '−10 s');
video.dispatchEvent(new dom.window.Event('error')); same('play error', failed, 'Could not play this video here');
if (player && player.destroy) player.destroy();

// ---- the words the other two modules use
const expect = {
  'js.textrender.view_rendered': 'View rendered', 'js.textrender.view_source': 'View source',
  'js.setpages.sub.app_lock': 'Password and when the app locks', 'js.setpages.sub.vault_pin': 'The PIN that opens the Vault',
  'js.setpages.sub.privacy_screen': 'Hide content in recent apps and screenshots', 'js.setpages.sub.db_enc': 'Encryption of the data on this device',
  'js.setpages.sub.privacy_summary': 'What stays here and what goes out', 'js.setpages.sub.backup': 'A backup file kept on this phone',
  'js.setpages.sub.drive': 'An optional copy on your Google Drive', 'js.setpages.sub.appearance': 'Dark mode and app icon',
  'js.setpages.sub.tags': 'Add, rename or delete tags', 'js.setpages.sub.currency': 'The symbol used in Money'
};
for (const [k, v] of Object.entries(expect)) same(k, EN[k], v);
// setpages draws the line under a card name from these keys: each card id still maps to its line
const sp = fs.readFileSync('src/js/setpages.js', 'utf8');
const map = Object.fromEntries([...sp.matchAll(/'([a-z-]+-settings)': 'js\.setpages\.sub\.([a-z_]+)'/g)].map((m) => [m[1], `js.setpages.sub.${m[2]}`]));
same('setpages card ids', Object.keys(map).sort(), ['app-lock-settings', 'appearance-settings', 'backup-settings', 'currency-settings', 'db-enc-settings', 'drive-settings', 'privacy-screen-settings', 'privacy-summary-settings', 'tags-settings', 'vault-pin-app-settings']);
same('setpages lines', Object.fromEntries(Object.entries(map).map(([id, k]) => [id, EN[k]])), { 'app-lock-settings': 'Password and when the app locks', 'vault-pin-app-settings': 'The PIN that opens the Vault', 'privacy-screen-settings': 'Hide content in recent apps and screenshots', 'db-enc-settings': 'Encryption of the data on this device', 'privacy-summary-settings': 'What stays here and what goes out', 'backup-settings': 'A backup file kept on this phone', 'drive-settings': 'An optional copy on your Google Drive', 'appearance-settings': 'Dark mode and app icon', 'tags-settings': 'Add, rename or delete tags', 'currency-settings': 'The symbol used in Money' });
for (const f of ['videoplayer', 'textrender', 'setpages']) {
  const src = fs.readFileSync(`src/js/${f}.js`, 'utf8');
  for (const m of src.matchAll(/'(js\.[a-z0-9_.]+)'/g)) { n++; const k = m[1]; if (!(k in EN) && !(`${k}.one` in EN && `${k}.other` in EN)) { fails++; console.log('FAIL missing key', k); } }
}
console.log(fails ? `FAILED (${fails} of ${n})` : `ALL PASSED (${n} checks)`);
process.exit(fails ? 1 : 0);
