// fieldcheck-check.mjs — marking required boxes (Decision 719): fieldcheck.js on a small page: flag, unflag, check, the count line, accessibility
// attributes, clearing on input and on a chip click, the first box brought into view and focused. Needs jsdom. Run: node scripts/sandbox/fieldcheck-check.mjs
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { JSDOM } from 'jsdom';
const root = process.cwd();
let fails = 0;
const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
const dom = new JSDOM('<div class="modal-box"><input id="a"/><div id="g" class="tag-chips" role="group"><button type="button">x</button><button type="button">y</button></div><textarea id="n"></textarea><p id="s" class="status-line"></p></div>', { url: 'http://localhost/', pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document });
let scrolled = [];
dom.window.HTMLElement.prototype.scrollIntoView = function (o) { scrolled.push([this.id, o && o.behavior]); };
const F = await import(pathToFileURL(path.join(root, 'src/js/fieldcheck.js')));
const $ = (id) => document.getElementById(id);
const notes = () => [...document.querySelectorAll('.field-error')].map((e) => [e.id, e.textContent]);

eq('all ok: nothing marked, true', [F.check([{ el: $('a'), ok: true }, { el: $('n'), ok: true }], { summary: $('s') }), document.querySelectorAll('.invalid').length, $('s').textContent], [true, 0, '']);
let r = F.check([{ el: $('a'), ok: false, msg: 'Enter it.' }, { el: $('g'), ok: false, msg: 'Choose one.' }, { el: $('n'), ok: false, msg: 'Say it.' }], { summary: $('s') });
eq('three missing: false, each marked in screen order with its message after it', [r, [...document.querySelectorAll('.invalid')].map((e) => e.id), notes()], [false, ['a', 'g', 'n'], [['a-err', 'Enter it.'], ['g-err', 'Choose one.'], ['n-err', 'Say it.']]]);
eq('the line counts them', $('s').textContent, 'Fill the 3 highlighted boxes to continue.');
eq('a message sits right after its box', [$('a').nextElementSibling.id, $('g').nextElementSibling.id, $('n').nextElementSibling.id], ['a-err', 'g-err', 'n-err']);
eq('inputs are aria-invalid and described; a group is described but not aria-invalid', [$('a').getAttribute('aria-invalid'), $('a').getAttribute('aria-describedby'), $('g').getAttribute('aria-invalid'), $('g').getAttribute('aria-describedby')], ['true', 'a-err', null, 'g-err']);
eq('the first box is focused and brought into view, smoothly', [document.activeElement.id, scrolled.at(-1)], ['a', ['a', 'smooth']]);
$('a').value = '1'; $('a').dispatchEvent(new dom.window.Event('input', { bubbles: true }));
eq('typing clears that box only; the count line stays while others are left', [[...document.querySelectorAll('.invalid')].map((e) => e.id), $('a').getAttribute('aria-invalid'), $('s').textContent], [['g', 'n'], null, 'Fill the 3 highlighted boxes to continue.']);
$('g').querySelector('button').click();
eq('a click on a chip clears the group', [[...document.querySelectorAll('.invalid')].map((e) => e.id), notes().length], [['n'], 1]);
$('n').value = 'z'; $('n').dispatchEvent(new dom.window.Event('input', { bubbles: true }));
eq('the last one cleared also clears the count line', [document.querySelectorAll('.invalid').length, document.querySelectorAll('.field-error').length, $('s').textContent], [0, 0, '']);
r = F.check([{ el: $('n'), ok: false, msg: 'Say it.' }], { summary: $('s') });
eq('one left is said in the singular', $('s').textContent, 'Fill the highlighted box to continue.');
F.check([{ el: $('n'), ok: false, msg: 'Say it differently.' }]);
eq('marking again changes the message, never adds a second', notes(), [['n-err', 'Say it differently.']]);
F.check([{ el: $('n'), ok: true }], { summary: $('s') });
eq('check clears a box that is fine now', [document.querySelectorAll('.invalid').length, $('s').textContent], [0, '']);
Object.defineProperty(dom.window, 'matchMedia', { value: () => ({ matches: true }) });
F.check([{ el: $('a'), ok: false, msg: 'x' }]);
eq('reduced motion: no smooth scroll', scrolled.at(-1), ['a', 'auto']);
F.check([{ el: $('g'), ok: false, msg: 'Choose.' }]);
eq('a group takes the focus on its first button', document.activeElement.textContent, 'x');
const bare = dom.window.document.createElement('input'); document.body.append(bare);
F.flag(bare, 'm');
eq('a box with no id gets one', [!!bare.id, bare.getAttribute('aria-describedby') === `${bare.id}-err`], [true, true]);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
