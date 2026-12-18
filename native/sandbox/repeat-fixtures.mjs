// Expected outputs from the current app's reminders.js for RepeatCheck.kt. Usage: TZ=<zone> node native/sandbox/repeat-fixtures.mjs <out.json>
import { writeFileSync } from 'node:fs';
import { nextOccurrences, reminderNextDue } from '../../src/js/reminders.js';

const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).getTime();
const starts = [at(2026, 1, 31, 9, 0), at(2024, 2, 29, 23, 30), at(2026, 3, 7, 2, 30), at(2026, 10, 25, 1, 30), at(2026, 12, 18, 8, 15), at(2026, 3, 28, 2, 30)];
const cases = [];
for (const fire of starts) for (const rule of ['daily', 'weekly', 'monthly']) for (const after of [fire - 1, fire, fire + 86400000 * 40]) {
  cases.push({ fire, rule, after, count: 14, out: nextOccurrences(fire, rule, after, 14) });
}
const due = [];
for (const fire of starts) for (const rule of ['daily', 'weekly', 'monthly']) for (const now of [fire - 5000, fire + 86400000 * 100]) {
  due.push({ fire, rule, now, out: reminderNextDue({ fire_at: fire, repeat_rule: rule }, now) });
}
writeFileSync(process.argv[2], JSON.stringify({ tz: process.env.TZ || '', cases, due }));
