// bulkrename.js — the texts of the rename sheet after they moved to the table (Decision 655): planRename and summarize over many names and settings
// (the problem sentences for an empty and a too long name, with and without an old name), and the whole sheet driven in a simulated page through every
// state (three ways to name, every option, the preview lines, one name or several changing, no change, a problem, OK and Cancel), read as the previous
// module. One difference is expected and checked as such: for a single item the old title read "Rename 1 items" and the new one reads "Rename 1 item"; the app
// never opens the sheet for one item (a single item goes through the Save dialog). Needs esbuild and jsdom (setup.sh).
// Usage, from the repo root: node scripts/sandbox/bulkrename-check.mjs <previous bulkrename.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/bulkrename-check.mjs <previous bulkrename.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'br-'));
const build = async (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, loader: { '.css': 'empty' }, logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; if (fails < 8) console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prev, 'old'), B = await build('src/js/bulkrename.js', 'new');
const j = (v) => JSON.stringify(v);

// planRename and summarize
const long = 'x'.repeat(130);
const itemSets = [[{ id: 1, label: 'a.txt' }, { id: 2, label: 'b.txt' }, { id: 3, label: 'c.txt' }], [{ id: 1, label: '' }, { id: 2, label: 'named' }], [{ id: 1, label: long }, { id: 2, label: 'ok' }], [{ id: 1, label: 'IMG 10' }, { id: 2, label: 'IMG 2' }, { id: 3, label: 'img 1' }], []];
const optSets = [{}, { base: 'Holiday' }, { base: 'Trip', numberAt: 'before', sep: 'dash', minDigits: 3, start: 7 }, { base: 'T', order: 'name', sep: 'none' }, { mode: 'text', prefix: 'new ', suffix: ' copy' }, { mode: 'text', prefix: long }, { mode: 'text', prefix: '', suffix: '' },
  { mode: 'replace', find: 'a', replaceWith: 'A' }, { mode: 'replace', find: 'named', replaceWith: '' }, { mode: 'replace', find: '', replaceWith: 'z' }, { mode: 'replace', find: 'IMG', replaceWith: '', matchCase: true }, { base: 'x', caseMode: 'upper' }, { base: 'x', caseMode: 'title' }, { base: 'X', caseMode: 'lower', start: -5 }, { base: 'a', start: 'zz' }];
const probs = new Set();
for (const [si, items] of itemSets.entries()) for (const [oi, o] of optSets.entries()) {
  const pa = A.planRename(items, o), pb = B.planRename(items, o); same(`plan ${si}/${oi}`, j(pa), j(pb));
  const sa = A.summarize(pa), sb = B.summarize(pb); same(`summary ${si}/${oi}`, j(sa), j(sb)); if (sb.problem) probs.add(sb.problem.replace(/x{20,}/, 'xxx…'));
}
same('MAX_NAME', String(A.MAX_NAME), String(B.MAX_NAME));

// the sheet
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const scenario = async (M, count, steps) => {
  const dom = new JSDOM('<!doctype html><body></body>'); globalThis.window = dom.window; globalThis.document = dom.window.document;
  const items = Array.from({ length: count }, (_, i) => ({ id: i + 1, label: steps.labels ? steps.labels[i] ?? `File ${i + 1}.txt` : `File ${i + 1}.txt` }));
  const hooksLog = []; const p = M.askBulkRename({ items, hooks: { open: (f) => { hooksLog.push('open'); globalThis.__finish = f; }, close: () => hooksLog.push('close') } });
  const el = document.querySelector('.bulk-rename'), q = (s) => el.querySelector(s), out = [];
  const snap = (l) => out.push(`${l}: ${q('.br-preview').innerHTML} || ${q('.br-ok').textContent} disabled=${q('.br-ok').disabled}`);
  const set = (sel, v) => { const f = q(sel); if (f.type === 'checkbox') f.checked = v; else f.value = v; f.dispatchEvent(new window.Event(f.tagName === 'SELECT' || f.type === 'checkbox' ? 'change' : 'input', { bubbles: true })); };
  out.push(`open: ${el.outerHTML}`); snap('start');
  for (const [label, f] of steps.list) { f(set, q, el); snap(label); }
  const act = steps.end; let res;
  if (act === 'ok' && q('.br-ok').disabled) { out.push('ok is disabled: Cancel instead'); q('.br-cancel').click(); } else if (act === 'ok') q('.br-ok').click(); else if (act === 'cancel') q('.br-cancel').click(); else globalThis.__finish(null);
  res = await p; out.push(`result: ${j(res)} hooks ${j(hooksLog)} connected=${el.isConnected}`);
  return out.join('\n');
};
const mode = (m) => (set, q, el) => el.querySelector(`.br-mode[data-mode="${m}"]`).click();
const lab = (...l) => ({ labels: l });
const cases = {
  'number, no name': { list: [], end: 'cancel' },
  'number named, 7 items': { list: [['name', (s) => s('.br-base', 'Holiday')], ['digits 3', (s) => s('.br-digits', '3')], ['before + dash', (s) => { s('.br-at', 'before'); s('.br-sep', 'dash'); }], ['underscore', (s) => s('.br-sep', 'underscore')], ['none', (s) => s('.br-sep', 'none')],
    ['by name', (s) => s('.br-order', 'name')], ['start', (s) => s('.br-start', '40')], ['upper', (s) => s('.br-letters', 'upper')], ['lower', (s) => s('.br-letters', 'lower')], ['title', (s) => s('.br-letters', 'title')]], end: 'ok', count: 7 },
  'text mode': { list: [['mode text', mode('text')], ['prefix', (s) => s('.br-prefix', 'new ')], ['suffix', (s) => s('.br-suffix', ' x')], ['both empty', (s) => { s('.br-prefix', ''); s('.br-suffix', ''); }]], end: 'ok' },
  'replace mode': { list: [['mode replace', mode('replace')], ['find', (s) => s('.br-find', 'File')], ['with', (s) => s('.br-with', 'Doc')], ['match case', (s) => s('.br-case', true)], ['find lower', (s) => s('.br-find', 'file')], ['find all', (s) => { s('.br-find', 'File 1.txt'); s('.br-with', ''); }], ['back to number', mode('number')]], end: 'cancel' },
  'one name changes': { labels: ['x', 'y', 'z'], list: [['mode replace', mode('replace')], ['find', (s) => s('.br-find', 'x')], ['with', (s) => s('.br-with', 'X')]], end: 'ok', count: 3 },
  'too long, named': { list: [['text', mode('text')], ['long prefix', (s) => s('.br-prefix', 'p'.repeat(130))]], end: 'cancel' },
  'too long, no old name': { labels: ['', ''], list: [['text', mode('text')], ['long prefix', (s) => s('.br-prefix', 'p'.repeat(130))]], end: 'cancel' },
  'empty, named': { labels: ['abc', 'abd'], list: [['replace', mode('replace')], ['find', (s) => s('.br-find', 'ab')], ['find all', (s) => s('.br-find', 'abc')], ['find both', (s) => s('.br-find', 'ab')]], end: 'cancel' },
  'empty, no old name': { labels: ['', ''], list: [['text', mode('text')]], end: 'cancel' },
  'closed from outside': { list: [['name', (s) => s('.br-base', 'A')]], end: 'outside' },
  'two items': { list: [['name', (s) => s('.br-base', 'A')]], end: 'ok', count: 2 },
  'many items': { list: [['name', (s) => s('.br-base', 'A')]], end: 'ok', count: 12 },
};
let sheetLines = 0; const seen = new Set();
for (const [label, c] of Object.entries(cases)) {
  const count = c.count || 4; const a = await scenario(A, count, c), b = await scenario(B, count, c);
  const la = a.split('\n'), lb = b.split('\n'); same(`${label}: lines`, String(la.length), String(lb.length));
  la.forEach((l, i) => same(`${label}: line ${i}`, l, lb[i])); sheetLines += la.length;
  for (const x of ['and ', ' more', 'No name would change yet.', 'Type a name for the numbered items.', '(empty)', 'Rename 1 item', 'Rename 12 items', 'would get a name that is empty', 'would get a name that is too long', '“An item”']) if (b.includes(x)) seen.add(x);
}
// a single item: the one expected difference
{ const c = { list: [], end: 'cancel' }; const a = (await scenario(A, 1, c)).replace('Rename 1 items', 'Rename 1 item'), b = await scenario(B, 1, c); same('one item (old title corrected)', a, b); }
console.log(`plan cases: ${itemSets.length * optSets.length} | sheet lines compared: ${sheetLines} | texts seen: ${seen.size} of 10`);
console.log('problem sentences:\n ' + [...probs].sort().join('\n '));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/bulkrename.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.bulkrename\.[a-z_]+)'/g)].map((m) => m[1]));
const base = (k) => k.replace(/\.(one|other)$/, '');
same('every table key used', '', [...new Set(Object.keys(EN).filter((k) => k.startsWith('js.bulkrename.')).map(base))].filter((k) => !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => EN[k] === undefined && EN[`${k}.other`] === undefined).join(','));
same('plural pairs', '', ['title', 'rename_n'].filter((k) => EN[`js.bulkrename.${k}.one`] === undefined || EN[`js.bulkrename.${k}.other`] === undefined).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
