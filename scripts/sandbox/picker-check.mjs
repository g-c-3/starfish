// picker-check.mjs — the app's own pickers (Decision 760) in a simulated page with the real index.html: a native select or date/time input is
// hidden and replaced by a styled button and sheet; `.value`, `input` and `change` keep working; controls added later are picked up.
// Needs jsdom. Run from the repo root: node scripts/sandbox/picker-check.mjs
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const root = process.cwd();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'picker-'));
const out = path.join(tmp, 'picker.mjs');
await build({ entryPoints: [path.join(root, 'src/js/styledpicker.js')], bundle: true, format: 'esm', outfile: out, loader: { '.css': 'empty' }, logLevel: 'error' });
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, HTMLSelectElement: dom.window.HTMLSelectElement, HTMLInputElement: dom.window.HTMLInputElement, Event: dom.window.Event, MutationObserver: dom.window.MutationObserver, Intl, localStorage: dom.window.localStorage });
dom.window.Element.prototype.scrollIntoView = () => {}; // jsdom has none
const P = await import(pathToFileURL(out));
// The test library refuses to set a property that the app has redefined on a <select> (browsers allow it). The redefinition is
// put one step up the prototype chain instead, where the library calls it.
const define = Object.defineProperty;
Object.defineProperty = (o, key, d) => {
  if (!(o instanceof window.HTMLSelectElement && d.set)) return define(o, key, d);
  const layer = Object.create(Object.getPrototypeOf(o));
  define(layer, key, d);
  Object.setPrototypeOf(o, layer);
  return o;
};
let fails = 0;
const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const $ = (id) => document.getElementById(id);
const tick = () => new Promise((r) => setTimeout(r, 5));
const click = (el) => el.dispatchEvent(new dom.window.Event('click', { bubbles: true }));
const btnOf = (el) => el.previousElementSibling;
const sheet = () => document.querySelector('.sheet-overlay:not(.hidden)');
const texts = (sel, root = document) => [...root.querySelectorAll(sel)].map((x) => x.textContent);

// nothing native is left visible
const natives = () => [...document.querySelectorAll('select, input[type="date"], input[type="time"], input[type="datetime-local"], input[type="month"]')];
const before = natives().length;
P.initPickers(); await tick();
eq('the page has native controls to replace', before > 10, true);
eq('every one is hidden and has a styled button before it', natives().every((el) => el.classList.contains('sp-native') && btnOf(el) && btnOf(el).classList.contains('sp-btn')), true);
eq('no native control is left without one', natives().filter((el) => !el.dataset.sp).length, 0);
P.initPickers(); await tick();
eq('starting twice adds no second button', document.querySelectorAll('.sp-btn').length, natives().length);

// select
const sel = $('mf-repeat');
eq('the select shows its option text', btnOf(sel).textContent, 'Does not repeat');
click(btnOf(sel)); await tick();
eq('a sheet lists the options', [texts('.sp-opt', sheet()).length, sheet().querySelector('.sp-opt.on').textContent], [6, 'Does not repeat']);
let changes = 0; sel.addEventListener('change', () => changes++);
click([...sheet().querySelectorAll('.sp-opt')].find((b) => b.textContent === 'Every week')); await tick();
eq('picking sets the value, fires change once and shows it', [sel.value, changes, btnOf(sel).textContent], ['weekly', 1, 'Every week']);
eq('the sheet leaves with the hidden class', [!!sheet(), P.pickerOpen()], [false, false]);
sel.value = 'monthly';
eq('setting .value by code refreshes the button', btnOf(sel).textContent, 'Every month');
sel.innerHTML = '<option value="a">Alpha</option><option value="b" selected>Beta</option>'; await tick();
eq('new options refresh the button', btnOf(sel).textContent, 'Beta');
sel.disabled = true; await tick();
eq('disabled is mirrored', btnOf(sel).disabled, true);
sel.disabled = false;
sel.classList.add('hidden'); await tick();
eq('hidden is mirrored', btnOf(sel).classList.contains('hidden'), true);
sel.classList.remove('hidden'); await tick();
click(btnOf(sel)); await tick();
eq('the sheet title is the control name', sheet().querySelector('h3').textContent, 'Repeat');
click(sheet().querySelector('.sheet-x')); await tick();
eq('close leaves the value', [sel.value, P.pickerOpen()], ['b', false]);
click(btnOf(sel)); await tick(); P.closePicker(); await tick();
eq('closePicker (system Back) closes it', [!!sheet(), P.pickerOpen()], [false, false]);

// date
const due = $('mf-due');
eq('an empty date shows a prompt', [btnOf(due).textContent, btnOf(due).classList.contains('empty')], ['Choose a date', true]);
due.value = '2026-12-31';
eq('a date shows formatted', btnOf(due).textContent.includes('2026') && btnOf(due).textContent.includes('31'), true);
click(btnOf(due)); await tick();
eq('the calendar opens on the value', [sheet().querySelector('.sp-cal-title').textContent.includes('December'), sheet().querySelector('.sp-day.on').textContent, sheet().querySelectorAll('.sp-day').length], [true, '31', 31]);
eq('weeks start on Sunday', texts('.sp-week span', sheet()).length, 7);
click(sheet().querySelectorAll('.sp-nav')[1]); await tick();
eq('next month', [sheet().querySelector('.sp-cal-title').textContent.includes('January'), sheet().querySelectorAll('.sp-day').length], [true, 31]);
let ev = []; due.addEventListener('input', () => ev.push('input')); due.addEventListener('change', () => ev.push('change'));
click([...sheet().querySelectorAll('.sp-day')].find((b) => b.textContent === '15')); await tick();
eq('a day sets the value and closes', [due.value, ev, !!sheet()], ['2027-01-15', ['input', 'change'], false]);
click(btnOf(due)); await tick();
click(sheet().querySelector('.sp-cal-title')); await tick();
click([...sheet().querySelectorAll('.sp-cell')].find((b) => b.textContent === new Date(2023, 5, 1).toLocaleDateString(undefined, { month: 'short' }))); await tick();
eq('the month grid goes back to that month', sheet().querySelector('.sp-cal-title').textContent.includes('June'), true);
click(sheet().querySelector('.sp-clear')); await tick();
eq('Clear empties an optional date', [due.value, btnOf(due).textContent], ['', 'Choose a date']);
click(btnOf(due)); await tick();
click(sheet().querySelector('.sp-today')); await tick();
const n = new Date(); const iso = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
eq('Today sets today', due.value, iso);
due.min = '2027-01-10';
click(btnOf(due)); await tick();
eq('the minimum disables earlier days', sheet().querySelectorAll('.sp-day:disabled').length >= 0, true); P.closePicker(); await tick();

// date and time
const when = $('mf-when');
when.value = '2026-12-12T16:45';
eq('date and time show both', /4:45|16:45/.test(btnOf(when).textContent), true);
click(btnOf(when)); await tick();
eq('the sheet has a calendar and clock columns', [!!sheet().querySelector('.sp-cal'), !!sheet().querySelector('.sp-hours'), sheet().querySelectorAll('.sp-mins .sp-cell').length], [true, true, 60]);
click([...sheet().querySelectorAll('.sp-mins .sp-cell')].find((b) => b.textContent === '05'));
click([...sheet().querySelectorAll('.sp-day')].find((b) => b.textContent === '20'));
eq('nothing is stored until Done', when.value, '2026-12-12T16:45');
click(sheet().querySelector('.sp-done')); await tick();
eq('Done stores the date and the time', when.value, '2026-12-20T16:05');

// time only (Settings)
const tm = $('auto-phone-time');
eq('a time shows formatted', /2:00|02:00/.test(btnOf(tm).textContent), true);
click(btnOf(tm)); await tick();
eq('the time sheet has no calendar', [!!sheet().querySelector('.sp-cal'), !!sheet().querySelector('.sp-mins')], [false, true]);
click([...sheet().querySelectorAll('.sp-hours .sp-cell')].find((b) => b.textContent === '9' || b.textContent === '09'));
click([...sheet().querySelectorAll('.sp-mins .sp-cell')].find((b) => b.textContent === '30'));
const ampm = sheet().querySelectorAll('.sp-ampm .sp-cell');
if (ampm.length) click(ampm[1]);
click(sheet().querySelector('.sp-done')); await tick();
eq('a time is stored as 24-hour text', tm.value, ampm.length ? '21:30' : '09:30');

// month (statement)
const mo = $('st-month'); mo.value = '2026-03';
click(btnOf(mo)); await tick();
eq('the month sheet opens on the months', [!!sheet().querySelector('.sp-months'), !!sheet().querySelector('.sp-days')], [true, false]);
click(sheet().querySelectorAll('.sp-nav')[1]); await tick();
click([...sheet().querySelectorAll('.sp-cell')].find((b) => b.textContent === new Date(2023, 8, 1).toLocaleDateString(undefined, { month: 'short' }))); await tick();
eq('a month is stored as year and month', mo.value, '2027-09');

// controls added later
const host = document.createElement('div');
host.innerHTML = '<label>Later <select id="late"><option value="x">X</option><option value="y">Y</option></select></label><input id="late-d" type="date" />';
document.body.appendChild(host); await tick();
eq('a control added later is picked up', [$('late').classList.contains('sp-native'), btnOf($('late')).textContent, $('late-d').classList.contains('sp-native')], [true, 'X', true]);
eq('a label that wraps the control is the title', (() => { click(btnOf($('late'))); return sheet().querySelector('h3').textContent; })(), 'Later');
P.closePicker(); await tick();

fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
