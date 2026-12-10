import assert from 'node:assert/strict';
import { detailsOf, shownName, availableOf, openInPeriod } from '../../src/js/acctdetails.js';

const items = [
  { kind: 'limit', account: 'Card', at: 3, from: 100, to: 200 },
  { kind: 'details', account: 'card ', at: 1, number: '1234 5987', limit: 100 },
  { kind: 'details', account: 'Card', at: 4, number: '1234 5987', notes: 'n', closedAt: 10 },
  { kind: 'details', account: 'Other', at: 9, number: '1' },
];
const d = detailsOf(items, 'card');
assert.deepEqual(d, { number: '1234 5987', notes: 'n', loanName: '', limit: 200, closedAt: 10 });
assert.equal(detailsOf([], 'card').limit, null);
assert.equal(shownName('HDFC Millenia', d.number), 'HDFC Millenia *987');
assert.equal(shownName('Cash', ''), 'Cash');
assert.equal(availableOf(200, 50.1), 149.9);
assert.equal(availableOf(null, 5), null);
assert.equal(openInPeriod(d, 10), true);
assert.equal(openInPeriod(d, 11), false);
assert.equal(openInPeriod(d, null), true);
const { isBook } = await import('../../src/js/money.js');
const { balances } = await import('../../src/js/balance.js');
assert.equal(items.every(isBook), true);
const b = balances([{ kind: 'opening', account: 'Card', acctType: 'credit', amount: 5, at: 0 }, ...items]).accounts.find((a) => a.key === 'card');
assert.equal(b.balance, 5);
assert.equal(b.details.limit, 200);
console.log('acctdetails-check: ok');
