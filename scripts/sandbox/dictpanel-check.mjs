// dictpanel.js — the texts of the dictation panel after they moved to the table (Decision 656): the panel's markup at every stage (first paint, language menu,
// search with and without a match, a chosen language, the New line switch, Start while offline, Start refused at the first-use question, by the service and by
// an error of three kinds, Listening and Stop, the network dropping, Finishing, ended), and every toast, read as the previous module. The speech service is
// stubbed. Needs esbuild and jsdom (setup.sh). Usage, from the repo root: node scripts/sandbox/dictpanel-check.mjs <previous dictpanel.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/dictpanel-check.mjs <previous dictpanel.js>'); process.exit(2); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'x-'));
const build = async (file, name, plugins = []) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, plugins, loader: { '.css': 'empty' }, logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; if (fails < 8) console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const j = (v) => JSON.stringify(v);
const keysCheck = async (mod, file) => { const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
  const src = fs.readFileSync(file, 'utf8'); const used = new Set([...src.matchAll(new RegExp(`'(js\\.${mod}\\.[a-z_]+)'`, 'g'))].map((m) => m[1]));
  same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith(`js.${mod}.`) && !used.has(k)).join(','));
  same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(',')); };
const finish = () => { console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`); process.exit(fails ? 1 : 0); };

const stub = { name: 'stubs', setup(b) {
  b.onResolve({ filter: /^\.\/speech\.js$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ loader: 'js', contents: `const m = () => globalThis.__dp;
export const speechPrepare = async () => { if (m().prepareThrows !== undefined) throw m().prepareThrows; return m().info; };
export const speechMessage = (r) => 'message:' + r;
export const dictate = (o) => { m().handlers = o; return { stop() { m().log.push('stop'); } }; };` })); } };
const A = await build(prev, 'old', [stub]), B = await build('src/js/dictpanel.js', 'new', [stub]);
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const scenario = async (M) => {
  const dom = new JSDOM('<!doctype html><body></body>'); globalThis.window = dom.window; globalThis.document = dom.window.document;
  Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true, writable: true }); dom.window.Element.prototype.scrollIntoView = () => {}; const setOnline = (v) => Object.defineProperty(dom.window.navigator, 'onLine', { value: v, configurable: true });
  globalThis.__dp = { log: [], info: { ok: true }, handlers: null }; const toasts = [], inserted = [], saved = {}; let first = true;
  const host = document.createElement('div'); document.body.appendChild(host);
  const panel = M.createDictationPanel({ host, store: { async get(k, d) { return k === 'dictation_recent' ? '["de-DE","fr-FR"]' : d; }, async set(k, v) { saved[k] = v; } }, onInsert: (t, o) => inserted.push([t, o.newline]), confirmFirstUse: async () => first, toast: (m) => toasts.push(m), phoneTags: ['en-US'] });
  const el = panel.element, q = (s) => el.querySelector(s), out = [];
  const snap = (l) => out.push(`${l}: ${el.innerHTML.replace(/ style="[^"]*"/g, '')} || toasts ${j(toasts)}`);
  await wait(5); snap('first paint');
  panel.open(); q('[data-a="menu"]').click(); snap('menu open');
  const sv = (v) => { const s = q('.dict-search'); s.value = v; s.dispatchEvent(new window.Event('input', { bubbles: true })); };
  sv('ger'); snap('search ger'); sv('zzzz'); snap('search none'); sv(''); q('.dict-opt').click(); snap('language chosen');
  q('[data-a="nl"]').click(); snap('new line on'); q('[data-a="nl"]').click();
  setOnline(false); q('[data-a="go"]').click(); await wait(5); snap('offline'); setOnline(true);
  first = false; q('[data-a="go"]').click(); await wait(5); snap('first-use declined'); first = true;
  globalThis.__dp.info = { ok: false, reason: 'denied' }; q('[data-a="go"]').click(); await wait(5); snap('service refused');
  for (const err of [new Error('boom'), 'plain text', null]) { globalThis.__dp.info = { ok: true }; globalThis.__dp.prepareThrows = err; q('[data-a="go"]').click(); await wait(5); snap(`error ${j(err && err.message || err)}`); }
  globalThis.__dp.prepareThrows = undefined; globalThis.__dp.info = { ok: true };
  q('[data-a="go"]').click(); snap('connecting'); await wait(5); snap('listening'); globalThis.__dp.handlers.onFinal('hello'); globalThis.__dp.handlers.onLevel(0.5);
  globalThis.__dp.handlers.onError('network'); snap('network dropped'); globalThis.__dp.handlers.onEnd(); snap('ended after drop');
  q('[data-a="go"]').click(); await wait(5); snap('listening again'); q('[data-a="go"]').click(); snap('finishing'); globalThis.__dp.handlers.onEnd(); snap('ended');
  q('[data-a="go"]').click(); await wait(5); globalThis.__dp.handlers.onError('other'); snap('other error'); globalThis.__dp.handlers.onEnd(); q('[data-a="close"]').click(); snap('closed');
  panel.destroy(); out.push(`inserted ${j(inserted)} saved ${j(saved)} log ${j(globalThis.__dp.log)}`); return out.join('\n');
};
const a = await scenario(A), b = await scenario(B); const la = a.split('\n'), lb = b.split('\n');
same('line count', String(la.length), String(lb.length)); la.forEach((l, i) => same(`line ${i}: ${l.slice(0, 40)}`, l, lb[i]));
const seen = ['Ready', 'Connecting', 'Listening', 'Stop', 'Finishing', 'Offline', 'Stopped', 'Check Internet Connection', 'Dictation could not start: boom', 'Dictation could not start: plain text', 'Dictation could not start: null', 'message:denied', 'No language matches', 'Recent', 'All languages', 'Start a new line after each phrase', 'Search languages', 'Close dictation'].filter((x) => b.includes(x));
console.log('lines compared:', la.length, '| texts seen:', seen.length, 'of 18');
await keysCheck('dictpanel', 'src/js/dictpanel.js'); finish();
