// rtfrender.js — the two texts after they moved to the table (Decision 653): the page built from many RTF sources (empty, text only, a picture, tables,
// escapes, skipped groups, 300 pseudo-random ones) reads as the previous module's, markup included. Needs esbuild and jsdom (setup.sh).
// Usage, from the repo root: node scripts/sandbox/rtfrender-check.mjs <previous rtfrender.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/rtfrender-check.mjs <previous rtfrender.js>'); process.exit(2); }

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

const A = await build(prev, 'old'), B = await build('src/js/rtfrender.js', 'new');
page();
const srcs = ['', '{\\rtf1}', '{\\rtf1 }', '{\\rtf1\\ansi Hello \\b bold\\b0 world\\par Next}', '{\\rtf1 {\\pict\\pngblip 89504e47}}', '{\\rtf1 before {\\pict abc} after}', '{\\rtf1 {\\fonttbl{\\f0 Arial;}}{\\colortbl;}}',
  '{\\rtf1 \\trowd\\cellx1000\\cellx2000 A\\cell B\\cell\\row}', '{\\rtf1 caf\\\'e9 \\u233? \\bullet\\endash x}', '{\\rtf1 {\\header skipped}}', '{\\rtf1 \\par\\par}', 'not rtf at all', '{\\rtf1 {\\*\\generator x}}'];
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
const pieces = ['{', '}', '\\par', '\\b', '\\b0', '\\pict', '\\cell', '\\row', '\\trowd', '\\bullet', 'text ', ' ', '\\\'41', '\\u65?', '\\fonttbl', '\\*', '\\ansicpg1252', 'word'];
for (let i = 0; i < 300; i++) { let s = '{\\rtf1'; for (let k = rnd() % 20; k >= 0; k--) s += pieces[rnd() % pieces.length]; srcs.push(s + (rnd() % 3 ? '}' : '')); }
const seen = new Set();
for (const s of srcs) { const run = (M) => { try { return M.renderRtf(s).outerHTML; } catch (e) { return `throw ${e.message}`; } }; const a = run(A), b = run(B); same(`rtf ${JSON.stringify(s).slice(0, 50)}`, a, b); if (b.includes('no readable text')) seen.add('no text'); if (b.includes('[picture]')) seen.add('picture'); }
console.log('sources:', srcs.length, '| texts reached:', [...seen].join(', '));
await keysCheck('rtfrender', 'src/js/rtfrender.js'); finish();
