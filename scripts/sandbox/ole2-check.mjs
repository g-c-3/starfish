// ole2.js — the container reader's two messages after they moved to the table (Decision 645): for bytes that are not a container, for
// headers with impossible sector sizes, and for 600 headers filled by a fixed pseudo-random sequence (so the damaged-file checks at the
// FAT, the chain, the directory and the end of the data are reached), the outcome (the message, or the stream names) reads as the previous
// module. Needs esbuild (setup.sh). Usage, from the repo root: node scripts/sandbox/ole2-check.mjs <previous ole2.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/ole2-check.mjs <previous ole2.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ole-'));
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; if (fails < 8) console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prev, 'old'), B = await build('src/js/ole2.js', 'new');
const SIG = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
// The counts of FAT and DIFAT sectors are kept small: a header that claims billions of them keeps the reader busy for seconds and ends in a raw range error, which is not what this check is about.
const make = (len, shift, mini, fill) => { const b = new Uint8Array(len); for (let i = 0; i < len; i++) b[i] = fill(i); SIG.forEach((v, i) => { b[i] = v; }); b[30] = shift & 255; b[31] = shift >> 8; b[32] = mini & 255; b[33] = mini >> 8;
  const dv = new DataView(b.buffer); if (len >= 76) { dv.setUint32(44, dv.getUint32(44, true) % 4, true); dv.setUint32(72, dv.getUint32(72, true) % 4, true); } return b; };
const outcome = (M, b) => { try { const o = M.readOle2(b); return 'ok:' + JSON.stringify(o.names()); } catch (e) { return e.message; } };
const cases = [['empty', new Uint8Array(0)], ['short', new Uint8Array(100)], ['text', new TextEncoder().encode('x'.repeat(600))], ['null', null],
  ['shift 0', make(1024, 0, 0, () => 0)], ['shift 6', make(1024, 6, 0, () => 0)], ['shift 17', make(1024, 17, 6, () => 0)], ['mini > shift', make(1024, 9, 10, () => 0)]];
for (let i = 0; i < 600; i++) {
  const len = 600 + (rnd() % 6000), shift = 7 + (rnd() % 4), mini = 4 + (rnd() % 5), mode = rnd() % 3;
  cases.push([`fuzz ${i}`, make(len, shift, mini, (k) => (mode === 0 ? rnd() & 255 : mode === 1 ? (k % 7 === 0 ? 0xFE : 0xFF) : (rnd() % 5 === 0 ? rnd() & 255 : 0)))]);
}
const seen = new Set();
for (const [label, b] of cases) { const a = outcome(A, b), c = outcome(B, b); same(label, a, c); seen.add(c.startsWith('ok:') ? 'ok' : c); }
console.log('cases:', cases.length, '| outcomes reached:', [...seen].join(' | '));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/ole2.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.ole2\.[a-z_]+)'/g)].map((m) => m[1]));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.ole2.') && !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(','));
same('no message literal left', '0', String((src.match(/OfficeError\('/g) || []).length));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
