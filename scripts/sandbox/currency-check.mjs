// Currency grouping rules (Decision 768).
import assert from 'node:assert/strict';
import { normalize, fromRow } from '../../src/js/money.js';
import { relabel, bookOf, accountsIn, accountCurrencies, splitByCurrency } from '../../src/js/currency.js';

const items = [
  { kind: 'details', account: 'Wise', at: 1, cur: '$' },
  { kind: 'details', account: 'wise ', at: 2 },
  { kind: 'spent', account: 'Wise', amount: 500, at: 3 },
  { kind: 'spent', account: 'Wise', amount: 70, cur: '€', at: 4 },
  { kind: 'spent', account: 'Bank', amount: 900, at: 5 },
  { kind: 'spent', amount: 30, at: 6, splits: [{ account: 'Wise', amount: 10 }, { account: 'Bank', amount: 20 }] },
];
assert.equal(accountCurrencies(items).get('wise'), '$');
const g = splitByCurrency(items, '₹');
assert.deepEqual(g.map((x) => x.symbol), ['₹', '$', '€']);
const spent = g.map((x) => x.items.filter((d) => d.kind === 'spent').reduce((n, d) => n + d.amount, 0));
assert.deepEqual(spent, [920, 510, 70]);
assert.equal(g[2].items.filter((d) => d.kind === 'details').length, 2);
assert.equal(splitByCurrency([items[4]], '₹').length, 1);
assert.deepEqual(splitByCurrency([], '₹'), [{ symbol: '₹', items: [] }]);
const accts = [{ key: 'wise' }, { key: 'bank' }, { key: 'idle' }];
assert.deepEqual(accountsIn(g[0], accts, items, '₹').map((a) => a.key), ['bank', 'idle']);
assert.deepEqual(accountsIn(g[2], accts, items, '₹').map((a) => a.key), ['wise']);
assert.equal(bookOf(items, 'wise', '₹').symbol, '$');
assert.equal(bookOf(items, 'bank', '₹').symbol, '₹');
assert.equal(bookOf(items, 'idle', '₹').symbol, '₹');
const spentIn = (cur) => normalize({ kind: 'spent', amount: 100, account: 'Wise', method: 'cash', at: 1, cur });
assert.equal(fromRow({ type: 'money', money_json: JSON.stringify({ v: 1, ...spentIn('$').value }) }).cur, '$');
assert.equal('cur' in spentIn(undefined).value, false);
const old = { kind: 'spent', account: 'Wise', amount: 1 };
assert.equal(relabel(old, 'wise', '₹', '$', true, '₹').cur, '₹');
assert.equal(relabel(old, 'wise', '₹', '$', false, '₹'), null);
assert.equal(relabel({ ...old, cur: '₹' }, 'wise', '₹', '$', false, '₹').cur, '$');
assert.equal('cur' in relabel({ ...old, cur: '$' }, 'wise', '$', '₹', false, '₹'), false);
assert.equal(relabel({ ...old, cur: '€' }, 'wise', '$', '₹', false, '₹'), null);
assert.equal(relabel(old, 'bank', '₹', '$', true, '₹'), null);
console.log('currency-check: ok');
