// dategroup.js — soft date separators for lists (Decisions 350, 366). Pure date arithmetic on the phone's clock; nothing leaves the device.
// A label depends only on an item's day and today, and is always one name. Weeks start on Sunday.
// Saved items, newest first: Today, Yesterday, This Week, Last Week, This Month, Last Month, then "Month Year".
// Upcoming reminders: Today, Tomorrow, This Week, Next Week, This Month, Next Month, then "Month Year".
// Last Week is dropped when this week starts on the 1st (that week is the end of last month, so it reads Last Month); Next Week is dropped
// when this week ends on the month's last day.
import * as lf from './fmt.js';
import { t as td } from './i18n.js';
import '../css/dategroup.css';

const DAY = 86400000;
const dayNo = (d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); // a local calendar day as a number

function context(now) {
  const t = new Date(now);
  const today = dayNo(t);
  const ws = today - t.getDay();
  const mStart = dayNo(new Date(t.getFullYear(), t.getMonth(), 1));
  const lmStart = dayNo(new Date(t.getFullYear(), t.getMonth() - 1, 1));
  return { today, ws, mStart, lmStart, lwKept: ws !== mStart };
}

function bucket(d, c) {
  if (d >= c.today) return 'today';
  if (d === c.today - 1) return 'yesterday';
  if (d >= c.ws) return 'week';
  if (c.lwKept && d >= c.ws - 7) return 'lastweek';
  if (d >= c.mStart) return 'month';
  if (d >= c.lmStart) return 'lastmonth';
  return 'older';
}

const NAME = { today: 'js.dategroup.today', yesterday: 'js.dategroup.yesterday', week: 'js.dategroup.this_week', lastweek: 'js.dategroup.last_week', month: 'js.dategroup.this_month', lastmonth: 'js.dategroup.last_month' };

// The separator text for a timestamp (ms); '' when it has none.
export function dayLabel(ms, now = Date.now()) {
  if (!ms) return '';
  const c = context(now);
  const d = Math.min(dayNo(new Date(ms)), c.today); // a date ahead of today reads as Today
  const b = bucket(d, c);
  if (b === 'older') return lf.date(new Date(ms), { month: 'long', year: 'numeric' });
  return td(NAME[b]);
}

// ---- Upcoming: the same idea looking forward ----
function upContext(now) {
  const t = new Date(now);
  const today = dayNo(t);
  const we = today + (6 - t.getDay()); // the Saturday that ends this week
  const mEnd = dayNo(new Date(t.getFullYear(), t.getMonth() + 1, 0));
  const nmEnd = dayNo(new Date(t.getFullYear(), t.getMonth() + 2, 0));
  return { today, we, mEnd, nmEnd, nwKept: we !== mEnd };
}
function upBucket(d, c) {
  if (d <= c.today) return 'today'; // a time already past (a snooze) reads as Today
  if (d === c.today + 1) return 'tomorrow';
  if (d <= c.we) return 'week';
  if (c.nwKept && d <= c.we + 7) return 'nextweek';
  if (d <= c.mEnd) return 'month';
  if (d <= c.nmEnd) return 'nextmonth';
  return 'later';
}
const UP_NAME = { today: 'js.dategroup.today', tomorrow: 'js.dategroup.tomorrow', week: 'js.dategroup.this_week', nextweek: 'js.dategroup.next_week', month: 'js.dategroup.this_month', nextmonth: 'js.dategroup.next_month' };

export function upcomingLabel(ms, now = Date.now()) {
  if (!ms) return '';
  const b = upBucket(dayNo(new Date(ms)), upContext(now));
  if (b === 'later') return lf.date(new Date(ms), { month: 'long', year: 'numeric' });
  return td(UP_NAME[b]);
}

export const separatorHtml = (label) => `<div class="date-sep" role="presentation">${label}</div>`;

// itemHtml for each item, with a separator wherever the label changes. dateOf null (a list not in date order) = no separators.
export function groupedHtml(items, dateOf, itemHtml, now = Date.now(), label = dayLabel) {
  let prev = null, out = '';
  for (const it of items) {
    if (dateOf) {
      const l = label(dateOf(it), now);
      if (l && l !== prev) { out += separatorHtml(l); prev = l; }
    }
    out += itemHtml(it);
  }
  return out;
}
