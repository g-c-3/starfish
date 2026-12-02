// phonegallery-check.mjs — phonegallery.js after its strings moved to the table (Decision 633): the screen reads word for word as the
// previous module in every state (no bridge, access gate, list, selection, viewer, empty, error). The previous module is passed as a file.
// Needs esbuild and jsdom (setup.sh). Usage, from the repo root: node scripts/sandbox/phonegallery-check.mjs <previous phonegallery.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/phonegallery-check.mjs <previous phonegallery.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-'));
const dom = new JSDOM('<body></body>', { pretendToBeVisual: true, url: 'https://localhost/' });
for (const k of ['document', 'window', 'HTMLElement', 'Node', 'MutationObserver', 'Event', 'MouseEvent']) globalThis[k] = dom.window[k];
dom.window.IntersectionObserver = globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', '--loader:.css=empty', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
const A = await build(prev, 'old'), B = await build('src/js/phonegallery.js', 'new');
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const now = Date.now();
const items = [{ id: 1, name: 'IMG_1.jpg', path: '/s/IMG_1.jpg', taken: now, mime: 'image/jpeg' }, { id: 2, name: 'V_2.mp4', path: '/s/V_2.mp4', taken: now - 86400000, video: true, dur: 65000, mime: 'video/mp4' }];
const setBridge = (mode) => {
  dom.window.ArklyMedia = mode === 'none' ? undefined : { albums: () => JSON.stringify([{ id: 'a', name: 'Camera', count: 2 }]), thumb: () => '', thumbFile: () => '', thumbError: () => '',
    list: () => (mode === 'empty' ? JSON.stringify({ items: [], total: 0 }) : mode === 'error' ? JSON.stringify({ error: 'denied' }) : JSON.stringify({ items, total: 5 })) };
  dom.window.ArklyExplorer = { hasAllFilesAccess: () => mode !== 'gate', requestAllFilesAccess() {} };
};
const snap = () => document.body.textContent.replace(/\s+/g, ' ') + '|' + [...document.body.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).join(',');
const tick = () => new Promise((r) => setTimeout(r, 30));
async function run(M, mode) {
  document.body.replaceChildren(); setBridge(mode);
  const g = M.openPhoneGallery({ onPick: async () => true });
  await tick();
  const out = { open: snap() };
  if (mode === 'list') {
    document.querySelector('.ph-head .secondary-btn').click(); await tick();
    document.querySelector('.ph-tile').dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); await tick(); out.selecting = snap();
    g.back(); await tick();
    document.querySelector('.ph-tile').click(); await tick(); out.viewer = snap();
    g.back(); await tick(); out.back = snap();
  }
  g.finish();
  return out;
}
for (const mode of ['none', 'gate', 'list', 'empty', 'error']) {
  const a = await run(A, mode), b = await run(B, mode);
  for (const k of Object.keys(a)) same(`${mode} ${k}`, a[k], b[k]);
  console.log(`${mode}: ${JSON.stringify(a.open).slice(0, 140)}`);
}
// the table
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/phonegallery.js', 'utf8');
const keys = [...src.matchAll(/tr\('(js\.phonegallery\.[a-z_]+)'/g)].map((m) => m[1]);
for (const k of keys) same(`key ${k}`, 'present', EN[k] === undefined ? 'missing' : 'present');
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.phonegallery.') && !keys.includes(k)).join(','));
// the words that need a real tap to reach
const w = { 'js.phonegallery.http_error': ['x.jpg: HTTP 404', { name: 'x.jpg', status: 404 }], 'js.phonegallery.read_error': ["Could not read the phone's media: denied", { error: 'denied' }],
  'js.phonegallery.viewer_name': ['2 of 5 · V.mp4', { i: 2, total: 5, name: 'V.mp4' }], 'js.phonegallery.selected': ['3 selected', { n: 3 }], 'js.phonegallery.count_of': ['2 of 5', { n: 2, total: 5 }] };
for (const [k, [want, p]] of Object.entries(w)) same(k, want, EN[k].replace(/\{(\w+)\}/g, (m, x) => p[x]));
const plain = { 'js.phonegallery.open_in_player': "Open in the phone's player", 'js.phonegallery.open_failed': 'Could not open it', 'js.phonegallery.add_to_gallery': 'Add to Gallery', 'js.phonegallery.today': 'Today', 'js.phonegallery.yesterday': 'Yesterday', 'js.phonegallery.select_all': 'Select all', 'js.phonegallery.close': 'Close', 'js.phonegallery.add': 'Add', 'js.phonegallery.cancel': 'Cancel', 'js.phonegallery.all': 'All' };
for (const [k, v] of Object.entries(plain)) same(k, v, EN[k]);
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
