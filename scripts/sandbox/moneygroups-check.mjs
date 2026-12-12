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
eq('groupOf', M.KINDS.filter((k) => !M.isBook({ kind: k })).map(M.groupOf), ['payment', 'payment', 'bank', 'bank', 'upcoming', 'upcoming']);
eq('Lent and Borrowed are refused (Decision 758)', ['spent', 'lent', 'received', 'borrowed'].map((kind) => M.normalize({ kind, amount: 500, at: now }).ok), [true, false, true, false]);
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
eq('payment has no status', M.status({ kind: 'spent', amount: 1 }), null);
const rt = M.fromJson(M.toJson(up));
eq('json round trip of upcoming', [rt.kind, rt.due, rt.person], ['topay', up.due, 'Landlord']);
eq('json round trip of bank', M.fromJson(M.toJson(dep)).via, 'cheque');
eq('summaries', [M.summary(dep), M.summary({ ...dep, kind: 'withdrawal', via: 'draft' }), M.summary(up), M.summary({ ...up, kind: 'toreceive', person: 'Ann' })],
  ['Deposit 100.00 via Cheque', 'Withdrawal 100.00 via Demand Draft', 'To pay 1,200.00 to Landlord', 'To receive 1,200.00 from Ann']);
const inMonth = (o) => M.normalize({ amount: 1000, at: now, due: now, ...o }).value;
const items = [inMonth({ kind: 'spent' }), inMonth({ kind: 'received', amount: 3000 }), inMonth({ kind: 'deposit' }), inMonth({ kind: 'withdrawal' }), inMonth({ kind: 'topay' }), inMonth({ kind: 'toreceive' })];
eq('month totals count only Payment', M.monthTotals(items, 2026, 11), { spent: 1000, received: 3000, net: 2000 });
eq('no loan totals', typeof M.loanTotals, 'undefined');
eq('chart buckets ignore them', M.trendBuckets(items, 2026, 11, 'month').map((b) => [b.spent, b.received]).pop(), [1000, 3000]);
eq('split methods', M.splitMethods('Cash + UPI+ Debit Card '), ['Cash', 'UPI', 'Debit Card']);
eq('join methods', M.joinMethods(['Cash', 'Credit Card']), 'Cash + Credit Card');
eq('widget keeps two kinds', M.WIDGET_KINDS, ['spent', 'received']);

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
eq('no name or due', vis($('mf-loan')), false);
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
eq('no Loan group, no repayments section', [grp('loan'), $('mf-repay'), $('repay-dialog')], [null, null, null]);
click(grp('upcoming'));
eq('Upcoming: To pay and To receive, name and due', [kindsShown(), vis($('mf-loan'))], [['topay', 'toreceive'], true]);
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

pending = UI.openMoneyForm({ items: [], known: [], defaults: DEF });
click(grp('upcoming'));
click(grp('payment'));
eq('switching group always works', document.querySelector('#mf-kind .active').dataset.kind, 'spent');
click($('mf-cancel-btn'));
eq('cancel gives null', await pending, null);

// Repeat, End date and Notify (Decision 759)
const setSel = (el, v) => { el.value = v; el.dispatchEvent(new dom.window.Event('change', { bubbles: true })); };
pending = UI.openMoneyForm({ items: [], known: [], defaults: DEF });
click(grp('upcoming'));
eq('Repeat starts at none, End date hidden, Notify on', [$('mf-repeat').value, vis($('mf-until-box')), $('mf-notify').checked, vis($('mf-notify-row'))], ['', false, true, true]);
eq('Repeat offers daily, weekly, monthly, quarterly and yearly', [...$('mf-repeat').options].map((o) => o.value), ['', 'daily', 'weekly', 'monthly', 'quarterly', 'yearly']);
eq('Day is hidden until Every week', vis($('mf-weekday-box')), false);
setSel($('mf-repeat'), 'daily');
eq('Every day asks for no weekday', [vis($('mf-weekday-box')), vis($('mf-until-box'))], [false, true]);
$('mf-due').value = '2026-12-31'; // a Thursday
setSel($('mf-repeat'), 'weekly');
eq('Every week shows Day, set to the due date weekday', [vis($('mf-weekday-box')), $('mf-weekday').value, [...$('mf-weekday').options].length], [true, '4', 7]);
setSel($('mf-weekday'), '1');
eq('choosing Monday moves the due date to the next Monday', $('mf-due').value, '2027-01-04');
setSel($('mf-weekday'), '1');
eq('the same day again leaves the date', $('mf-due').value, '2027-01-04');
$('mf-due').value = '2027-01-08'; $('mf-due').dispatchEvent(new dom.window.Event('change', { bubbles: true }));
eq('changing the due date moves Day with it', $('mf-weekday').value, '5');
setSel($('mf-repeat'), 'monthly');
eq('Day is hidden again for monthly', vis($('mf-weekday-box')), false);
setSel($('mf-repeat'), 'monthly');
eq('a repeat shows the End date', vis($('mf-until-box')), true);
$('mf-amount').value = '900'; $('mf-due').value = '2026-12-31'; $('mf-person').value = 'Rent'; $('mf-until').value = '2027-06-30';
click($('mf-continue-btn'));
r = await pending;
eq('repeat result', [r.repeat, r.day, r.until, r.notify], ['monthly', 31, new Date(2027, 5, 30).getTime(), undefined]);

pending = UI.openMoneyForm({ items: [], known: [], defaults: DEF });
click(grp('upcoming'));
setSel($('mf-repeat'), 'weekly'); setSel($('mf-repeat'), '');
eq('back to none hides End date', vis($('mf-until-box')), false);
$('mf-amount').value = '5'; $('mf-due').value = '2026-12-20'; $('mf-until').value = '2027-01-01'; $('mf-notify').checked = false;
click($('mf-continue-btn'));
r = await pending;
eq('no repeat: no end day kept; Notify off stored', [r.repeat, r.until, r.notify], [undefined, undefined, false]);

pending = UI.openMoneyForm({ details: M.normalize({ kind: 'toreceive', amount: 100, person: 'Ann', at: now, due: new Date(2026, 1, 28).getTime(), repeat: 'monthly', day: 31, until: new Date(2026, 9, 1).getTime(), notify: false }).value, items: [], known: [], defaults: DEF });
eq('an edit shows its repeat, end day and Notify off', [$('mf-repeat').value, $('mf-until').value, vis($('mf-until-box')), $('mf-notify').checked], ['monthly', '2026-10-01', true, false]);
click($('mf-continue-btn'));
r = await pending;
eq('an unchanged due day keeps the chosen day of the month', [r.day, r.notify, r.repeat], [31, false, 'monthly']);

pending = UI.openMoneyForm({ details: M.normalize({ kind: 'topay', amount: 100, at: now, due: new Date(2026, 1, 28).getTime(), repeat: 'monthly', day: 31 }).value, items: [], known: [], defaults: DEF });
$('mf-due').value = '2026-03-15';
click($('mf-continue-btn'));
r = await pending;
eq('a changed due day sets the day from it', r.day, 15);

pending = UI.openMoneyForm({ items: [], known: [], defaults: DEF, notifyOk: false });
click(grp('upcoming'));
eq('a Vault form has no Notify switch', vis($('mf-notify-row')), false);
$('mf-amount').value = '5'; $('mf-due').value = '2026-12-20';
click($('mf-continue-btn'));
r = await pending;
eq('and stores none', r.notify, undefined);

pending = UI.openMoneyForm({ items: [], known: [], defaults: DEF });
click(grp('upcoming'));
setSel($('mf-repeat'), 'weekly');
$('mf-amount').value = '5'; $('mf-due').value = '2026-12-20'; $('mf-until').value = '2026-12-01';
click($('mf-continue-btn'));
eq('an end day before the due day is refused in the form', [$('mf-status').textContent, document.querySelector('#money-dialog').classList.contains('hidden')], ['The end date is before the due date.', false]);
click($('mf-cancel-btn'));
await pending;

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
