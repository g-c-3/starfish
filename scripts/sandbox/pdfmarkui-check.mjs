// pdfmarkui-check.mjs: `pdfmark-ui.js` and `pdfmarkconst.js` after their texts moved to the table (Decision 698): the mark-up bar's markup in every tool and state,
// the form panel, the dialogs and toasts of editing, saving and leaving, compared character for character with the previous modules (the mark limit is set to 3 so the limit message is reached; the export is stubbed,
// the canvas and the picture decoder are stubbed). Then, in a test language: the bar and the stamp words follow it, a stamp chosen earlier is kept as text,
// and a stamp already placed is not changed by a later language choice. Needs esbuild and jsdom.
// Usage, from the repo root: node scripts/sandbox/pdfmarkui-check.mjs <previous pdfmark-ui.js> <previous pdfmarkconst.js>
import fs from 'fs'; import os from 'os'; import path from 'path';
import { build } from 'esbuild'; import { JSDOM } from 'jsdom';
const [pu, pc] = process.argv.slice(2);
if (!pc) { console.log('usage: node scripts/sandbox/pdfmarkui-check.mjs <previous pdfmark-ui.js> <previous pdfmarkconst.js>'); process.exit(2); }
const o = fs.mkdtempSync(path.join(os.tmpdir(), 'pmu-'));
fs.copyFileSync(pu, 'src/js/_old_pdfmark-ui.js'); fs.copyFileSync(pc, 'src/js/_old_pdfmarkconst.js');
fs.writeFileSync(`${o}/stub.js`, `export async function inspectPdf() { return globalThis.__info; }\nexport async function applyMarkup() { return globalThis.__apply; }\n`);
const abs = (f) => path.resolve('src/js', f);
for (const [n, ui] of [['old', '_old_pdfmark-ui.js'], ['new', 'pdfmark-ui.js']]) {
  fs.writeFileSync(`src/js/_entry_${n}.js`, `export { mountMarkup } from './${ui}';\nexport { LANGS, setLanguage } from './i18n.js';\n`);
  await build({ entryPoints: [`src/js/_entry_${n}.js`], bundle: true, format: 'esm', platform: 'node', outfile: `${o}/${n}.mjs`, logLevel: 'error', packages: 'external', loader: { '.css': 'empty' },
    plugins: [{ name: 'p', setup(b) {
      b.onResolve({ filter: /pdfmark\.js$/ }, () => ({ path: `${o}/stub.js` }));
      b.onResolve({ filter: /pdfmarkconst\.js$/ }, (a) => ({ path: abs(n === 'old' ? '_old_pdfmarkconst.js' : 'pdfmarkconst.js') }));
      b.onLoad({ filter: /pdfmarkconst\.js$/ }, (a) => ({ contents: fs.readFileSync(a.path, 'utf8').replace('const MAX_MARKS = 2000;', 'const MAX_MARKS = 3;'), loader: 'js', resolveDir: path.dirname(a.path) })); // a small limit, so the limit message is reached
    } }] });
  fs.unlinkSync(`src/js/_entry_${n}.js`);
}
fs.unlinkSync('src/js/_old_pdfmark-ui.js'); fs.unlinkSync('src/js/_old_pdfmarkconst.js');
const realST = globalThis.setTimeout;
const tick = (ms = 5) => new Promise((r) => realST(r, ms));
async function run(name, extra) {
  const dom = new JSDOM('<body><div id="body"><div class="pdf-tools"></div></div><button id="sv" class="hidden"></button></body>', { pretendToBeVisual: true });
  const w = dom.window; globalThis.window = w; globalThis.document = w.document;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.requestAnimationFrame = (f) => realST(f, 0); globalThis.cancelAnimationFrame = () => {};
  globalThis.setTimeout = (f, ms, ...a) => realST(f, ms > 100 ? 0 : ms, ...a);
  w.HTMLCanvasElement.prototype.getContext = () => ({ measureText: (s) => ({ width: s.length * 60 }), drawImage() {} });
  w.HTMLCanvasElement.prototype.toBlob = (cb) => cb(null);
  globalThis.createImageBitmap = async () => ({ width: 10, height: 10, close() {} });
  globalThis.Blob = w.Blob;
  const m = await import(`${o}/${name}.mjs?${Math.random()}`);
  const log = [], toasts = [], asked = [];
  let yesno = [];
  const body = document.getElementById('body');
  const ctx = { isVault: false, loadBytes: async () => new Uint8Array(4), pickImage: async () => new Uint8Array(4), save: async () => 'Doc.pdf',
    askText: async (q) => { asked.push(JSON.stringify(q)); return 'Hello'; }, askYesNo: async (q) => { asked.push(JSON.stringify(q)); return yesno.shift(); },
    toast: (t) => toasts.push(String(t)), onActivity() {}, closeViewer() { toasts.push('[closeViewer]'); }, saveButton: document.getElementById('sv') };
  const pg = () => { const d = document.createElement('div'); document.body.append(d); return d; };
  const view = { pageEls: () => [pg(), pg()] };
  for (const [xfa, fields] of [[true, [{ name: 'A', kind: 'text', value: '', readOnly: false }, { name: 'B', kind: 'check', value: false, readOnly: false }, { name: 'C', kind: 'choice', value: '', options: ['x', 'y'], readOnly: false }]], [false, []]]) {
    globalThis.__info = { fields, xfa }; globalThis.__apply = { bytes: new Uint8Array(2), textChanged: true, failedFields: [1, 2] };
    body.innerHTML = '<div class="pdf-tools"></div>'; document.querySelectorAll('body > div:not(#body)').forEach((d) => d.remove());
    const mk = m.mountMarkup(body, view, ctx);
    const snap = (l) => log.push(`${l}\n${body.innerHTML}\n${[...document.querySelectorAll('.pdf-mark-layer')].map((x) => x.innerHTML).join('~')}`);
    const click = async (sel) => { const b = body.querySelector(sel); if (!b) { log.push('missing ' + sel); return; } b.click(); await tick(); };
    snap('mounted'); await click('.pdf-mark-btn'); for (let i = 0; i < 100 && !document.querySelector('.pdf-mark-layer'); i++) await tick(10); if (!document.querySelector('.pdf-mark-layer')) { console.log('start did not finish; toasts:', toasts.join('|'), '| html:', body.innerHTML.slice(0, 300)); process.exit(1); } snap('menu');
    const tap = async (n = 0, ms = 5) => { const r = document.querySelectorAll('.pdf-mark-layer')[n]; const ev = (t) => { const e = new w.MouseEvent(t, { bubbles: true }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'touch' }); return e; }; r.dispatchEvent(ev('pointerdown')); r.dispatchEvent(ev('pointerup')); await tick(ms); };
    for (const tool of ['highlight', 'text', 'draw', 'stamp', 'sign']) {
      await click(`[data-tool="${tool}"]`); snap('tool ' + tool);
      if (tool === 'text' || tool === 'stamp' || tool === 'sign') { await tap(); snap('after tap ' + tool); }
      if (tool === 'text') { await click('[data-act="edittext"]'); }
      if (tool === 'stamp') {
        for (const sh of ['round', 'oval', 'circle']) { await click(`[data-shape="${sh}"]`); snap('shape ' + sh); }
        await click('[data-stamp="Paid"]'); snap('stamp Paid'); await click('[data-act="custom"]'); snap('custom stamp'); await click('[data-act="edittext"]');
        for (const a of ['smaller', 'bigger', 'dup', 'del']) { await click(`[data-act="${a}"]`); }
        snap('after actions');
      }
      if (tool === 'sign') { await click('[data-act="pick"]'); const rg = body.querySelector('input[type="range"]'); if (rg) { rg.value = '50'; rg.dispatchEvent(new w.Event('input')); snap('opacity 50'); } }
      await click('[data-act="undo"]'); await click('[data-act="redo"]');
      await click('[data-act="back"]');
    }
    if (fields.length) { await click('[data-act="form"]'); snap('form open'); const inp = body.querySelector('input[type="text"]'); if (inp) inp.value = 'zz'; await click('.pdf-mk-form-done'); snap('form closed'); }
    await click('[data-tool="stamp"]');
    for (let i = 0; i < 6; i++) await tap();
    log.push('toasts so far ' + toasts.join('|')); toasts.length = 0;
    await click('[data-act="close"]');
    yesno = ['extra', true, true]; log.push('leave ' + (await mk.closeTop())); log.push('after leave ' + toasts.join('|'));
    yesno = [true, true]; globalThis.__apply = { bytes: new Uint8Array(2), textChanged: false, failedFields: [1] };
    await click('.pdf-mark-btn'); await tap();
    await click('.pdf-mark-btn'); yesno = [true, false]; await mk.closeTop().catch(() => {});
    yesno = [true]; await click('.pdf-mark-btn'); await tap(); globalThis.__apply = { bytes: new Uint8Array(2), textChanged: true, failedFields: [] }; yesno = [true, true];
    document.getElementById('sv').click(); await tick(20);
    globalThis.__info = null; yesno = []; body.innerHTML = '<div class="pdf-tools"></div>'; const mk2 = m.mountMarkup(body, view, ctx); await click('.pdf-mark-btn'); await tick(); // start fails
    log.push('asked\n' + asked.join('\n')); log.push('toasts\n' + toasts.join('|')); asked.length = 0; toasts.length = 0;
    mk.destroy(); mk2.destroy();
  }
  return { log: log.join('\n#\n'), m };
}
const a = (await run('old')).log, rn = await run('new'), b = rn.log;
for (const k of ['Limit of 3', 'Saved to Doc.pdf', 'Note: ', 'Could not start editing', 'Could not use that image', 'The picture could not be converted', 'Save your edits?', 'Stamp text', 'Opacity', 'Form fields', 'This form uses a format']) console.log(a.includes(k) ? 'reached' : 'NOT REACHED', k);
console.log(a === b ? `identical (${a.length} chars compared)` : 'DIFFERENT');
let bad = a !== b;
if (bad) { const x = a.split('\n#\n'), y = b.split('\n#\n'); let k = 0; x.forEach((p, i) => { if (p !== y[i] && k++ < 3) console.log('part', i, '\n', p.slice(0, 700), '\n', (y[i] || '').slice(0, 700)); }); }
// test language
const { LANGS, setLanguage } = rn.m;
const en = LANGS.en.table, xx = {};
for (const [k, v] of Object.entries(en)) xx[k] = k.startsWith('js.pdfmark') ? `«${v}»` : v;
LANGS.xx = { name: 'Test', dir: 'ltr', table: xx };
const dom = new JSDOM('<body><div id="body"><div class="pdf-tools"></div></div></body>', { pretendToBeVisual: true }); const w = dom.window;
globalThis.window = w; globalThis.document = w.document;
w.HTMLCanvasElement.prototype.getContext = () => ({ measureText: (s) => ({ width: s.length * 60 }) });
globalThis.__info = { fields: [], xfa: false };
setLanguage('xx');
const body = document.getElementById('body'); const asked = [];
const mk = rn.m.mountMarkup(body, { pageEls: () => { const d = document.createElement('div'); document.body.append(d); return [d]; } }, { isVault: false, loadBytes: async () => new Uint8Array(1), pickImage: async () => null, save: async () => 'x', askText: async (q) => { asked.push(q); return 'Hi'; }, askYesNo: async () => false, toast() {}, onActivity() {}, closeViewer() {}, saveButton: null });
body.querySelector('.pdf-mark-btn').click(); await tick(20);
const chk = (label, ok) => { if (!ok) { bad = true; console.log('FAIL', label); } else console.log('ok  ', label); };
chk('menu in the test language', body.innerHTML.includes('«Highlight»') && body.innerHTML.includes('«Close»'));
body.querySelector('[data-tool="stamp"]').click(); await tick();
chk('stamp words and shapes in the test language', body.innerHTML.includes('«Approved»') && body.innerHTML.includes('«Rectangle»') && body.innerHTML.includes('aria-label="«yellow»"') === false);
chk('default stamp is the first word of the list', /pdf-mk-chip on"[^>]*>«Approved»|data-stamp="«Approved»" class="pdf-mk-chip on"/.test(body.innerHTML));
const layer = document.querySelector('.pdf-mark-layer');
const ev = (t) => { const e = new w.MouseEvent(t, { bubbles: true }); Object.defineProperty(e, 'pointerId', { value: 1 }); Object.defineProperty(e, 'pointerType', { value: 'touch' }); return e; };
layer.dispatchEvent(ev('pointerdown')); layer.dispatchEvent(ev('pointerup')); await tick();
setLanguage('en'); body.querySelector('[data-act="back"]').click(); await tick(); body.querySelector('[data-tool="stamp"]').click(); await tick();
chk('after switching back, the earlier stamp shows as custom text and the list is English', body.innerHTML.includes('“«Approved»”') && body.innerHTML.includes('>Approved<') && !body.innerHTML.includes('«Rectangle»'));
mk.destroy();
console.log(bad ? 'FAIL' : 'all checks pass'); process.exit(bad ? 1 : 0);
