// pdfpages-ui.js — the texts of the PDF page tools after they moved to the table (Decision 658): the editor's markup through opening, selecting (the Extract
// count), rotating, moving, deleting down to the last page, resetting, Save copy and Extract (the names given to the saved copies and the messages), Split (the
// prompt, a bad range, too many parts, one part, several, a failure part-way), a failure to open, and Close with and without the Discard question, read as the
// previous module. The page editing, the viewer and the dialogs are stubbed. Needs esbuild and jsdom (setup.sh).
// Usage, from the repo root: node scripts/sandbox/pdfpagesui-check.mjs <previous pdfpages-ui.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/pdfpagesui-check.mjs <previous pdfpages-ui.js>'); process.exit(2); }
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
  b.onResolve({ filter: /^\.\/pdfpages\.js$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ loader: 'js', contents: `const m = () => globalThis.__pp;
export const inspectPages = async () => { if (m().inspectThrows) throw m().inspectThrows; return { pages: m().pages }; };
export const applyPagePlan = async (bytes, spec) => { m().log.push(['plan', spec]); if (m().applyThrows && (m().applyFailsAt === undefined || m().applyFailsAt === m().applies++)) throw m().applyThrows; return { bytes: new Uint8Array(2) }; };
export const parseRanges = (text, n) => m().ranges(text, n);` })); } };
const A = await build(prev, 'old', { plugins: [stub] }), B = await build('src/js/pdfpages-ui.js', 'new', { plugins: [stub] });
const scenario = async (M) => {
  page(); const out = [], toasts = []; const body = document.createElement('div'); body.innerHTML = '<div class="pdf-tools"></div>'; document.body.appendChild(body);
  globalThis.__pp = { log: [], pages: 4, applies: 0, ranges: () => ({ ranges: [[1, 2], [3, 4]] }) }; let asked = [], discard = true, askAnswer = '1-2, 3-4', pick = null;
  const view = { attachThumbnails: (hold, o) => { for (let i = 0; i < globalThis.__pp.pages; i++) { const d = document.createElement('div'); d.className = 'th'; hold.appendChild(d); } pick = o.onPick; return { destroy: () => globalThis.__pp.log.push('thumbs off') }; } };
  const ctx = { isVault: false, loadBytes: async () => new Uint8Array(1), save: async (b, o) => `copy (${o.suffix}).pdf`, askText: async (o) => { asked.push(o); return askAnswer; }, askDiscard: async () => discard, toast: (m, sticky) => toasts.push(sticky ? `${m} [sticky]` : m), onActivity: () => {} };
  const tools = M.mountPageTools(body, view, ctx); const q = (s) => body.querySelector(s), snap = (l) => out.push(`${l}: ${body.innerHTML.replace(/ style="[^"]*"/g, '')} || toasts ${j(toasts)} || asked ${j(asked)}`);
  const go = async (sel, i = 0) => { body.querySelectorAll(sel)[i].click(); await wait(15); };
  snap('mounted'); await go('.pdf-pg-btn'); snap('opened'); pick(2); snap('page 2 selected'); pick(3); snap('pages 2, 3 selected');
  await go('.pdf-pg [data-act="rot-l"]', 0); await go('.pdf-pg [data-act="rot-r"]', 1); await go('.pdf-pg [data-act="right"]', 0); await go('.pdf-pg [data-act="left"]', 2); snap('rotated and moved');
  await go('.pdf-pg-foot [data-act="extract"]'); snap('extract two'); pick(2); pick(3); pick(1); await go('.pdf-pg-foot [data-act="extract"]'); snap('extract one');
  globalThis.__pp.applyThrows = new Error('boom'); await go('.pdf-pg-foot [data-act="save"]'); snap('save fails'); globalThis.__pp.applyThrows = Object.assign(new Error('This PDF is protected.'), { code: 'encrypted' }); await go('.pdf-pg-foot [data-act="extract"]'); snap('save encrypted'); globalThis.__pp.applyThrows = null;
  askAnswer = '1-2, 3-4'; await go('.pdf-pg-foot [data-act="split"]'); snap('split two');
  globalThis.__pp.ranges = () => ({ ranges: [[1, 4]] }); await go('.pdf-pg-foot [data-act="split"]'); snap('split one');
  globalThis.__pp.ranges = () => ({ ranges: [[1, 2], [3, 4]] }); globalThis.__pp.applyThrows = new Error('late'); globalThis.__pp.applyFailsAt = 1; globalThis.__pp.applies = 0; await go('.pdf-pg-foot [data-act="split"]'); snap('split fails part-way'); globalThis.__pp.applyThrows = null;
  globalThis.__pp.ranges = () => ({ error: 'Bad range.' }); await go('.pdf-pg-foot [data-act="split"]'); snap('split bad range'); globalThis.__pp.ranges = () => ({ ranges: Array.from({ length: 21 }, (_, i) => [1, 1]) }); await go('.pdf-pg-foot [data-act="split"]'); snap('split too many');
  askAnswer = ''; await go('.pdf-pg-foot [data-act="split"]'); snap('split cancelled'); askAnswer = '1';
  await go('.pdf-pg-foot [data-act="reset"]'); snap('reset'); for (let i = 0; i < 4; i++) await go('.pdf-pg [data-act="del"]', 0); snap('deleted down'); await go('.pdf-pg-foot [data-act="reset"]');
  await go('.pdf-pg [data-act="del"]', 0); discard = false; await go('.pdf-pg-head [data-act="close"]'); snap('close refused'); discard = true; await go('.pdf-pg-head [data-act="close"]'); snap('closed'); out.push(`closeTop ${await tools.closeTop()}`);
  globalThis.__pp.pages = 1; await go('.pdf-pg-btn'); snap('one page document'); await go('.pdf-pg-head [data-act="close"]');
  globalThis.__pp.inspectThrows = new Error('cannot read'); await go('.pdf-pg-btn'); snap('open fails'); globalThis.__pp.inspectThrows = Object.assign(new Error('Needs a password.'), { code: 'encrypted' }); await go('.pdf-pg-btn'); snap('open encrypted');
  tools.destroy(); out.push(`log ${j(globalThis.__pp.log.map((e) => (Array.isArray(e) ? [e[0], e[1].length] : e)))}`); return out.join('\n');
};
const a = await scenario(A), b = await scenario(B); const la = a.split('\n'), lb = b.split('\n');
same('line count', String(la.length), String(lb.length)); la.forEach((l, i) => same(`line ${i}: ${l.slice(0, 40)}`, l, lb[i]));
const seen = ['Edit pages', '3 of 4 pages', 'Extract (2)', 'Extract (1)', 'At least one page must stay.', 'Could not save: boom', 'Saved as copy (', 'Saving…', 'Split pages', 'Each range becomes its own PDF.', 'At most 20 parts at a time.', 'Saving part 1 of 2…', 'Saved 2 PDFs.', 'Saved 1 PDF.', 'Saved 1 of 2.', 'Could not open page tools: cannot read', 'Needs a password.', 'Tap a page to select it.', 'Save copy', 'Rotate left', '1 of 1 pages'].filter((x) => b.includes(x));
console.log('lines compared:', la.length, '| texts seen:', seen.length, 'of 21'); if (seen.length < 21) console.log('missing:', ['Edit pages', '3 of 4 pages', 'Extract (2)', 'Extract (1)', 'At least one page must stay.', 'Could not save: boom', 'Saved as copy (', 'Saving…', 'Split pages', 'Each range becomes its own PDF.', 'At most 20 parts at a time.', 'Saving part 1 of 2…', 'Saved 2 PDFs.', 'Saved 1 PDF.', 'Saved 1 of 2.', 'Could not open page tools: cannot read', 'Needs a password.', 'Tap a page to select it.', 'Save copy', 'Rotate left', '1 of 1 pages'].filter((x) => !b.includes(x)).join(' | '));
{ const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js'))); const src = fs.readFileSync('src/js/pdfpages-ui.js', 'utf8');
  const used = new Set([...src.matchAll(/'(js\.pdfpagesui\.[a-z_]+)'/g)].map((m) => m[1])); const base = (k) => k.replace(/\.(one|other)$/, '');
  same('every table key used', '', [...new Set(Object.keys(EN).filter((k) => k.startsWith('js.pdfpagesui.')).map(base))].filter((k) => !used.has(k)).join(','));
  same('every key used exists', '', [...used].filter((k) => EN[k] === undefined && EN[`${k}.other`] === undefined).join(','));
  same('plural pair', '', ['saved_pdfs'].filter((k) => EN[`js.pdfpagesui.${k}.one`] === undefined || EN[`js.pdfpagesui.${k}.other`] === undefined).join(',')); } finish();
