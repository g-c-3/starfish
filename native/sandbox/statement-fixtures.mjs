// Expected totals from src/js/statement.js over the ledger fixtures' lists, with categories, methods and splits added.
import { readFileSync, writeFileSync } from 'fs';
import { buildStatement } from '../../src/js/statement.js';
const base = JSON.parse(readFileSync('/tmp/ledger.json')).cases;
const now = Date.now(), pick = (a, i) => a[i % a.length];
const cases = base.map(({ items }, n) => {
  items = items.map((d, i) => {
    // Linked payments for the Repayments list: by link, or by method where there is no link.
    // Account numbers: only the last three digits are shown.
    if (d.kind === 'details') return { ...d, number: pick(['', '12-3456 7890', 'ab', '7', 'XX 42'], n + i) };
    if ((d.kind === 'deposit' || d.kind === 'withdrawal') && (n + i) % 4 === 1) d = { ...d, via: pick(['atm', 'cheque', 'draft'], n + i) };
    if (d.kind === 'deposit' && (n + i) % 3 === 0) return d.link ? { ...d, link: pick(['Repayment', 'Bill Payment', 'Top-up'], n + i) } : { ...d, method: 'Repayment' };
    if (!['spent', 'received', 'topay', 'toreceive'].includes(d.kind)) return d;
    const o = { ...d, due: d.kind.startsWith('to') && !d.due ? d.at : d.due, category: pick(['', 'Food', 'food, Travel', 'Rent'], n + i), method: pick(['', 'Cash', 'UPI'], n + 2 * i) };
    if ((n + i) % 5 === 0) o.splits = [{ method: 'Cash', amount: 1 }, { method: '', amount: d.amount - 1 }];
    return o;
  });
  const times = items.map((d) => d.due || d.at).filter(Boolean), t = new Date(times.length ? pick(times, n) : now);
  const y = t.getFullYear(), sm = n % 12, m = n % 2 ? null : t.getMonth(), all = n % 7 === 0, days = n % 5 === 0 && !all;
  const from = new Date(y, n % 12, 1 + (n % 27), 13).getTime(), to = from + ((n % 90) - 45) * 86400000;
  const lo = new Date(y, m ?? sm, 1).getTime(), hi = m === null ? new Date(y + 1, sm, 1).getTime() : new Date(y, m + 1, 1).getTime();
  const day = (at) => new Date(at).setHours(0, 0, 0, 0);
  const edges = days ? [day(Math.min(from, to)) - 1, day(Math.min(from, to)), day(Math.max(from, to)) + 86399999, day(Math.max(from, to)) + 86400000] : [lo - 1, lo, hi - 1, hi];
  for (const at of edges) items.push({ kind: 'spent', amount: 100 + (at % 7), at, category: 'Edge' });
  const s = buildStatement(items, days ? { type: 'range', from, to } : all ? { type: 'all' } : m === null ? { type: 'year', y, startMonth: sm } : { type: 'month', y, m }, { now });
  const due = (u) => [u.total, u.open, u.overdue, u.done].join(',');
  const rank = (r) => r.map((x) => `${x.name}=${x.amount}`).join(';');
  const p = s.payment;
  return { items, y, m: m === null ? -1 : m, sm, all, days, from, to, now, count: s.count, repayments: s.repayments.rows.length, numbered: s.accounts.filter((a) => a.label !== a.name).length, want: [s.count, p.spent, p.received, s.bank.deposits, s.bank.withdrawals, due(s.upcoming.toPay), due(s.upcoming.toReceive), rank(p.tags), rank(p.spentBy), rank(p.receivedBy), s.accounts.map((a) => [a.label, a.open, a.in, a.out, a.close, a.count].join(',')).join(';'), s.accounts.map((a) => a.lines.map((l) => [l.at, l.delta, l.balance, l.kind].join('/')).join(',')).join(';'), rank(s.bank.depositsVia), rank(s.bank.withdrawalsVia), s.unassigned, s.repayments.rows.map((r) => [r.at, r.type, r.from, r.to, r.amount].join(',')).join(';'), s.months.map((r) => [r.y, r.m, r.spent, r.received, r.count, r.deposit, r.withdrawal, r.topay, r.toreceive].join(',')).join(';')].join('|') };
});
writeFileSync(process.argv[2], JSON.stringify(cases));
console.log(cases.reduce((a, c) => a + c.count, 0), 'entries in range,', cases.reduce((a, c) => a + c.repayments, 0), 'repayments,', cases.reduce((a, c) => a + c.numbered, 0), 'numbered accounts');
