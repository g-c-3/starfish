// Expected outputs from the current app's currency.js and money.js for CurrencyCheck.kt. Usage: node native/sandbox/currency-fixtures.mjs <out.json>
import { writeFileSync } from 'node:fs';
import { accountCurrencies, splitByCurrency, accountsIn, bookOf, relabel } from '../../src/js/currency.js';
import { cleanSymbol, formatAmount, normalize, toJson } from '../../src/js/money.js';

let seed = 868;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const NAMES = ['Visa', 'visa', ' HDFC ', 'Cash in hand', 'Axis', 'Loan'];
const SYMS = ['₹', '$', '€', 'R$', 'Rs', 'USD', 'ABCDEF', '', ' $ ', 'a\u0001'];

const cases = [];
for (let n = 0; n < 700; n++) {
  const heavy = n >= 400; // lists of mostly details entries on two accounts: which one wins, ties in time
  const items = []; const count = Math.floor(rnd() * 9);
  for (let i = 0; i < count; i++) {
    const kind = heavy ? pick(['details', 'details', 'details', 'spent']) : pick(['opening', 'adjust', 'details', 'details', 'limit', 'spent', 'received', 'deposit', 'withdrawal', 'topay', 'toreceive']);
    const d = { id: `i${i}`, kind, account: pick(heavy ? ['Visa', 'visa'] : NAMES), at: 1_700_000_000_000 + Math.floor(rnd() * (heavy ? 6 : 4)), amount: 100 * (i + 1) };
    if (rnd() < (heavy ? 0.8 : 0.4)) d.cur = pick(heavy ? ['$', '€', '£', '₹'] : SYMS);
    if (rnd() < 0.15) d.cur = null;
    if (kind === 'deposit' || kind === 'withdrawal') if (rnd() < 0.6) d.counter = pick(NAMES);
    if (['spent', 'received'].includes(kind) && rnd() < 0.3) {
      const k = 1 + Math.floor(rnd() * 3);
      d.splits = Array.from({ length: k }, (_, j) => ({ account: rnd() < 0.2 ? '' : pick(NAMES), amount: 10 * (j + 1) }));
      d.amount = d.splits.reduce((s, p) => s + p.amount, 0);
    }
    items.push(d);
  }
  const fallback = pick(SYMS);
  const keys = [...new Set(items.flatMap((d) => [d.account, d.counter, ...(d.splits || []).map((p) => p.account)]).filter((x) => x !== undefined).map((x) => String(x).trim().toLowerCase()))];
  const accounts = keys.map((key) => ({ key }));
  const groups = splitByCurrency(items, fallback);
  const sig = (l) => l.map((d) => [d.id, d.amount, (d.splits || []).map((p) => `${p.account}:${p.amount}`).join('|')].join('~'));
  cases.push({
    items, fallback, keys,
    accountCurrencies: Object.fromEntries(accountCurrencies(items)),
    groups: groups.map((g) => ({ symbol: g.symbol, items: sig(g.items), accounts: accountsIn(g, accounts, items, fallback).map((a) => a.key) })),
    books: keys.map((key) => { const b = bookOf(items, key, fallback); return { key, symbol: b.symbol, items: sig(b.items) }; }),
  });
}
const texts = [];
for (let n = 0; n < 60; n++) { const minor = pick([0, 5, 12345, 123456789, -158, -100000]); const sym = pick(['₹', '$', '€', 'R$', 'Rs', '£']); texts.push({ minor, sym, text: formatAmount(minor, sym) }); }
// Entries an account in another currency writes: the symbol is cleaned and kept (Decision 774).
const built = [];
for (let n = 0; n < 40; n++) {
  const cur = pick(['$', '€', 'R$', 'Rs', ' £ ', 'ABCDEF', 'x\u0002']), at = 1_700_000_000_000 + n, account = pick(['Visa', ' Axis ']);
  const mk = (kind, input) => { const r = normalize({ kind, cur, account, at, ...input }); return r.ok ? JSON.parse(toJson(r.value)) : null; };
  built.push({ cur, account, at,
    opening: mk('opening', { amount: 12345, acctType: 'bank' }), limit: mk('limit', { to: 50000 }), details: mk('details', { number: '', notes: '' }),
    adjust: mk('adjust', { amount: 500, dir: 'up', reason: 'missed', note: 'x', from: 100, to: 600 }) });
}
const syms = SYMS.map((s) => ({ in: s, out: cleanSymbol(s) }));
// A change of an account's currency (Decision 775): each entry's new form, or null.
const moves = [];
for (let n = 0; n < 900; n++) {
  const d = { id: `m${n}`, kind: pick(['spent', 'received', 'deposit', 'withdrawal', 'opening', 'adjust', 'limit', 'details', 'topay']), account: pick(NAMES), at: 1_700_000_000_000 + n, amount: 100 };
  const from = pick(['₹', '$', '€']), to = pick(['₹', '$', '€', 'R$'].filter((s) => s !== from)), fallback = pick(['₹', '$']);
  if (rnd() < 0.55) d.cur = rnd() < 0.7 ? from : pick(['₹', '$', '€', '£']);
  if (rnd() < 0.1) d.cur = null;
  if (rnd() < 0.3) d.counter = pick(NAMES);
  if (rnd() < 0.3) {
    const own = rnd() < 0.5;
    d.splits = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => ({ account: rnd() < 0.3 ? '' : own ? d.account : pick(NAMES), amount: 10 }));
  }
  const key = pick([d.account, d.account, pick(NAMES)]).trim().toLowerCase(), keep = rnd() < 0.5;
  moves.push({ d, key, from, to, keep, fallback, want: relabel(d, key, from, to, keep, fallback) });
}
writeFileSync(process.argv[2], JSON.stringify({ cases, texts, syms, built, moves }));
