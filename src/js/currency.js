// Currency per entry (Decision 723). Pure functions: no database, no DOM, no network.
// An account's currency is `cur` of its latest 'details' entry that has one; an entry's is its own `cur`,
// else its account's, else the default. Amounts are never converted.
import { cleanSymbol } from './money.js';

const keyOf = (name) => String(name ?? '').trim().toLowerCase(); // same rule as accountKey in balance.js
const shared = (d) => d.kind === 'details' || d.kind === 'limit'; // account facts, needed in every group

export function accountCurrencies(items) {
  const out = new Map();
  for (const d of [...(items || [])].filter((x) => x && x.kind === 'details' && x.cur).sort((a, b) => a.at - b.at)) {
    out.set(keyOf(d.account), cleanSymbol(d.cur));
  }
  return out;
}

export function currencyOf(d, accounts, fallback, account = d.account) {
  if (d.cur) return cleanSymbol(d.cur);
  return accounts.get(keyOf(account)) || cleanSymbol(fallback);
}

// The accounts a group lists: those of its currency, and any its entries link to.
export function accountsIn(group, accounts, all, fallback) {
  const own = accountCurrencies(all);
  const used = new Set(group.items.filter((d) => !shared(d)).flatMap((d) => [d.account, d.counter, ...(d.splits || []).map((p) => p.account)]).map(keyOf));
  return accounts.filter((a) => used.has(a.key) || (own.get(a.key) || cleanSymbol(fallback)) === group.symbol);
}

// One account's book: the group of its own currency, else the first that links to it.
export function bookOf(items, key, fallback) {
  const groups = splitByCurrency(items, fallback), own = accountCurrencies(items).get(key) || cleanSymbol(fallback);
  const links = (g) => g.items.some((d) => !shared(d) && [d.account, d.counter, ...(d.splits || []).map((p) => p.account)].some((n) => keyOf(n) === key));
  return groups.find((g) => g.symbol === own && links(g)) || groups.find(links) || { symbol: own, items: groups.find((g) => g.symbol === own)?.items || (items || []).filter((d) => d && shared(d)) };
}

// An account moves to another currency (Decision 775): the new form of one of its entries, or null to leave it.
// keep: an entry with no currency of its own is stamped with the old one. Else it moves to the new one, unconverted.
export function relabel(d, key, from, to, keep, fallback) {
  if (!d || d.kind === 'details') return null;
  const names = d.splits?.length ? d.splits.map((p) => p.account || d.account) : [d.account, d.counter];
  if (!names.some((n) => keyOf(n) === key)) return null;
  if (d.splits?.length && !names.every((n) => keyOf(n) === key)) return null; // parts in other accounts keep following theirs
  if (keep) return d.cur ? null : { ...d, cur: from };
  if (!d.cur || d.cur !== from) return null; // no own currency follows the account; a third currency stays
  const { cur, ...rest } = d;
  return to === cleanSymbol(fallback) ? rest : { ...rest, cur: to };
}

// [{ symbol, items }], the default first, then by first appearance. Each group goes to the existing totals,
// balance and statement rules unchanged, so nothing is added across currencies. A split payment whose parts
// fall in different currencies is divided, each copy holding its parts and their sum.
export function splitByCurrency(items, fallback) {
  const list = (items || []).filter(Boolean), accounts = accountCurrencies(list);
  const groups = new Map([[cleanSymbol(fallback), []]]);
  const put = (sym, d) => { if (!groups.has(sym)) groups.set(sym, []); groups.get(sym).push(d); };
  for (const d of list) {
    if (shared(d)) continue;
    if (!d.splits?.length) { put(currencyOf(d, accounts, fallback), d); continue; }
    const parts = new Map();
    for (const p of d.splits) {
      const sym = currencyOf(d, accounts, fallback, p.account || d.account);
      parts.set(sym, [...(parts.get(sym) || []), p]);
    }
    for (const [sym, ps] of parts) put(sym, parts.size === 1 ? d : { ...d, splits: ps, amount: ps.reduce((n, p) => n + p.amount, 0) });
  }
  const facts = list.filter(shared);
  const out = [...groups].filter(([, l]) => l.length).map(([symbol, l]) => ({ symbol, items: [...l, ...facts] }));
  return out.length ? out : [{ symbol: cleanSymbol(fallback), items: facts }];
}
