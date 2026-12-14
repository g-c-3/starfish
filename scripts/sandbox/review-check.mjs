// The Unassigned review list (Decision 782) and the expected balance (Decision 783).
import { unassignedOf, balances } from '../../src/js/balance.js';
const row = (id, details) => ({ id, details: { amount: 100, at: id, ...details } });
const got = unassignedOf([
  row(1, { kind: 'spent' }), row(2, { kind: 'spent', account: 'HDFC' }), row(3, { kind: 'toPay'.toLowerCase(), due: 1 }),
  row(4, { kind: 'spent', splits: [{ method: 'Cash', amount: 50, account: 'Cash in hand' }, { method: 'UPI', amount: 50 }] }), row(5, { kind: 'opening', account: 'HDFC' })
]).map((r) => r.id);
if (got.join() !== '4,1') { console.log('FAIL', got); process.exit(1); }
const day = 86400000, items = [
  { kind: 'opening', account: 'HDFC', accountType: 'bank', type: 'bank', amount: 1000, at: 10 * day },
  { kind: 'topay', account: 'HDFC', amount: 300, at: 11 * day, due: 2 * day },
  { kind: 'toreceive', account: 'HDFC', amount: 50, at: 11 * day, due: 20 * day }
];
const bal = (o) => balances(items, o).accounts.find((a) => a.name === 'HDFC').balance;
if (bal() !== 1000 || bal({ expected: true }) !== 750) { console.log('FAIL expected', bal(), bal({ expected: true })); process.exit(1); }
console.log('review-check passed');
