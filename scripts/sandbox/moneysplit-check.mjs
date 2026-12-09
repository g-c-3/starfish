// moneysplit-check.mjs — amounts per payment method (Decision 709): money.js (methodLine, splits kept through JSON), the form (moneyui.js) in a simulated
// page with the real index.html, and the draft of an unfinished form (autosave.js). Needs jsdom. Run from the repo root: node scripts/sandbox/moneysplit-check.mjs
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const root = process.cwd();
const M = await import(pathToFileURL(path.join(root, 'src/js/money.js')));
let fails = 0;
const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const now = new Date(2026, 11, 8, 12, 0).getTime();

const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, CSS: dom.window.CSS || { escape: (s) => String(s).replace(/["\\]/g, '\\$&') } });
const UI = await import(pathToFileURL(path.join(root, 'src/js/moneyui.js')));
const AS = await import(pathToFileURL(path.join(root, 'src/js/autosave.js')));
const $ = (id) => document.getElementById(id);
const DEF = { '@none': { a: '' }, cash: { a: '' }, upi: { a: '' }, imps: { a: '' } }; // remembered choices: no pop-up
const vis = (el) => !el.classList.contains('hidden');
const ev = (el, t) => el.dispatchEvent(new dom.window.Event(t, { bubbles: true }));
const type = (el, v) => { el.value = v; ev(el, 'input'); };
const rows = () => [...$('mf-split-list').querySelectorAll('input[data-m]')];
const chip = (v) => [...$('mf-method-chips').querySelectorAll('button')].find((b) => b.dataset.v === v);

// --- money.js
const sp = M.normalize({ kind: 'spent', amount: 50000, at: now, splits: [{ method: 'Cash', amount: 30000 }, { method: 'UPI', amount: 20000 }] }).value;
eq('splits are kept and the method joins', [sp.method, sp.splits], ['Cash + UPI', [{ method: 'Cash', amount: 30000 }, { method: 'UPI', amount: 20000 }]]);
eq('splits survive JSON', M.fromJson(M.toJson(sp)).splits, sp.splits);
eq('a sum that differs is refused', M.normalize({ kind: 'spent', amount: 50000, at: now, splits: [{ method: 'Cash', amount: 30000 }, { method: 'UPI', amount: 10000 }] }).ok, false);
eq('methodLine with amounts', M.methodLine(sp, (n) => `₹${n / 100}`), 'Cash ₹300 + UPI ₹200');
eq('methodLine without splits', M.methodLine({ method: 'Cash' }, String), 'Cash');

// --- the form
let pending = UI.openMoneyForm({ items: [], known: [], defaults: DEF });
eq('one method: no amount fields', [vis($('mf-split')), rows().length], [false, 0]);
type($('mf-amount'), '500');
chip('Cash').click(); eq('still one method', vis($('mf-split')), false);
chip('UPI').click();
eq('Cash + UPI: two fields shown', [$('mf-method').value, vis($('mf-split')), rows().map((r) => r.dataset.m)], ['Cash + UPI', true, ['cash', 'upi']]);
eq('every field has a name', rows().every((r) => r.getAttribute('aria-label')), true);
eq('nothing entered: all of it is left', $('mf-split-left').textContent, 'Left to assign: ₹500.00');
type(rows()[0], '300');
eq('left follows', $('mf-split-left').textContent, 'Left to assign: ₹200.00');
type(rows()[0], '600');
eq('over', $('mf-split-left').textContent, 'Over by ₹100.00');
type(rows()[1], '');
type(rows()[0], '300'); type(rows()[1], '200');
eq('all assigned', $('mf-split-left').textContent, 'All assigned');
chip('IMPS').click();
eq('a third method keeps the entered amounts', rows().map((r) => r.value), ['300', '200', '']);
chip('IMPS').click();
chip('UPI').click();
eq('removing a method drops its field', [vis($('mf-split')), rows().length], [false, 0]);
chip('UPI').click();
eq('a removed then added method gets its amount back', rows().map((r) => r.value), ['300', '200']);
$('mf-continue-btn').click();
let r = await pending;
eq('result carries the parts', [r.amount, r.method, r.splits], [50000, 'Cash + UPI', [{ method: 'Cash', amount: 30000 }, { method: 'UPI', amount: 20000 }]]);

pending = UI.openMoneyForm({ items: [], known: [], defaults: DEF });
type($('mf-amount'), '500'); chip('Cash').click(); chip('UPI').click();
type(rows()[0], '120');
$('mf-continue-btn').click();
r = await pending;
eq('one field empty takes the rest', r.splits, [{ method: 'Cash', amount: 12000 }, { method: 'UPI', amount: 38000 }]);

pending = UI.openMoneyForm({ items: [], known: [], defaults: DEF });
type($('mf-amount'), '500'); chip('Cash').click(); chip('UPI').click();
$('mf-continue-btn').click();
eq('both empty is refused', [$('mf-status').textContent, vis($('money-dialog'))], ['Each payment method needs an amount.', true]);
type(rows()[0], '100'); type(rows()[1], '100');
$('mf-continue-btn').click();
eq('a short sum is refused', $('mf-status').textContent, 'The amounts of the payment methods must add up to the total.');
type(rows()[0], 'abc');
$('mf-continue-btn').click();
eq('a bad amount is refused', $('mf-status').textContent === '' || $('mf-status').textContent.length > 0, true);
$('mf-cancel-btn').click();
eq('cancel', await pending, null);

pending = UI.openMoneyForm({ details: sp, items: [], known: [], defaults: DEF });
eq('an edit prefills the amounts', [rows().map((r) => r.value), $('mf-split-left').textContent], [['300', '200'], 'All assigned']);
$('mf-continue-btn').click();
r = await pending;
eq('an edit keeps them', r.splits, sp.splits);

pending = UI.openMoneyForm({ details: sp, items: [], known: [], defaults: DEF });
chip('UPI').click();
$('mf-continue-btn').click();
r = await pending;
eq('one method left: no parts', ['splits' in r, r.method], [false, 'Cash']);

// --- the draft of an unfinished form
const parts = (f) => ({ form: { kind: 'spent', amount: '500', category: '', method: 'Cash + UPI', when: '2026-12-08T10:00', ...f }, save: { name: '', description: '', tags: [] } });
const d1 = AS.resolveFormDraft('money', parts({ splits: [{ method: 'Cash', text: '300' }, { method: 'UPI', text: '200' }] }));
eq('a complete draft keeps the parts', [d1 && d1.type, d1 && d1.details.splits], ['money', [{ method: 'Cash', amount: 30000 }, { method: 'UPI', amount: 20000 }]]);
const d2 = AS.resolveFormDraft('money', parts({ splits: [{ method: 'Cash', text: '300' }, { method: 'UPI', text: '' }] }));
eq('an unfinished split saves the entry without parts', [d2 && d2.type, d2 && d2.details.method, d2 && 'splits' in d2.details], ['money', 'Cash + UPI', false]);
const d3 = AS.resolveFormDraft('money', parts({ method: 'Cash' }));
eq('no split: as before', [d3 && d3.type, d3 && 'splits' in d3.details], ['money', false]);

// --- Count this toward (Decision 713)
const wait = () => new Promise((r) => setTimeout(r, 0));
const popOpts = () => [...$('cd-options').querySelectorAll('button')].map((b) => b.textContent);
const pick = async (i) => { $('cd-options').querySelectorAll('button')[i].click(); await wait(); };
const popOpen = () => vis($('count-dialog'));
const grp = (g) => [...document.querySelectorAll('#mf-group button')].find((b) => b.dataset.group === g);
const kindB = (k) => [...document.querySelectorAll('#mf-kind button')].find((b) => b.dataset.kind === k);
const known = [M.normalize({ kind: 'spent', amount: 100, account: 'HDFC', method: 'UPI', at: now - 5000 }).value, M.normalize({ kind: 'opening', amount: 1000, account: 'SBI', acctType: 'bank', at: now - 9000 }).value];
const remembered = [];
const cont = async () => { $('mf-continue-btn').click(); await wait(); await wait(); };

pending = UI.openMoneyForm({ items: known, known: [], onRemember: (k, rec) => remembered.push([k, rec]), toast: () => {} });
eq('a new form shows no account field', [vis($('mf-accountbox')), vis($('mf-via') || $('mf-account-chips'))].slice(0, 1), [false]);
type($('mf-amount'), '500');
await cont();
eq('Continue opens the pop-up: Cash in hand, Bank, Don\'t count', [popOpen(), popOpts(), $('cd-prompt').textContent, vis($('cd-remember-row'))], [true, ['Cash in hand', 'Bank', "Don't count"], '₹500.00', true]);
$('cd-cancel-btn').click(); await wait();
eq('Cancel returns to the form', [popOpen(), vis($('money-dialog'))], [false, true]);
await cont(); await pick(1);
eq('Bank with two banks asks which', [popOpts()], [['HDFC', 'SBI']]);
await pick(0);
r = await pending;
eq('the account is in the result', [r.account, 'counter' in r, popOpen()], ['HDFC', false, false]);

pending = UI.openMoneyForm({ items: known, known: [], onRemember: (k, rec) => remembered.push([k, rec]), toast: () => {} });
type($('mf-amount'), '300'); chip('UPI').click();
await cont(); $('cd-remember').checked = true; await pick(0);
r = await pending;
eq('Remember for this method keeps the choice', [r.account, remembered], ['Cash in hand', [['upi', { a: 'Cash in hand' }]]]);
pending = UI.openMoneyForm({ items: known, known: [], defaults: { upi: { a: 'Cash in hand' } } });
type($('mf-amount'), '300'); chip('UPI').click(); await cont();
r = await pending;
eq('a remembered method skips the pop-up', [popOpen(), r.account], [false, 'Cash in hand']);
pending = UI.openMoneyForm({ items: known, known: [], defaults: { upi: { a: 'Gone' } } });
type($('mf-amount'), '300'); chip('UPI').click(); await cont();
eq('a remembered account that no longer exists is asked again', popOpen(), true);
await pick(2); r = await pending;
eq("Don't count leaves the account out", ['account' in r], [false]);

pending = UI.openMoneyForm({ items: known, known: [] });
type($('mf-amount'), '500'); chip('Cash').click(); chip('UPI').click(); type(rows()[0], '200'); type(rows()[1], '300');
await cont();
eq('a split asks once per part', $('cd-prompt').textContent, 'Cash: ₹200.00');
await pick(0);
eq('second part', $('cd-prompt').textContent, 'UPI: ₹300.00');
await pick(1); await pick(0);
r = await pending;
eq('parts carry their accounts', r.splits, [{ method: 'Cash', amount: 20000, account: 'Cash in hand' }, { method: 'UPI', amount: 30000, account: 'HDFC' }]);

pending = UI.openMoneyForm({ items: known, known: [] });
grp('bank').click(); type($('mf-amount'), '100');
eq('Bank: no method, no via, no account field', [vis($('mf-methodbox')), vis($('mf-accountbox'))], [false, false]);
await cont();
eq('Deposit asks which bank first', popOpts(), ['HDFC', 'SBI']);
await pick(1);
eq('then whether Cash in hand moves', popOpts(), ['Yes', 'No']);
await pick(0);
r = await pending;
eq('a Bank entry carries the account and the counter', [r.kind, r.account, r.counter, r.method, r.via], ['deposit', 'SBI', 'Cash in hand', '', '']);

pending = UI.openMoneyForm({ items: [], known: [], toast: () => {} });
grp('bank').click(); type($('mf-amount'), '100'); await cont();
r = await pending;
eq('Bank entry with no bank balance is saved without a pop-up', [popOpen(), 'account' in r], [false, false]);

pending = UI.openMoneyForm({ details: M.normalize({ kind: 'deposit', amount: 5000, account: 'HDFC', counter: 'Cash in hand', via: 'challan', at: now }).value, items: known, known: [] });
eq('an edit of a linked entry shows the account chips', [vis($('mf-accountbox')), $('mf-account').value], [true, 'HDFC']);
await cont(); r = await pending;
eq('and keeps account, counter and via without asking', [popOpen(), r.account, r.counter, r.via], [false, 'HDFC', 'Cash in hand', 'challan']);

pending = UI.openMoneyForm({ details: M.normalize({ kind: 'spent', amount: 5000, at: now }).value, items: known, known: [] });
await cont();
eq('an edit of an entry with no account asks', popOpen(), true);
await pick(2); await pending;

// --- Balance category
pending = UI.openMoneyForm({ items: known, known: [] });
grp('balance').click();
eq('Balance: three kinds, no method, As of', [[...document.querySelectorAll('#mf-kind button')].filter(vis).map((b) => b.dataset.bal), vis($('mf-methodbox')), vis($('mf-asof-label')), vis($('mf-when-label'))], [['cash', 'bank', 'credit'], false, true, false]);
eq('Cash in hand needs no name', vis($('mf-acctname-row')), false);
await cont(); r = await pending;
eq('Cash in hand with a blank amount is zero', [r.kind, r.account, r.acctType, r.amount, popOpen()], ['opening', 'Cash in hand', 'cash', 0, false]);
pending = UI.openMoneyForm({ items: known, known: [] });
grp('balance').click(); document.querySelector('#mf-kind [data-bal="bank"]').click();
eq('Bank balance asks the bank name', [vis($('mf-acctname-row')), $('mf-acctname-label').textContent], [true, 'Bank name']);
await cont();
eq('a nameless bank balance is refused', [$('mf-status').textContent, vis($('money-dialog'))], ['Name the account.', true]);
type($('mf-acctname'), 'Axis'); type($('mf-amount'), '15000'); await cont(); r = await pending;
eq('Bank balance result', [r.account, r.acctType, r.amount], ['Axis', 'bank', 1500000]);
pending = UI.openMoneyForm({ items: known, known: [] });
grp('balance').click(); document.querySelector('#mf-kind [data-bal="credit"]').click();
eq('Credit card asks the card name', $('mf-acctname-label').textContent, 'Card name');
type($('mf-acctname'), 'Visa'); await cont(); r = await pending;
eq('Credit card result', [r.account, r.acctType], ['Visa', 'credit']);
pending = UI.openMoneyForm({ details: M.normalize({ kind: 'opening', amount: 1000, account: 'SBI', acctType: 'bank', at: now }).value, items: known, known: [] });
eq('an edit of a balance opens on Bank balance with its name', [$('mf-acctname').value, document.querySelector('#mf-kind .active').dataset.bal, vis($('mf-accountbox'))], ['SBI', 'bank', false]);
$('mf-cancel-btn').click(); await pending;

// --- Name (Decision 716)
pending = UI.openMoneyForm({ items: known, known: [], defaults: DEF });
eq('Payment shows an optional Name and no Due date', [vis($('mf-name-row')), vis($('mf-loan'))], [true, false]);
type($('mf-person'), 'Ravi'); type($('mf-amount'), '40'); await cont(); r = await pending;
eq('a Payment keeps its Name', [r.kind, r.person], ['spent', 'Ravi']);
pending = UI.openMoneyForm({ items: known, known: [], defaults: DEF });
grp('bank').click();
eq('Bank shows the Name too', vis($('mf-name-row')), true);
grp('balance').click();
eq('a Balance has no Name', vis($('mf-name-row')), false);
$('mf-cancel-btn').click(); await pending;
pending = UI.openMoneyForm({ details: M.normalize({ kind: 'received', amount: 900, person: 'Asha', at: now }).value, items: known, known: [], defaults: DEF });
eq('an edit shows the stored Name', $('mf-person').value, 'Asha');
$('mf-cancel-btn').click(); await pending;

// the draft
const d4 = AS.resolveFormDraft('money', parts({ method: 'UPI', account: 'HDFC', counter: '' }));
eq('a draft keeps the account', d4 && d4.details.account, 'HDFC');
const d5 = AS.resolveFormDraft('money', parts({ kind: 'opening', bal: 'bank', acctName: 'Axis', amount: '' }));
const d6 = AS.resolveFormDraft('money', parts({ kind: 'spent', person: 'Ravi', amount: '40' }));
eq('a draft keeps the Name of a Payment', d6 && d6.details.person, 'Ravi');
eq('a Balance draft keeps its kind, name and a zero amount', d5 && [d5.details.kind, d5.details.account, d5.details.acctType, d5.details.amount], ['opening', 'Axis', 'bank', 0]);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
