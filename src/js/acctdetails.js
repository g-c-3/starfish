// Account details and card limit (Decisions 722, 724). Pure functions: no database, no DOM, no network.
// Reads two entry kinds: 'details' (number, notes, loanName, limit, closedAt; the latest of an account wins)
// and 'limit' (from, to, reason). accountsOf (balance.js) attaches them.
const keyOf = (name) => String(name ?? '').trim().toLowerCase(); // same rule as accountKey in balance.js

// { number, notes, loanName, limit (number or null), closedAt (ms or null) } of one account.
export function detailsOf(items, key) {
  const mine = (items || []).filter((d) => d && (d.kind === 'details' || d.kind === 'limit') && keyOf(d.account) === key)
    .sort((x, y) => x.at - y.at); // stable: of two at one time, the later in the list wins
  const out = { number: '', notes: '', loanName: '', limit: null, closedAt: null };
  for (const d of mine) {
    if (d.kind === 'limit') { if (Number.isFinite(d.to)) out.limit = d.to; continue; }
    out.number = d.number || '';
    out.notes = d.notes || '';
    out.loanName = d.loanName || '';
    if (Number.isFinite(d.limit)) out.limit = d.limit; // details without a limit keep the one in force
    out.closedAt = Number.isFinite(d.closedAt) ? d.closedAt : null;
  }
  return out;
}

// "Name *987": the last three digits of the number; the name alone without one. The full number is never part of it.
export function shownName(name, number) {
  const tail = String(number ?? '').replace(/\D/g, '').slice(-3);
  return tail ? `${name} *${tail}` : String(name);
}

// What is left of a card's limit; null without a limit.
export const availableOf = (limit, spent) => (Number.isFinite(limit) ? Math.round((limit - spent) * 100) / 100 : null);

// A closed account stays in a period that starts on or before its closed time.
export const openInPeriod = (details, from) => from === null || details.closedAt === null || details.closedAt >= from;
