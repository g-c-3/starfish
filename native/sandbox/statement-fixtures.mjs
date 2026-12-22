// Expected totals from src/js/statement.js over the ledger fixtures' lists, with categories, methods and splits added.
import { readFileSync, writeFileSync } from 'fs';
import { buildStatement } from '../../src/js/statement.js';
const base = JSON.parse(readFileSync('/tmp/ledger.json')).cases;
const now = Date.now(), pick = (a, i) => a[i % a.length];
const cases = base.map(({ items }, n) => {
  items = items.map((d, i) => {
    if (!['spent', 'received', 'topay', 'toreceive'].includes(d.kind)) return d;
    const o = { ...d, category: pick(['', 'Food', 'food, Travel', 'Rent'], n + i), method: pick(['', 'Cash', 'UPI'], n + 2 * i) };
    if ((n + i) % 5 === 0) o.splits = [{ method: 'Cash', amount: 1 }, { method: '', amount: d.amount - 1 }];
    return o;
  });
  const times = items.map((d) => d.due || d.at).filter(Boolean), t = new Date(times.length ? pick(times, n) : now);
  const y = t.getFullYear(), m = n % 2 ? null : t.getMonth();
  const lo = new Date(y, m ?? 0, 1).getTime(), hi = m === null ? new Date(y + 1, 0, 1).getTime() : new Date(y, m + 1, 1).getTime();
  for (const at of [lo - 1, lo, hi - 1, hi]) items.push({ kind: 'spent', amount: 100 + (at % 7), at, category: 'Edge' });
  const s = buildStatement(items, m === null ? { type: 'year', y } : { type: 'month', y, m }, { now });
  const due = (u) => [u.total, u.open, u.overdue, u.done].join(',');
  const rank = (r) => r.map((x) => `${x.name}=${x.amount}`).join(';');
  const p = s.payment;
  return { items, y, m: m === null ? -1 : m, now, count: s.count, want: [s.count, p.spent, p.received, s.bank.deposits, s.bank.withdrawals, due(s.upcoming.toPay), due(s.upcoming.toReceive), rank(p.tags), rank(p.spentBy), rank(p.receivedBy)].join('|') };
});
writeFileSync(process.argv[2], JSON.stringify(cases));
console.log(cases.reduce((a, c) => a + c.count, 0), 'entries in range');
