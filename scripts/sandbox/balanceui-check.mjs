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
const load = async () => store.slice();
const names = () => [...$('bal-list').querySelectorAll('.bal-row')].map((r) => [r.querySelector('span').childNodes[0].textContent, r.querySelector('b').textContent]);

let p = UI.openBalanceDialog({ load, symbol: '₹' });
await wait(); await wait();
eq('shown with Cash in hand and no opening', [hid('balance-dialog'), names()], [false, [['Cash in hand', '₹0.00']]]);
eq('the entry with no account is counted as unassigned', [hid('bal-unassigned'), $('bal-unassigned').textContent], [false, '1 movement is linked to no account and is not counted.']);
eq('no Add account form or button any more', [$('bal-add'), $('bal-add-btn'), $('bal-type')], [null, null, null]);
eq('Cash in hand does not repeat its name in the line under it', $('bal-list').querySelector('small').textContent.startsWith('Cash in hand'), false);
store.push(mk({ kind: 'opening', amount: 1500000, account: 'HDFC', acctType: 'bank', at: NOW }), mk({ kind: 'opening', amount: 200000, account: 'Card', acctType: 'credit', at: NOW }));
$('bal-close-btn').click(); await p;
eq('Close hides the dialog', hid('balance-dialog'), true);
p = UI.openBalanceDialog({ load });
await wait(); await wait();
eq('reopened: a credit card shows what is held', [names()[1], names()[2]], [['Card', '\u20b92,000.00'], ['HDFC', '\u20b915,000.00']]);
eq('colours: a card that owes is red, a positive bank balance green, Cash in hand at zero plain', [...$('bal-list').querySelectorAll('b')].map((b) => b.className), ['', 'amt-neg', 'amt-pos']);
$('bal-close-btn').click(); await p;

let fin = null, closed = 0, left = 0;
p = UI.openBalanceDialog({ load, hooks: { open: (f) => { fin = f; }, close: () => { closed++; }, leave: () => { left++; fin(); } } });
await wait(); await wait();
$('bal-close-btn').click(); await p;
eq('hooks', [typeof fin, left, closed], ['function', 1, 1]);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
