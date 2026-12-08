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
let pending = UI.openMoneyForm({ items: [], known: [] });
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

pending = UI.openMoneyForm({ items: [], known: [] });
type($('mf-amount'), '500'); chip('Cash').click(); chip('UPI').click();
type(rows()[0], '120');
$('mf-continue-btn').click();
r = await pending;
eq('one field empty takes the rest', r.splits, [{ method: 'Cash', amount: 12000 }, { method: 'UPI', amount: 38000 }]);

pending = UI.openMoneyForm({ items: [], known: [] });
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

pending = UI.openMoneyForm({ details: sp, items: [], known: [] });
eq('an edit prefills the amounts', [rows().map((r) => r.value), $('mf-split-left').textContent], [['300', '200'], 'All assigned']);
$('mf-continue-btn').click();
r = await pending;
eq('an edit keeps them', r.splits, sp.splits);

pending = UI.openMoneyForm({ details: sp, items: [], known: [] });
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

// --- Account (Decision 711)
const accChip = (v) => [...$('mf-account-chips').querySelectorAll('button')].find((b) => b.dataset.v === v);
const known = [M.normalize({ kind: 'spent', amount: 100, account: 'HDFC', method: 'UPI', at: now - 5000 }).value, M.normalize({ kind: 'opening', amount: 1000, account: 'SBI', acctType: 'bank', at: now - 9000 }).value];
pending = UI.openMoneyForm({ items: known, known: [] });
eq('account chips: Cash in hand, HDFC, SBI', [...$('mf-account-chips').querySelectorAll('button')].map((b) => b.dataset.v), ['Cash in hand', 'HDFC', 'SBI']);
eq('a new form has no account and no counter row', [$('mf-account').value, !$('mf-counter-row').classList.contains('hidden')], ['', false]);
chip('Cash').click(); eq('Cash fills Cash in hand', $('mf-account').value, 'Cash in hand');
chip('Cash').click(); chip('UPI').click(); eq('UPI fills the account last used with UPI', $('mf-account').value, 'HDFC');
accChip('SBI').click(); chip('UPI').click(); chip('Cash').click(); eq('a chosen account is not replaced by a method', $('mf-account').value, 'SBI');
accChip('SBI').click(); eq('a second tap clears it', $('mf-account').value, '');
accChip('HDFC').click();
type($('mf-amount'), '500');
$('mf-continue-btn').click(); r = await pending;
eq('the account is in the result', [r.account, 'counter' in r], ['HDFC', false]);

pending = UI.openMoneyForm({ items: known, known: [] });
const grp = (g) => [...document.querySelectorAll('#mf-group button')].find((b) => b.dataset.group === g);
grp('bank').click();
const kindB = (k) => [...document.querySelectorAll('#mf-kind button')].find((b) => b.dataset.kind === k);
eq('Bank shows the counter row; Deposit ticks it', [!$('mf-counter-row').classList.contains('hidden'), $('mf-counter').checked], [true, true]);
kindB('withdrawal').click(); eq('Withdrawal with no Via leaves it off', $('mf-counter').checked, false);
document.querySelector('#mf-via-chips button[data-v="atm"]').click(); eq('ATM ticks it', $('mf-counter').checked, true);
document.querySelector('#mf-via-chips button[data-v="atm"]').click(); document.querySelector('#mf-via-chips button[data-v="cheque"]').click(); eq('Cheque leaves it off', $('mf-counter').checked, false);
document.querySelector('#mf-via-chips button[data-v="atm"]').click();
accChip('HDFC').click(); type($('mf-amount'), '100');
$('mf-continue-btn').click(); r = await pending;
eq('a Bank entry carries the counter', [r.kind, r.account, r.counter], ['withdrawal', 'HDFC', 'Cash in hand']);

pending = UI.openMoneyForm({ items: known, known: [] });
grp('bank').click(); $('mf-counter').checked = true; ev($('mf-counter'), 'change'); accChip('Cash in hand').click(); type($('mf-amount'), '100');
$('mf-continue-btn').click(); r = await pending;
eq('no counter when the account is Cash in hand itself', 'counter' in r, false);

pending = UI.openMoneyForm({ items: known, known: [] });
type($('mf-amount'), '500'); chip('Cash').click(); chip('UPI').click();
const accIn = () => [...$('mf-split-list').querySelectorAll('input[data-a]')];
eq('each part has an account field', accIn().length, 2);
type(rows()[0], '200'); type(rows()[1], '300'); type(accIn()[0], 'Cash in hand'); type(accIn()[1], 'HDFC');
$('mf-continue-btn').click(); r = await pending;
eq('parts carry their accounts', r.splits, [{ method: 'Cash', amount: 20000, account: 'Cash in hand' }, { method: 'UPI', amount: 30000, account: 'HDFC' }]);

pending = UI.openMoneyForm({ details: M.normalize({ kind: 'deposit', amount: 5000, account: 'HDFC', counter: 'Cash in hand', via: 'challan', at: now }).value, items: known, known: [] });
eq('an edit prefills account and counter', [$('mf-account').value, $('mf-counter').checked], ['HDFC', true]);
$('mf-cancel-btn').click(); await pending;

// the draft
const d4 = AS.resolveFormDraft('money', parts({ method: 'UPI', account: 'HDFC', counter: '' }));
eq('a draft keeps the account', d4 && d4.details.account, 'HDFC');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
