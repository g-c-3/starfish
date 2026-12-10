// moneysettings-check.mjs — Money settings of Decision 715: renameAccountIn and removeAccountIn (balance.js) and the dialog (moneysettings.js)
// in a simulated page with the real index.html: accounts with balances, actions, Default currency, remembered choices, hooks.
// Needs jsdom. Run from the repo root: node scripts/sandbox/moneysettings-check.mjs
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
const root = process.cwd();
let fails = 0;
const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const dom = new JSDOM(fs.readFileSync(path.join(root, 'src/index.html'), 'utf8'), { url: 'http://localhost/', pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement });
const M = await import(pathToFileURL(path.join(root, 'src/js/money.js')));
const B = await import(pathToFileURL(path.join(root, 'src/js/balance.js')));
const UI = await import(pathToFileURL(path.join(root, 'src/js/moneysettings.js')));
const $ = (id) => document.getElementById(id);
const hid = (id) => $(id).classList.contains('hidden');
const wait = () => new Promise((r) => setTimeout(r, 0));
const NOW = new Date(2026, 11, 8, 12).getTime();
const mk = (o) => M.normalize(o).value;

// --- balance.js
const dep = mk({ kind: 'deposit', amount: 5000, account: 'HDFC', counter: 'Cash in hand', at: NOW });
const sp = mk({ kind: 'spent', amount: 5000, at: NOW, splits: [{ method: 'Cash', amount: 2000, account: 'Cash in hand' }, { method: 'UPI', amount: 3000, account: 'HDFC' }] });
const op = mk({ kind: 'opening', amount: 1000, account: 'HDFC', acctType: 'bank', at: NOW });
eq('rename: account', B.renameAccountIn(dep, 'hdfc', 'Axis').account, 'Axis');
eq('rename: the counter side is left when it is another account', B.renameAccountIn(dep, 'hdfc', 'Axis').counter, 'Cash in hand');
eq('rename: a split part', B.renameAccountIn(sp, 'hdfc', 'Axis').splits.map((p) => p.account), ['Cash in hand', 'Axis']);
eq('rename: an Opening balance', B.renameAccountIn(op, 'hdfc', 'Axis').account, 'Axis');
eq('rename: an unlinked entry is null', B.renameAccountIn(mk({ kind: 'spent', amount: 1, at: NOW }), 'hdfc', 'Axis'), null);
eq('rename keeps the original untouched', dep.account, 'HDFC');
const rd = B.removeAccountIn(dep, 'hdfc');
eq('remove: account and counter go together', ['account' in rd, 'counter' in rd], [false, false]);
eq('remove: a split part loses its account only', B.removeAccountIn(sp, 'hdfc').splits, [{ method: 'Cash', amount: 2000, account: 'Cash in hand' }, { method: 'UPI', amount: 3000 }]);
eq('remove leaves an Opening balance alone', B.removeAccountIn(op, 'hdfc'), null);
const adj = mk({ kind: 'adjust', amount: 100, dir: 'up', account: 'HDFC', reason: 'fee', note: 'x', at: NOW });
eq('isBookEntryOf: an Opening balance and a correction of the account', [B.isBookEntryOf(op, 'hdfc'), B.isBookEntryOf(adj, 'hdfc'), B.isBookEntryOf(dep, 'hdfc'), B.isBookEntryOf(op, 'sbi')], [true, true, false, false]);
eq('remove leaves a correction alone', B.removeAccountIn(adj, 'hdfc'), null);
const after = [B.renameAccountIn(dep, 'hdfc', 'Axis'), B.renameAccountIn(op, 'hdfc', 'Axis')];
eq('after a rename the balance follows the new name', B.balances(after).accounts.find((a) => a.name === 'Axis').balance, 6000);
eq('after a delete the deposit is one Unassigned movement', B.balances([rd]).unassigned.moves, 1);

// --- the dialogs
const store = [op, mk({ kind: 'opening', amount: 200000, account: 'Card', acctType: 'credit', at: NOW }), dep];
const load = async () => store.slice();
const rows = () => [...$('mset-accounts').querySelectorAll('.mset-row')].map((r) => [r.querySelector('span').childNodes[0].textContent, r.querySelector('small').textContent]);
let sym = '₹';
let list = { upi: { a: 'HDFC' }, '@none': { a: '' } };
const cleared = [];
const defaults = { list: async () => ({ ...list }), label: (k) => (k === '@none' ? 'No method' : k.toUpperCase()), clear: async (k) => { cleared.push(k); delete list[k]; }, clearAll: async () => { cleared.push('*'); list = {}; } };
const setCurrency = async (s) => { sym = s; return s; };

let p = UI.openMoneySettings({ load, symbol: sym, defaults });
await wait(); await wait();
eq('settings: account cards with what each is', [hid('mset-dialog'), rows()], [false, [['Cash in hand', 'Always available'], ['Card', 'Credit card'], ['HDFC', 'Bank account']]]);
eq('balances are coloured: Cash below zero red, the card owing red, the bank positive green', [...$('mset-accounts').querySelectorAll('.mset-row b')].map((b) => b.className), ['amt-neg', 'amt-neg', 'amt-pos']);
eq('balances are listed', [...$('mset-accounts').querySelectorAll('.mset-row b')].map((b) => b.textContent), ['-₹50.00', '₹2,000.00', '₹60.00']);
eq('four tiles, none with a count or symbol', [document.querySelectorAll('#mset-tiles .mset-tile').length, document.querySelectorAll('#mset-tiles .mset-big').length, hid('mset-rem-tile'), $('mset-tiles').classList.contains('single')], [4, 0, false, false]);
$('mset-cur-tile').click();
eq('the currency card resolves its action', [await p, hid('mset-dialog')], [{ action: 'currency' }, true]);
p = UI.openMoneySettings({ load, symbol: '$', defaults }); await wait(); await wait();
$('mset-rem-tile').click();
eq('the remembered card resolves its action', await p, { action: 'remembered' });
p = UI.openMoneySettings({ load, symbol: sym, defaults: null }); await wait(); await wait();
eq('the Vault has no remembered choices tile', [hid('mset-rem-tile'), hid('mset-upc-tile'), hid('mset-closed-tile')], [true, false, false]);
document.querySelector('#mset-accounts [data-key="card"]').click();
eq('a row resolves its account', await p, { action: 'open', key: 'card' });
p = UI.openMoneySettings({ load, symbol: sym }); await wait(); await wait();
$('mset-add-btn').click();
eq('Add resolves its action', await p, { action: 'add' });
const upc = (id, kind, due, doneAt = null) => ({ id, label: id, details: { kind, amount: 500, due, doneAt } });
p = UI.openUpcomingDialog({ entries: [upc('later', 'topay', 4e12), upc('late', 'toreceive', 1e12), upc('paid', 'topay', 1e12, 1)] });
await wait(); await wait();
eq('upcoming: open entries, earliest due first', [[...$('upc-list').querySelectorAll('[data-id]')].map((b) => b.dataset.id), hid('upc-empty')], [['late', 'later'], true]);
$('upc-list').querySelector('[data-id="late"]').click();
eq('upcoming: a tap resolves edit', [await p, hid('upc-dialog')], [{ action: 'edit', id: 'late' }, true]);
p = UI.openUpcomingDialog({ entries: [] }); await wait(); await wait();
eq('upcoming: the empty line shows', [hid('upc-empty'), $('upc-list').children.length], [false, 0]);
$('upc-close-btn').click(); await p;
let fin = null, closed = 0, left = 0;
p = UI.openMoneySettings({ load, symbol: sym, hooks: { open: (f) => { fin = f; }, close: () => { closed++; }, leave: () => { left++; fin(); } } });
await wait(); await wait(); $('mset-close-btn').click();
eq('Close resolves null; hooks', [await p, typeof fin, left, closed], [null, 'function', 1, 1]);

// Default currency
p = UI.openCurrencyDialog({ symbol: '₹', setCurrency }); await wait();
eq('currency: chips, current marked', [hid('cur-dialog'), $('mset-cur-chips').querySelectorAll('button').length > 5, $('mset-cur-chips').querySelector('.selected').textContent, $('mset-cur-status').textContent], [false, true, '₹', 'Current: ₹']);
$('mset-cur-chips').querySelector('[data-sym="$"]').click(); await wait(); await wait();
eq('currency: a chip sets the symbol', [sym, $('mset-cur-chips').querySelector('.selected').textContent, $('mset-cur-status').textContent], ['$', '$', 'Current: $']);
$('mset-cur-custom').value = 'abcdefg'; $('mset-cur-apply-btn').click(); await wait();
eq('currency: a symbol that is too long is refused', [sym, $('mset-cur-status').textContent], ['$', 'Use at most five characters.']);
$('mset-cur-custom').value = 'CHF'; $('mset-cur-apply-btn').click(); await wait(); await wait();
eq('currency: a typed symbol is used', [sym, $('mset-cur-custom').value], ['CHF', '']);
$('cur-close-btn').click();
eq('currency: Close resolves and hides', [await p, hid('cur-dialog')], [null, true]);

// Remembered choices
p = UI.openRememberedDialog({ defaults }); await wait(); await wait();
eq('remembered: a card per choice, its method and where it counts', [hid('rem-dialog'), [...$('mset-defaults').querySelectorAll('.rem-card')].map((c) => [c.querySelector('b').textContent, c.querySelector('small').textContent]), hid('rem-clear-all-btn'), hid('rem-empty')], [false, [['UPI', 'Counts toward HDFC'], ['No method', 'Not counted']], false, true]);
$('mset-defaults').querySelector('button').click(); await wait(); await wait();
eq('remembered: Clear removes one', [cleared, $('mset-defaults').querySelectorAll('.rem-card').length, hid('rem-clear-all-btn')], [['upi'], 1, true]);
list = { a: { a: 'X' }, b: { a: '' } };
$('mset-defaults').querySelector('button').click(); await wait(); await wait();
list = { a: { a: 'X' }, b: { a: '' }, c: { a: '' } };
$('rem-close-btn').click(); await p;
p = UI.openRememberedDialog({ defaults }); await wait(); await wait();
$('rem-clear-all-btn').click(); await wait(); await wait();
eq('remembered: Clear all, then the empty note shows', [cleared.at(-1), $('mset-defaults').querySelectorAll('.rem-card').length, hid('rem-empty')], ['*', 0, false]);
$('rem-close-btn').click(); await p;

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
