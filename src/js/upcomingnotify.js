// upcomingnotify.js — the notification of an Upcoming money entry on its due day (Decisions 733, 734, 759).
// Home entries only: a Vault entry never notifies. The text names the entry, never the amount.
import * as Money from './money.js';
import { t as tun } from './i18n.js';

export const ALERT_HOUR = 9; // local time on the due day

// Pure. rows: Home money rows. Returns [{ id, at, title, body }], soonest first, for the open entries that notify and whose time is still ahead.
export function upcomingAlerts(rows, now = Date.now()) {
  const out = [];
  for (const row of rows) {
    const d = Money.fromRow(row);
    if (!d || !Money.isUpcoming(d) || d.doneAt || d.notify === false || !d.due) continue;
    const day = new Date(d.due);
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), ALERT_HOUR).getTime();
    if (at <= now) continue;
    out.push({ id: row.id, at, title: tun(d.kind === 'topay' ? 'js.notifications.upcoming_pay' : 'js.notifications.upcoming_receive'), body: d.person || tun('js.notifications.upcoming_today') });
  }
  return out.sort((a, b) => a.at - b.at);
}

// Reads the open Home entries and puts the notifications in step with them. Never throws: scheduling is not a reason to fail a save.
export async function syncUpcoming(db) {
  try {
    const rows = (await db.query(`SELECT id, type, money_json FROM entries WHERE type = 'money' AND deleted_at IS NULL AND is_private = 0 AND money_json LIKE '%"due"%'`)).values || [];
    const { syncUpcomingNotifications } = await import('./notifications.js');
    await syncUpcomingNotifications(upcomingAlerts(rows));
  } catch { /* no notification plugin, or permission refused: the entry is saved regardless */ }
}
