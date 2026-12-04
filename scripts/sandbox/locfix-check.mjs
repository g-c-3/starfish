// locfix.js — the texts of the location sheet after they moved to the table (Decision 659): accWords over many distances (meter and meters, kilometres),
// the permission and switch refusals, and the sheet itself through every state (searching, no signal, location off, permission off, a fix of each quality,
// improving and steady, the age, the approximate-only and closer-fix hints, a km-sized accuracy, Use this location and Cancel), with the phone's location
// plugin stubbed and the clock held, read as the previous module. Needs esbuild and jsdom (setup.sh).
// Usage, from the repo root: node scripts/sandbox/locfix-check.mjs <previous locfix.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/locfix-check.mjs <previous locfix.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'x-'));
const build = async (file, name, { plugins = [], define = {} } = {}) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, plugins, define, loader: { '.css': 'empty' }, logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; if (fails < 8) console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const j = (v) => JSON.stringify(v);
const page = () => { const dom = new JSDOM('<!doctype html><body></body>'); globalThis.window = dom.window; globalThis.document = dom.window.document; return dom; };
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const keysCheck = async (mod, file) => { const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
  const src = fs.readFileSync(file, 'utf8'); const used = new Set([...src.matchAll(new RegExp(`'(js\\.${mod}\\.[a-z_]+)'`, 'g'))].map((m) => m[1]));
  same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith(`js.${mod}.`) && !used.has(k)).join(','));
  same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(',')); };
const finish = () => { console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`); process.exit(fails ? 1 : 0); };


const stub = { name: 'stubs', setup(b) {
  b.onResolve({ filter: /^@capacitor\/geolocation$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ loader: 'js', contents: `const m = () => globalThis.__lf;
export const Geolocation = { async requestPermissions() { if (m().permThrows) throw new Error('x'); return m().perm; }, getCurrentPosition() { return new Promise(() => {}); },
  async watchPosition(o, cb) { m().cb = cb; return 7; }, async clearWatch() { m().log.push('clearWatch'); } };` })); } };
const A = await build(prev, 'old', { plugins: [stub] }), B = await build('src/js/locfix.js', 'new', { plugins: [stub] });
for (const m of [0, 0.4, 0.5, 1, 1.4, 1.5, 2, 5, 19.6, 100, 999, 999.4, 999.5, 1000, 1500, 9999, 10000, 12345, 100000]) same(`accWords ${m}`, A.accWords(m), B.accWords(m));
const T0 = Date.UTC(2026, 5, 15, 10, 0, 0);
const scenario = async (M, { perm, acc, services = true, approx = false }) => {
  const dom = page(); dom.window.HTMLElement.prototype.scrollIntoView = () => {}; globalThis.__lf = { log: [], perm }; let clock = T0; const realNow = Date.now; Date.now = () => clock; const out = [];
  window.ArklyLocation = services ? undefined : { isEnabled: () => false, request() {}, state: () => 'off' };
  try {
    const p = M.openLiveFix({ formatCoords: (a, b) => `${a.toFixed(4)}, ${b.toFixed(4)}`, beforeLaunch: () => out.push('before'), register: (r) => out.push(`register ${r ? 'set' : 'null'}`) });
    let res = await Promise.race([p.then((v) => ({ v }), (e) => ({ e })), wait(400).then(() => 'open')]);
    if (res !== 'open') { out.push(`rejected: ${res.e ? res.e.message : j(res.v)}`); return out.join('\n'); }
    const el = document.getElementById('loc-fix-dialog'), snap = (l) => out.push(`${l}: ${el.innerHTML.replace(/ style="[^"]*"/g, '')}`); const cb = (...a) => globalThis.__lf.cb(...a);
    snap('searching'); clock += 9000; cb(null, { message: 'x' }); snap('no signal'); cb(null, { message: 'GPS not enabled' }); snap('location off'); cb(null, { message: 'permission denied' }); snap('permission off'); cb(null, { message: 'other' }); snap('error cleared');
    if (acc !== undefined) { cb({ coords: { latitude: 10.5, longitude: 76.25, accuracy: acc } }); snap('first fix'); clock += 3000; cb({ coords: { latitude: 10.5, longitude: 76.25, accuracy: acc } }); snap('same fix again'); clock += 9000; cb(null, { message: 'tick' }); snap('steady, aged');
      clock += 12000; cb(null, { message: 'tick' }); snap('long after'); cb({ coords: { latitude: 10.5, longitude: 76.25, accuracy: acc / 4 } }); snap('better fix'); cb({ coords: { latitude: 10.5, longitude: 76.25, accuracy: 0 } }); snap('zero accuracy fix'); document.querySelector('.lf-use').click(); out.push(`use: ${j(await p)}`); }
    else { document.querySelector('.lf-cancel').click(); out.push(`cancel: ${j(await p)}`); }
  } finally { Date.now = realNow; }
  out.push(`log ${j(globalThis.__lf.log)}`); return out.join('\n');
};
const granted = { location: 'granted', coarseLocation: 'granted' }, approx = { location: 'prompt', coarseLocation: 'granted' }, denied = { location: 'denied', coarseLocation: 'denied' };
const cases = { 'denied': { perm: denied }, 'services off': { perm: granted, services: false }, 'cancel while searching': { perm: granted }, 'approximate only, rough': { perm: approx, acc: 800 }, 'approximate only, precise': { perm: approx, acc: 4 },
  'precise 3 m': { perm: granted, acc: 3 }, 'good 15 m': { perm: granted, acc: 15 }, 'fair 60 m': { perm: granted, acc: 60 }, 'rough 500 m': { perm: granted, acc: 500 }, 'approximate 5 km': { perm: granted, acc: 5000 }, 'approximate 12 km': { perm: granted, acc: 12000 }, 'one meter': { perm: granted, acc: 1.2 } };
let lines = 0; const seen = new Set();
for (const [label, c] of Object.entries(cases)) { const a = await scenario(A, c), b = await scenario(B, c); const la = a.split('\n'), lb = b.split('\n'); same(`${label}: lines`, String(la.length), String(lb.length)); la.forEach((l, i) => same(`${label}: line ${i}: ${l.slice(0, 40)}`, l, lb[i])); lines += la.length;
  for (const x of ['Current location', 'Searching…', 'Use this location', 'Cancel', 'Location permission is off for Arkly. Allow', 'Location is off. Turn it on to save', 'No signal yet.', 'Accurate to 3 meters', 'Accurate to 1 meter', ' km', 'Precise · improving', 'Good ·', 'Fair ·', 'Rough ·', 'Approximate ·', '· steady · updated', 'Only approximate location is allowed', 'closer fix', 'Location is off. Turn it on to continue.', 'Location permission is off for Arkly.<', 'drawn to scale', '>N</text>']) if (b.includes(x)) seen.add(x); }
console.log('lines compared:', lines, '| texts seen:', seen.size, 'of 22'); if (seen.size < 22) console.log('not reached:', ['Current location', 'Searching…', 'Use this location', 'Cancel', 'Location permission is off for Arkly. Allow', 'Location is off. Turn it on to save', 'No signal yet.', 'Accurate to 3 meters', 'Accurate to 1 meter', ' km', 'Precise · improving', 'Good ·', 'Fair ·', 'Rough ·', 'Approximate ·', '· steady · updated', 'Only approximate location is allowed', 'closer fix', 'Location is off. Turn it on to continue.', 'Location permission is off for Arkly.<', 'drawn to scale', '>N</text>'].filter((x) => !seen.has(x)).join(' | '));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js'))); const src = fs.readFileSync('src/js/locfix.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.locfix\.[a-z_]+)'/g)].map((m) => m[1])); const base = (k) => k.replace(/\.(one|other)$/, '');
same('every table key used', '', [...new Set(Object.keys(EN).filter((k) => k.startsWith('js.locfix.')).map(base))].filter((k) => !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => EN[k] === undefined && EN[`${k}.other`] === undefined).join(',')); same('plural pair', '', ['meters'].filter((k) => EN[`js.locfix.${k}.one`] === undefined || EN[`js.locfix.${k}.other`] === undefined).join(','));
finish();
