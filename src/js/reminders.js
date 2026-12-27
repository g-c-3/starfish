// reminders.js — completion rules for reminder entries (Decision 92). Pure functions, no I/O.
//
// A reminder is inactive (greyed out) when:
//   - the owner marked it done (completed_at set), or
//   - it does not repeat and its time has passed (it has fired).
// A repeating reminder is never inactive through Done or time (Decision 108): Done clears this time's notification and
// snooze, and it keeps recurring. It stops by editing Repeat to none, or by deleting it.
// A snoozed reminder (snoozed_until in the future, Decision 99) stays active until the snooze time passes.
import { t as trm } from './i18n.js';

// Read when asked for, so the text follows the language in force.
const REPEAT_LABELS = {
  get daily() { return trm('js.reminders.repeats_daily'); },
  get weekly() { return trm('js.reminders.repeats_weekly'); },
  get monthly() { return trm('js.reminders.repeats_monthly'); },
};

// 'done' | 'snoozed' | 'fired' | 'upcoming'
function reminderStatus(row, now = Date.now()) {
  if (row.completed_at) return 'done';
  if (row.snoozed_until && row.snoozed_until > now) return 'snoozed';
  if (!row.repeat_rule && row.fire_at && row.fire_at <= now) return 'fired';
  return 'upcoming';
}

// The first `count` occurrences strictly after `after`, stepping from the original time. Daily and weekly keep the
// local clock time across clock changes; monthly keeps the original day of month, clamped to short months.
function nextOccurrences(fireAt, rule, after, count) {
  const start = new Date(fireAt);
  const out = [];
  for (let n = 0; out.length < count && n < 5000; n++) {
    const d = new Date(start);
    if (rule === 'daily') d.setDate(start.getDate() + n);
    else if (rule === 'weekly') d.setDate(start.getDate() + 7 * n);
    else if (rule === 'monthly') {
      d.setDate(1);
      d.setMonth(start.getMonth() + n);
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      d.setDate(Math.min(start.getDate(), last));
    } else return out;
    if (d.getTime() > after) out.push(d.getTime());
  }
  return out;
}

// When a reminder is next due: its own time, or for a repeating one the next occurrence from now.
function reminderNextDue(row, now = Date.now()) {
  if (!row.repeat_rule || !row.fire_at || row.fire_at > now) return row.fire_at;
  return nextOccurrences(row.fire_at, row.repeat_rule, now, 1)[0] || row.fire_at;
}

// The latest occurrence at or before `t` (ms), or null when the series has not started. Names the occurrence a Done tap closes.
function lastOccurrenceAtOrBefore(fireAt, rule, t) {
  if (!fireAt || !rule || fireAt > t) return null;
  const per = { daily: 1, weekly: 7, monthly: 28 }[rule];
  if (!per) return null;
  const count = Math.min(5000, Math.floor((t - fireAt) / (per * 86400000)) + 2);
  const all = nextOccurrences(fireAt, rule, fireAt - 1, count).filter((x) => x <= t);
  return all.length ? all[all.length - 1] : null;
}

// What each Reminder tab lists (Decision 357). Pure. `rows`: reminder entries (Home rows or Vault index entries, same schedule
// fields). `log`: [{ entry_id, due_at, closed_at }], one per closed occurrence of a repeating reminder.
//   upcoming  - reminders still open, soonest first; a repeating one shows its next date.
//   completed - one item per closed reminder: a one-off marked done or fired, and each logged occurrence of a repeating one.
//   all       - every reminder once, open or closed.
// Item: { row, kind: 'entry' | 'occurrence', at, due_at?, closed_at? }. Date order follows `newestFirst`; Upcoming is always soonest first.
function reminderTabItems(rows, log, tab, { now = Date.now(), savedAt = (r) => r.updated_at || r.created_at, newestFirst = true } = {}) {
  const dir = newestFirst ? -1 : 1;
  if (tab === 'upcoming') {
    return rows.filter((r) => isReminderActive(r, now)).map((row) => ({ row, kind: 'entry', at: row.snoozed_until > now ? row.snoozed_until : reminderNextDue(row, now) })) // a snoozed one sorts by its snooze
      .sort((a, b) => (a.at || 0) - (b.at || 0));
  }
  if (tab === 'completed') {
    const items = [];
    for (const row of rows) {
      const st = reminderStatus(row, now);
      if (st === 'done') items.push({ row, kind: 'entry', at: row.completed_at });
      else if (st === 'fired') items.push({ row, kind: 'entry', at: row.fire_at });
    }
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const l of log || []) {
      const row = byId.get(l.entry_id);
      if (row) items.push({ row, kind: 'occurrence', at: l.closed_at, due_at: l.due_at, closed_at: l.closed_at });
    }
    return items.sort((a, b) => dir * ((a.at || 0) - (b.at || 0)));
  }
  return rows.map((row) => ({ row, kind: 'entry', at: savedAt(row) })).sort((a, b) => dir * ((a.at || 0) - (b.at || 0)));
}

const isReminderInactive = (row, now = Date.now()) => ['done', 'fired'].includes(reminderStatus(row, now));
const isReminderActive = (row, now = Date.now()) => !isReminderInactive(row, now);
const repeatLabel = (rule) => REPEAT_LABELS[rule] || trm('js.reminders.does_not_repeat');

export { nextOccurrences, lastOccurrenceAtOrBefore, reminderTabItems, reminderNextDue, reminderStatus, isReminderInactive, isReminderActive, repeatLabel, REPEAT_LABELS };
