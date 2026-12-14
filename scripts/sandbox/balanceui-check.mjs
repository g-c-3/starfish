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
const css = (sel) => { const t = fs.readFileSync('src/css/style.css', 'utf8'); const i = t.indexOf(`${sel} {`); return i < 0 ? '' : t.slice(i, t.indexOf('}', i)); };
const names = () => [...$('bal-list').querySelectorAll('.bal-row')].map((r) => [r.querySelector('span').childNodes[0].textContent, r.querySelector('b').textContent]);

let p = UI.openBalanceDialog({ load, symbol: '₹' });
await wait(); await wait();
eq('shown with Cash in hand and no opening', [hid('balance-dialog'), names()], [false, [['Cash in hand', '₹0.00']]]);
eq('the entry with no account is counted as unassigned', [hid('bal-unassigned'), $('bal-unassigned').textContent], [false, '1 movement is linked to no account and is not counted. Review']);
eq('no Add account form or button any more', [$('bal-add'), $('bal-add-btn'), $('bal-type')], [null, null, null]);
eq('Cash in hand does not repeat its name in the line under it', $('bal-list').querySelector('small').textContent.startsWith('Cash in hand'), false);
store.push(mk({ kind: 'opening', amount: 1500000, account: 'HDFC', acctType: 'bank', at: NOW }), mk({ kind: 'opening', amount: 200000, account: 'Card', acctType: 'credit', at: NOW }));
$('bal-close-btn').click(); await p;
eq('Close hides the dialog', hid('balance-dialog'), true);
p = UI.openBalanceDialog({ load });
await wait(); await wait();
eq('reopened: grouped by kind, a bank before a card', [names()[1], names()[2]], [['HDFC', '\u20b915,000.00'], ['Card', '\u20b92,000.00']]);
eq('each kind has a small label with its count, in the Balance order', [...$('bal-list').querySelectorAll('.bal-cat')].map((c) => [c.querySelector('span').textContent, c.querySelector('em').textContent]), [['Cash', '1'], ['Bank Accounts', '1'], ['Credit Cards', '1']]);
eq('the label heads its own accounts', [...$('bal-list').querySelectorAll('.bal-group')].map((g) => g.querySelectorAll('.bal-row').length), [1, 1, 1]);
eq('a line no longer repeats the kind', [...$('bal-list').querySelectorAll('.bal-row small')].map((x) => x.textContent.includes('Bank account') || x.textContent.includes('Credit card')), [false, false, false]);
store.push(mk({ kind: 'opening', amount: 5000, account: 'Lent to Sam', acctType: 'finance', at: NOW }), mk({ kind: 'opening', amount: 7000, account: 'Wallet', acctType: 'prepaid', at: NOW }), mk({ kind: 'opening', amount: 9000, account: 'Car loan', acctType: 'loan', at: NOW }));
$('bal-close-btn').click(); await p;
p = UI.openBalanceDialog({ load }); await wait(); await wait();
eq('every kind in the order Cash, Bank, Credit, Loans, Money Lent, Prepaid', [...$('bal-list').querySelectorAll('.bal-cat span')].map((x) => x.textContent), ['Cash', 'Bank Accounts', 'Credit Cards', 'Loans', 'Money Lent', 'Prepaid Cards']);
eq('the box scrolls inside the list, kind labels stick', [/overflow-y: auto/.test(css('#balance-dialog .bal-list')), /position: sticky/.test(css('.bal-cat'))], [true, true]);
$('bal-close-btn').click(); await p;
p = UI.openBalanceDialog({ load }); await wait(); await wait();
eq('colours: a card that owes is red, a positive bank balance green, Cash in hand at zero plain', [...$('bal-list').querySelectorAll('.bal-row b')].slice(0, 3).map((b) => b.className), ['', 'amt-pos', 'amt-neg']);
$('bal-close-btn').click(); await p;

let fin = null, closed = 0, left = 0;
p = UI.openBalanceDialog({ load, hooks: { open: (f) => { fin = f; }, close: () => { closed++; }, leave: () => { left++; fin(); } } });
await wait(); await wait();
$('bal-close-btn').click(); await p;
eq('hooks', [typeof fin, left, closed], ['function', 1, 1]);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
