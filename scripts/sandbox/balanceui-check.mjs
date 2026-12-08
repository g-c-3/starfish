// balanceui-check.mjs — the Balance dialog of Decision 711 (balanceui.js) in a simulated page with the real index.html: the account list with balances,
// Add account, refusals, reload after a save, hooks. Needs jsdom. Run from the repo root: node scripts/sandbox/balanceui-check.mjs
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
const UI = await import(pathToFileURL(path.join(root, 'src/js/balanceui.js')));
const $ = (id) => document.getElementById(id);
const hid = (id) => $(id).classList.contains('hidden');
const type = (el, v) => { el.value = v; el.dispatchEvent(new dom.window.Event('input', { bubbles: true })); };
const wait = () => new Promise((r) => setTimeout(r, 0));
const NOW = new Date(2026, 11, 8, 12).getTime();
const mk = (o) => M.normalize(o).value;
const store = [mk({ kind: 'spent', amount: 4000, at: NOW - 1e6 })];
const saved = [];
const load = async () => store.slice();
const save = async (d) => { saved.push(d); store.push(d); };
const names = () => [...$('bal-list').querySelectorAll('.bal-row')].map((r) => [r.querySelector('span').childNodes[0].textContent, r.querySelector('b').textContent]);

let p = UI.openBalanceDialog({ load, save, symbol: '₹', now: () => NOW, toast: () => {} });
await wait(); await wait();
eq('shown with Cash in hand and no opening', [hid('balance-dialog'), names()], [false, [['Cash in hand', '₹0.00']]]);
eq('the entry with no account is counted as unassigned', [hid('bal-unassigned'), $('bal-unassigned').textContent], [false, '1 movements are linked to no account and are not counted.']);
eq('three types', [...$('bal-type').options].map((o) => o.value), ['cash', 'bank', 'credit']);
$('bal-add-btn').click();
eq('Add account shows the form and hides the buttons', [hid('bal-add'), hid('bal-actions'), $('bal-when').value], [false, true, '2026-12-08']);
$('bal-save-btn').click(); await wait();
eq('a nameless account is refused', [$('bal-status').textContent, saved.length], ['Name the account.', 0]);
type($('bal-name'), 'HDFC'); type($('bal-amount'), 'abc'); $('bal-save-btn').click(); await wait();
eq('a bad amount is refused', saved.length, 0);
type($('bal-amount'), '15000'); $('bal-when').value = ''; $('bal-save-btn').click(); await wait();
eq('a missing date is refused', [$('bal-status').textContent, saved.length], ['Pick a date.', 0]);
$('bal-when').value = '2026-04-01'; $('bal-save-btn').click(); await wait(); await wait();
eq('saved as an Opening balance entry', [saved.length, saved[0].kind, saved[0].account, saved[0].amount, saved[0].acctType], [1, 'opening', 'HDFC', 1500000, 'bank']);
eq('the list reloads and the form closes', [names(), hid('bal-add'), hid('bal-actions')], [[['Cash in hand', '₹0.00'], ['HDFC', '₹15,000.00']], true, false]);
$('bal-add-btn').click(); type($('bal-name'), 'Card'); $('bal-type').value = 'credit'; type($('bal-amount'), '2000'); $('bal-save-btn').click(); await wait(); await wait();
eq('a credit card shows what is owed', names()[1], ['Card', '₹2,000.00 owed']);
$('bal-add-btn').click(); type($('bal-name'), 'Wallet'); $('bal-save-btn').click(); await wait(); await wait();
eq('a blank amount is zero', saved[2].amount, 0);
$('bal-add-btn').click(); $('bal-back-btn').click();
eq('Cancel goes back to the list', [hid('bal-add'), hid('bal-actions')], [true, false]);
$('bal-close-btn').click(); await p;
eq('Close hides the dialog', hid('balance-dialog'), true);

let fin = null, closed = 0, left = 0;
p = UI.openBalanceDialog({ load, save, now: () => NOW, hooks: { open: (f) => { fin = f; }, close: () => { closed++; }, leave: () => { left++; fin(); } } });
await wait(); await wait();
$('bal-close-btn').click(); await p;
eq('hooks', [typeof fin, left, closed], ['function', 1, 1]);

p = UI.openBalanceDialog({ load, save: async () => { throw new Error('x'); }, now: () => NOW });
await wait(); await wait();
$('bal-add-btn').click(); type($('bal-name'), 'Z'); $('bal-save-btn').click(); await wait(); await wait();
eq('a failed save says so and keeps the form', [$('bal-status').textContent, hid('bal-add')], ['The account could not be saved.', false]);
$('bal-back-btn').click(); $('bal-close-btn').click(); await p;

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
