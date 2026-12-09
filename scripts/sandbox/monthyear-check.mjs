// monthyear-check.mjs — the month grid and the endless year list of the Money summary (Decision 716): monthyear.js on the real index.html.
// Needs jsdom. Run from the repo root: node scripts/sandbox/monthyear-check.mjs
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
const root = process.cwd();
let fails = 0;
const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const dom = new JSDOM(fs.readFileSync(path.join(root, 'src/index.html'), 'utf8'), { url: 'http://localhost/', pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, requestAnimationFrame: (f) => setTimeout(f, 0) });
const UI = await import(pathToFileURL(path.join(root, 'src/js/monthyear.js')));
const $ = (id) => document.getElementById(id);
const hid = () => $('mp-dialog').classList.contains('hidden');
const wait = () => new Promise((r) => setTimeout(r, 5));
const ys = () => [...document.querySelectorAll('#mp-body .mp-year')].map((b) => Number(b.dataset.y));

let p = UI.pickMonth({ month: 3, current: 11 });
eq('month grid: 12 chips, April selected, December ringed', [hid(), document.querySelectorAll('.mp-chip').length, document.querySelector('.mp-chip.selected').textContent, document.querySelector('.mp-chip.now').textContent, $('mp-title').textContent], [false, 12, 'April', 'December', 'Choose a month']);
document.querySelector('.mp-chip[data-m="8"]').click();
eq('a month resolves its number and closes', [await p, hid()], [8, true]);
p = UI.pickMonth({ month: 3 }); $('mp-close-btn').click();
eq('Close resolves null', await p, null);

p = UI.pickYear({ year: 2027, current: 2026 });
await wait();
eq('year list: 81 years around the shown one, 2027 selected, 2026 marked', [ys().length, ys()[0], ys().at(-1), document.querySelector('.mp-year.selected').dataset.y, document.querySelector('.mp-year.now').dataset.y, $('mp-title').textContent], [81, 1987, 2067, '2027', '2026', 'Choose a year']);
const list = document.querySelector('.mp-years');
let h = 81 * 50;
Object.defineProperty(list, 'scrollHeight', { get: () => document.querySelectorAll('.mp-year').length * 50, configurable: true });
Object.defineProperty(list, 'clientHeight', { value: 400, configurable: true });
list.scrollTop = 50; list.dispatchEvent(new dom.window.Event('scroll'));
eq('scrolling to the top adds years before', [ys()[0], ys().length], [1947, 121]);
list.scrollTop = 121 * 50 - 400 - 20; list.dispatchEvent(new dom.window.Event('scroll'));
eq('scrolling to the bottom adds years after', [ys().at(-1), ys().length], [2107, 161]);
for (let i = 0; i < 10; i++) { list.scrollTop = 0; list.dispatchEvent(new dom.window.Event('scroll')); }
eq('the list stops at 1900', ys()[0], 1900);
list.scrollTop = 99999; for (let i = 0; i < 400; i++) { list.scrollTop = document.querySelectorAll('.mp-year').length * 50; list.dispatchEvent(new dom.window.Event('scroll')); }
eq('and at 9999', ys().at(-1), 9999);
document.querySelector('.mp-year[data-y="2150"]').click();
eq('a year resolves its number and closes', [await p, hid()], [2150, true]);

let fin = null, closed = 0, left = 0;
p = UI.pickYear({ year: 2026, hooks: { open: (f) => { fin = f; }, close: () => { closed++; }, leave: () => { left++; fin(); } } });
$('mp-close-btn').click();
eq('hooks: Close goes through leave, then close', [await p, typeof fin, left, closed], [null, 'function', 1, 1]);
p = UI.pickYear({ year: 1900 }); await wait();
eq('near the lower bound the window starts at 1900', ys()[0], 1900); $('mp-close-btn').click(); await p;

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
