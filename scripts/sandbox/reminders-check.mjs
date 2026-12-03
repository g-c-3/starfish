// reminders.js — the repeat labels after they moved to the table (Decision 648): repeatLabel and REPEAT_LABELS for every rule, and the
// schedule functions (status, occurrences, next due, last occurrence, tab lists) over many rows with the clock held, read as the previous
// module. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/reminders-check.mjs <previous reminders.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/reminders-check.mjs <previous reminders.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rem-'));
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prev, 'old'), B = await build('src/js/reminders.js', 'new');
const j = (v) => JSON.stringify(v);

// labels: every rule, empty, missing and unknown
for (const rule of ['daily', 'weekly', 'monthly', '', null, undefined, 'yearly', 'Daily', 0]) same(`repeatLabel ${j(rule)}`, A.repeatLabel(rule), B.repeatLabel(rule));
same('REPEAT_LABELS keys', j(Object.keys(A.REPEAT_LABELS)), j(Object.keys(B.REPEAT_LABELS)));
for (const k of Object.keys(A.REPEAT_LABELS)) same(`REPEAT_LABELS.${k}`, A.REPEAT_LABELS[k], B.REPEAT_LABELS[k]);
same('REPEAT_LABELS unknown', j(A.REPEAT_LABELS.yearly), j(B.REPEAT_LABELS.yearly));

// schedule functions, clock held at a fixed time
const NOW = new Date(2026, 5, 15, 10, 30).getTime(), H = 3600000, D = 86400000;
const rows = [];
let id = 1;
for (const rule of [null, 'daily', 'weekly', 'monthly']) for (const fire of [null, NOW - 40 * D, NOW - D, NOW - H, NOW + H, NOW + 3 * D, new Date(2026, 0, 31, 9, 0).getTime()])
  for (const extra of [{}, { completed_at: NOW - 2 * H }, { snoozed_until: NOW + H }, { snoozed_until: NOW - H }])
    rows.push({ id: id++, repeat_rule: rule, fire_at: fire, created_at: NOW - 50 * D + id, updated_at: NOW - 10 * D + id * 7, ...extra });
for (const r of rows) {
  same(`status ${r.id}`, A.reminderStatus(r, NOW), B.reminderStatus(r, NOW));
  same(`inactive ${r.id}`, j(A.isReminderInactive(r, NOW)), j(B.isReminderInactive(r, NOW)));
  same(`active ${r.id}`, j(A.isReminderActive(r, NOW)), j(B.isReminderActive(r, NOW)));
  same(`nextDue ${r.id}`, j(A.reminderNextDue(r, NOW)), j(B.reminderNextDue(r, NOW)));
  same(`label ${r.id}`, A.repeatLabel(r.repeat_rule), B.repeatLabel(r.repeat_rule));
}
for (const rule of ['daily', 'weekly', 'monthly', 'other', null]) for (const fire of [NOW - 70 * D, new Date(2026, 0, 31, 9, 0).getTime(), NOW + D]) {
  same(`occurrences ${rule} ${fire}`, j(A.nextOccurrences(fire, rule, NOW, 6)), j(B.nextOccurrences(fire, rule, NOW, 6)));
  for (const t of [NOW, fire, fire - 1, NOW + 40 * D]) same(`lastOccurrence ${rule} ${fire} ${t}`, j(A.lastOccurrenceAtOrBefore(fire, rule, t)), j(B.lastOccurrenceAtOrBefore(fire, rule, t)));
}
const log = rows.filter((r) => r.repeat_rule && r.fire_at).slice(0, 12).map((r, i) => ({ entry_id: r.id, due_at: r.fire_at + i * D, closed_at: r.fire_at + i * D + H }));
for (const tab of ['upcoming', 'completed', 'all']) for (const newestFirst of [true, false])
  same(`tab ${tab} ${newestFirst}`, j(A.reminderTabItems(rows, log, tab, { now: NOW, newestFirst })), j(B.reminderTabItems(rows, log, tab, { now: NOW, newestFirst })));

// every table key used exists, every table key of the module is used
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/reminders.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.reminders\.[a-z_]+)'/g)].map((m) => m[1]));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.reminders.') && !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
