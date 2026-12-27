// Expected tabs and headings from the current app for ReminderTabCheck.kt. Usage: TZ=<zone> node native/sandbox/remindertab-fixtures.mjs <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { reminderTabItems, lastOccurrenceAtOrBefore } from '../../src/js/reminders.js';

const src = readFileSync(new URL('../../src/js/dategroup.js', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('const DAY ='), src.indexOf('export const separatorHtml')).replace(/export /g, '');
const month = (d) => d.toLocaleString('en-US', { month: 'long', year: 'numeric' });
const { dayLabel, upcomingLabel } = new Function('td', 'lf', body + 'return { dayLabel, upcomingLabel };')(
  (k) => k.split('.').pop().replace(/(^|_)(\w)/g, (m, s, c) => (s ? ' ' : '') + c.toUpperCase()), { date: month });

let seed = 7;
const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
const DAY = 86400000;
const lists = [], heads = [], last = [];
for (let k = 0; k < 300; k++) {
  const now = new Date(2026, rnd(12), 1 + rnd(31), rnd(24), rnd(60)).getTime();
  const near = () => now + (rnd(2000) - 1000) * DAY / 10 + rnd(1000);
  const rows = [], log = [];
  for (let i = 0; i < 1 + rnd(8); i++) {
    const rule = [null, null, 'daily', 'weekly', 'monthly'][rnd(5)];
    rows.push({ id: String(i), fire_at: near(), repeat_rule: rule, completed_at: !rule && rnd(4) === 0 ? near() : 0, snoozed_until: rnd(5) === 0 ? near() : 0, updated_at: near() });
    if (rule) for (let j = 0; j < rnd(3); j++) log.push({ entry_id: String(i), due_at: near(), closed_at: near() });
  }
  const tabs = {};
  for (const tab of ['All', 'Upcoming', 'Completed']) tabs[tab] = reminderTabItems(rows, log, tab.toLowerCase(), { now }).map((x) => [Number(x.row.id), x.at, x.due_at || 0]);
  lists.push({ now, rows, log, tabs });
  for (let i = 0; i < 10; i++) { const ms = now + (rnd(160) - 80) * DAY; heads.push({ now, ms, back: dayLabel(ms, now), forward: upcomingLabel(ms, now) }); }
  for (const rule of ['daily', 'weekly', 'monthly']) { const fire = near(); last.push({ fire, rule, now, out: lastOccurrenceAtOrBefore(fire, rule, now) || 0 }); }
}
writeFileSync(process.argv[2], JSON.stringify({ lists, heads, last }));
