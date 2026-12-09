// ledger-check.mjs — the account book (Decision 717): Balance correction (money.js), ledger and describeLine (balance.js), the statement's account books (statement.js).
// Pure; no page needed. Run from the repo root: node scripts/sandbox/ledger-check.mjs
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const root = process.cwd();
const M = await import(pathToFileURL(path.join(root, 'src/js/money.js')));
const B = await import(pathToFileURL(path.join(root, 'src/js/balance.js')));
const S = await import(pathToFileURL(path.join(root, 'src/js/statement.js')));
let fails = 0;
const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const at = (y, m, d, h = 10, mi = 0) => new Date(y, m, d, h, mi).getTime();
const mk = (o) => { const r = M.normalize(o); if (!r.ok) throw new Error(r.error); return r.value; };

// --- Balance correction
const adj = (o) => M.normalize({ kind: 'adjust', amount: 500, dir: 'down', account: 'HDFC', reason: 'fee', note: 'Annual fee', at: at(2026, 5, 3), ...o });
eq('a correction is a book entry, not a payment', [M.isAdjust({ kind: 'adjust' }), M.isBook({ kind: 'adjust' }), M.isBook({ kind: 'opening' }), M.isBook({ kind: 'spent' })], [true, true, true, false]);
eq('a correction keeps direction, reason, note and the before and after', (({ dir, reason, note, from, to }) => [dir, reason, note, from, to])(adj({ from: 10000, to: 9500 }).value), ['down', 'fee', 'Annual fee', 10000, 9500]);
eq('a correction needs a reason from the list', [adj({ reason: '' }).ok, adj({ reason: 'x' }).ok, adj({ reason: 'other' }).ok], [false, false, true]);
eq('a correction needs to say what happened', [adj({ note: '  ' }).ok, adj({ note: undefined }).ok], [false, false]);
eq('a correction changes the balance by something', [adj({ amount: 0 }).ok, adj({ amount: -5 }).ok, adj({ amount: 1.5 }).ok], [false, false, false]);
eq('a correction needs an account', adj({ account: ' ' }).ok, false);
eq('every reason has words', M.ADJUST_REASONS.map((r) => !!M.reasonLabel(r)), M.ADJUST_REASONS.map(() => true));
eq('summary', [M.summary(adj().value), M.summary(adj({ dir: 'up' }).value)], ['Correction -5.00 \u00b7 HDFC', 'Correction +5.00 \u00b7 HDFC']);

// --- balances and ledger
const op = mk({ kind: 'opening', amount: 100000, account: 'HDFC', acctType: 'bank', at: at(2026, 4, 1, 9) });
const sp = mk({ kind: 'spent', amount: 25000, person: 'Ravi', method: 'UPI', category: 'Food', account: 'HDFC', at: at(2026, 4, 5) });
const dp = mk({ kind: 'deposit', amount: 40000, account: 'HDFC', counter: 'Cash in hand', at: at(2026, 4, 9) });
const cor = adj({ amount: 1500, dir: 'down', reason: 'fee', note: 'Annual card fee', from: 115000, to: 113500, at: at(2026, 4, 20) }).value;
const cu = adj({ amount: 200, dir: 'up', reason: 'interest', note: 'Cashback', at: at(2026, 5, 2) }).value;
const items = [op, sp, dp, cor, cu];
eq('a correction moves the balance', B.balances(items).accounts.find((a) => a.name === 'HDFC').balance, 100000 - 25000 + 40000 - 1500 + 200);
const L = B.ledger(items, 'hdfc');
eq('ledger: lines in time order with the balance after each', L.lines.map((l) => [l.kind, l.delta, l.balance]), [['opening', 100000, 100000], ['move', -25000, 75000], ['move', 40000, 115000], ['adjust', -1500, 113500], ['adjust', 200, 113700]]);
eq('ledger: totals', [L.open, L.close, L.in, L.out, L.count], [0, 113700, 140200, 26500, 5]);
eq('ledger agrees with balances', L.close, B.balances(items).accounts.find((a) => a.name === 'HDFC').balance);
const P = B.ledger(items, 'hdfc', { from: at(2026, 4, 6), until: at(2026, 5, 1) });
eq('a period starts from the balance before it', [P.open, P.lines.map((l) => l.balance), P.close, P.in, P.out], [75000, [115000, 113500], 113500, 40000, 1500]);
eq('an empty period shows the balance carried', (({ open, close, count }) => [open, close, count])(B.ledger(items, 'hdfc', { from: at(2026, 7, 1), until: at(2026, 8, 1) })), [113700, 113700, 0]);
const C = B.ledger(items, 'cash in hand');
eq('the counter side is on the other account', C.lines.map((l) => [l.role, l.delta, l.balance]), [['counter', -40000, -40000]]);
eq('lines read like a bank statement', [B.describeLine(L.lines[0]), B.describeLine(L.lines[1]), B.describeLine(L.lines[3]), B.describeLine(C.lines[0])].map((d) => [d.title, d.sub, d.note, d.badge]),
  [['Opening balance', '', '', 'opening'], ['Spent \u00b7 Ravi', 'UPI \u00b7 Food', '', ''], ['Balance correction', 'Bank charge or fee', 'Annual card fee', 'adjust'], ['Transfer to HDFC', 'Deposit', '', '']]);
// a credit card shows what is owed
const cop = mk({ kind: 'opening', amount: 200000, account: 'Visa', acctType: 'credit', at: at(2026, 4, 1) });
const cs = mk({ kind: 'spent', amount: 30000, account: 'Visa', at: at(2026, 4, 4) });
const cr = mk({ kind: 'received', amount: 50000, account: 'Visa', at: at(2026, 4, 8) });
const ca = adj({ account: 'Visa', amount: 1000, dir: 'up', reason: 'wrong', note: 'Missed a charge', at: at(2026, 4, 10) }).value;
eq('credit: a charge raises what is owed, a payment lowers it, a correction up raises it', B.ledger([cop, cs, cr, ca], 'visa').lines.map((l) => l.balance), [200000, 230000, 180000, 181000]);
eq('credit: balances() agrees', B.balances([cop, cs, cr, ca]).accounts.find((a) => a.name === 'Visa').balance, 181000);
// a repayment line
const ln = mk({ kind: 'lent', amount: 10000, account: 'HDFC', person: 'Asha', at: at(2026, 4, 12), repayments: [{ amount: 4000, at: at(2026, 4, 15), method: 'UPI' }] });
const LR = B.ledger([op, ln], 'hdfc');
eq('a repayment is its own line', LR.lines.slice(1).map((l) => [B.describeLine(l).title, l.delta]), [['Lent \u00b7 Asha', -10000], ['Repayment \u00b7 Asha', 4000]]);
// before the opening day a movement does not count
eq('movements before the Opening day are left out', B.ledger([op, mk({ kind: 'spent', amount: 999, account: 'HDFC', at: at(2026, 3, 20) })], 'hdfc').count, 1);
eq('a correction before the Opening day is left out of the balance too', B.balances([op, adj({ at: at(2026, 3, 20) }).value]).accounts.find((a) => a.name === 'HDFC').balance, 100000);
eq('no such account', B.ledger(items, 'nobody'), null);
// the rules of renaming and deleting reach corrections
eq('rename reaches a correction', B.renameAccountIn(cor, 'hdfc', 'Axis').account, 'Axis');

// --- statement account books
const st = S.buildStatement(items, { type: 'month', y: 2026, m: 4 }, { now: at(2026, 6, 1) });
eq('the statement has an account book per account with activity, cash first', st.accounts.map((a) => [a.type, a.name, a.open, a.in, a.out, a.close]), [['cash', 'Cash in hand', 0, 0, 40000, -40000], ['bank', 'HDFC', 0, 140000, 26500, 113500]]);
eq('its lines carry words and amounts', st.accounts[1].lines.map((l) => [l.title, l.sub, l.note, l.delta, l.balance]).slice(2), [['Transfer to HDFC'.replace('Transfer to HDFC', 'Deposit'), '', '', 40000, 115000], ['Balance correction', 'Bank charge or fee', 'Annual card fee', -1500, 113500]]);
eq('a correction line carries the before and after', [st.accounts[1].lines[3].from, st.accounts[1].lines[3].to], [115000, 113500]);
eq('the tally covers the books', S.tallyCheck(st), true);
const bad = JSON.parse(JSON.stringify(st)); bad.accounts[1].close += 1;
eq('and fails when a book does not add up', S.tallyCheck(bad), false);
const june = S.buildStatement(items, { type: 'month', y: 2026, m: 5 }, { now: at(2026, 6, 1) });
eq('the next month opens with the balance carried', june.accounts.map((a) => [a.name, a.open, a.in, a.out, a.close]), [['Cash in hand', -40000, 0, 0, -40000], ['HDFC', 113500, 200, 0, 113700]]);
eq('corrections are not payments in the sections', [st.count, st.sections.payment.length, st.sections.bank.length], [2, 1, 1]);
eq('an account opened later is not in an earlier month', S.buildStatement([op], { type: 'month', y: 2026, m: 3 }).accounts.length, 0);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
