// Accounts and balances (Decision 711). Pure functions: no database, no DOM, no network.
// An account exists through Money entries (money.js): an Opening balance entry names it, gives its type and the day it applies from;
// other entries link to it by name. A balance is worked out each time from those entries and is never stored.
import { isUpcoming } from './money.js';

export const CASH_ACCOUNT = 'Cash in hand';
export const ACCOUNT_TYPES = ['cash', 'bank', 'credit'];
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
      if (!a.opening || d.at >= a.opening.at) { a.opening = { amount: d.amount, at: d.at }; a.name = String(d.account).trim(); a.type = ACCOUNT_TYPES.includes(d.acctType) ? d.acctType : a.type; }
    }
  }
  for (const d of list) {
    if (d.kind === 'opening') continue;
    ensure(d.account); ensure(d.counter);
    for (const p of d.splits || []) ensure(p.account);
  }
  return map;
}

// What one entry does to accounts: [{ account (name, '' when none), delta (plus adds to the account's money), at }].
// expected: an open Upcoming entry also counts, on its due day.
export function effectsOf(d, { expected = false } = {}) {
  if (!d || d.kind === 'opening') return [];
  const out = [];
  const parts = Array.isArray(d.splits) && d.splits.length > 1 ? d.splits.map((p) => ({ account: p.account || d.account || '', amount: p.amount })) : [{ account: d.account || '', amount: d.amount }];
  const push = (list, sign, at) => { for (const p of list) out.push({ account: p.account, delta: sign * p.amount, at }); };
  if (d.kind === 'spent') push(parts, -1, d.at);
  else if (d.kind === 'received') push(parts, 1, d.at);
  else if (d.kind === 'deposit' || d.kind === 'withdrawal') {
    const sign = d.kind === 'deposit' ? 1 : -1;
    push(parts, sign, d.at);
    if (d.counter) out.push({ account: d.counter, delta: -sign * d.amount, at: d.at });
  } else if (d.kind === 'lent' || d.kind === 'borrowed') {
    const sign = d.kind === 'borrowed' ? 1 : -1;
    push(parts, sign, d.at);
    for (const r of d.repayments || []) out.push({ account: d.account || '', delta: -sign * r.amount, at: r.at });
  } else if (isUpcoming(d)) {
    const sign = d.kind === 'toreceive' ? 1 : -1;
    if (d.doneAt) push(parts, sign, d.doneAt);
    else if (expected) push(parts, sign, d.due);
  }
  return out;
}

// Balance of every account, in the order Cash in hand, then by name. An account's movements count from the day of its Opening balance.
// A Credit card shows what is owed, so its movements count the other way.
// Result: { accounts: [{ key, name, type, opening, balance, moves }], unassigned: { moves, net } } (net: money in minus money out of entries linked to no account).
export function balances(items, opts = {}) {
  const map = accountsOf(items);
  const until = Number.isFinite(opts.until) ? opts.until : null; // the balance before this time (a statement reads it at the end of its period)
  const later = (a) => until !== null && !!a.opening && a.opening.at >= until;
  const acc = new Map([...map.values()].map((a) => [a.key, { ...a, balance: a.opening && !later(a) ? a.opening.amount : 0, moves: 0 }]));
  const un = { moves: 0, net: 0 };
  for (const d of (items || []).filter(Boolean)) {
    for (const e of effectsOf(d, opts)) {
      if (until !== null && e.at >= until) continue;
      const a = acc.get(accountKey(e.account));
      if (!a) { un.moves++; un.net += e.delta; continue; }
      if (a.opening && e.at < startOfDay(a.opening.at)) continue;
      a.balance += a.type === 'credit' ? -e.delta : e.delta;
      a.moves++;
    }
  }
  const cash = accountKey(CASH_ACCOUNT);
  const accounts = [...acc.values()].filter((a) => a.key === cash || !later(a)).sort((x, y) => (x.key === cash ? -1 : y.key === cash ? 1 : x.name.localeCompare(y.name)));
  return { accounts, unassigned: un };
}

// The account an entry with a payment method most likely belongs to: the one last used with the same method. '' when none.
export function defaultAccountFor(items, method) {
  const m = String(method ?? '').trim().toLowerCase();
  if (!m) return '';
  let best = null;
  for (const d of (items || []).filter(Boolean)) {
    if (d.kind === 'opening' || !d.account || String(d.method ?? '').trim().toLowerCase() !== m) continue;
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
  if (!d || d.kind === 'opening') return null;
  const hit = (n) => !!n && accountKey(n) === key;
  let changed = false;
  const out = { ...d };
  if (hit(d.account)) { delete out.account; delete out.counter; changed = true; } // a counter without its account would move one side only
  else if (hit(d.counter)) { delete out.counter; changed = true; }
  if (Array.isArray(d.splits)) out.splits = d.splits.map((p) => { if (!hit(p.account)) return p; changed = true; const { account, ...rest } = p; return rest; });
  return changed ? out : null;
}
export const isOpeningOf = (d, key) => !!d && d.kind === 'opening' && accountKey(d.account) === key;
