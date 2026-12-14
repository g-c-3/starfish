// statement-check.mjs — statement.js (periods, tallies, splits, tally check) and statementpdf.js (a real PDF for every period kind, empty and large).
// Needs pdf-lib. Usage, from the repo root: node scripts/sandbox/statement-check.mjs
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const root = process.cwd();
const imp = (f) => import(pathToFileURL(path.join(root, f)));
const M = await imp('src/js/money.js'), S = await imp('src/js/statement.js'), P = await imp('src/js/statementpdf.js'), X = await imp('scripts/sandbox/statement-sample.mjs');
let fails = 0;
const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const { items, NOW, opts } = X;
const D = (y, m, d) => new Date(y, m, d).getTime();

eq('month range', [S.periodRange({ type: 'month', y: 2026, m: 11 }).start, S.periodRange({ type: 'month', y: 2026, m: 11 }).end], [D(2026, 11, 1), D(2027, 0, 1)]);
eq('calendar year label', S.periodRange({ type: 'year', y: 2026, startMonth: 0 }).label, '2026');
eq('accounting year label', S.periodRange({ type: 'year', y: 2025, startMonth: 3 }).label, 'Apr 2025 to Mar 2026');
eq('accounting year bounds', [S.periodRange({ type: 'year', y: 2025, startMonth: 3 }).start, S.periodRange({ type: 'year', y: 2025, startMonth: 3 }).end], [D(2025, 3, 1), D(2026, 3, 1)]);
eq('range includes both end days', [S.periodRange({ type: 'range', from: D(2026, 4, 5) + 5000, to: D(2026, 4, 9) + 9000 }).start, S.periodRange({ type: 'range', from: D(2026, 4, 5), to: D(2026, 4, 9) }).end], [D(2026, 4, 5), D(2026, 4, 10)]);
eq('range given backwards', S.periodRange({ type: 'range', from: D(2026, 5, 1), to: D(2026, 4, 1) }).start, D(2026, 4, 1));
eq('accounting year of Feb 2026 and Apr 2026', [S.accountingYearOf(D(2026, 1, 10), 3), S.accountingYearOf(D(2026, 3, 1), 3)], [2025, 2026]);

const all = S.buildStatement(items, { type: 'all' }, { now: NOW });
eq('all time holds every entry', all.count, items.length);
eq('tally check holds', S.tallyCheck(all), true);
eq('payment totals', [all.payment.spent, all.payment.received], [124550 + 3200000 + 89900 + 2499900 + 45000 + 1810000, 8500000 + 1200000]);
eq('a split counts by method', all.payment.spentBy.find((r) => r.name === 'Cash').amount, 50000);
eq('a split keeps its parts out of the joined text', all.payment.spentBy.some((r) => r.name.includes('+')), false);
eq('bank by via', [all.bank.depositsVia.map((r) => r.name).sort(), all.bank.withdrawalsVia.map((r) => r.name).sort()], [['challan', 'cheque'], ['atm', 'draft']]);
eq('upcoming split by status', [all.upcoming.toPay.open, all.upcoming.toPay.overdue, all.upcoming.toPay.done, all.upcoming.toReceive.open], [3200000, 125000, 99900, 600000]);
eq('upcoming is listed under its due day', all.sections.upcoming.map((d) => d.due), [...all.sections.upcoming.map((d) => d.due)].sort((a, b) => a - b));

const may = S.buildStatement(items, { type: 'month', y: 2026, m: 4 }, { now: NOW });
eq('one month holds only its entries', may.sections.payment.map((d) => d.kind).sort(), ['received', 'spent']);
eq('one month has no month table', may.months.length, 0);
eq('a month check holds', S.tallyCheck(may), true);
const fy = S.buildStatement(items, { type: 'year', y: 2026, startMonth: 3 }, { now: NOW });
eq('year has twelve month rows', fy.months.length, 12);
eq('month rows add up to the section totals', [fy.months.reduce((n, r) => n + r.spent, 0), fy.months.reduce((n, r) => n + r.count, 0)], [fy.payment.spent, fy.count]);
const early = S.buildStatement(items, { type: 'year', y: 2025, startMonth: 3 }, { now: NOW });
eq('a year before any entry is empty', [early.count, early.summary.every((r) => r.in === 0 && r.out === 0), S.tallyCheck(early)], [0, true, true]);

// splits in money.js
const ok = M.normalize({ kind: 'spent', amount: 1000, splits: [{ method: 'Cash', amount: 400 }, { method: 'UPI', amount: 600 }], at: NOW });
eq('split keeps parts and joins the method', [ok.ok, ok.value.method, ok.value.splits.length], [true, 'Cash + UPI', 2]);
eq('split must add up', M.normalize({ kind: 'spent', amount: 1000, splits: [{ method: 'Cash', amount: 400 }, { method: 'UPI', amount: 500 }], at: NOW }).ok, false);
eq('split part needs a method and an amount', [M.normalize({ kind: 'spent', amount: 1000, splits: [{ method: '', amount: 400 }, { method: 'UPI', amount: 600 }], at: NOW }).ok, M.normalize({ kind: 'spent', amount: 1000, splits: [{ method: 'Cash', amount: 0 }, { method: 'UPI', amount: 1000 }], at: NOW }).ok], [false, false]);
eq('one part is not a split', 'splits' in M.normalize({ kind: 'spent', amount: 1000, splits: [{ method: 'Cash', amount: 1000 }], method: 'Cash', at: NOW }).value, false);
eq('split round trip', M.fromJson(M.toJson(ok.value)).splits, ok.value.splits);

// PDFs
const cases = [['year', { type: 'year', y: 2026, startMonth: 3 }, items], ['month', { type: 'month', y: 2026, m: 3 }, items], ['all', { type: 'all' }, items], ['empty', { type: 'month', y: 2020, m: 0 }, []]];
for (const [name, period, list] of cases) {
  const model = S.buildStatement(list, period, { now: NOW });
  const bytes = await P.drawStatement(model, opts(model.range.label || 'x'));
  eq(`${name}: a PDF`, [String.fromCharCode(...bytes.slice(0, 5)), bytes.length > 2000], ['%PDF-', true]);
}
const long = Array.from({ length: 600 }, (_, i) => X.items[i % X.items.length]).map((d, i) => ({ ...d, at: d.at + i * 1000, due: d.due ? d.due + i * 1000 : d.due }));
const big = await P.drawStatement(S.buildStatement(long, { type: 'all' }, { now: NOW }), opts('big'));
eq('600 entries make a PDF', big.length > 50000, true);
const odd = { ...items[0], category: 'Caf\u00e9, \u20b9, \u4e2d\u6587', person: 'Zo\u00eb \ud83d\ude00' };
eq('text the font cannot draw does not break the PDF', (await P.drawStatement(S.buildStatement([odd], { type: 'all' }, { now: NOW }), opts('odd'))).length > 1000, true);
const rp = S.buildStatement([
  { kind: 'deposit', link: 'Bill Payment', account: 'Card', counter: 'Bank', amount: 500, at: NOW },
  { kind: 'deposit', link: 'Transfer', account: 'Bank', counter: 'Cash in hand', amount: 70, at: NOW },
  { kind: 'withdrawal', link: 'Repayment', account: 'Fund', counter: 'Bank', amount: 30, at: NOW },
], { type: 'all' }, { now: NOW });
eq('only repayments are listed', [rp.repayments.total, rp.repayments.rows.length, rp.repayments.rows[0].from, rp.repayments.rows[0].to], [500, 1, 'Bank', 'Card']);
eq('a statement with repayments makes a PDF', (await P.drawStatement(rp, opts('rp'))).length > 1000, true);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
