// office-pdf.js — the one message after it moved to the table (Decision 653): a page whose picture cannot be turned into a JPEG ends in the same error text,
// and one that can returns the same bytes, read as the previous module. The browser's drawing is stubbed. Needs esbuild and jsdom (setup.sh).
// Usage, from the repo root: node scripts/sandbox/officepdf-check.mjs <previous office-pdf.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/officepdf-check.mjs <previous office-pdf.js>'); process.exit(2); }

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

const A = await build(prev, 'old'), B = await build('src/js/office-pdf.js', 'new');
const run = async (M, blob) => {
  const dom = page(); globalThis.XMLSerializer = dom.window.XMLSerializer; globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
  globalThis.Image = class { set src(v) { this._s = v; } async decode() {} };
  const real = document.createElement.bind(document);
  document.createElement = (tag) => (tag === 'canvas' ? { width: 0, height: 0, getContext: () => ({ fillRect() {}, drawImage() {}, set fillStyle(v) {} }), toBlob: (cb) => cb(blob) } : real(tag));
  const node = document.createElement('div'); node.textContent = 'page'; document.body.appendChild(node);
  try { const r = await M.nodeToJpeg(node, 200, 100, 2, 0.8); return `ok ${Array.from(r).join(',')}`; } catch (e) { return `throw ${e.message}`; }
};
const cases = [['no blob', null], ['blob', new Blob([new Uint8Array([1, 2, 3, 250])])], ['empty blob', new Blob([])]];
const seen = [];
for (const [label, blob] of cases) { const a = await run(A, blob), b = await run(B, blob); same(label, a, b); seen.push(b); }
console.log('outcomes:', seen.join(' | '));
await keysCheck('officepdf', 'src/js/office-pdf.js'); finish();
