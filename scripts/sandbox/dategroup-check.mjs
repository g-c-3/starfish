// dategroup.js — the date separators after their names moved to the table (Decision 642): the label of a saved item and of an upcoming
// reminder, and a grouped list, read word for word as the previous module over every day of a year against many "today" dates
// (month starts, week starts, month ends, leap day, year change), and for times ahead, past and empty. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/dategroup-check.mjs <previous dategroup.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/dategroup-check.mjs <previous dategroup.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dg-'));
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', '--loader:.css=empty', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prev, 'old'), B = await build('src/js/dategroup.js', 'new');
const nows = ['2026-12-02T10:00', '2026-12-01T00:00', '2026-11-29T23:59', '2026-11-30T12:00', '2026-02-28T12:00', '2024-02-29T12:00', '2026-01-01T08:00', '2026-03-31T12:00', '2026-08-01T12:00', '2026-05-02T12:00', '2026-05-03T12:00'].map((s) => new Date(s).getTime());
const seen = new Set();
for (const now of nows) for (let off = -420; off <= 420; off++) {
  const ms = now + off * 86400000 + (off % 7) * 3600000;
  const a = A.dayLabel(ms, now), b = B.dayLabel(ms, now), c = A.upcomingLabel(ms, now), d = B.upcomingLabel(ms, now);
  n += 2; if (a !== b) { fails++; if (fails < 8) console.log(`FAIL dayLabel ${new Date(ms).toISOString()} now ${new Date(now).toISOString()}: ${b} / ${a}`); }
  if (c !== d) { fails++; if (fails < 8) console.log(`FAIL upcomingLabel ${new Date(ms).toISOString()} now ${new Date(now).toISOString()}: ${d} / ${c}`); }
  seen.add(b); seen.add('up:' + d);
}
same('empty', A.dayLabel(0) + '|' + A.upcomingLabel(null), B.dayLabel(0) + '|' + B.upcomingLabel(null));
const now = nows[0], items = [now, now - 86400000, now - 2 * 86400000, now - 9 * 86400000, now - 40 * 86400000, now - 400 * 86400000].map((ms) => ({ ms }));
for (const lab of ['day', 'up']) {
  const f = (M) => M.groupedHtml(items, (i) => i.ms, (i) => `<i>${i.ms}</i>`, now, lab === 'up' ? M.upcomingLabel : undefined);
  same(`grouped ${lab}`, f(A), f(B));
}
same('ungrouped', A.groupedHtml(items, null, (i) => `<i>${i.ms}</i>`), B.groupedHtml(items, null, (i) => `<i>${i.ms}</i>`));
console.log('distinct labels seen:', seen.size, '|', [...seen].filter((l) => !/\d/.test(l)).sort().join(', '));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/dategroup.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.dategroup\.[a-z_]+)'/g)].map((m) => m[1]));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.dategroup.') && !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
