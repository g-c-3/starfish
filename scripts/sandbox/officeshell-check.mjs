// office-shell.js — the texts of the editor shell after they moved to the table (Decision 657): the shell's markup before and after Edit (with and without a
// save-as-copy, groups with and without a title), the tools panel of the compact layout, the unsaved-changes question with each of its three answers, a save in
// progress, and the error of a type with no editor, read as the previous module. The sheet is stubbed. Needs esbuild and jsdom (setup.sh).
// Usage, from the repo root: node scripts/sandbox/officeshell-check.mjs <previous office-shell.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/officeshell-check.mjs <previous office-shell.js>'); process.exit(2); }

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
  b.onResolve({ filter: /^\.\/sheet\.js$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ loader: 'js', contents: `export const openSheet = (o) => { const ov = document.createElement('div'); ov.className = 'modal-overlay'; const h = document.createElement('div'); ov.appendChild(h); document.body.appendChild(ov);
  globalThis.__sh.log.push(['sheet', o.title]); const sh = { closed: false, close(v) { if (sh.closed) return; sh.closed = true; ov.remove(); if (o.onClose) o.onClose(v); } }; globalThis.__sh.last = { h, sh }; o.build(h, (v) => sh.close(v)); return sh; };` })); } };
const A = await build(prev, 'old', { plugins: [stub] }), B = await build('src/js/office-shell.js', 'new', { plugins: [stub] });
const scenario = async (M, { copy, titled }) => {
  page(); globalThis.__sh = { log: [], last: null }; const out = [], host = document.createElement('div'); document.body.appendChild(host); const log = [];
  const groups = [{ id: 'a', title: titled ? 'Text' : '', tools: [{ id: 'b', label: 'Bold <b>', icon: '<path d="M1 1"/>', run: () => log.push('bold'), on: () => true }, { id: 'i', label: 'Italic', run: () => log.push('italic'), keep: true }] }, { id: 'c', title: '', tools: [{ id: 'u', label: 'Underline', run: () => log.push('u'), disabled: () => true }] }];
  const spec = { groups, save: async () => { log.push('save'); await wait(5); }, saveCopy: copy ? async () => log.push('copy') : undefined, onEdit: (on) => log.push(`edit ${on}`), onActivity: () => {} };
  const sh = M.createShell(host, spec); const snap = (l) => out.push(`${l}: ${host.innerHTML} || overlays ${[...document.body.querySelectorAll('.modal-overlay')].map((o) => o.outerHTML).join('')} || sheets ${j(globalThis.__sh.log)}`);
  snap('created'); sh.root.querySelector('.eo-sh-primary').click(); snap('editing'); sh.root.querySelector('.eo-sh-tools').click(); snap('panel open'); document.querySelector('.modal-overlay')?.querySelector('.eo-tool')?.click(); snap('panel tool');
  globalThis.__sh.last?.sh.close(); sh.root.querySelectorAll('.eo-tab')[1]?.click(); snap('second tab'); sh.setActions({ save: async () => log.push('s2'), saveCopy: undefined }); snap('actions replaced');
  const save = sh.root.querySelector('.eo-sh-acts .eo-sh-primary'); save.click(); out.push(`busy: disabled=${save.disabled}`); await wait(10); out.push(`saved: disabled=${save.disabled} log=${j(log)}`);
  sh.setGroups([{ tools: [{ label: 'Only', run: () => {} }] }, { title: 'Two', tools: [{ label: 'X', run: () => {} }] }, { tools: [{ label: 'Y', run: () => {} }] }]); snap('new groups');
  for (const answer of ['save', 'discard', 'keep', 'close']) { const p = sh.confirmLeave(); snap(`leave question (${answer})`); const h = globalThis.__sh.last.h; if (answer === 'close') globalThis.__sh.last.sh.close(); else [...h.querySelectorAll('button')].find((b, i) => ['save', 'discard', 'keep'][i] === answer).click(); out.push(`answer ${answer}: ${await p}`); }
  sh.root.querySelector('.eo-sh-acts .eo-sh-btn:last-child').click(); snap('done'); sh.destroy(); out.push(`log ${j(log)}`); return out.join('\n');
};
let lines = 0;
for (const o of [{ copy: true, titled: true }, { copy: false, titled: false }]) { const a = await scenario(A, o), b = await scenario(B, o); const la = a.split('\n'), lb = b.split('\n'); same(`lines ${j(o)}`, String(la.length), String(lb.length)); la.forEach((l, i) => same(`${j(o)} line ${i}: ${l.slice(0, 40)}`, l, lb[i])); lines += la.length; }
for (const M of [A, B]) { M.registerEditor('known', () => Promise.resolve('mod')); }
const rej = async (M) => { try { return `ok ${await M.loadEditor('known')} ${M.hasEditor('known')} / ${M.hasEditor('none')}`; } catch (e) { return `throw ${e.message}`; } }; same('known editor', await rej(A), await rej(B));
const rej2 = async (M) => { try { await M.loadEditor('none'); return 'ok'; } catch (e) { return `throw ${e.message}`; } }; same('no editor', await rej2(A), await rej2(B)); console.log('no editor:', await rej2(B));
console.log('lines compared:', lines);
await keysCheck('officeshell', 'src/js/office-shell.js'); finish();
