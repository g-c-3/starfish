// Accounts and balances (Decision 711). Pure functions: no database, no DOM, no network.
// An account exists through Money entries (money.js): an Opening balance entry names it, gives its type and the day it applies from;
// other entries link to it by name. A balance is worked out each time from those entries and is never stored.
import { isUpcoming, isBook, KIND_LABELS, reasonLabel } from './money.js';
import { t as tbl } from './i18n.js';
import { detailsOf } from './acctdetails.js';

export const CASH_ACCOUNT = 'Cash in hand';
export const ACCOUNT_TYPES = ['cash', 'bank', 'credit', 'prepaid', 'loan', 'finance'];
// Owed accounts count what is owed; Loan and Money lent move by their own records, never as a way to spend.
export const isOwed = (type) => type === 'credit' || type === 'loan';
export const isLent = (type) => type === 'loan' || type === 'finance';

// The groups accounts are listed in (Decision 766): the order of the Balance dialog, and the order of the buttons in Money settings (two to a row).
export const BALANCE_ORDER = ['cash', 'bank', 'credit', 'loan', 'finance', 'prepaid'];
export const SETTINGS_ORDER = ['cash', 'bank', 'prepaid', 'credit', 'finance', 'loan'];
export const categoryLabel = (type) => ({ cash: tbl('js.cat.cash'), bank: tbl('js.cat.bank'), credit: tbl('js.cat.credit'), loan: tbl('js.cat.loan'), finance: tbl('js.cat.finance'), prepaid: tbl('js.cat.prepaid') }[type] || '');
// accounts (from `balances` or `accountsOf`) grouped by type, in `order`; a type with none is left out unless `keepEmpty`.
export const groupByType = (accounts, order = BALANCE_ORDER, keepEmpty = false) => order.map((type) => ({ type, accounts: accounts.filter((a) => a.type === type) })).filter((g) => keepEmpty || g.accounts.length);
export const accountKey = (name) => String(name ?? '').trim().toLowerCase();
const startOfDay = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };

// Every account of a list of details: Cash in hand always, each Opening balance, and any name an entry links to.
// Result: Map key -> { key, name, type, opening: { amount, at } | null }. A later Opening balance for a name replaces an earlier one.
export function accountsOf(items) {
  const map = new Map();
  const ensure = (name) => {
    const key = accountKey(name);
    if (!key) return null;
    if (!map.has(key)) map.set(key, { key, name: String(name).trim(), type: key === accountKey(CASH_ACCOUNT) ? 'cash' : 'bank', opening: null });
    return map.get(key);
  };
  ensure(CASH_ACCOUNT);
  const list = (items || []).filter(Boolean);
  for (const d of list) {
    if (d.kind === 'opening') {
      const a = ensure(d.account);
      if (!a) continue;
      if (!a.opening || d.at >= a.opening.at) { a.opening = { amount: d.amount, at: d.at, ...(d.cur ? { cur: d.cur } : {}) }; a.name = String(d.account).trim(); a.party = d.party || ''; a.total = d.total ?? null; a.purpose = d.purpose || ''; a.type = ACCOUNT_TYPES.includes(d.acctType) ? d.acctType : a.type; }
    }
  }
  for (const d of list) {
    if (d.kind === 'opening') continue;
    ensure(d.account); ensure(d.counter);
    for (const p of d.splits || []) ensure(p.account);
  }
  for (const a of map.values()) a.details = detailsOf(list, a.key);
  return map;
}

// What one entry does to accounts: [{ account (name, '' when none), delta (plus adds to the account's money), at }].
// expected: an open Upcoming entry also counts, on its due day.
export function effectsOf(d, { expected = false } = {}) {
  if (!d || isBook(d)) return []; // an Opening balance and a Balance correction are read by balances() and ledger()
  const out = [];
  const parts = Array.isArray(d.splits) && d.splits.length > 1 ? d.splits.map((p) => ({ account: p.account || d.account || '', amount: p.amount, method: p.method || '' })) : [{ account: d.account || '', amount: d.amount, method: d.method || '' }];
  const push = (list, sign, at) => { for (const p of list) out.push({ account: p.account, delta: sign * p.amount, at, method: p.method, ...(p.open ? { open: true } : {}) }); };
  if (d.kind === 'spent') push(parts, -1, d.at);
  else if (d.kind === 'received') push(parts, 1, d.at);
  else if (d.kind === 'deposit' || d.kind === 'withdrawal') {
    const sign = d.kind === 'deposit' ? 1 : -1;
    push(parts, sign, d.at);
    if (d.counter) out.push({ account: d.counter, delta: -sign * d.amount, at: d.at, role: 'counter' });
  } else if (isUpcoming(d)) {
    const sign = d.kind === 'toreceive' ? 1 : -1;
    if (d.doneAt) push(parts, sign, d.doneAt);
    else if (expected) push(parts.map((x) => ({ ...x, open: true })), sign, d.due);
  }
  return out;
}

// Balance of every account, in the order Cash in hand, then by name. An account's movements count from the day of its Opening balance.
// A Credit card shows what is owed, so its movements count the other way.
// Result: { accounts: [{ key, name, type, opening, balance, moves }], unassigned: { moves, net } } (net: money in minus money out of entries linked to no account).
// A closed account leaves the lists once nothing is left on it (Decision 727); money recorded on it later brings it back.
const isShut = (a, until) => a.details.closedAt !== null && a.balance === 0 && (until === null || a.details.closedAt < until);

export function balances(items, opts = {}) {
  const map = accountsOf(items);
  const until = Number.isFinite(opts.until) ? opts.until : null; // the balance before this time (a statement reads it at the end of its period)
  const later = (a) => until !== null && !!a.opening && a.opening.at >= until;
  const acc = new Map([...map.values()].map((a) => [a.key, { ...a, balance: a.opening && !later(a) ? a.opening.amount : 0, moves: 0 }]));
  const un = { moves: 0, net: 0 };
  for (const d of (items || []).filter(Boolean)) {
    if (d.kind === 'adjust') { // a Balance correction moves the shown balance directly
      const a = acc.get(accountKey(d.account));
      if (!a || (until !== null && d.at >= until) || (a.opening && d.at < startOfDay(a.opening.at))) continue;
      a.balance += d.dir === 'up' ? d.amount : -d.amount;
      a.moves++;
      continue;
    }
    for (const e of effectsOf(d, opts)) {
      if (until !== null && e.at >= until) continue;
      const a = acc.get(accountKey(e.account));
      if (!a) { un.moves++; un.net += e.delta; continue; }
      if (!e.open && a.opening && e.at < startOfDay(a.opening.at)) continue;
      a.balance += isOwed(a.type) ? -e.delta : e.delta;
      a.moves++;
    }
  }
  const cash = accountKey(CASH_ACCOUNT);
  const accounts = [...acc.values()].filter((a) => a.key === cash || (!later(a) && !isShut(a, until))).sort((x, y) => (x.key === cash ? -1 : y.key === cash ? 1 : x.name.localeCompare(y.name)));
  return { accounts, unassigned: un };
}

// The account an entry with a payment method most likely belongs to: the one last used with the same method. '' when none.
export function defaultAccountFor(items, method) {
  const m = String(method ?? '').trim().toLowerCase();
  if (!m) return '';
  let best = null;
  for (const d of (items || []).filter(Boolean)) {
    if (isBook(d) || !d.account || String(d.method ?? '').trim().toLowerCase() !== m) continue;
    if (!best || d.at > best.at) best = d;
  }
  if (best) return best.account;
  return m === 'cash' ? CASH_ACCOUNT : '';
}

// Rename and delete of an account (Decision 715). Each returns a new details object, or null when the entry does not link to the account.
// An Opening balance is renamed here too; deleting an account sends its Opening balance to Trash instead (the caller), so removeAccountIn leaves it alone.
export function renameAccountIn(d, fromKey, to) {
  if (!d) return null;
  const hit = (n) => !!n && accountKey(n) === fromKey;
  let changed = false;
  const out = { ...d };
  if (hit(d.account)) { out.account = to; changed = true; }
  if (hit(d.counter)) { out.counter = to; changed = true; }
  if (Array.isArray(d.splits)) out.splits = d.splits.map((p) => (hit(p.account) ? (changed = true, { ...p, account: to }) : p));
  return changed ? out : null;
}
export function removeAccountIn(d, key) {
  if (!d || isBook(d)) return null;
  const hit = (n) => !!n && accountKey(n) === key;
  let changed = false;
  const out = { ...d };
  if (hit(d.account)) { delete out.account; delete out.counter; changed = true; } // a counter without its account would move one side only
  else if (hit(d.counter)) { delete out.counter; changed = true; }
  if (Array.isArray(d.splits)) out.splits = d.splits.map((p) => { if (!hit(p.account)) return p; changed = true; const { account, ...rest } = p; return rest; });
  return changed ? out : null;
}
// An entry of the account book: an Opening balance or a Balance correction of this account. Deleting the account sends these to Trash.
export const isBookEntryOf = (d, key) => !!d && isBook(d) && accountKey(d.account) === key;

// The account book of one account (Decision 717): every movement with the balance after it, like a bank statement.
// Balances are shown the way the account is read: a Credit card shows what is owed, so a charge raises it and a payment lowers it.
// from, until: only the lines from `from` up to (not including) `until`; open is the balance before the first of them.
// Result: { account, open, close, in, out, count, lines: [{ at, delta, balance, kind: 'opening' | 'adjust' | 'move', role, method, entry }], last } or null.
export function ledger(items, key, { from = null, until = null, expected = false } = {}) {
  const account = accountsOf(items).get(key);
  if (!account) return null;
  const sign = isOwed(account.type) ? -1 : 1;
  const floor = account.opening ? startOfDay(account.opening.at) : -Infinity; // movements count from the day of the Opening balance
  const ev = [];
  let seq = 0;
  if (account.opening) ev.push({ at: account.opening.at, delta: account.opening.amount, kind: 'opening', role: '', method: '', entry: null, seq: seq++ });
  for (const d of (items || []).filter(Boolean)) {
    if (d.kind === 'opening') continue;
    if (d.kind === 'adjust') {
      if (accountKey(d.account) === key && d.at >= floor) ev.push({ at: d.at, delta: d.dir === 'up' ? d.amount : -d.amount, kind: 'adjust', role: '', method: '', entry: d, seq: seq++ });
      continue;
    }
    for (const e of effectsOf(d, { expected })) {
      if (accountKey(e.account) === key && e.at >= floor) ev.push({ at: e.at, delta: sign * e.delta, kind: 'move', role: e.role || '', method: e.method || '', entry: d, seq: seq++ });
    }
  }
  ev.sort((x, y) => x.at - y.at || x.seq - y.seq);
  let run = 0;
  for (const e of ev) { run += e.delta; e.balance = run; }
  const lo = from === null ? -Infinity : from, hi = until === null ? Infinity : until;
  const lines = ev.filter((e) => e.at >= lo && e.at < hi);
  const before = ev.filter((e) => e.at < lo);
  const open = before.length ? before[before.length - 1].balance : 0;
  const up = lines.filter((e) => e.delta > 0).reduce((n, e) => n + e.delta, 0);
  const down = lines.filter((e) => e.delta < 0).reduce((n, e) => n - e.delta, 0);
  return { account, open, close: lines.length ? lines[lines.length - 1].balance : open, in: up, out: down, count: lines.length, lines, last: ev.length ? ev[ev.length - 1] : null };
}

// The words of one ledger line: { title, sub, note, badge } (badge: 'opening' | 'adjust' | '' ).
export function describeLine(line) {
  if (line.kind === 'opening') return { title: tbl('js.ledger.opening'), sub: '', note: '', badge: 'opening' };
  const d = line.entry;
  if (line.kind === 'adjust') {
    return { title: KIND_LABELS.adjust, sub: reasonLabel(d.reason), note: d.note || '', badge: 'adjust' };
  }
  const label = d.link || KIND_LABELS[d.kind]; // a linked payment is named by what it is: Repayment, Top-up, Bill Payment, Transfer (Decisions 755, 762)
  const tags = String(d.category || '').split(',').map((x) => x.trim()).filter(Boolean).join(', ');
  const name = d.person ? ` · ${d.person}` : '';
  if (line.role === 'counter') {
    const to = d.kind === 'deposit' ? tbl('js.ledger.transfer_to', { name: d.account }) : tbl('js.ledger.transfer_from', { name: d.account });
    return d.link ? { title: d.link, sub: to, note: '', badge: '' } : { title: to, sub: label, note: '', badge: '' }; // a linked payment keeps its own name on both sides
  }
  return { title: `${label}${name}`, sub: [line.method, tags].filter(Boolean).join(' · '), note: '', badge: '' };
}

// How a balance is coloured (Decision 721): green above zero, red below it, plain at zero. A credit card holds what is owed: green while none
// of it is used (or it is paid beyond what was owed), red once it is spent.
export function balanceTone(account) {
  const v = account.balance;
  if (!v) return '';
  if (isOwed(account.type)) return v > 0 ? 'amt-neg' : 'amt-pos';
  return v > 0 ? 'amt-pos' : 'amt-neg';
}

// Entries with a movement linked to no account, newest first (the review of Decision 782). rows: [{ id, label, details }].
export function unassignedOf(rows) {
  const at = (d) => d.doneAt || d.at;
  return rows.filter((r) => effectsOf(r.details).some((e) => !e.account)).sort((a, b) => at(b.details) - at(a.details));
}

// Matching an account to its statement (Decision 784). lines: ledger lines up to the statement day; unticked: the seq of each line not on it.
// hint: one line, else two, whose tick or untick closes the difference.
export function matchUp({ lines, close, statement, unticked = new Set() }) {
  const moves = lines.filter((l) => l.kind !== 'opening' && l.delta);
  const cleared = close - moves.reduce((n, l) => (unticked.has(l.seq) ? n + l.delta : n), 0);
  const diff = statement - cleared, flip = (l) => (unticked.has(l.seq) ? l.delta : -l.delta);
  let hint = null;
  if (diff) {
    const one = moves.find((l) => flip(l) === diff), seen = new Map();
    if (one) hint = [one];
    else for (const l of moves) { const other = seen.get(diff - flip(l)); if (other) { hint = [other, l]; break; } seen.set(flip(l), l); }
  }
  return { cleared, diff, hint };
}
