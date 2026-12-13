// Money entries (Decision 124). Pure functions only: no database, no DOM, no network.
// Amounts are whole numbers of the smallest unit (two decimals). Status is derived, never stored.

import { amount, separators } from './fmt.js';
import { t as tmo } from './i18n.js';

export const KINDS = ['spent', 'received', 'deposit', 'withdrawal', 'topay', 'toreceive', 'opening', 'adjust', 'limit', 'details'];
export const LIMIT_REASONS = ['increased', 'decreased', 'correction'];
// Opening balance names an account and the day it applies from (Decision 711). It is not a payment: it stays out of the totals, the chart and the statement, and is made from the Balance screen, not the form.
export const isOpening = (d) => !!d && d.kind === 'opening';
// A Balance correction changes an account's balance up or down and records why (Decision 717). Like an Opening balance it is not a payment: it stays out of the totals, the chart and the payment lists, and is made from the account page.
export const isAdjust = (d) => !!d && d.kind === 'adjust';
// Account details and Limit change (Decision 724) are account book entries too: never payments.
export const isBook = (d) => isOpening(d) || isAdjust(d) || (!!d && (d.kind === 'details' || d.kind === 'limit'));
export const ADJUST_REASONS = ['starting', 'missed', 'wrong', 'fee', 'interest', 'cash', 'reconciled', 'other'];
export const ADJUST_LABELS = {
  get starting() { return tmo('js.money.reason_starting'); }, get missed() { return tmo('js.money.reason_missed'); },
  get wrong() { return tmo('js.money.reason_wrong'); }, get fee() { return tmo('js.money.reason_fee'); },
  get interest() { return tmo('js.money.reason_interest'); }, get cash() { return tmo('js.money.reason_cash'); },
  get reconciled() { return tmo('js.money.reason_reconciled'); }, get other() { return tmo('js.money.reason_other'); },
};
export const reasonLabel = (r) => (ADJUST_REASONS.includes(r) ? ADJUST_LABELS[r] : String(r || ''));
export const UPCOMING_KINDS = ['topay', 'toreceive'];
// Repeat on Upcoming (Decisions 733, 734, 759): a series keeps one open entry whose due day is the next occurrence.
export const REPEATS = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'];
const MONTH_STEP = { monthly: 1, quarterly: 3, yearly: 12 };
export const REPEAT_LABELS = {
  get daily() { return tmo('js.money.repeat_daily'); }, get weekly() { return tmo('js.money.repeat_weekly'); }, get monthly() { return tmo('js.money.repeat_monthly'); },
  get quarterly() { return tmo('js.money.repeat_quarterly'); }, get yearly() { return tmo('js.money.repeat_yearly'); },
};
export const WIDGET_KINDS = ['spent', 'received']; // the quick-capture widget keeps its two chips (Decisions 707, 758)
// The three groups of the form, each with its two kinds (Decisions 707, 758). Only Payment counts in the month totals.
export const GROUPS = [
  { id: 'payment', kinds: ['spent', 'received'] },
  { id: 'bank', kinds: ['deposit', 'withdrawal'] },
  { id: 'upcoming', kinds: ['topay', 'toreceive'] },
];
export const groupOf = (kind) => (GROUPS.find((g) => g.kinds.includes(kind)) || GROUPS[0]).id;
// How a Bank entry was made. The key is what is stored.
export const BANK_VIA = ['atm', 'challan', 'draft', 'cheque'];
const VIA_SUMMARY = { atm: 'ATM', challan: 'Challan', draft: 'Demand Draft', cheque: 'Cheque' };
export const VIA_LABELS = {
  get atm() { return tmo('js.money.via_atm'); }, get challan() { return tmo('js.money.via_challan'); },
  get draft() { return tmo('js.money.via_draft'); }, get cheque() { return tmo('js.money.via_cheque'); },
};
export const isBank = (d) => !!d && (d.kind === 'deposit' || d.kind === 'withdrawal');
export const isUpcoming = (d) => !!d && UPCOMING_KINDS.includes(d.kind);
// One payment can be split over several methods: they are stored as one text joined with " + " (Decision 707).
export const METHOD_JOIN = ' + ';
export const splitMethods = (text) => String(text ?? '').split('+').map((m) => m.trim()).filter(Boolean);
export const joinMethods = (list) => list.join(METHOD_JOIN);
// The method text of an entry: with split amounts each name carries its amount (Decision 708).
export const methodLine = (d, fmt) => (d && Array.isArray(d.splits) && d.splits.length > 1 ? joinMethods(d.splits.map((p) => `${p.method} ${fmt(p.amount)}`)) : (d && d.method) || '');
// Read when asked, so the text follows the language in force. summary() does not use these: its words are stored (see SUMMARY_KIND).
export const KIND_LABELS = {
  get details() { return tmo('js.close.kind'); },
  get limit() { return tmo('js.limit.kind'); },
  get spent() { return tmo('js.money.kind_spent'); },
  get received() { return tmo('js.money.kind_received'); },
  get deposit() { return tmo('js.money.kind_deposit'); }, get withdrawal() { return tmo('js.money.kind_withdrawal'); },
  get topay() { return tmo('js.money.kind_topay'); }, get toreceive() { return tmo('js.money.kind_toreceive'); },
  get opening() { return tmo('js.money.kind_opening'); }, get adjust() { return tmo('js.money.kind_adjust'); },
};
// The words of summary(), which is kept in an entry's label and search index and compared when a name is edited: fixed on purpose.
const SUMMARY_KIND = { spent: 'Spent', received: 'Received', deposit: 'Deposit', withdrawal: 'Withdrawal', topay: 'To pay', toreceive: 'To receive', limit: 'Credit limit', details: 'Account details', adjust: 'Correction', opening: 'Opening balance' };
export const DEFAULT_SYMBOL = '₹';
export const MAX_MINOR = 1e13;

// The names are read when asked, so they follow the language in force; the symbols are what is stored.
export const CURRENCIES = [
  { symbol: '₹', get name() { return tmo('js.money.cur_inr'); } },
  { symbol: '$', get name() { return tmo('js.money.cur_usd'); } },
  { symbol: '€', get name() { return tmo('js.money.cur_eur'); } },
  { symbol: '£', get name() { return tmo('js.money.cur_gbp'); } },
  { symbol: '¥', get name() { return tmo('js.money.cur_jpy'); } },
  { symbol: '₩', get name() { return tmo('js.money.cur_krw'); } },
  { symbol: '₽', get name() { return tmo('js.money.cur_rub'); } },
  { symbol: '₺', get name() { return tmo('js.money.cur_try'); } },
  { symbol: '₪', get name() { return tmo('js.money.cur_ils'); } },
  { symbol: '₫', get name() { return tmo('js.money.cur_vnd'); } },
  { symbol: '฿', get name() { return tmo('js.money.cur_thb'); } },
  { symbol: '₱', get name() { return tmo('js.money.cur_php'); } },
  { symbol: '₦', get name() { return tmo('js.money.cur_ngn'); } },
  { symbol: 'R$', get name() { return tmo('js.money.cur_brl'); } },
  { symbol: 'Rs', get name() { return tmo('js.money.cur_rs'); } }
];

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const isTime = (v) => Number.isFinite(v) && v > 0;

// The digits of what was typed, with a dot as the decimal mark: "12,50" and "1.234,50" are read as a comma decimal, "1,234.50"
// as before; "1.234" is a thousand only where the phone groups with a dot (Decision 626). Anything else loses its commas and spaces.
function amountText(input) {
  const t = String(input ?? '').replace(/[\s\u00a0\u202f']/g, '');
  if (/^\d+(\.\d{1,2})?$/.test(t)) return t;
  if (/^\d+,\d{1,2}$/.test(t)) return t.replace(',', '.');
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(t)) return t.replace(/\./g, '').replace(',', '.');
  if (/^\d{1,3}(\.\d{3})+$/.test(t) && separators().group === '.') return t.replace(/\./g, '');
  return t.replace(/,/g, '');
}

export function parseAmount(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return { ok: false, error: tmo('js.money.err_not_valid_amount') };
    input = String(input);
  }
  const s = amountText(input);
  if (!s) return { ok: false, error: tmo('js.money.err_enter_amount') };
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return { ok: false, error: tmo('js.money.err_amount_format') };
  const [whole, frac = ''] = s.split('.');
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (minor <= 0) return { ok: false, error: tmo('js.money.err_amount_zero') };
  if (minor > MAX_MINOR) return { ok: false, error: tmo('js.money.err_amount_large') };
  return { ok: true, minor };
}

function group(intStr, indian) {
  if (!indian || intStr.length <= 3) return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const head = intStr.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${head},${intStr.slice(-3)}`;
}

// Plain number, no symbol. Indian grouping (1,00,000) only when indian is true.
export function formatPlain(minor, indian = false) {
  const neg = minor < 0;
  const abs = Math.abs(Math.round(minor));
  const whole = String(Math.floor(abs / 100));
  const frac = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}${group(whole, indian)}.${frac}`;
}

export function formatAmount(minor, symbol = DEFAULT_SYMBOL) {
  const sym = cleanSymbol(symbol);
  const body = amount(Math.abs(minor), sym === '₹' || sym === 'Rs'); // the phone's separators (Decision 626); formatPlain stays fixed for stored text
  return `${minor < 0 ? '-' : ''}${sym}${/[A-Za-z]$/.test(sym) ? ' ' : ''}${body}`;
}

export function cleanSymbol(text) {
  const s = str(text);
  // eslint-disable-next-line no-control-regex
  return s && s.length <= 5 && !/[\u0000-\u001f]/.test(s) ? s : DEFAULT_SYMBOL;
}

export function validateSymbol(text) {
  const s = str(text);
  if (!s) return { ok: false, error: tmo('js.money.err_enter_symbol') };
  if (s.length > 5) return { ok: false, error: tmo('js.money.err_symbol_long') };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(s)) return { ok: false, error: tmo('js.money.err_symbol_invalid') };
  return { ok: true, symbol: s };
}

const startOfDay = (ms) => { const x = new Date(ms); return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };

// Upcoming: open, overdue (the due day is before today), done. Null for the rest.
export function status(d, now = Date.now()) {
  if (isUpcoming(d)) return d.doneAt ? 'done' : (d.due && d.due < startOfDay(now) ? 'overdue' : 'open');
  return null;
}

// Read when asked, like KIND_LABELS.
export const isClosed = (d, now) => { const st = status(d, now); return st === 'done'; };
export const STATUS_LABELS = {
  get open() { return tmo('js.money.status_open'); },
  get overdue() { return tmo('js.money.status_overdue'); }, get done() { return tmo('js.money.status_done'); },
};

// Checks and trims a details object. Fields that belong to another kind are dropped.
// An entry's own currency is kept on every kind (Decision 772); without one it follows the default.
export function normalize(input, now = Date.now()) {
  const r = normalizeKind(input, now);
  return r.ok && input.cur ? { ...r, value: { ...r.value, cur: cleanSymbol(input.cur) } } : r;
}

function normalizeKind(input, now) {
  const d = input || {};
  if (!KINDS.includes(d.kind)) return { ok: false, error: tmo('js.money.err_pick_kind') };
  if (d.kind === 'limit') { // a card's limit from this time on (Decision 726); the first one has no earlier limit and no reason
    if (!Number.isInteger(d.to) || d.to <= 0 || d.to > MAX_MINOR) return { ok: false, error: tmo('js.money.err_amount_whole') };
    if (!str(d.account)) return { ok: false, error: tmo('js.money.err_account_needed') };
    const had = Number.isInteger(d.from);
    if (had && !LIMIT_REASONS.includes(d.reason)) return { ok: false, error: tmo('js.money.err_reason') };
    return { ok: true, value: { kind: 'limit', amount: d.to, to: d.to, ...(had ? { from: d.from, reason: d.reason } : {}), account: str(d.account).slice(0, 40), category: '', method: '', at: isTime(d.at) ? d.at : now } };
  }
  if (d.kind === 'details') { // account details as they stand from this time on; the latest holds (Decisions 724, 727)
    if (!str(d.account)) return { ok: false, error: tmo('js.money.err_account_needed') };
    return { ok: true, value: { kind: 'details', amount: 0, account: str(d.account).slice(0, 40), number: str(d.number).slice(0, 40), notes: str(d.notes).slice(0, 200), loanName: str(d.loanName).slice(0, 40), ...(isTime(d.closedAt) ? { closedAt: d.closedAt } : {}), category: '', method: '', at: isTime(d.at) ? d.at : now } };
  }
  if (d.kind === 'adjust') {
    if (!Number.isInteger(d.amount) || d.amount <= 0 || d.amount > MAX_MINOR) return { ok: false, error: tmo('js.money.err_adjust_amount') };
    if (!str(d.account)) return { ok: false, error: tmo('js.money.err_account_needed') };
    if (!ADJUST_REASONS.includes(d.reason)) return { ok: false, error: tmo('js.money.err_reason') };
    if (!str(d.note)) return { ok: false, error: tmo('js.money.err_what') };
    const out = { kind: 'adjust', amount: d.amount, account: str(d.account).slice(0, 40), dir: d.dir === 'down' ? 'down' : 'up', reason: d.reason, note: str(d.note).slice(0, 200), category: '', method: '', at: isTime(d.at) ? d.at : now };
    if (Number.isInteger(d.from) && Number.isInteger(d.to)) { out.from = d.from; out.to = d.to; } // the balance before and after, for the record
    return { ok: true, value: out };
  }
  if (d.kind === 'opening') {
    if (!Number.isInteger(d.amount) || d.amount < 0 || d.amount > MAX_MINOR) return { ok: false, error: tmo('js.money.err_amount_whole') };
    if (!str(d.account)) return { ok: false, error: tmo('js.money.err_account_needed') };
    return { ok: true, value: { kind: 'opening', amount: d.amount, account: str(d.account).slice(0, 40), acctType: ['cash', 'bank', 'credit', 'prepaid', 'loan', 'finance'].includes(d.acctType) ? d.acctType : 'bank', ...(str(d.purpose) ? { purpose: str(d.purpose).slice(0, 80) } : {}), ...(str(d.party) ? { party: str(d.party).slice(0, 40) } : {}), ...(Number.isInteger(d.total) && d.total > 0 && d.total <= MAX_MINOR ? { total: d.total } : {}), category: '', method: '', at: isTime(d.at) ? d.at : now } };
  }
  if (!Number.isInteger(d.amount) || d.amount <= 0 || d.amount > MAX_MINOR) {
    return { ok: false, error: tmo('js.money.err_amount_whole') };
  }
  const out = {
    kind: d.kind,
    amount: d.amount,
    category: str(d.category),
    method: str(d.method),
    at: isTime(d.at) ? d.at : now
  };
  // Payment split over methods: each part has its own amount and the parts add up to the whole (Decision 708). One method has no parts.
  if (Array.isArray(d.splits) && d.splits.length > 1) {
    const parts = [];
    for (const sp of d.splits) {
      const name = str(sp && sp.method);
      if (!name || !Number.isInteger(sp.amount) || sp.amount <= 0) return { ok: false, error: tmo('js.money.err_split_part') };
      parts.push(str(sp.account) ? { method: name, amount: sp.amount, account: str(sp.account).slice(0, 40) } : { method: name, amount: sp.amount });
    }
    if (parts.reduce((n, p) => n + p.amount, 0) !== d.amount) return { ok: false, error: tmo('js.money.err_split_sum') };
    out.splits = parts;
    out.method = joinMethods(parts.map((p) => p.method));
  }
  if (str(d.account)) out.account = str(d.account).slice(0, 40); // the account the money moved in or out of (Decision 711)
  if (d.kind === 'deposit' || d.kind === 'withdrawal') {
    out.via = BANK_VIA.includes(d.via) ? d.via : '';
    if (str(d.link) && str(d.counter)) out.link = str(d.link).slice(0, 20); // Bill Payment, Top-up, Repayment, Transfer, Loan, Cash advance (Decision 755)
    if (str(d.counter)) out.counter = str(d.counter).slice(0, 40); // the other side of a deposit or withdrawal, usually Cash in hand
  }
  if (['spent', 'received', 'deposit', 'withdrawal'].includes(d.kind) && str(d.person)) out.person = str(d.person).slice(0, 60); // an optional name (Decision 716)
  if (UPCOMING_KINDS.includes(d.kind)) {
    if (!isTime(d.due)) return { ok: false, error: tmo('js.money.err_due_needed') };
    out.person = str(d.person);
    out.due = d.due;
    out.doneAt = isTime(d.doneAt) ? d.doneAt : null;
    if (REPEATS.includes(d.repeat)) {
      out.repeat = d.repeat;
      if (MONTH_STEP[d.repeat]) out.day = Number.isInteger(d.day) && d.day >= 1 && d.day <= 31 ? d.day : new Date(d.due).getDate(); // the chosen day of the month; a short month uses its last day
      if (isTime(d.slot) && startOfDay(d.slot) !== startOfDay(d.due)) out.slot = startOfDay(d.slot); // Reschedule moved this time only: the series is still counted from `slot`
      if (isTime(d.until)) {
        out.until = startOfDay(d.until);
        if (out.until < startOfDay(d.due)) return { ok: false, error: tmo('js.money.err_until_before') };
      }
    }
    if (d.notify === false) out.notify = false; // on by default; only an off switch is stored
  }
  return { ok: true, value: out };
}

// The due day `steps` occurrences after `due` (a day at local midnight). Daily adds a day; weekly keeps the weekday; the others keep `day`, clamped to the last day of a short month.
export function dueAfter(due, repeat, steps = 1, day = new Date(due).getDate()) {
  const x = new Date(due);
  if (repeat === 'daily' || repeat === 'weekly') { x.setDate(x.getDate() + (repeat === 'daily' ? 1 : 7) * steps); return x.getTime(); }
  if (!MONTH_STEP[repeat]) return null;
  const first = new Date(x.getFullYear(), x.getMonth() + MONTH_STEP[repeat] * steps, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return new Date(first.getFullYear(), first.getMonth(), Math.min(day, last)).getTime();
}

// The next due day of a repeating entry, or null when it does not repeat or the end day has passed.
export function nextDue(d) {
  if (!isUpcoming(d) || !REPEATS.includes(d.repeat)) return null;
  const n = dueAfter(d.slot || d.due, d.repeat, 1, d.day);
  return n === null || (d.until && n > d.until) ? null : n;
}

// Marking an Upcoming entry paid or received. { paid, next }: `paid` is the entry to store as done (a one-off copy of this time when the entry
// repeats), `next` the entry that stays open with the next due day, or null when the entry does not repeat or the series has ended.
export function markPaid(d, now = Date.now()) {
  if (!isUpcoming(d)) return { ok: false, error: tmo('js.money.err_only_upcoming') };
  const next = nextDue(d);
  if (!REPEATS.includes(d.repeat)) return { ok: true, paid: { ...d, doneAt: now }, next: null, inPlace: true };
  const { repeat, day, until, slot, ...one } = d;
  if (next === null) return { ok: true, paid: { ...d, doneAt: now }, next: null, inPlace: true }; // the last one: the entry itself is done
  return { ok: true, paid: { ...one, doneAt: now }, next: { ...d, slot: undefined, due: next, doneAt: null }, inPlace: false };
}

// Reschedule (Decision 735): an open Upcoming entry moves to another day. It moves that time only: a repeating entry keeps counting its
// series from the day it had, so the next one is not shifted. Returns { ok, value } like `normalize`.
export function reschedule(d, day) {
  if (!isUpcoming(d) || d.doneAt) return { ok: false, error: tmo('js.money.err_only_upcoming') };
  if (!isTime(day)) return { ok: false, error: tmo('js.money.err_due_needed') };
  const moved = { ...d, due: startOfDay(day) };
  if (REPEATS.includes(d.repeat)) moved.slot = d.slot || d.due; else delete moved.slot;
  return normalize(moved);
}

// Returns a new details object: an Upcoming entry marked done now, or open again.
export function setDone(d, done, now = Date.now()) {
  if (!isUpcoming(d)) return { ok: false, error: tmo('js.money.err_only_upcoming') };
  return { ok: true, value: { ...d, doneAt: done ? now : null } };
}

export function toJson(d) {
  return JSON.stringify({ v: 1, ...d });
}

export function fromJson(text) {
  try {
    const { v, ...rest } = JSON.parse(text);
    if (v !== 1) return null;
    const r = normalize(rest);
    return r.ok ? r.value : null;
  } catch { return null; }
}

// Readable summary kept in the label and search index. No symbol, so a symbol change only relabels.
export function summary(d) {
  const amt = formatPlain(d.amount);
  const cat = d.category ? ` · ${d.category}` : '';
  if (d.kind === 'opening') return `Opening balance ${amt}${d.account ? ` · ${d.account}` : ''}`;
  if (d.kind === 'adjust') return `Correction ${d.dir === 'down' ? '-' : '+'}${amt}${d.account ? ` · ${d.account}` : ''}`;
  if (d.kind === 'topay') return `To pay ${amt}${d.person ? ` to ${d.person}` : ''}${cat}`;
  if (d.kind === 'toreceive') return `To receive ${amt}${d.person ? ` from ${d.person}` : ''}${cat}`;
  if (isBank(d)) return `${d.link || SUMMARY_KIND[d.kind]} ${amt}${d.via ? ` via ${VIA_SUMMARY[d.via]}` : ''}${d.person ? ` · ${d.person}` : ''}${cat}`;
  if (d.kind === 'spent') return `Spent ${amt}${d.person ? ` to ${d.person}` : ''}${cat}`;
  if (d.kind === 'received') return `Received ${amt}${d.person ? ` from ${d.person}` : ''}${cat}`;
  return `${SUMMARY_KIND[d.kind]} ${amt}${cat}`;
}

// Entry row to details. Money rows read money_json; legacy expense rows (REAL, major units) count as Spent.
export function fromRow(row) {
  if (!row) return null;
  if (row.type === 'money') return row.money_json ? fromJson(row.money_json) : null;
  if (row.type === 'expense' && Number.isFinite(row.amount) && row.amount > 0) {
    const cat = row.expense_category && row.expense_category !== 'uncategorized' ? row.expense_category : '';
    return { kind: 'spent', amount: Math.round(row.amount * 100), category: cat, method: '', at: row.created_at };
  }
  return null;
}

export function monthRange(year, month) {
  return { start: new Date(year, month, 1).getTime(), end: new Date(year, month + 1, 1).getTime() };
}

// Net = Received - Spent. Items are details objects (see fromRow).
export function monthTotals(items, year, month) {
  const { start, end } = monthRange(year, month);
  let spent = 0;
  let received = 0;
  for (const d of items) {
    if (!d || d.at < start || d.at >= end) continue;
    if (d.kind === 'spent') spent += d.amount;
    else if (d.kind === 'received') received += d.amount;
  }
  return { spent, received, net: received - spent };
}

// Bars for the chart under the month header, from the same details objects as monthTotals. One pass.
// mode 'month': the 6 months ending at the shown one. mode 'week': the weeks of the shown month, Monday to Sunday, the first
// and last cut at the month edges.
export function trendBuckets(items, year, month, mode = 'month') {
  const buckets = [];
  if (mode === 'week') {
    const last = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= last;) {
      const dow = (new Date(year, month, day).getDay() + 6) % 7; // Monday = 0
      const to = Math.min(last, day + (6 - dow));
      buckets.push({ start: new Date(year, month, day).getTime(), end: new Date(year, month, to + 1).getTime(), from: day, to, spent: 0, received: 0 });
      day = to + 1;
    }
  } else {
    for (let i = 5; i >= 0; i--) {
      const r = monthRange(year, month - i);
      const first = new Date(r.start);
      buckets.push({ start: r.start, end: r.end, y: first.getFullYear(), m: first.getMonth(), spent: 0, received: 0 });
    }
  }
  const lo = buckets[0].start;
  const hi = buckets[buckets.length - 1].end;
  for (const d of items) {
    if (!d || (d.kind !== 'spent' && d.kind !== 'received') || d.at < lo || d.at >= hi) continue;
    const b = buckets.find((x) => d.at >= x.start && d.at < x.end);
    if (b) b[d.kind] += d.amount;
  }
  return buckets;
}

// Upcoming totals (Decision 710): what is still to pay and still to receive, the part of each that is overdue, and how many entries that is. Done entries are left out.
export function upcomingTotals(items, now = Date.now()) {
  const r = { toPay: 0, toReceive: 0, overduePay: 0, overdueReceive: 0, open: 0 };
  for (const d of items) {
    if (!isUpcoming(d) || d.doneAt) continue;
    const late = status(d, now) === 'overdue';
    r.open++;
    if (d.kind === 'topay') { r.toPay += d.amount; if (late) r.overduePay += d.amount; } else { r.toReceive += d.amount; if (late) r.overdueReceive += d.amount; }
  }
  return r;
}

// Distinct non-empty values of a field, newest first, case-insensitive. For the category and payment method lists.
export function recentValues(items, field, limit = 8) {
  const seen = new Set();
  const out = [];
  for (const d of [...items].filter(Boolean).sort((a, b) => b.at - a.at)) {
    const v = str(d[field]);
    const k = v.toLowerCase();
    if (!v || seen.has(k)) continue;
    seen.add(k);
    out.push(v);
    if (out.length >= limit) break;
  }
  return out;
}
