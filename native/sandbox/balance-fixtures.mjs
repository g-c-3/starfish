// Expected outputs from the current app's balance.js for BalanceCheck.kt. Usage: node native/sandbox/balance-fixtures.mjs <out.json>
import { writeFileSync } from 'node:fs';
import { balances } from '../../src/js/balance.js';

let seed = 20261218;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const DAY = 86400000, T0 = new Date(2026, 0, 10, 0, 0).getTime();
const names = ['Cash in hand', 'HDFC', 'hdfc ', 'ICICI Card', 'Wallet', 'Savings', 'Zeta', 'alpha', 'Loan 2', 'Friend'];
const types = ['cash', 'bank', 'credit', 'prepaid', 'loan', 'finance', 'weird', undefined];
const time = () => T0 + Math.floor(rnd() * 6 * DAY) + Math.floor(rnd() * DAY);
const amt = () => 100 * (1 + Math.floor(rnd() * 500)) + Math.floor(rnd() * 100);
const maybe = (p, v) => (rnd() < p ? v : undefined);
function item() {
  const kind = pick(['spent', 'spent', 'received', 'deposit', 'withdrawal', 'topay', 'toreceive', 'opening', 'adjust', 'details', 'limit', 'bogus']);
  const d = { kind, amount: amt(), at: time(), category: '', method: '' };
  const account = maybe(0.8, pick(names)); if (account) d.account = account;
  if (kind === 'opening') { d.account = pick(names); d.amount = rnd() < 0.2 ? 0 : amt(); d.acctType = pick(types); }
  if (kind === 'adjust') { d.account = pick(names); d.dir = pick(['up', 'down']); }
  if (kind === 'deposit' || kind === 'withdrawal') { const c = maybe(0.7, pick(names)); if (c) d.counter = c; }
  if (kind === 'topay' || kind === 'toreceive') { d.due = time(); const dn = maybe(0.5, time()); if (dn) d.doneAt = dn; }
  if (kind === 'details') { d.account = pick(names); const c = maybe(0.5, time()); if (c) d.closedAt = c; }
  if (kind === 'limit') { d.account = pick(names); d.to = amt(); }
  if ((kind === 'spent' || kind === 'received') && rnd() < 0.25) {
    const a = Math.floor(d.amount / 2);
    d.splits = [{ method: 'Cash', amount: a, ...(rnd() < 0.7 ? { account: pick(names) } : {}) }, { method: 'UPI', amount: d.amount - a, ...(rnd() < 0.7 ? { account: pick(names) } : {}) }];
  }
  return d;
}
const cases = [];
for (let n = 0; n < 300; n++) {
  const items = Array.from({ length: 1 + Math.floor(rnd() * 30) }, item);
  const r = balances(items);
  const later = balances(items, { expected: true }).accounts.map((a) => a.balance);
  cases.push({ items, later, out: { accounts: r.accounts.map((a) => ({ key: a.key, name: a.name, type: a.type, opening: a.opening ? { amount: a.opening.amount, at: a.opening.at } : null, balance: a.balance, moves: a.moves })), unassigned: r.unassigned } });
}
writeFileSync(process.argv[2], JSON.stringify({ cases }));
