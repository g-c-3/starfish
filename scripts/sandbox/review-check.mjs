// The Unassigned review list (Decision 782).
import { unassignedOf } from '../../src/js/balance.js';
const row = (id, details) => ({ id, details: { amount: 100, at: id, ...details } });
const got = unassignedOf([
  row(1, { kind: 'spent' }), row(2, { kind: 'spent', account: 'HDFC' }), row(3, { kind: 'toPay'.toLowerCase(), due: 1 }),
  row(4, { kind: 'spent', splits: [{ method: 'Cash', amount: 50, account: 'Cash in hand' }, { method: 'UPI', amount: 50 }] }), row(5, { kind: 'opening', account: 'HDFC' })
]).map((r) => r.id);
if (got.join() !== '4,1') { console.log('FAIL', got); process.exit(1); }
console.log('review-check passed');
