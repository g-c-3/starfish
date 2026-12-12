// statementui-check.mjs — the statement dialog of Decision 710 (statementui.js) in a simulated page with the real index.html: period choices,
// the fields each one shows, refusals, a real PDF made from the sample entries, save and share, the start month, failure, reopening.
// Needs jsdom and pdf-lib (setup.sh). Run from the repo root: node scripts/sandbox/statementui-check.mjs
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const root = process.cwd();
const X = await import(pathToFileURL(path.join(root, 'scripts/sandbox/statement-sample.mjs')));
const { items, NOW } = X;
let fails = 0;
const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };

const dom = new JSDOM(fs.readFileSync(path.join(root, 'src/index.html'), 'utf8'), { url: 'http://localhost/', pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement });
const UI = await import(pathToFileURL(path.join(root, 'src/js/statementui.js')));
const $ = (id) => document.getElementById(id);
const vis = (id) => !$(id).classList.contains('hidden');
const ev = (el, t) => el.dispatchEvent(new dom.window.Event(t, { bubbles: true }));
const choose = (v) => { $('st-period').value = v; ev($('st-period'), 'change'); };
const wait = () => new Promise((r) => setTimeout(r, 0));
const now = () => NOW;
const D = (y, m, d) => new Date(y, m, d).getTime();

// --- periodFromChoice
const P = UI.periodFromChoice;
const n = new Date(NOW);
eq('this month', P('this_month', { now: NOW }).period, { type: 'month', y: n.getFullYear(), m: n.getMonth() });
eq('last month in January is December', P('last_month', { now: D(2027, 0, 15) }).period, { type: 'month', y: 2026, m: 11 });
eq('this year, April start, in February: the year before', P('this_year', { now: D(2027, 1, 10), startMonth: 3 }).period, { type: 'year', y: 2026, startMonth: 3 });
eq('this year, calendar', P('this_year', { now: D(2027, 1, 10), startMonth: 0 }).period, { type: 'year', y: 2027, startMonth: 0 });
eq('last year, April start, in May', P('last_year', { now: D(2026, 4, 10), startMonth: 3 }).period, { type: 'year', y: 2025, startMonth: 3 });
eq('a month', P('month', { month: '2026-10' }).period, { type: 'month', y: 2026, m: 9 });
eq('a month missing', typeof P('month', { month: '' }).error, 'string');
eq('a year', P('year', { year: '2025', startMonth: 3 }).period, { type: 'year', y: 2025, startMonth: 3 });
eq('a bad year', [P('year', { year: '25' }).error, P('year', { year: '1800' }).error].map((e) => typeof e), ['string', 'string']);
eq('a range', P('range', { from: '2026-04-01', to: '2026-07-31' }).period, { type: 'range', from: D(2026, 3, 1), to: D(2026, 6, 31) });
eq('a range missing a date', typeof P('range', { from: '2026-04-01', to: '' }).error, 'string');
eq('everything', P('all', {}).period, { type: 'all' });

// --- the dialog
const saved = [], shared = [], started = [], toasts = [];
const actions = { save: async (b, name) => { saved.push([b.length, name, String.fromCharCode(...b.slice(0, 4))]); return `Download/Arkly/${name}.pdf`; }, share: async (b, name) => { shared.push([b.length, name]); } };
const open = (extra = {}) => UI.openStatementDialog({ items, notes: new Map(), symbol: '₹', startMonth: 0, onStartMonth: async (m) => { started.push(m); }, actions, toast: (t) => toasts.push(t), now, ...extra });

let p = open();
eq('shown, this month, no extra rows', [vis('statement-dialog') || !$('statement-dialog').classList.contains('hidden'), $('st-period').value, ['st-month-row', 'st-year-row', 'st-range-row', 'st-start-row'].map(vis)], [true, 'this_month', [false, false, false, false]]);
eq('eight choices', $('st-period').options.length, 8);
choose('month'); eq('month: month field', ['st-month-row', 'st-year-row', 'st-range-row', 'st-start-row'].map(vis), [true, false, false, false]);
choose('year'); eq('year: year field and start month', ['st-month-row', 'st-year-row', 'st-range-row', 'st-start-row'].map(vis), [false, true, false, true]);
choose('this_year'); eq('this year: start month only', ['st-month-row', 'st-year-row', 'st-range-row', 'st-start-row'].map(vis), [false, false, false, true]);
choose('range'); eq('range: both dates', ['st-month-row', 'st-year-row', 'st-range-row', 'st-start-row'].map(vis), [false, false, true, false]);
$('st-save-btn').click(); await wait();
eq('range without dates: both date boxes are marked', [[...document.querySelectorAll('#statement-dialog .invalid')].map((e) => e.id), [...document.querySelectorAll('#statement-dialog .field-error')].map((e) => e.textContent), $('st-status').textContent, saved.length, vis('statement-dialog')], [['st-from', 'st-to'], ['Pick both dates.', 'Pick both dates.'], 'Fill the 2 highlighted boxes to continue.', 0, true]);
choose('year'); $('st-year').value = '2019'; $('st-save-btn').click(); await wait();
eq('a year with no entries is refused', [$('st-status').textContent, saved.length], ['No entries in this period.', 0]);
choose('this_year'); eq('changing the choice clears the message', $('st-status').textContent, '');

// a real PDF for the whole range of the sample, April year
choose('year'); $('st-year').value = '2026'; $('st-start').value = '3';
$('st-save-btn').click();
await p;
eq('saved once as a PDF', [saved.length, saved[0] && saved[0][2], saved[0] && saved[0][0] > 3000], [1, '%PDF', true]);
eq('named by the period', saved[0][1], 'Arkly statement Apr 2026 to Mar 2027');
eq('the start month was stored', started, [3]);
eq('a toast gives the path', toasts, ['Saved to Download/Arkly/Arkly statement Apr 2026 to Mar 2027.pdf']);
eq('the dialog closed', $('statement-dialog').classList.contains('hidden'), true);

// share, start month unchanged
p = open({ startMonth: 3 });
eq('a new dialog holds the stored start month', $('st-start').value, '3');
choose('all');
$('st-share-btn').click(); await p;
eq('the buttons work again after a save', [$('st-save-btn').disabled, $('st-share-btn').disabled], [false, false]);
eq('shared once, nothing saved', [shared.length, saved.length, started.length], [1, 1, 1]);

// failure keeps the dialog and gives the buttons back
p = open({ actions: { save: async () => { throw new Error('x'); }, share: async () => {} } });
choose('all'); $('st-save-btn').click(); await wait(); await wait(); await wait();
eq('a failed save says so and re-enables', [$('st-status').textContent, $('st-save-btn').disabled, $('st-share-btn').disabled, vis('statement-dialog') || !$('statement-dialog').classList.contains('hidden')], ['The statement could not be made.', false, false, true]);
$('st-cancel-btn').click(); await p;
eq('cancel closes', $('statement-dialog').classList.contains('hidden'), true);

// hooks: open gets finish, close is called, leave is used for Cancel
let fin = null, closed = 0, left = 0;
p = open({ hooks: { open: (f) => { fin = f; }, close: () => { closed++; }, leave: () => { left++; fin(); } } });
$('st-cancel-btn').click(); await p;
eq('hooks', [typeof fin, left, closed], ['function', 1, 1]);

// --- Upcoming totals on the summary (money.js)
const M = await import(pathToFileURL(path.join(root, 'src/js/money.js')));
const up = items.filter((d) => M.isUpcoming(d) && !d.doneAt);
const sum = (k, late) => up.filter((d) => d.kind === k && (!late || M.status(d, NOW) === 'overdue')).reduce((a, d) => a + d.amount, 0);
const u = M.upcomingTotals(items, NOW);
eq('Upcoming totals', [u.toPay, u.toReceive, u.overduePay, u.overdueReceive, u.open], [sum('topay'), sum('toreceive'), sum('topay', true), sum('toreceive', true), up.length]);
eq('the sample has open Upcoming entries', u.open > 0 && u.toPay > 0 && u.toReceive > 0, true);
eq('done entries are not counted', M.upcomingTotals([{ kind: 'topay', amount: 500, due: NOW + 1e9, doneAt: NOW, at: NOW }], NOW), { toPay: 0, toReceive: 0, overduePay: 0, overdueReceive: 0, open: 0 });
eq('payments are not counted', M.upcomingTotals([{ kind: 'spent', amount: 500, at: NOW }], NOW).open, 0);

// --- View (Decision 718): the PDF is handed back for the full window, with the choices, and nothing is saved or shared
p = open();
eq('three actions in a row: Share, View, Save, and Close below', [[...document.querySelectorAll('.st-actions button')].map((b) => b.textContent), $('st-cancel-btn').textContent], [['Share', 'View', 'Save'], 'Close']);
choose('month'); $('st-month').value = '2026-09';
$('st-view-btn').click();
const vr = await p;
eq('View resolves the PDF and its name', [!!vr.view, String.fromCharCode(...vr.view.bytes.slice(0, 4)), vr.view.name, vr.view.bytes.length > 3000], [true, '%PDF', 'Arkly statement Sep 2026', true]);
eq('and the choices, so the dialog can open again as it was', vr.state, { choice: 'month', month: '2026-09', year: '2026', from: '', to: '' });
eq('the dialog closed, nothing saved or shared by it', [$('statement-dialog').classList.contains('hidden'), saved.length, shared.length], [true, 1, 1]);
p = open({ state: vr.state });
eq('opened again with the same choices', [$('st-period').value, $('st-month').value, vis('st-month-row')], ['month', '2026-09', true]);
$('st-cancel-btn').click();
eq('Close resolves nothing', await p, undefined);
p = open();
choose('year'); $('st-year').value = '1800'; $('st-view-btn').click();
eq('View checks the period first', [$('st-status').textContent !== '', vis('statement-dialog') || !$('statement-dialog').classList.contains('hidden')], [true, true]);
$('st-cancel-btn').click(); await p;

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
