// balance-check.mjs — accounts and balances (Decision 711): balance.js with money.js. Pure; no page needed.
// Run from the repo root: node scripts/sandbox/balance-check.mjs
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const root = process.cwd();
const M = await import(pathToFileURL(path.join(root, 'src/js/money.js')));
const B = await import(pathToFileURL(path.join(root, 'src/js/balance.js')));
const S = await import(pathToFileURL(path.join(root, 'src/js/statement.js')));
let fails = 0;
const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const at = (y, m, d, h = 10) => new Date(y, m, d, h).getTime();
const mk = (o) => { const r = M.normalize(o); if (!r.ok) throw new Error(r.error); return r.value; };
const bal = (items, o) => Object.fromEntries(B.balances(items, o).accounts.map((a) => [a.name, a.balance]));

// --- money.js: the new kind and the account fields
eq('Opening balance is a kind outside the form groups', [M.KINDS.includes('opening'), M.GROUPS.some((g) => g.kinds.includes('opening')), M.isOpening({ kind: 'opening' })], [true, false, true]);
eq('an Opening balance may be zero', M.normalize({ kind: 'opening', amount: 0, account: 'HDFC', at: at(2026, 3, 1) }).ok, true);
eq('an Opening balance needs a name', M.normalize({ kind: 'opening', amount: 100, account: ' ' }).ok, false);
eq('an Opening balance keeps its type; an odd type becomes bank', [M.normalize({ kind: 'opening', amount: 1, account: 'A', acctType: 'credit' }).value.acctType, M.normalize({ kind: 'opening', amount: 1, account: 'A', acctType: 'x' }).value.acctType], ['credit', 'bank']);
eq('other kinds still need a positive amount', M.normalize({ kind: 'spent', amount: 0 }).ok, false);
eq('an entry without an account has no account key', 'account' in mk({ kind: 'spent', amount: 100, at: at(2026, 4, 1) }), false);
eq('account and counter are kept on a Bank entry', (({ account, counter }) => [account, counter])(mk({ kind: 'deposit', amount: 100, account: ' HDFC ', counter: 'Cash in hand', at: at(2026, 4, 1) })), ['HDFC', 'Cash in hand']);
eq('a counter is only for Bank kinds', 'counter' in mk({ kind: 'spent', amount: 100, counter: 'Cash in hand', at: at(2026, 4, 1) }), false);
eq('parts keep their account', mk({ kind: 'spent', amount: 500, at: at(2026, 4, 1), splits: [{ method: 'Cash', amount: 200, account: 'Cash in hand' }, { method: 'UPI', amount: 300, account: 'HDFC' }] }).splits.map((p) => p.account), ['Cash in hand', 'HDFC']);
eq('JSON keeps account fields', M.fromJson(M.toJson(mk({ kind: 'withdrawal', amount: 100, account: 'HDFC', counter: 'Cash in hand', via: 'atm', at: at(2026, 4, 1) }))).counter, 'Cash in hand');
eq('summary of an Opening balance', M.summary(mk({ kind: 'opening', amount: 150000, account: 'HDFC', at: at(2026, 3, 1) })), 'Opening balance 1,500.00 · HDFC');

// --- accounts
const open = mk({ kind: 'opening', amount: 1000000, account: 'HDFC', acctType: 'bank', at: at(2026, 3, 1, 0) });
const items = [
  open,
  mk({ kind: 'opening', amount: 50000, account: 'cash in hand', acctType: 'cash', at: at(2026, 3, 1, 0) }),
  mk({ kind: 'spent', amount: 20000, account: 'HDFC', method: 'UPI', at: at(2026, 3, 5) }),
  mk({ kind: 'received', amount: 500000, account: 'HDFC', at: at(2026, 3, 6) }),
  mk({ kind: 'spent', amount: 7000, account: 'Cash in hand', method: 'Cash', at: at(2026, 3, 7) }),
  mk({ kind: 'withdrawal', amount: 10000, account: 'HDFC', counter: 'Cash in hand', via: 'atm', at: at(2026, 3, 8) }),
  mk({ kind: 'deposit', amount: 30000, account: 'HDFC', counter: 'Cash in hand', via: 'challan', at: at(2026, 3, 9) }),
  mk({ kind: 'spent', amount: 99999, account: 'HDFC', at: at(2026, 2, 20) }), // before the Opening balance day
  mk({ kind: 'spent', amount: 4000, at: at(2026, 3, 10) }), // no account
];
const r = B.balances(items);
eq('Cash in hand comes first and the names merge without case', r.accounts.map((a) => a.name), ['cash in hand', 'HDFC']);
eq('HDFC: opening, spent, received, withdrawal, deposit; the earlier entry is ignored', r.accounts[1].balance, 1000000 - 20000 + 500000 - 10000 + 30000);
eq('Cash in hand: opening, spent, ATM in, deposit out', r.accounts[0].balance, 50000 - 7000 + 10000 - 30000);
eq('an entry with no account is Unassigned and moves nothing', [r.unassigned.moves, r.unassigned.net], [1, -4000]);
eq('types come from the Opening balance', r.accounts.map((a) => a.type), ['cash', 'bank']);
eq('Cash in hand exists with no entries at all', B.balances([]).accounts.map((a) => [a.name, a.balance]), [['Cash in hand', 0]]);
eq('a name used only by an entry is an account with zero opening', bal([mk({ kind: 'spent', amount: 500, account: 'Paytm', at: at(2026, 4, 1) })]).Paytm, -500);
eq('a later Opening balance replaces an earlier one', bal([open, mk({ kind: 'opening', amount: 7, account: 'HDFC', at: at(2026, 5, 1, 0) })]).HDFC, 7);

// --- effects
const A = (o) => bal([mk({ kind: 'opening', amount: 100000, account: 'Bank', at: at(2026, 0, 1, 0) }), mk({ kind: 'opening', amount: 100000, account: 'Cash in hand', acctType: 'cash', at: at(2026, 0, 1, 0) }), mk({ at: at(2026, 4, 1), ...o })]);
eq('Lent minus on the day; a repayment plus on its own day', A({ kind: 'lent', amount: 30000, account: 'Bank', repayments: [{ amount: 10000, at: at(2026, 4, 5) }] }).Bank, 100000 - 30000 + 10000);
eq('Borrowed plus; a repayment minus', A({ kind: 'borrowed', amount: 30000, account: 'Bank', repayments: [{ amount: 10000, at: at(2026, 4, 5) }] }).Bank, 100000 + 30000 - 10000);
eq('To pay moves nothing until done', A({ kind: 'topay', amount: 5000, account: 'Bank', due: at(2026, 5, 1) }).Bank, 100000);
eq('To pay done moves minus on the done day', A({ kind: 'topay', amount: 5000, account: 'Bank', due: at(2026, 5, 1), doneAt: at(2026, 4, 3) }).Bank, 95000);
eq('To receive done moves plus', A({ kind: 'toreceive', amount: 5000, account: 'Bank', due: at(2026, 5, 1), doneAt: at(2026, 4, 3) }).Bank, 105000);
eq('expected counts an open one', [B.balances([mk({ kind: 'opening', amount: 100000, account: 'Bank', at: at(2026, 0, 1, 0) }), mk({ kind: 'toreceive', amount: 5000, account: 'Bank', due: at(2026, 5, 1), at: at(2026, 4, 1) })], { expected: true }).accounts.find((a) => a.name === 'Bank').balance], [105000]);
eq('a Deposit without a counter leaves Cash in hand', A({ kind: 'deposit', amount: 20000, account: 'Bank', via: 'cheque' })['Cash in hand'], 100000);
eq('a split payment moves each part on its own account', (({ Bank, ...o }) => [Bank, o['Cash in hand']])(A({ kind: 'spent', amount: 500, splits: [{ method: 'Cash', amount: 200, account: 'Cash in hand' }, { method: 'UPI', amount: 300, account: 'Bank' }] })), [100000 - 300, 100000 - 200]);
eq('a part with no account takes the entry account', A({ kind: 'spent', amount: 500, account: 'Bank', splits: [{ method: 'Cash', amount: 200 }, { method: 'UPI', amount: 300 }] }).Bank, 100000 - 500);
eq('a Credit card shows what is owed: spending adds, a payment lowers', bal([mk({ kind: 'opening', amount: 10000, account: 'Card', acctType: 'credit', at: at(2026, 0, 1, 0) }), mk({ kind: 'spent', amount: 3000, account: 'Card', at: at(2026, 4, 1) }), mk({ kind: 'received', amount: 1000, account: 'Card', at: at(2026, 4, 2) })]).Card, 12000);
eq('Opening balance on the same day counts that day', bal([mk({ kind: 'opening', amount: 100, account: 'B', at: at(2026, 4, 1, 15) }), mk({ kind: 'spent', amount: 10, account: 'B', at: at(2026, 4, 1, 8) })]).B, 90);

// --- default account
eq('default account: the last used with the method', B.defaultAccountFor([mk({ kind: 'spent', amount: 1, account: 'HDFC', method: 'UPI', at: at(2026, 4, 1) }), mk({ kind: 'spent', amount: 1, account: 'SBI', method: 'upi', at: at(2026, 4, 2) })], 'UPI'), 'SBI');
eq('default account: Cash goes to Cash in hand', B.defaultAccountFor([], 'Cash'), 'Cash in hand');
eq('default account: none known', B.defaultAccountFor([], 'UPI'), '');

// --- left out of the statement
eq('an Opening balance is not in a statement', S.buildStatement([open, mk({ kind: 'spent', amount: 100, at: at(2026, 3, 5) })], { type: 'all' }, { now: at(2026, 4, 1) }).count, 1);
const mt = M.monthTotals([open, mk({ kind: 'spent', amount: 100, at: at(2026, 3, 5) })], 2026, 3);
eq('an Opening balance is not in Spent or Received', [mt.spent, mt.received], [100, 0]);

// --- until and the statement's balances (Decision 716)
const u1 = mk({ kind: 'opening', amount: 100000, account: 'HDFC', acctType: 'bank', at: at(2026, 0, 1) });
const u2 = mk({ kind: 'deposit', amount: 5000, account: 'HDFC', at: at(2026, 2, 10) });
const u3 = mk({ kind: 'deposit', amount: 7000, account: 'HDFC', at: at(2026, 4, 10) });
const u4 = mk({ kind: 'opening', amount: 9000, account: 'SBI', acctType: 'bank', at: at(2026, 6, 1) });
eq('until reads a balance before a time', bal([u1, u2, u3], { until: at(2026, 3, 1, 0) }).HDFC, 105000);
eq('without until every movement counts', bal([u1, u2, u3]).HDFC, 112000);
eq('an account opened after the time is left out', Object.keys(bal([u1, u4], { until: at(2026, 3, 1, 0) })).sort(), ['Cash in hand', 'HDFC']);
const pm = S.buildStatement([u1, u2, u3, u4], { type: 'month', y: 2026, m: 2 }, { now: at(2026, 5, 1) });
eq('a statement carries the account book of its period', [pm.accounts.map((a) => [a.name, a.open, a.in, a.out, a.close])], [[['HDFC', 100000, 5000, 0, 105000]]]);
const pn = S.buildStatement([mk({ kind: 'spent', amount: 100, at: at(2026, 2, 3) })], { type: 'month', y: 2026, m: 2 }, { now: at(2026, 5, 1) });
eq('no account, no book; the entry is unassigned', [pn.accounts.length, pn.unassigned], [0, 1]);

// --- balanceTone (Decision 721)
eq('tone: green above zero, red below, plain at zero', [B.balanceTone({ type: 'bank', balance: 100 }), B.balanceTone({ type: 'cash', balance: -50 }), B.balanceTone({ type: 'bank', balance: 0 })], ['amt-pos', 'amt-neg', '']);
eq('tone: a card is green while unused or paid beyond, red once spent', [B.balanceTone({ type: 'credit', balance: 2000 }), B.balanceTone({ type: 'credit', balance: -300 }), B.balanceTone({ type: 'credit', balance: 0 })], ['amt-neg', 'amt-pos', 'amt-pos']);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
