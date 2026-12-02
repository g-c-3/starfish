// moneychart.js — the Spent / Received chart after its texts moved to the table (Decision 641): the whole block of markup, the readout
// line of every bucket, the bucket names and the empty check read character for character as the previous module, in month and week
// mode, with data, with no amounts and with one bucket. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/moneychart-check.mjs <previous moneychart.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/moneychart-check.mjs <previous moneychart.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mch-'));
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prev, 'old'), B = await build('src/js/moneychart.js', 'new');
const fmt = (v) => `$${(v / 100).toFixed(2)}`;
const months = [0, 1, 2, 3, 4, 5].map((i) => ({ y: 2026, m: i + 6 > 11 ? i - 6 : i + 6, spent: i * 1234, received: (5 - i) * 777 }));
const weeks = [{ from: 1, to: 7, spent: 500, received: 0 }, { from: 8, to: 14, spent: 0, received: 900 }, { from: 15, to: 21, spent: 12, received: 12 }, { from: 22, to: 28, spent: 0, received: 0 }, { from: 29, to: 29, spent: 77, received: 0 }];
const none = months.map((b) => ({ ...b, spent: 0, received: 0 }));
const sets = { months, weeks, none, one: [months[2]], 'a quote < & >': [{ y: 2026, m: 0, spent: 1, received: 2 }] };
for (const [label, set] of Object.entries(sets)) for (const mode of ['month', 'week']) {
  same(`html ${label} ${mode}`, A.chartHtml(set, mode, fmt, 'ms'), B.chartHtml(set, mode, fmt, 'ms'));
  same(`prefix ${label} ${mode}`, A.chartHtml(set, mode, fmt, 'vms'), B.chartHtml(set, mode, fmt, 'vms'));
  for (const b of set) { same(`readout ${label} ${mode}`, A.bucketReadout(b, mode, fmt), B.bucketReadout(b, mode, fmt)); same(`name ${label} ${mode}`, A.bucketName(b, mode), B.bucketName(b, mode)); }
  same(`hasAmounts ${label}`, String(A.hasAmounts(set)), String(B.hasAmounts(set)));
}
console.log('readout sample:', B.bucketReadout(weeks[0], 'week', fmt), '|', B.bucketReadout(months[0], 'month', fmt));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/moneychart.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.moneychart\.[a-z_]+)'/g)].map((m) => m[1]));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.moneychart.') && !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
