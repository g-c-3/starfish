// upcoming-check.mjs — Repeat on Upcoming money and its notification (Decisions 733, 734, 759): the recurrence rules in money.js, the
// alerts upcomingnotify.js builds, and notifications.js against a stand-in for the local-notifications plugin.
// Run from the repo root: node scripts/sandbox/upcoming-check.mjs
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'upcoming-'));
const calls = [];
let pending = [];
const stub = `export const LocalNotifications = {
  async getPending() { return globalThis.__pending(); },
  async cancel(a) { globalThis.__calls.push(['cancel', a.notifications.map((n) => n.id)]); globalThis.__cancel(a.notifications.map((n) => n.id)); },
  async schedule(a) { globalThis.__calls.push(['schedule', a.notifications]); globalThis.__add(a.notifications); },
  async createChannel() {}, async deleteChannel() {}, async requestPermissions() { return { display: 'granted' }; }, async registerActionTypes() {}, addListener() {},
};`;
globalThis.__calls = calls;
globalThis.__pending = () => ({ notifications: pending });
globalThis.__cancel = (ids) => { pending = pending.filter((n) => !ids.includes(n.id)); };
globalThis.__add = (list) => { pending.push(...list.map((n) => ({ id: n.id, extra: n.extra, title: n.title, body: n.body, at: n.schedule.at.getTime() }))); };
const stubPlugin = { name: 'stub', setup(b) { b.onResolve({ filter: /^@capacitor\/local-notifications$/ }, () => ({ path: 'stub', namespace: 'stub' })); b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: stub, loader: 'js' })); } };
const out = path.join(tmp, 'bundle.mjs');
await build({ stdin: { contents: "export * as Money from './src/js/money.js'; export * from './src/js/upcomingnotify.js'; export * as N from './src/js/notifications.js';", resolveDir: root }, bundle: true, format: 'esm', outfile: out, plugins: [stubPlugin], logLevel: 'error' });
const { Money: M, upcomingAlerts, syncUpcoming, N } = await import(pathToFileURL(out));

let fails = 0;
const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const D = (y, m, d) => new Date(y, m, d).getTime();
const day = (ms) => (ms === null ? null : new Date(ms).toDateString());
const dayOf = (y, m, d) => new Date(y, m, d).toDateString();
const up = (extra) => M.normalize({ kind: 'topay', amount: 120000, person: 'Landlord', at: 1, due: D(2026, 0, 31), ...extra });

// --- due days
eq('weekly keeps the weekday', day(M.dueAfter(D(2026, 11, 28), 'weekly')), dayOf(2027, 0, 4));
eq('monthly: 31st falls on the last day of a short month', day(M.dueAfter(D(2026, 0, 31), 'monthly', 1, 31)), dayOf(2026, 1, 28));
eq('monthly: back to the 31st after a short month', day(M.dueAfter(D(2026, 1, 28), 'monthly', 1, 31)), dayOf(2026, 2, 31));
eq('monthly: leap February', day(M.dueAfter(D(2028, 0, 31), 'monthly', 1, 31)), dayOf(2028, 1, 29));
eq('quarterly steps three months', day(M.dueAfter(D(2026, 10, 30), 'quarterly', 1, 30)), dayOf(2027, 1, 28));
eq('yearly: 29 February falls on 28 February', day(M.dueAfter(D(2024, 1, 29), 'yearly', 1, 29)), dayOf(2025, 1, 28));
eq('yearly across a year end', day(M.dueAfter(D(2026, 11, 31), 'yearly', 1, 31)), dayOf(2027, 11, 31));
eq('monthly across a year end', day(M.dueAfter(D(2026, 11, 15), 'monthly', 1, 15)), dayOf(2027, 0, 15));
eq('daily adds a day, across a month and a year end', [day(M.dueAfter(D(2026, 0, 31), 'daily')), day(M.dueAfter(D(2026, 11, 31), 'daily')), day(M.dueAfter(D(2028, 1, 28), 'daily'))], [dayOf(2026, 1, 1), dayOf(2027, 0, 1), dayOf(2028, 1, 29)]);
eq('daily steps add days', day(M.dueAfter(D(2026, 0, 1), 'daily', 10)), dayOf(2026, 0, 11));
eq('an unknown repeat gives null', M.dueAfter(D(2026, 0, 1), 'hourly'), null);

// --- normalize
const m1 = up({ repeat: 'monthly' }).value;
eq('monthly stores the chosen day', [m1.repeat, m1.day, 'until' in m1], ['monthly', 31, false]);
eq('weekly stores no day', 'day' in up({ repeat: 'weekly' }).value, false);
eq('no repeat stores nothing extra', Object.keys(up({}).value).sort(), ['amount', 'at', 'category', 'doneAt', 'due', 'kind', 'method', 'person']);
eq('an end day without a repeat is dropped', 'until' in up({ until: D(2026, 5, 1) }).value, false);
eq('an end day before the due day is refused', up({ repeat: 'weekly', until: D(2026, 0, 1) }).ok, false);
eq('an end day on the due day is fine', up({ repeat: 'weekly', until: D(2026, 0, 31) }).ok, true);
eq('an unknown repeat is dropped', 'repeat' in up({ repeat: 'hourly' }).value, false);
eq('daily stores no day', [up({ repeat: 'daily' }).value.repeat, 'day' in up({ repeat: 'daily' }).value], ['daily', false]);
const dd = M.markPaid(up({ repeat: 'daily' }).value, 7);
eq('paying a daily entry moves it one day', [day(dd.next.due), dd.paid.doneAt, dd.inPlace], [dayOf(2026, 1, 1), 7, false]);
eq('a daily series ends on its end day', M.nextDue(up({ repeat: 'daily', until: D(2026, 0, 31) }).value), null);
eq('notify off is stored, on is not', [up({ notify: false }).value.notify, 'notify' in up({ notify: true }).value], [false, false]);
eq('repeat is for Upcoming only', 'repeat' in M.normalize({ kind: 'spent', amount: 1, at: 1, repeat: 'weekly' }).value, false);
eq('a stored entry reads back', M.fromJson(M.toJson(m1)).repeat, 'monthly');

// --- nextDue and markPaid
eq('nextDue of a monthly entry', day(M.nextDue(m1)), dayOf(2026, 1, 28));
eq('nextDue stops after the end day', M.nextDue(up({ repeat: 'weekly', until: D(2026, 1, 6) }).value), null);
eq('nextDue allows the end day itself', day(M.nextDue(up({ repeat: 'weekly', until: D(2026, 1, 7) }).value)), dayOf(2026, 1, 7));
eq('nextDue of a one-off is null', M.nextDue(up({}).value), null);
const p1 = M.markPaid(m1, 99);
eq('paying a series entry: a done one-off copy', [p1.paid.doneAt, 'repeat' in p1.paid, 'day' in p1.paid, p1.paid.due, p1.inPlace], [99, false, false, m1.due, false]);
eq('paying a series entry: the series moves on, still open', [day(p1.next.due), p1.next.doneAt, p1.next.repeat, p1.next.day], [dayOf(2026, 1, 28), null, 'monthly', 31]);
const p2 = M.markPaid(p1.next, 100);
eq('the next one is the last day of the next month, then the 31st', day(M.nextDue(p2.next)), dayOf(2026, 3, 30));
const last = up({ repeat: 'weekly', until: D(2026, 1, 3) }).value;
const pl = M.markPaid(last, 5);
eq('paying the last one: done in place, no next', [pl.inPlace, pl.next, pl.paid.doneAt], [true, null, 5]);
const pone = M.markPaid(up({}).value, 5);
eq('paying a one-off: done in place', [pone.inPlace, pone.next, pone.paid.doneAt], [true, null, 5]);
eq('a payment cannot be marked paid', M.markPaid({ kind: 'spent', amount: 1, at: 1 }, 5).ok, false);
eq('every paid copy is a valid entry', M.normalize(p1.paid).ok, true);
eq('the open entry is still valid', M.normalize(p1.next).ok, true);
eq('a done one-off copy counts as paid in the totals', M.upcomingTotals([p1.paid, p1.next], D(2026, 0, 31)).open, M.upcomingTotals([p1.next], D(2026, 0, 31)).open);

// --- reschedule: that time only
const rs = M.reschedule(up({ repeat: 'monthly' }).value, D(2026, 1, 3));
eq('reschedule moves the due day and keeps the series anchor', [day(rs.value.due), day(rs.value.slot), rs.value.day], [dayOf(2026, 1, 3), dayOf(2026, 0, 31), 31]);
eq('the next one is counted from the series, not the moved day', day(M.nextDue(rs.value)), dayOf(2026, 1, 28));
const rp = M.markPaid(rs.value, 9);
eq('paying a moved entry: the next due day follows the series, the slot is gone', [day(rp.next.due), 'slot' in rp.next && rp.next.slot !== undefined, 'slot' in rp.paid], [dayOf(2026, 1, 28), false, false]);
eq('moving it back to its own day drops the slot', 'slot' in M.reschedule(rs.value, D(2026, 0, 31)).value, false);
eq('moving twice keeps the first anchor', day(M.reschedule(rs.value, D(2026, 1, 20)).value.slot), dayOf(2026, 0, 31));
const wk = M.reschedule(up({ repeat: 'weekly' }).value, D(2026, 1, 2)); // a Saturday moved to a Monday
eq('a weekly entry keeps its weekday for the next one', day(M.nextDue(wk.value)), dayOf(2026, 1, 7));
eq('a one-off moves with no slot', ['slot' in M.reschedule(up({}).value, D(2026, 5, 1)).value, day(M.reschedule(up({}).value, D(2026, 5, 1)).value.due)], [false, dayOf(2026, 5, 1)]);
eq('a done entry cannot be rescheduled', M.reschedule(up({ doneAt: 5 }).value, D(2026, 5, 1)).ok, false);
eq('a payment cannot be rescheduled', M.reschedule({ kind: 'spent', amount: 1, at: 1 }, D(2026, 5, 1)).ok, false);
eq('a missing day is refused', M.reschedule(up({}).value, null).ok, false);
eq('an end day before the moved day still ends the series', M.nextDue(M.reschedule(up({ repeat: 'weekly', until: D(2026, 1, 3) }).value, D(2026, 1, 2)).value), null);

// --- alerts
const NOW = new Date(2026, 11, 12, 10, 0).getTime();
const row = (id, details) => ({ id, type: 'money', money_json: M.toJson(details) });
const mk = (extra) => up({ due: D(2026, 11, 14), ...extra }).value;
let a = upcomingAlerts([row('a', mk({})), row('b', mk({ due: D(2026, 11, 13), kind: 'toreceive', person: 'Ann' }))], NOW);
eq('soonest first, 9:00 on the due day', a.map((x) => [x.id, new Date(x.at).getHours(), day(x.at)]), [['b', 9, dayOf(2026, 11, 13)], ['a', 9, dayOf(2026, 11, 14)]]);
eq('titles follow the kind, bodies are the name', a.map((x) => [x.title, x.body]), [['Receipt due', 'Ann'], ['Payment due', 'Landlord']]);
eq('the amount is never in the text', JSON.stringify(a).includes('1200'), false);
eq('no name: a plain line', upcomingAlerts([row('c', mk({ person: '' }))], NOW)[0].body, 'Due today');
eq('a done entry has none', upcomingAlerts([row('d', mk({ doneAt: 5 }))], NOW).length, 0);
eq('notify off has none', upcomingAlerts([row('e', mk({ notify: false }))], NOW).length, 0);
eq('due today after 9:00 has none', upcomingAlerts([row('f', mk({ due: D(2026, 11, 12) }))], NOW).length, 0);
eq('due today before 9:00 has one', upcomingAlerts([row('g', mk({ due: D(2026, 11, 12) }))], new Date(2026, 11, 12, 8, 0).getTime()).length, 1);
eq('an overdue entry has none', upcomingAlerts([row('h', mk({ due: D(2026, 11, 1) }))], NOW).length, 0);
eq('a payment row has none', upcomingAlerts([row('i', { kind: 'spent', amount: 1, at: 1, category: '', method: '' })], NOW).length, 0);
eq('an unreadable row is skipped', upcomingAlerts([{ id: 'j', type: 'money', money_json: '{' }, { id: 'k', type: 'money', money_json: null }], NOW).length, 0);
eq('a repeating entry has one, for its next due day', upcomingAlerts([row('l', mk({ repeat: 'weekly' }))], NOW).map((x) => day(x.at)), [dayOf(2026, 11, 14)]);

// --- the plugin
const fakeDb = (rows) => ({ query: async () => ({ values: rows }) });
const future = new Date(Date.now() + 5 * 86400000); future.setHours(0, 0, 0, 0);
const rowsNow = [row('x1', up({ due: future.getTime() }).value), row('x2', up({ due: future.getTime(), notify: false }).value)];
await syncUpcoming(fakeDb(rowsNow));
eq('sync schedules the entry that notifies, once', [calls.filter((c) => c[0] === 'schedule').length, pending.length, pending[0] && pending[0].extra.upcoming], [1, 1, true]);
const firstId = pending[0].id;
await syncUpcoming(fakeDb(rowsNow));
eq('syncing again leaves one notification with the same id', [pending.length, pending[0].id], [1, firstId]);
pending.push({ id: 424242, extra: { entryId: 'r', repeating: false }, title: 'Arkly Reminder', body: 'x', at: 1 });
await syncUpcoming(fakeDb([]));
eq('a deleted or done entry loses its notification; a reminder is left alone', pending.map((n) => n.id), [424242]);
await N.cancelUpcoming('x1');
eq('cancelUpcoming touches only its own id', pending.map((n) => n.id), [424242]);
await syncUpcoming({ query: async () => { throw new Error('db gone'); } });
eq('a failing read does not throw', true, true);
const many = Array.from({ length: 80 }, (_, i) => row(`m${i}`, up({ due: future.getTime() + i * 86400000 }).value));
await syncUpcoming(fakeDb(many));
eq('no more than 60 are scheduled', pending.filter((n) => n.extra && n.extra.upcoming).length, 60);

fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
