// moneygroups-check.mjs — the Money groups of Decision 707: money.js (kinds, Bank via, Upcoming status and done, joined methods, totals)
// and the form (moneyui.js) in a simulated page with the real index.html. Needs jsdom. Run from the repo root: node scripts/sandbox/moneygroups-check.mjs
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const root = process.cwd();
const M = await import(pathToFileURL(path.join(root, 'src/js/money.js')));
let fails = 0;
const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const DAY = 86400000;
const now = new Date(2026, 11, 8, 12, 0).getTime();
const today = new Date(2026, 11, 8).getTime();

// --- money.js
eq('groups cover every kind once, Opening balance and correction (Decisions 711, 717) apart', M.GROUPS.flatMap((g) => g.kinds).sort(), M.KINDS.filter((k) => !M.isBook({ kind: k })).sort());
eq('groupOf', M.KINDS.filter((k) => !M.isBook({ kind: k })).map(M.groupOf), ['payment', 'payment', 'bank', 'bank', 'loan', 'loan', 'upcoming', 'upcoming']);
eq('the four old kinds still normalize', ['spent', 'lent', 'received', 'borrowed'].map((kind) => M.normalize({ kind, amount: 500, at: now }).ok), [true, true, true, true]);
const dep = M.normalize({ kind: 'deposit', amount: 10000, via: 'cheque', method: 'Cash + UPI', at: now }, now).value;
eq('bank keeps via', dep.via, 'cheque');
eq('bank drops an unknown via', M.normalize({ kind: 'withdrawal', amount: 1, via: 'x', at: now }).value.via, '');
eq('a payment has no via or due; its optional name stays (Decision 716)', Object.keys(M.normalize({ kind: 'spent', amount: 1, via: 'atm', person: 'a', due: today, at: now }).value).sort(), ['amount', 'at', 'category', 'kind', 'method', 'person']);
eq('a payment with no name carries none', 'person' in M.normalize({ kind: 'spent', amount: 1, person: '  ', at: now }).value, false);
eq('Name in summaries', [M.summary(M.normalize({ kind: 'spent', amount: 500, person: 'Ravi', at: now }).value), M.summary(M.normalize({ kind: 'received', amount: 500, person: 'Ravi', at: now }).value), M.summary(M.normalize({ kind: 'deposit', amount: 500, person: 'Ravi', at: now }).value)], ['Spent 5.00 to Ravi', 'Received 5.00 from Ravi', 'Deposit 5.00 \u00b7 Ravi']);
eq('a bank entry keeps its name', M.normalize({ kind: 'withdrawal', amount: 1, person: 'Ravi', at: now }).value.person, 'Ravi');
eq('upcoming needs a due date', M.normalize({ kind: 'topay', amount: 1, at: now }).ok, false);
const up = M.normalize({ kind: 'topay', amount: 120000, person: 'Landlord', due: today + 3 * DAY, at: now }).value;
eq('upcoming fields', [up.person, up.due, up.doneAt], ['Landlord', today + 3 * DAY, null]);
eq('status open', M.status(up, now), 'open');
eq('status due today is open', M.status({ ...up, due: today }, now), 'open');
eq('status overdue', M.status({ ...up, due: today - DAY }, now), 'overdue');
eq('status done wins over overdue', M.status({ ...up, due: today - DAY, doneAt: now }, now), 'done');
eq('isClosed', [M.isClosed(up, now), M.isClosed({ ...up, doneAt: now }, now)], [false, true]);
eq('setDone and back', [M.setDone(up, true, now).value.doneAt, M.setDone({ ...up, doneAt: now }, false).value.doneAt], [now, null]);
eq('setDone refuses a payment', M.setDone({ kind: 'spent', amount: 1 }, true).ok, false);
eq('loan status unchanged', M.status(M.normalize({ kind: 'lent', amount: 1000, at: now, repayments: [{ amount: 400, at: now }] }).value), 'partly returned');
eq('payment has no status', M.status({ kind: 'spent', amount: 1 }), null);
const rt = M.fromJson(M.toJson(up));
eq('json round trip of upcoming', [rt.kind, rt.due, rt.person], ['topay', up.due, 'Landlord']);
eq('json round trip of bank', M.fromJson(M.toJson(dep)).via, 'cheque');
eq('summaries', [M.summary(dep), M.summary({ ...dep, kind: 'withdrawal', via: 'draft' }), M.summary(up), M.summary({ ...up, kind: 'toreceive', person: 'Ann' })],
  ['Deposit 100.00 via Cheque', 'Withdrawal 100.00 via Demand Draft', 'To pay 1,200.00 to Landlord', 'To receive 1,200.00 from Ann']);
const inMonth = (o) => M.normalize({ amount: 1000, at: now, due: now, ...o }).value;
const items = [inMonth({ kind: 'spent' }), inMonth({ kind: 'received', amount: 3000 }), inMonth({ kind: 'deposit' }), inMonth({ kind: 'withdrawal' }), inMonth({ kind: 'topay' }), inMonth({ kind: 'toreceive' })];
eq('month totals count only Payment', M.monthTotals(items, 2026, 11), { spent: 1000, received: 3000, net: 2000 });
eq('loan totals ignore Bank and Upcoming', M.loanTotals(items), { owedToYou: 0, youOwe: 0 });
eq('chart buckets ignore them', M.trendBuckets(items, 2026, 11, 'month').map((b) => [b.spent, b.received]).pop(), [1000, 3000]);
eq('split methods', M.splitMethods('Cash + UPI+ Debit Card '), ['Cash', 'UPI', 'Debit Card']);
eq('join methods', M.joinMethods(['Cash', 'Credit Card']), 'Cash + Credit Card');
eq('widget keeps four kinds', M.WIDGET_KINDS, ['spent', 'lent', 'received', 'borrowed']);

// --- the form
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, CSS: dom.window.CSS || { escape: (v) => String(v).replace(/["\\]/g, '\\$&') } });
const UI = await import(pathToFileURL(path.join(root, 'src/js/moneyui.js')));
const $ = (id) => document.getElementById(id);
const DEF = { '@none': { a: '' }, cash: { a: '' }, upi: { a: '' }, imps: { a: '' } }; // remembered choices: no pop-up
const vis = (el) => !el.classList.contains('hidden');
const click = (el) => el.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
const kindsShown = () => [...$('mf-kind').querySelectorAll('button')].filter(vis).map((b) => b.dataset.kind);
const grp = (g) => $('mf-group').querySelector(`[data-group="${g}"]`);

let pending = UI.openMoneyForm({ items: [{ kind: 'spent', amount: 1, at: now, method: 'Card' }, { kind: 'spent', amount: 1, at: now - 1, method: 'Cash + UPI' }], known: [], defaults: DEF });
eq('opens on Payment: two kinds', kindsShown(), ['spent', 'received']);
eq('no name or due', [vis($('mf-loan')), vis($('mf-repay'))], [false, false]);
const chips = [...$('mf-method-chips').querySelectorAll('button')].map((b) => b.dataset.v);
eq('Debit Card and Credit Card are offered, the old Card is not', [chips.includes('Debit Card'), chips.includes('Credit Card'), chips.includes('Card')], [true, true, false]);
eq('Prepaid Card is offered after Credit Card', chips.indexOf('Prepaid Card'), chips.indexOf('Credit Card') + 1);
eq('a joined recent method gives one chip per name', [chips.includes('Cash + UPI'), chips.includes('Cash'), chips.includes('UPI')], [false, true, true]);
const chip = (v) => [...$('mf-method-chips').querySelectorAll('button')].find((b) => b.dataset.v === v);
click(chip('Cash')); click(chip('UPI'));
eq('two chips make one joined method', $('mf-method').value, 'Cash + UPI');
eq('both chips are selected', [chip('Cash').classList.contains('selected'), chip('UPI').classList.contains('selected')], [true, true]);
click(chip('Cash'));
eq('a second tap removes it', $('mf-method').value, 'UPI');
$('mf-method').value = 'IMPS + Cash'; $('mf-method').dispatchEvent(new dom.window.Event('input'));
eq('typing moves the highlights', [chip('IMPS').classList.contains('selected'), chip('Cash').classList.contains('selected'), chip('UPI').classList.contains('selected')], [true, true, false]);
click(chip('IMPS'));
click(grp('bank'));
eq('Bank: Deposit and Withdrawal, no payment method', [kindsShown(), vis($('mf-methodbox')), vis($('mf-loan'))], [['deposit', 'withdrawal'], false, false]);
click($('mf-kind').querySelector('[data-kind="withdrawal"]'));
$('mf-amount').value = '2500';
click($('mf-continue-btn'));
let r = await pending;
eq('bank result: amount only, no method or via', [r.kind, r.via, r.method, r.amount], ['withdrawal', '', '', 250000]);

pending = UI.openMoneyForm({ items: [], known: [], defaults: DEF });
click(grp('loan'));
eq('Loan: Lent and Borrowed, name, due and repayments shown, no via', [kindsShown(), vis($('mf-loan')), vis($('mf-repay'))], [['lent', 'borrowed'], true, true]);
click(grp('upcoming'));
eq('Upcoming: To pay and To receive, name and due, no repayments', [kindsShown(), vis($('mf-loan')), vis($('mf-repay'))], [['topay', 'toreceive'], true, false]);
eq('the group opens on its first kind', document.querySelector('#mf-kind .active').dataset.kind, 'topay');
$('mf-amount').value = '900';
click($('mf-continue-btn'));
eq('upcoming without a due date is refused', [$('mf-status').textContent, document.querySelector('#money-dialog').classList.contains('hidden')], ['Pick a due date.', false]);
$('mf-due').value = '2026-12-20'; $('mf-person').value = 'Electricity';
click($('mf-continue-btn'));
r = await pending;
eq('upcoming result', [r.kind, r.person, r.due, r.doneAt, 'repayments' in r], ['topay', 'Electricity', new Date(2026, 11, 20).getTime(), null, false]);

pending = UI.openMoneyForm({ details: { ...up, doneAt: now }, items: [], known: [], defaults: DEF });
eq('an edit of an Upcoming entry opens on its group', [document.querySelector('#mf-group .active').dataset.group, $('mf-person').value], ['upcoming', 'Landlord']);
click($('mf-continue-btn'));
r = await pending;
eq('an edit keeps doneAt', r.doneAt, now);

const loanD = M.normalize({ kind: 'borrowed', amount: 5000, at: now, repayments: [{ amount: 1000, at: now }] }).value;
pending = UI.openMoneyForm({ details: loanD, items: [], known: [], defaults: DEF });
eq('with repayments the other three groups and kinds are locked', [[...$('mf-group').querySelectorAll('button')].filter((b) => b.disabled).length, [...$('mf-kind').querySelectorAll('button')].filter((b) => vis(b) && b.disabled).length], [3, 1]);
click(grp('bank'));
eq('a locked group does not change', document.querySelector('#mf-kind .active').dataset.kind, 'borrowed');
click($('mf-cancel-btn'));
eq('cancel gives null', await pending, null);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
