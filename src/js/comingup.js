// comingup.js — Coming up on app home (Decisions 733, 734, 735, 763): one list of reminders and Upcoming money, overdue first, then the soonest,
// for the next 30 days. Home entries only: a Vault entry never appears. Each line ends in a small dot that opens Reschedule and Mark as done.
// The rules are pure; painting and the two sheets touch the page only; reading and writing entries stays in app.js.
import { check } from './fieldcheck.js';
import * as Money from './money.js';
import { reminderNextDue, repeatLabel } from './reminders.js';
import { openManaged } from './styledpicker.js';
import * as lf from './fmt.js';
import { t as tcu } from './i18n.js';
import '../css/comingup.css';

export const WINDOW_DAYS = 30;
const DAY = 86400000;
const startOfDay = (ms) => { const x = new Date(ms); return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// reminders: Home reminder rows. money: [{ id, label, details }] (Home money entries). Returns the lines to show, in order.
export function comingUpItems({ reminders = [], money = [], now = Date.now() } = {}) {
  const today = startOfDay(now), edge = today + (WINDOW_DAYS + 1) * DAY; // everything before the end of the 30th day
  const out = [];
  for (const r of reminders) {
    if (!r || r.completed_at || r.deleted_at || !r.fire_at) continue;
    const snoozed = r.snoozed_until && r.snoozed_until > now;
    const repeating = !!r.repeat_rule;
    const at = snoozed ? r.snoozed_until : repeating ? reminderNextDue(r, now) : (r.snoozed_until && r.snoozed_until > r.fire_at ? r.snoozed_until : r.fire_at);
    if (!Number.isFinite(at)) continue;
    const overdue = !repeating && at <= now && !snoozed;
    if (!overdue && at >= edge) continue;
    out.push({ kind: 'reminder', id: r.id, title: r.label || '', at, overdue, repeat: repeating ? repeatLabel(r.repeat_rule) : '', snoozed: !!snoozed });
  }
  for (const m of money) {
    const d = m && m.details;
    if (!d || !Money.isUpcoming(d) || d.doneAt || !d.due) continue;
    const overdue = d.due < today;
    if (!overdue && d.due >= edge) continue;
    out.push({ kind: 'money', id: m.id, title: d.person || Money.KIND_LABELS[d.kind], at: d.due, overdue, repeat: d.repeat ? Money.REPEAT_LABELS[d.repeat] : '', amount: d.amount, moneyKind: d.kind, details: d });
  }
  out.sort((a, b) => (a.overdue === b.overdue ? a.at - b.at || (a.kind < b.kind ? -1 : 1) : a.overdue ? -1 : 1));
  return out;
}

// "Overdue · 3 Dec, 9:00 am", "Today, 9:00 am", "Tomorrow", "Sat, 19 Dec". Money has a day, a reminder a day and a time.
export function whenText(item, now = Date.now()) {
  const today = startOfDay(now), day = startOfDay(item.at);
  const dateOnly = lf.date(new Date(item.at), { weekday: 'short', day: 'numeric', month: 'short' });
  const clock = item.kind === 'reminder' ? lf.time(new Date(item.at), { hour: 'numeric', minute: '2-digit' }) : '';
  const name = item.overdue ? dateOnly : day === today ? tcu('js.cu.today') : day === today + DAY ? tcu('js.cu.tomorrow') : dateOnly;
  const base = [name, clock].filter(Boolean).join(', ');
  return [item.overdue ? `${tcu('js.cu.overdue')} \u00b7 ${base}` : base, item.snoozed ? tcu('js.cu.snoozed') : '', item.repeat].filter(Boolean).join(' \u00b7 ');
}

// Fills #coming-up-list; #coming-up itself never hides. The list container stays in the page: new lines arrive through motion.js.
export function paintComingUp({ items, symbol = '\u20b9', now = Date.now(), onOpen = () => {}, onMenu = () => {} } = {}) {
  const box = document.getElementById('coming-up'), list = document.getElementById('coming-up-list');
  if (!box || !list) return;
  const count = document.getElementById('coming-up-count');
  count.textContent = String(items.length); count.classList.toggle('hidden', !items.length);
  const empty = document.getElementById('coming-up-empty'); if (empty) empty.classList.toggle('hidden', items.length > 0);
  list.innerHTML = items.map((it) => {
    const icon = it.kind === 'reminder' ? 'i-reminder' : 'i-money';
    const amt = it.kind === 'money' ? `<span class="cu-amt">${esc(Money.formatAmount(it.amount, it.details?.cur || symbol))}</span>` : '';
    return `<div class="cu-row${it.overdue ? ' overdue' : ''}" data-id="${esc(it.id)}" data-kind="${it.kind}">`
      + `<button type="button" class="cu-main"><span class="cu-ic"><svg class="ic" aria-hidden="true"><use href="#${icon}"/></svg></span>`
      + `<span class="cu-t"><b>${esc(it.title || tcu(it.kind === 'reminder' ? 'js.cu.reminder' : 'js.cu.money'))}</b><small>${esc(whenText(it, now))}</small></span>${amt}</button>`
      + `<button type="button" class="cu-dot" aria-haspopup="dialog" aria-label="${esc(tcu('js.cu.actions', { name: it.title || '' }))}"><i aria-hidden="true"></i></button></div>`;
  }).join('');
  list.querySelectorAll('.cu-row').forEach((row, i) => {
    row.querySelector('.cu-main').onclick = () => onOpen(items[i]);
    row.querySelector('.cu-dot').onclick = () => onMenu(items[i]);
  });
  // The card is always there, in the same place: nothing coming up leaves it blank (Decision 765).
}

const btn = (cls, text, onclick) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = text; b.onclick = onclick; return b; };

// The dot's sheet: Reschedule or Mark as done. Resolves 'reschedule' | 'done' | null.
export function openItemMenu(item) {
  return new Promise((resolve) => {
    let chosen = null;
    openManaged({
      title: item.title || tcu(item.kind === 'reminder' ? 'js.cu.reminder' : 'js.cu.money'), className: 'cu-overlay',
      onClose: () => setTimeout(() => resolve(chosen), 0),
      build: (host, close) => {
        const list = document.createElement('div'); list.className = 'sp-list';
        const pick = (v) => () => { chosen = v; close(null); };
        list.append(btn('sp-opt cu-act-reschedule', tcu('js.cu.reschedule'), pick('reschedule')), btn('sp-opt cu-act-done', tcu('js.cu.mark_done'), pick('done')));
        host.appendChild(list);
      },
    });
  });
}

// Mark as done on Upcoming money (Decision 735): the amount and the account, both changeable, before saving.
// accounts: account names to offer. Resolves { amount (minor units), account } or null.
export function askDone({ details, accounts = [], symbol = '\u20b9' } = {}) {
  return new Promise((resolve) => {
    let result = null;
    openManaged({
      title: tcu('js.cu.mark_done'), className: 'cu-overlay',
      onClose: () => setTimeout(() => resolve(result), 0),
      build: (host, close) => {
        let account = details.account || '';
        const form = document.createElement('div'); form.className = 'cu-form';
        form.innerHTML = `<label class="field-label" for="cu-amount">${esc(tcu('js.cu.amount', { symbol }))}</label><input id="cu-amount" type="text" inputmode="decimal" autocomplete="off" value="${esc(Money.formatPlain(details.amount))}" />`
          + `<label class="field-label">${esc(tcu('js.cu.account'))}</label><button type="button" id="cu-account" class="sp-btn sp-select"></button><div id="cu-status" class="status-line" aria-live="polite"></div>`;
        host.appendChild(form);
        const accBtn = form.querySelector('#cu-account'), status = form.querySelector('#cu-status'), amount = form.querySelector('#cu-amount');
        const showAccount = () => { accBtn.textContent = account || tcu('js.cu.no_account'); accBtn.classList.toggle('empty', !account); };
        showAccount();
        accBtn.onclick = () => openManaged({
          title: tcu('js.cu.account'), className: 'cu-overlay',
          build: (h2, close2) => {
            const list = document.createElement('div'); list.className = 'sp-list';
            for (const name of ['', ...accounts]) list.appendChild(btn(`sp-opt${name === account ? ' on' : ''}`, name || tcu('js.cu.no_account'), () => { account = name; showAccount(); close2(null); }));
            h2.appendChild(list);
          },
        });
        const actions = document.createElement('div'); actions.className = 'sp-actions';
        actions.append(btn('secondary-btn', tcu('js.cu.cancel'), () => close(null)), btn('primary-btn cu-confirm', tcu('js.cu.mark_done'), () => {
          const r = Money.parseAmount(amount.value);
          if (!check([{ el: amount, ok: r.ok, msg: r.error }])) return; // Decision 788
          result = { amount: r.minor, account };
          close(null);
        }));
        host.appendChild(actions);
      },
    });
  });
}
