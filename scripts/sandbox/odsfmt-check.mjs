// odsfmt.js — the one message after it moved to the table (Decision 649): toOdf and fromOdf over many format codes, the error text
// and its office flag, read as the previous module. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/odsfmt-check.mjs <previous odsfmt.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/odsfmt-check.mjs <previous odsfmt.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ods-'));
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prev, 'old'), B = await build('src/js/odsfmt.js', 'new');
const j = (v) => JSON.stringify(v);
const run = (M, f) => { try { return j(f(M)); } catch (e) { return `throw ${e.constructor.name === 'FormatError' ? 'FormatError' : e.constructor.name}: ${e.message} office=${e.office}`; } };
const codes = ['0', '0.00', '#,##0', '#,##0.00', '0%', '0.0%', '"$"#,##0.00', '#,##0 "kg"', '\\$0', '0 \\%', '@', 'yyyy-mm-dd', 'dd/mm/yyyy', 'd mmm yy', 'dddd, d mmmm yyyy', 'ddd', 'hh:mm', 'hh:mm:ss', 'h:mm AM/PM', 'h:mm A/P', 'm/d/yy h:mm', 'mm:ss', 'yyyy "Q"', 'mmmm', 'm', '0;-0', '0.00;[Red]-0.00', '', '   ', 'General', '[Red]0', '0.0E+00', '# ?/?', '"open', 'abc', '0\\', 'dd"x', '*0', '_0', '$#,##0', '0.00 "€"', 'yy', 'D', 'H:M:S', 'hh:mm:ss.000', '#', '.5', '0,0', '#,#'];
for (const c of codes) same(`toOdf ${j(c)}`, run(A, (M) => M.toOdf(c)), run(B, (M) => M.toOdf(c)));
for (const c of [null, undefined, 12, 0]) same(`toOdf ${j(c)}`, run(A, (M) => M.toOdf(c)), run(B, (M) => M.toOdf(c)));
// round trip: fromOdf over every parsed code
let rounds = 0;
for (const c of codes) { let o; try { o = A.toOdf(c); } catch { continue; } rounds++;
  same(`fromOdf ${j(c)}`, run(A, (M) => M.fromOdf(o.tag, o.parts)), run(B, (M) => M.fromOdf(o.tag, o.parts))); }
for (const [tag, parts] of [['number-style', [{ n: 'bogus' }]], ['date-style', []], ['text-style', [{ n: 'text-content' }]], ['percentage-style', [{ n: 'number', dec: 1, min: 1 }, { n: 'text', t: '%' }]], ['number-style', [{ n: 'text', t: 'a"b' }, { n: 'number', min: 3, group: true, dec: 2 }]]])
  same(`fromOdf ${tag}`, run(A, (M) => M.fromOdf(tag, parts)), run(B, (M) => M.fromOdf(tag, parts)));
same('FormatError class', typeof A.FormatError, typeof B.FormatError);
same('FormatError text', new A.FormatError().message, new B.FormatError().message);
same('FormatError office', j(new A.FormatError().office), j(new B.FormatError().office));
console.log(`round trips run: ${rounds}`);
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/odsfmt.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.odsfmt\.[a-z_]+)'/g)].map((m) => m[1]));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.odsfmt.') && !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
