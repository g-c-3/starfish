// xlsxcalc.js — the four messages after they moved to the table (Decision 654): parse and run over valid, unreadable, unsupported and too large formulas
// and 500 pseudo-random ones, the error text and its flags, and the function list, read as the previous module. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/xlsxcalc-check.mjs <previous xlsxcalc.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/xlsxcalc-check.mjs <previous xlsxcalc.js>'); process.exit(2); }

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

const A = await build(prev, 'old'), B = await build('src/js/xlsxcalc.js', 'new');
const j = (v) => JSON.stringify(v);
const ctx = { sheet: 'S', has: (s) => s === 'S' || s === 'Other', cell: (s, r, c) => (r * 7 + c) % 11 };
const go = (M, f) => { try { return j(f(M)); } catch (e) { return `throw ${e.constructor.name}: ${e.message} office=${e.office} unsupported=${e.unsupported}`; } };
const fixed = ['1+2', 'SUM(A1:B3)', 'IF(A1>2,"big","small")', '"a"&"b"', 'TRUE', 'false', '50%', '-A1^2', 'AVERAGE(A1:A4)*2', 'MAX(1,,3)', 'Other!A1+1', "'My sheet'!B2", '#REF!', 'A:A', '1:1',
  '', ' ', '1+', '(', '(1', '1)', '"abc', '1 2', 'A1:', '#', '@', '1+*2', ',', 'SUM(', 'SUM(1,', 'SUM(1 2)', '1..2', '$', '=1',
  'FOO', 'hello+1', 'x', 'Total*2', 'FOOBAR(1)', 'XLOOKUP(1,2,3)', 'sumifs(A1:A3,B1:B3,1)', 'LET(a,1,a)', 'NOW()', 'SUM(Foo)',
  'A1:XFD1048576', 'SUM(A1:XFD1048576)', 'SUM(A:XFD)', 'A1:ZZZ9', 'SUM(A1:Z9999)', 'SUM(A1:A199999)', 'SUM(A1:A200001)', 'Z9:A1', 'B1048577', 'XFE1'];
const seed0 = 99; let seed = seed0; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
const pieces = ['1', '2.5', 'A1', 'B2:C4', '"s"', '+', '-', '*', '/', '^', '&', '%', '(', ')', ',', '=', '<>', 'SUM', 'IF', 'FOO', 'bar', 'TRUE', '#N/A', ' ', 'A:B', 'XFD1048576', '@', '"'];
const srcs = fixed.slice(); for (let i = 0; i < 500; i++) { let s = ''; for (let k = rnd() % 8; k >= 0; k--) s += pieces[rnd() % pieces.length]; srcs.push(s); }
const seen = new Set();
for (const s of srcs) {
  const a = go(A, (M) => M.parse(s)), b = go(B, (M) => M.parse(s)); same(`parse ${j(s)}`, a, b);
  if (b.startsWith('throw')) seen.add(b.replace(/FOO\w*|BAR\w*|HELLO|X|TOTAL|SUMIFS|XLOOKUP|LET|NOW|[a-z]+/gi, (w) => w).slice(0, 80));
  else same(`run ${j(s)}`, go(A, (M) => M.run(M.parse(s), ctx)), go(B, (M) => M.run(M.parse(s), ctx)));
}
same('FUNCTIONS', j(A.FUNCTIONS), j(B.FUNCTIONS));
const msgs = new Set(); for (const s of srcs) { const r = go(B, (M) => M.parse(s)); const m = /^throw CalcError: (.*) office/.exec(r); if (m) msgs.add(m[1].replace(/The (name|function) \S+/, 'The $1 X')); }
console.log('formulas:', srcs.length, '| messages reached:\n ' + [...msgs].sort().join('\n '));
await keysCheck('xlsxcalc', 'src/js/xlsxcalc.js'); finish();
