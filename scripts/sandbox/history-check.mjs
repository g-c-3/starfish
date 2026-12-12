// history-check.mjs — the plain account history of Decision 762 (acchistory.js) in a simulated page with the real index.html: name, date and time,
// amount; money in green, money out plain; linked payments named by their link; Show more; hooks. Needs jsdom.
// Run from the repo root: node scripts/sandbox/history-check.mjs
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
const UI = await import(pathToFileURL(path.join(root, 'src/js/acchistory.js')));
const $ = (id) => document.getElementById(id);
const hid = (id) => $(id).classList.contains('hidden');
const wait = () => new Promise((r) => setTimeout(r, 0));
const NOW = new Date(2026, 11, 8, 12).getTime();
const mk = (o) => M.normalize(o).value;
const lines = () => [...$('hist-list').querySelectorAll('.hist-line')].map((l) => [l.querySelector('b').textContent, l.querySelector('small').textContent.split(' · ').slice(1).join(' · '), l.querySelector('.hist-amt').textContent, l.querySelector('.hist-amt').classList.contains('good')]);

const store = [
  mk({ kind: 'opening', amount: 100000, account: 'SBI', acctType: 'bank', at: NOW - 5e6 }),
  mk({ kind: 'spent', amount: 25000, account: 'SBI', method: 'UPI', category: 'Food', at: NOW - 4e6 }),
  mk({ kind: 'received', amount: 50000, account: 'SBI', person: 'Ann', at: NOW - 3e6 }),
  mk({ kind: 'withdrawal', amount: 10000, account: 'SBI', counter: 'Hdfc', link: 'Repayment', at: NOW - 2e6 }),
  mk({ kind: 'opening', amount: 30000, account: 'Hdfc', acctType: 'credit', at: NOW - 5e6 }),
  mk({ kind: 'adjust', amount: 500, dir: 'up', account: 'SBI', reason: 'other', note: 'Interest', at: NOW - 1e6, from: 115000, to: 115500 }),
];
const load = async () => store.slice();
const key = B.balances(store).accounts.find((a) => a.name === 'SBI').key;

let p = UI.openHistoryDialog({ load, key, symbol: '₹' });
await wait(); await wait();
eq('shown, titled with the account, typed', [hid('hist-dialog'), $('hist-title').textContent, $('hist-type').textContent], [false, 'SBI', 'Bank account']);
const L = lines();
eq('newest first, one line each', L.length, 5);
eq('a correction, then the repayment, the receipt, the payment, the opening', L.map((l) => l[0]).slice(0, 5), ['Balance correction', 'Repayment', 'Received \u00b7 Ann', 'Spent', 'Opening balance']);
eq('the linked payment is named by its link, not Withdrawal', L[1][0], 'Repayment');
eq('money in is green with a plus; money out is plain with a minus', [L[0][2], L[0][3], L[1][2], L[1][3], L[3][2], L[3][3]], ['+\u20b95.00', true, '\u2212\u20b9100.00', false, '\u2212\u20b9250.00', false]);
eq('each line has its date and time', /2026/.test($('hist-list').querySelector('small').textContent) && /\d:\d\d/.test($('hist-list').querySelector('small').textContent), true);
eq('no More button for a short list', hid('hist-more'), true);
$('hist-close-btn').click(); await p;
eq('Close hides it', hid('hist-dialog'), true);

// the card side of the same repayment
const hk = B.balances(store).accounts.find((a) => a.name === 'Hdfc').key;
p = UI.openHistoryDialog({ load, key: hk, symbol: '₹' });
await wait(); await wait();
eq('the other account has its own repayment line, money in green for a card', [$('hist-title').textContent, lines()[0][0], lines()[0][3]], ['Hdfc', 'Repayment', true]);
$('hist-close-btn').click(); await p;

// long lists
for (let i = 0; i < 150; i++) store.push(mk({ kind: 'spent', amount: 100, account: 'SBI', at: NOW + (i + 1) * 1000 }));
p = UI.openHistoryDialog({ load, key, symbol: '₹' });
await wait(); await wait();
eq('100 lines and a Show more button', [lines().length, hid('hist-more')], [100, false]);
$('hist-more').click(); await wait(); await wait();
eq('Show more adds the next lines', [lines().length, hid('hist-more')], [155, true]);
$('hist-close-btn').click(); await p;

// an account that is gone, an empty one, hooks
const gone = await UI.openHistoryDialog({ load, key: 'nobody' });
eq('an unknown account resolves gone and stays hidden', [gone, hid('hist-dialog')], [{ gone: true }, true]);
let fin = null, closed = 0, left = 0;
p = UI.openHistoryDialog({ load: async () => [], key: B.balances([]).accounts[0].key, hooks: { open: (f) => { fin = f; }, close: () => { closed++; }, leave: () => { left++; fin(); } } });
await wait(); await wait();
eq('an empty account says so', $('hist-list').textContent.includes('Nothing recorded'), true);
$('hist-close-btn').click(); await p;
eq('Close goes through the hooks', [left, closed], [1, 1]);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
