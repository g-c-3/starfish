// floatdock.js — the dock's texts after they moved to the table (Decision 653): the DOM of the dock at every stage of a save, a compress job (start, update,
// pause, resume, minimise, expand, cancel) and an opening card (waiting, ready, Open, Close, a third job refused, three kinds of failure), and the toast
// lines, read as the previous module. Needs esbuild and jsdom (setup.sh). Usage, from the repo root: node scripts/sandbox/floatdock-check.mjs <previous floatdock.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/floatdock-check.mjs <previous floatdock.js>'); process.exit(2); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'x-'));
const build = async (file, name, plugins = []) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, plugins, logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; if (fails < 8) console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const page = () => { const dom = new JSDOM('<!doctype html><body></body>'); globalThis.window = dom.window; globalThis.document = dom.window.document; return dom; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const keysCheck = async (mod, file) => { const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
  const src = fs.readFileSync(file, 'utf8'); const used = new Set([...src.matchAll(new RegExp(`'(js\\.${mod}\\.[a-z_]+)'`, 'g'))].map((m) => m[1]));
  same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith(`js.${mod}.`) && !used.has(k)).join(','));
  same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(',')); };
const finish = () => { console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`); process.exit(fails ? 1 : 0); };

const A = await build(prev, 'old'), B = await build('src/js/floatdock.js', 'new');
const scenario = async (M) => {
  page(); const snap = [], said = [];
  const S = (l) => snap.push(`${l}: ${document.getElementById('float-dock')?.innerHTML.replace(/ style="[^"]*"/g, '') ?? '-'}`);
  M.setDockToast((m) => said.push(m));
  const click = (sel, i = 0) => document.querySelectorAll(sel)[i]?.click();
  let t = M.trackSave({ total: 396 * 1048576 }); await wait(600); t.add(123 * 1048576); S('save'); click('.fd-cancel'); S('save cancelled'); t.end(); await wait(300); S('save ended');
  t = M.trackSave({ total: 0 }); await wait(600); t.add(2048); S('save no total'); t.end(); await wait(300);
  const log = []; const j = M.trackJob({ title: 'Compressing', onPause: () => log.push('p'), onResume: () => log.push('r'), onCancel: () => log.push('c'), onMinimise: () => log.push('m') });
  S('job start'); j.update({ pct: 0.4, size: '1 / 3 MB', short: '40%', detail: 'a.txt' }); S('job update');
  click('.fd-pause'); S('job paused'); click('.fd-pause'); S('job resumed'); click('.fd-mini'); S('job minimised'); click('.fd-mini'); S('job expanded');
  j.update({ paused: true }); S('job paused by update'); j.update({ paused: false, pct: null }); click('.fd-cancel'); S('job cancelling'); j.update({ detail: 'ignored' }); S('job cancelling kept'); j.close(); await wait(300);
  const places = { cur: 'a' }; const mk = (name, run) => M.startOpen({ name, here: () => places.cur, load: run, show: async (r) => { said.push(`shown ${r}`); }, discard: (r) => said.push(`discarded ${r}`) });
  let r1, r2; const p1 = mk('Big one.pdf', (ctl) => new Promise((res) => { r1 = () => { ctl.progress(0.5); res('r1'); }; }));
  const p2 = mk('Two.docx', () => new Promise((res) => { r2 = res; }));
  await wait(600); const busy = await mk('Three.txt', async () => 'x'); said.push(`busy ${busy}`); S('opening two');
  places.cur = 'b'; r1(); await wait(20); S('first ready'); click('.fd-open-btn'); await wait(300); S('first opened'); said.push(`p1 ${await p1}`);
  click('.fd-x'); await wait(300); S('second closed'); r2('r2'); said.push(`p2 ${await p2}`);
  for (const err of [new Error('boom'), 'plain text', Object.assign(new Error('c'), { cancelled: true }), null]) said.push(`fail ${await mk('F', async () => { throw err; })}`);
  S('end'); await wait(300); S('end after'); return snap.concat(said).join('\n');
};
const a = await scenario(A), b = await scenario(B);
const la = a.split('\n'), lb = b.split('\n');
same('line count', String(la.length), String(lb.length)); la.forEach((l, i) => same(`line ${i}: ${l.slice(0, 60)}`, l, lb[i]));
console.log('lines compared:', la.length, '| texts seen:', ['Cancelling…', 'Starting…', 'Resume', '· paused', 'Opening Big one.pdf', 'is ready', 'Could not open it: boom', 'Could not open it: plain text', 'Close a previous job'].filter((x) => b.includes(x)).length, 'of 9');
await keysCheck('floatdock', 'src/js/floatdock.js'); finish();
