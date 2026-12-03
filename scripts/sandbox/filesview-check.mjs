// filesview.js — its texts after they moved to the table (Decision 654): the text viewer's markup and tool buttons (with the tools in the title bar and
// as chips), a binary file, a file with parts that are not text, a rendered type, and the audio error message, read as the previous module. The editor,
// the pinch, the renderer, the explorer and the other viewers are stubbed. Needs esbuild and jsdom (setup.sh).
// Usage, from the repo root: node scripts/sandbox/filesview-check.mjs <previous filesview.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/filesview-check.mjs <previous filesview.js>'); process.exit(2); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'x-'));
const build = async (file, name, plugins = []) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, plugins, logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; if (fails < 8) console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const page = () => { const dom = new JSDOM('<!doctype html><body></body>'); globalThis.window = dom.window; globalThis.document = dom.window.document; return dom; };
const keysCheck = async (mod, file) => { const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
  const src = fs.readFileSync(file, 'utf8'); const used = new Set([...src.matchAll(new RegExp(`'(js\\.${mod}\\.[a-z_]+)'`, 'g'))].map((m) => m[1]));
  same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith(`js.${mod}.`) && !used.has(k)).join(','));
  same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(',')); };
const finish = () => { console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`); process.exit(fails ? 1 : 0); };

const stubs = {
  './explorer.js': `export const kindOf = (n) => (/[.](txt|md)$/.test(n) ? 'text' : 'other');`,
  './explorer-view.js': `export const TEXT_MAX = 1000, OFFICE_MAX = 2000; export const inspectText = (t) => globalThis.__fv.info(t);`,
  './textpinch.js': `export const attachTextPinch = () => () => { globalThis.__fv.log.push('unpinch'); };`,
  './codeeditor.js': `export const createCodeEditor = (o) => { globalThis.__fv.log.push(['editor', o.name, o.editable]); return { setEditing() {}, find: () => true, goTo() { globalThis.__fv.log.push('goto'); }, toggleWrap: () => true, isWrapped: () => false, destroy() {} }; };`,
  './office-render.js': `export const mountOffice = () => ({});`, './epubview.js': `export const isEpub = () => false; export const mountEpub = () => ({});`, './bytesview.js': `export const HEAD_MAX = 16; export const mountBytes = () => ({});`,
  './textrender.js': `export const mountRender = (o) => { globalThis.__fv.log.push(['render', o.name]); const b = o.addTool('eye', 'Show rendered', () => {}); globalThis.__fv.log.push(['renderTool', b ? b.outerHTML : 'chrome']); return { destroy() {} }; };`,
};
const plugin = { name: 'stubs', setup(b) {
  b.onResolve({ filter: /^\.\/(explorer|explorer-view|textpinch|codeeditor|textrender|office-render|epubview|bytesview)\.js$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.path], loader: 'js', resolveDir: process.cwd() })); } };
const A = await build(prev, 'old', [plugin]), B = await build('src/js/filesview.js', 'new', [plugin]);
const run = async (M, f, info) => { const dom = page(); dom.window.HTMLMediaElement.prototype.pause = () => {}; dom.window.HTMLMediaElement.prototype.load = () => {}; globalThis.__fv = { log: [], info: () => info }; const body = document.createElement('div'); document.body.appendChild(body);
  let out; try { const r = await f(M, body); if (r && r.destroy) r.destroy(); out = 'ok'; } catch (e) { out = `throw ${e.message} notText=${e.notText}`; }
  return `${out} | ${body.innerHTML} | ${JSON.stringify(globalThis.__fv.log)}`; };
const ui = { onActivity() {} }; const bytes = new TextEncoder().encode('hello\nworld');
const chromeLog = [];
const flows = {
  'text, chips': (M, b) => M.mountTextFile(b, bytes, 'a.txt', ui), 'text, title bar': (M, b) => M.mountTextFile(b, bytes, 'a.txt', ui, { add: (icon, title, fn) => { chromeLog.push([icon, title]); const x = document.createElement('i'); x.title = title; x.onclick = fn; return x; } }),
  'markdown, chips': (M, b) => M.mountTextFile(b, bytes, 'a.md', ui), 'markdown, title bar': (M, b) => M.mountTextFile(b, bytes, 'a.md', ui, { add: (icon, title) => { chromeLog.push([icon, title]); return document.createElement('i'); } }),
  audio: async (M, b) => { const r = M.mountAudioFile(b, 'blob:x', 'song.mp3', ui); b.querySelector('audio').dispatchEvent(new window.Event('error')); return r; },
};
const infos = { plain: { binary: false, lossy: false }, lossy: { binary: false, lossy: true }, binary: { binary: true, lossy: false } };
const seen = new Set();
for (const [fl, f] of Object.entries(flows)) for (const [il, info] of Object.entries(infos)) {
  chromeLog.length = 0; const a = await run(A, f, info); const ca = JSON.stringify(chromeLog); chromeLog.length = 0; const b = await run(B, f, info); const cb = JSON.stringify(chromeLog);
  same(`${fl} / ${il}`, a, b); same(`${fl} / ${il} title bar tools`, ca, cb);
  for (const x of ['This is not a text file.', 'may look garbled', 'Go to line', 'Wrap long lines', 'Find', 'Rendered', 'cannot play this file']) if ((b + cb).includes(x)) seen.add(x);
}
console.log('texts seen:', [...seen].sort().join(' | '));
await keysCheck('filesview', 'src/js/filesview.js'); finish();
