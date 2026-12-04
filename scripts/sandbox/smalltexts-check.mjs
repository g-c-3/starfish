// gauth-browser.js, pdfmark.js and office-pages.js after their texts moved to the table (Decision 663): the sign-in refusal, the two mark-up
// refusals and every note of the paginators, compared character for character with the previous modules. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/smalltexts-check.mjs <previous gauth-browser.js> <previous pdfmark.js> <previous office-pages.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';

const [pg, pm, po] = process.argv.slice(2);
if (!po) { console.log('usage: node scripts/sandbox/smalltexts-check.mjs <previous gauth-browser.js> <previous pdfmark.js> <previous office-pages.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'st-'));
const stubs = {
  '@capacitor/app': `export const App = { addListener() {}, async getLaunchUrl() { return null; } };`,
  '@capacitor/core': `export const CapacitorHttp = { async post() { return { status: 500, data: {} }; } };`,
};
const plugin = { name: 'stubs', setup(b) {
  b.onResolve({ filter: /^@capacitor\/(app|core)$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.path], loader: 'js', resolveDir: process.cwd() }));
} };
const build = async (file, name, src) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, plugins: [plugin], logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const j = (v) => JSON.stringify(v);
globalThis.window = Object.assign(new EventTarget(), { localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} } });
globalThis.localStorage = globalThis.window.localStorage;

// Sign-in with no client id in the build.
const G = [await build(pg, 'gold'), await build('src/js/gauth-browser.js', 'gnew')];
const gr = await Promise.all(G.map(async (M) => j(await M.browserSignIn())));
same('browser sign-in refused', gr[0], gr[1]); console.log('sign-in:', gr[1]);

// Mark-up: too many marks, and a PDF that has a password.
const { MAX_MARKS } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/pdfmarkconst.js')));
const encrypted = new TextEncoder().encode(['%PDF-1.4', '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj', '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj', '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 100 100]>>endobj',
  '4 0 obj<</Filter/Standard/V 1/R 2/O(aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa)/U(bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb)/P -4>>endobj', 'trailer<</Root 1 0 R/Size 5/Encrypt 4 0 R>>', '%%EOF'].join('\n'));
const M2 = [await build(pm, 'mold'), await build('src/js/pdfmark.js', 'mnew')];
const out = async (f) => { try { const r = await f(); return 'ok ' + (r && r.bytes ? 'bytes' : j(r)); } catch (e) { return `throw ${e.message} ${e.code || ''}`; } };
const marks = Array.from({ length: MAX_MARKS + 1 }, () => ({ type: 'text', page: 0, x: 0.1, y: 0.1, text: 'a' }));
const mr = await Promise.all(M2.map(async (M) => [await out(() => M.applyMarkup(encrypted, marks)), await out(() => M.applyMarkup(encrypted, [])), await out(() => M.inspectPdf(encrypted))].join(' | ')));
same('mark-up refusals', mr[0], mr[1]); console.log('mark-up:', mr[1]);
same('mark-up: both refusals reached', 'true', String(/Too many marks/.test(mr[1]) && /without a password/.test(mr[1])));

// Paginators: the note under the page count.
const P2 = [await build(po, 'pold'), await build('src/js/office-pages.js', 'pnew')];
const para = (lrb) => ({ t: 'p', runs: lrb ? [{ text: 'a', lrb: true }, { text: 'b' }] : [{ text: 'b' }], pr: {} });
const page = { h: 800, t: 50, b: 50 };
const env = { measure: (blocks) => blocks.map((b, i) => ({ top: i * 20, bottom: i * 20 + 20, lh: 16 })), cut: () => ({ offset: 0, bottom: 0 }) };
const notes = new Set();
for (const stored of [undefined, 1, 2, 3, 7]) {
  const model = { blocks: [para(true), para(true), para(false)], page, sections: null, storedPages: stored };
  const a = P2[0].paginate(model), b = P2[1].paginate(model); same(`paginate stored=${stored}`, j(a && [a.total, a.note]), j(b && [b.total, b.note])); notes.add(b && b.note);
  const model2 = { blocks: [para(false), para(false)], page, sections: null, storedPages: stored };
  const c = P2[0].paginateAuto(model2, env), d = P2[1].paginateAuto(model2, env); same(`paginateAuto stored=${stored}`, j(c && [c.total, c.note]), j(d && [d.note, d.total].reverse())); notes.add(d && d.note);
}
console.log('notes reached:', notes.size);
same('all three kinds of note reached', 'true', String([...notes].some((x) => /follow the file/.test(x)) && [...notes].some((x) => /estimated from the text\./.test(x)) && [...notes].some((x) => /estimated from the text:/.test(x))));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
for (const [f, pre] of [['gauth-browser.js', 'js.gauthbrowser.'], ['pdfmark.js', 'js.pdfmark.'], ['office-pages.js', 'js.officepages.']]) {
  const src = fs.readFileSync(`src/js/${f}`, 'utf8'); const used = new Set([...src.matchAll(new RegExp(`'(${pre.replace(/\./g, '\\.')}[a-z_]+)'`, 'g'))].map((m) => m[1]));
  same(`${f}: every table key used`, '', Object.keys(EN).filter((k) => k.startsWith(pre) && !used.has(k)).join(','));
  same(`${f}: every key used exists`, '', [...used].filter((k) => EN[k] === undefined).join(','));
}
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
