// comingup-check.mjs — Coming up on app home (Decisions 733, 734, 735, 763): the rules that pick and order the lines, the painted list, the dot's
// sheet and the Mark as done sheet, in a simulated page with the real index.html. Needs jsdom. Run from the repo root: node scripts/sandbox/comingup-check.mjs
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const root = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cu-'));
const out = path.join(tmp, 'cu.mjs');
await build({ stdin: { contents: "export * from './src/js/comingup.js'; export * as Money from './src/js/money.js'; export * as P from './src/js/styledpicker.js';", resolveDir: root }, bundle: true, format: 'esm', outfile: out, loader: { '.css': 'empty' }, logLevel: 'error' });
const dom = new JSDOM(fs.readFileSync(path.join(root, 'src/index.html'), 'utf8'), { url: 'http://localhost/', pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, HTMLSelectElement: dom.window.HTMLSelectElement, HTMLInputElement: dom.window.HTMLInputElement, Event: dom.window.Event, MutationObserver: dom.window.MutationObserver, Intl, localStorage: dom.window.localStorage });
dom.window.Element.prototype.scrollIntoView = () => {};
const C = await import(pathToFileURL(out));
const { Money: M, P } = C;
let fails = 0;
const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const $ = (id) => document.getElementById(id);
const wait = () => new Promise((r) => setTimeout(r, 10));
const click = (el) => el.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
const sheet = () => document.querySelector('.sheet-overlay:not(.hidden)');

const NOW = new Date(2026, 11, 13, 10, 0).getTime(); // Sunday 13 December 2026, 10:00
const D = (y, m, d, h = 0, mi = 0) => new Date(y, m, d, h, mi).getTime();
const rem = (id, extra) => ({ id, label: `R-${id}`, fire_at: D(2026, 11, 14, 9), repeat_rule: null, snoozed_until: null, completed_at: null, ...extra });
const mon = (id, extra) => ({ id, label: '', details: M.normalize({ kind: 'topay', amount: 120000, person: `M-${id}`, at: 1, due: D(2026, 11, 20), ...extra }).value });
const ids = (list) => list.map((x) => x.id);

// --- which lines, in which order
let it = C.comingUpItems({ reminders: [rem('a', { fire_at: D(2026, 11, 14, 9) }), rem('b', { fire_at: D(2026, 11, 13, 8) }), rem('c', { fire_at: D(2026, 11, 1, 8) })], money: [mon('m1', { due: D(2026, 11, 13) }), mon('m2', { due: D(2026, 11, 5) })], now: NOW });
eq('overdue first, oldest first, then the soonest', ids(it), ['c', 'm2', 'b', 'm1', 'a']);
eq('overdue is flagged', it.map((x) => x.overdue), [true, true, true, false, false]);
eq('a reminder earlier today is overdue; money due today is not', [it.find((x) => x.id === 'b').overdue, it.find((x) => x.id === 'm1').overdue], [true, false]);
it = C.comingUpItems({ reminders: [rem('in', { fire_at: D(2027, 0, 12, 9) }), rem('out', { fire_at: D(2027, 0, 13, 0) })], money: [mon('mi', { due: D(2027, 0, 12) }), mon('mo', { due: D(2027, 0, 13) })], now: NOW });
eq('the 30th day is in, the 31st is out', ids(it), ['mi', 'in']);
eq('a done reminder, a deleted one and one without a time are left out', ids(C.comingUpItems({ reminders: [rem('x', { completed_at: 5 }), rem('y', { deleted_at: 5 }), rem('z', { fire_at: null })], now: NOW })), []);
eq('done money and payments are left out', ids(C.comingUpItems({ money: [mon('d', { doneAt: 5 }), { id: 'p', details: M.normalize({ kind: 'spent', amount: 1, at: 1 }).value }, { id: 'n', details: null }], now: NOW })), []);
it = C.comingUpItems({ reminders: [rem('rep', { fire_at: D(2026, 10, 1, 9), repeat_rule: 'daily' })], now: NOW });
eq('a repeating reminder shows its next time and is never overdue', [it[0].at, it[0].overdue, it[0].repeat], [D(2026, 11, 14, 9), false, 'Repeats daily']);
it = C.comingUpItems({ reminders: [rem('sn', { fire_at: D(2026, 11, 13, 8), snoozed_until: D(2026, 11, 13, 11) })], now: NOW });
eq('a snoozed reminder shows the snooze time, not overdue', [it[0].at, it[0].overdue, it[0].snoozed], [D(2026, 11, 13, 11), false, true]);
it = C.comingUpItems({ reminders: [rem('sp', { fire_at: D(2026, 11, 13, 8), snoozed_until: D(2026, 11, 13, 9) })], now: NOW });
eq('a snooze that has passed is overdue again, at the later time', [it[0].at, it[0].overdue], [D(2026, 11, 13, 9), true]);
it = C.comingUpItems({ money: [mon('r', { repeat: 'monthly' })], now: NOW });
eq('money carries its name, amount, kind and repeat', [it[0].title, it[0].amount, it[0].moneyKind, it[0].repeat], ['M-r', 120000, 'topay', 'Every month']);
eq('money with no name is titled by its kind', C.comingUpItems({ money: [mon('q', { person: '' })], now: NOW })[0].title, 'To pay');
eq('a due day in the past by a day is overdue', C.comingUpItems({ money: [mon('o', { due: D(2026, 11, 12) })], now: NOW })[0].overdue, true);

// --- the words
const w = (x) => C.whenText(x, NOW);
eq('today and tomorrow', [w({ kind: 'money', at: D(2026, 11, 13) }), w({ kind: 'money', at: D(2026, 11, 14) })], ['Today', 'Tomorrow']);
eq('a reminder adds its time', /^Today, .*9:00/.test(w({ kind: 'reminder', at: D(2026, 11, 13, 9) })) || /^Today, .*09:00/.test(w({ kind: 'reminder', at: D(2026, 11, 13, 9) })), true);
eq('overdue says so and gives the day', /^Overdue \u00b7 .*Dec/.test(w({ kind: 'money', at: D(2026, 11, 5), overdue: true })), true);
eq('a later day is a weekday and date', /Dec/.test(w({ kind: 'money', at: D(2026, 11, 20) })), true);
eq('repeat and snooze are appended', w({ kind: 'money', at: D(2026, 11, 14), repeat: 'Every week', snoozed: true }), 'Tomorrow \u00b7 Snoozed \u00b7 Every week');

// --- painting
const opened = [], menus = [];
const items = C.comingUpItems({ reminders: [rem('r1', { fire_at: D(2026, 11, 14, 9) })], money: [mon('m1', { due: D(2026, 11, 5) })], now: NOW });
C.paintComingUp({ items, symbol: '\u20b9', now: NOW, onOpen: (x) => opened.push(x.id), onMenu: (x) => menus.push(x.id) });
const rows = () => [...$('coming-up-list').querySelectorAll('.cu-row')];
eq('two lines, the count, the card is shown', [rows().length, $('coming-up-count').textContent, $('coming-up').classList.contains('hidden')], [2, '2', false]);
eq('overdue money first, with its amount and the overdue class', [rows()[0].dataset.id, rows()[0].classList.contains('overdue'), rows()[0].querySelector('.cu-amt').textContent], ['m1', true, '\u20b91,200.00']);
eq('a reminder has no amount', rows()[1].querySelector('.cu-amt'), null);
eq('each line has a data-id and a small dot', rows().map((r) => [r.dataset.id, !!r.querySelector('.cu-dot')]), [['m1', true], ['r1', true]]);
click(rows()[1].querySelector('.cu-main')); click(rows()[0].querySelector('.cu-dot'));
eq('the line opens the entry; the dot opens its menu', [opened, menus], [['r1'], ['m1']]);
C.paintComingUp({ items: [], now: NOW });
eq('nothing coming up leaves the card in its place, with a quiet line and no count', [rows().length, $('coming-up').classList.contains('hidden'), $('coming-up-count').classList.contains('hidden'), $('coming-up-empty').classList.contains('hidden')], [0, false, true, false]);
C.paintComingUp({ items, symbol: '\u20b9', now: NOW });
eq('lines bring the count back and drop the quiet line', [$('coming-up-count').classList.contains('hidden'), $('coming-up-empty').classList.contains('hidden')], [false, true]);
eq('the card holds the list and On this day, in that order', [...$('coming-up').querySelector('.cu-body').children].map((x) => x.id), ['coming-up-list', 'coming-up-empty', 'on-this-day']);
eq('the slot holds the chips and the backup reminder, and New follows the header', [[...$('home-slot').children].map((x) => x.id), $('home-slot').parentElement.nextElementSibling.id], [['digest', 'backup-reminder-banner'], 'universal-new-btn']);
C.paintComingUp({ items: [{ kind: 'money', id: 'x"><b>', title: '<img src=x onerror=1>', at: NOW, overdue: false, amount: 100, repeat: '' }], now: NOW });
eq('names are escaped', [$('coming-up-list').innerHTML.includes('<img'), $('coming-up-list').querySelectorAll('b').length], [false, 1]);

// --- the dot's sheet
let p = C.openItemMenu(items[0]); await wait();
eq('the sheet offers Reschedule and Mark as done', [[...sheet().querySelectorAll('.sp-opt')].map((b) => b.textContent), sheet().querySelector('h3').textContent, P.pickerOpen()], [['Reschedule', 'Mark as done'], 'M-m1', true]);
click(sheet().querySelector('.cu-act-done')); eq('Mark as done resolves done', await p, 'done'); await wait();
p = C.openItemMenu(items[0]); await wait(); click(sheet().querySelector('.cu-act-reschedule'));
eq('Reschedule resolves reschedule', await p, 'reschedule'); await wait();
p = C.openItemMenu(items[0]); await wait(); P.closePicker();
eq('the system Back closes it with no choice', [await p, P.pickerOpen()], [null, false]); await wait();

// --- Mark as done on money: amount and account, both changeable
const det = M.normalize({ kind: 'topay', amount: 123456, person: 'Rent', at: 1, due: D(2026, 12 - 1, 20), account: 'SBI' }).value;
p = C.askDone({ details: det, accounts: ['Cash in hand', 'SBI', 'Hdfc'], symbol: '\u20b9' }); await wait();
eq('the sheet shows the amount and the account', [sheet().querySelector('#cu-amount').value, sheet().querySelector('#cu-account').textContent], ['1,234.56', 'SBI']);
sheet().querySelector('#cu-amount').value = 'abc'; click(sheet().querySelector('.cu-confirm'));
eq('a bad amount is refused and the sheet stays', [!!sheet(), !!sheet().querySelector('#cu-amount.invalid + .field-error')], [true, true]);
sheet().querySelector('#cu-amount').value = '1,000.50';
click(sheet().querySelector('#cu-account')); await wait();
const lists = [...document.querySelectorAll('.sheet-overlay:not(.hidden)')];
eq('the account list opens over the sheet, with No account and the names', [lists.length, [...lists[1].querySelectorAll('.sp-opt')].map((b) => b.textContent)], [2, ['No account', 'Cash in hand', 'SBI', 'Hdfc']]);
P.closePicker(); await wait();
eq('Back closes only the top sheet', document.querySelectorAll('.sheet-overlay:not(.hidden)').length, 1);
click(sheet().querySelector('#cu-account')); await wait();
click([...document.querySelectorAll('.sheet-overlay:not(.hidden)')][1].querySelectorAll('.sp-opt')[3]); await wait();
eq('choosing an account shows it', sheet().querySelector('#cu-account').textContent, 'Hdfc');
click(sheet().querySelector('.cu-confirm'));
eq('Mark as done resolves the amount in minor units and the account', await p, { amount: 100050, account: 'Hdfc' }); await wait();
p = C.askDone({ details: det, accounts: ['SBI'] }); await wait();
click(sheet().querySelector('#cu-account')); await wait(); click([...document.querySelectorAll('.sheet-overlay:not(.hidden)')][1].querySelectorAll('.sp-opt')[0]); await wait();
click(sheet().querySelector('.cu-confirm'));
eq('No account gives an empty account', await p, { amount: 123456, account: '' }); await wait();
p = C.askDone({ details: det, accounts: [] }); await wait(); click([...sheet().querySelectorAll('.secondary-btn')].find((b) => b.textContent === 'Cancel'));
eq('Cancel resolves null', await p, null); await wait();

// --- a date or time picked from code
let pv = P.pickValue({ type: 'date', value: '2026-12-20', title: 'Reschedule' }); await wait();
eq('the picker opens on the value with the given title', [sheet().querySelector('h3').textContent, sheet().querySelector('.sp-day.on').textContent], ['Reschedule', '20']);
click([...sheet().querySelectorAll('.sp-day')].find((b) => b.textContent === '24'));
eq('a day resolves its date', await pv, '2026-12-24'); await wait();
pv = P.pickValue({ type: 'datetime-local', value: '2026-12-20T09:00' }); await wait();
click([...sheet().querySelectorAll('.sp-mins .sp-cell')].find((b) => b.textContent === '45')); click(sheet().querySelector('.sp-done'));
eq('date and time resolve on Done', await pv, '2026-12-20T09:45'); await wait();
pv = P.pickValue({ type: 'date', value: '2026-12-20' }); await wait(); P.closePicker();
eq('closing without a choice resolves null', await pv, null);

// The layout rules that keep every place fixed (jsdom has no layout, so the stylesheet is read).
const css = fs.readFileSync(path.join(root, 'src/css/style.css'), 'utf8') + fs.readFileSync(path.join(root, 'src/css/comingup.css'), 'utf8');
const rule = (sel) => (css.match(new RegExp(`(^|\\n)${sel.replace(/[#.]/g, '\\$&')} \\{([^}]*)\\}`)) || [])[2] || '';
eq('the chips stay on one line and scroll sideways', [/flex-wrap: nowrap/.test(rule('#digest')), /overflow-x: auto/.test(rule('#digest'))], [true, true]);
eq('a chip never shrinks or wraps', /flex: none; white-space: nowrap/.test(css), true);
eq('the slot has one fixed height', /height: 52px/.test(rule('#home-slot')), true);
eq('the backup reminder fills the slot on one line', [/height: 100%/.test(rule('#backup-reminder-banner')), /flex-wrap: nowrap/.test(rule('#backup-reminder-banner'))], [true, true]);
eq('the chips leave the slot while the reminder is in it', /#home-slot\.has-banner #digest \{ display: none; \}/.test(css), true);
eq('Home fills the screen and the card takes the rest', [/display: flex; flex-direction: column;/.test(rule('#home-main')) && /min-height: calc\(100dvh - 138px\)/.test(rule('#home-main')), /flex: 1 1 auto/.test(rule('#coming-up'))], [true, true]);
eq('the card scrolls inside itself', /overflow-y: auto/.test(rule('.cu-body')), true);

fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
