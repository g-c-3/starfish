// help-check.mjs — Help as cards (Decision 612) with the real index.html, help.js, help-content.js and motion.js in a simulated page.
// Section cards on the home view, a section as a second view with its topics as cards, Back order (search, section, page), search results as
// cards, a section closed when the page is, and the motion classes of the pair hp-body / hp-sec. Usage: node help-check.mjs [src_dir]
import fs from 'fs'; import os from 'os'; import path from 'path'; import { execFileSync } from 'child_process'; import { JSDOM } from 'jsdom';
const SRC = process.argv[2] || '/home/claude/repo/src';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-'));
for (const m of ['help', 'motion', 'help-content']) execFileSync('npx', ['esbuild', `${SRC}/js/${m}.js`, '--bundle', '--format=esm', '--loader:.css=empty', `--outfile=${tmp}/${m}.mjs`, '--log-level=error']);
const dom = new JSDOM(fs.readFileSync(`${SRC}/index.html`, 'utf8'), { pretendToBeVisual: true });
for (const k of ['document', 'window', 'HTMLElement', 'Node', 'MutationObserver', 'Event']) globalThis[k] = dom.window[k];
dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
Object.defineProperty(dom.window.HTMLElement.prototype, 'offsetParent', { get() { return this.parentNode; } }); // a shown element has one; jsdom has none
dom.window.HTMLElement.prototype.scrollIntoView = () => {};
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window); globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
const doc = dom.window.document, $ = (id) => doc.getElementById(id);
let fails = 0; const check = (ok, what) => { if (!ok) { fails++; console.log('FAIL', what); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
$('lock-screen').classList.add('hidden'); $('main-screen').classList.remove('hidden');
await import(`${tmp}/motion.mjs`); await sleep(20);
const { helpData } = await import(`${tmp}/help-content.mjs`); const HELP = helpData();
const H = await import(`${tmp}/help.mjs`);
const vis = (id) => !$(id).classList.contains('hidden'), cls = (id, c) => $(id).classList.contains(c);
const title = () => $('help-screen').querySelector('.hp-title').textContent;
const homeTitle = title();
const sub = () => $('help-screen').querySelector('.hp-sub').textContent;
const homeSub = sub();
check(homeSub.startsWith('Everything Arkly does') && $('help-screen').querySelector('header.sp-head .sp-back#hp-back-btn') && $('help-screen').querySelector('header.sp-head h2.sp-title') && $('help-screen').querySelector('header.sp-head .sp-back#hp-search-btn'), 'Help header is the Settings page header');

H.openHelpPage({}); await sleep(30);
check(H.helpPageOpen() && vis('help-screen'), 'page not open');
check($('hp-body').querySelectorAll('.hp-sec-card').length === HELP.length, 'section cards: ' + $('hp-body').querySelectorAll('.hp-sec-card').length);
check(!$('hp-body').querySelector('details') && !$('hp-body').querySelector('.hp-chev') && !$('hp-body').querySelector('.hp-chips'), 'a drop-down, chevron or chip is left');
check([...$('hp-body').querySelectorAll('.hp-sec-card')].every((c) => c.querySelector('.hp-ico') && c.querySelector('.hp-sec-t b') && c.querySelector('.hp-sec-t small') && c.querySelector('.hp-count')), 'card parts');
check(vis('hp-body') && !vis('hp-sec'), 'home view not alone');

// a section
const first = HELP[0]; $('hp-body').querySelector(`[data-sec="${first.id}"]`).click(); await sleep(30);
check(vis('hp-sec') && !vis('hp-body') && title() === first.title, 'section view: ' + title());
check(sub() === first.blurb && !$('hp-sec').querySelector('.hp-intro') && !$('hp-body').querySelector('.hp-intro'), 'section line is in the header');
check($('hp-sec').querySelectorAll('.hp-topic').length === first.topics.length && !$('hp-sec').querySelector('details'), 'topic cards');
check(cls('hp-sec', 'mx-in') && cls('hp-body', 'mx-out'), `section motion: sec ${[...$('hp-sec').classList]} body ${[...$('hp-body').classList]}`);
await sleep(800);
H.backFromHelp(); await sleep(30);
check(vis('hp-body') && !vis('hp-sec') && title() === homeTitle && H.helpPageOpen(), 'Back from a section');
check(sub() === homeSub, 'home line restored after Back');
check(cls('hp-body', 'mx-in') && cls('hp-sec', 'mx-out'), `section back motion: body ${[...$('hp-body').classList]} sec ${[...$('hp-sec').classList]}`);
await sleep(800);

// the arrow does the same one level
$('hp-body').querySelector(`[data-sec="${HELP[1].id}"]`).click(); await sleep(30);
$('hp-back-btn').click(); await sleep(30);
check(vis('hp-body') && !vis('hp-sec') && H.helpPageOpen(), 'arrow from a section');
await sleep(800);

// search: results are cards, grouped under the section name; typing in a section returns to the home view
const input = $('hp-input');
$('hp-body').querySelector(`[data-sec="${HELP[0].id}"]`).click(); await sleep(30);
input.value = 'vault'; input.dispatchEvent(new dom.window.Event('input')); await sleep(250);
check(vis('hp-body') && !vis('hp-sec'), 'typing in a section did not return to home');
check($('hp-body').querySelectorAll('.hp-topic').length > 0 && $('hp-body').querySelectorAll('.hp-sec-label').length > 0 && !$('hp-body').querySelector('.hp-sec-card') && $('hp-body').querySelector('mark'), 'search results as cards');
$('hp-body').querySelector('[data-clear]').click();
check($('hp-body').querySelectorAll('.hp-sec-card').length === HELP.length, 'clear shows the cards again');
await sleep(800);

// the page closed from a section resets
$('hp-body').querySelector(`[data-sec="${HELP[0].id}"]`).click(); await sleep(30);
H.closeHelpPage(); await sleep(30);
check(!H.helpPageOpen() && !vis('help-screen') && vis('hp-body') && !vis('hp-sec') && title() === homeTitle, 'close from a section did not reset');
H.openHelpPage({}); await sleep(30);
check(vis('hp-body') && !vis('hp-sec') && $('hp-body').querySelectorAll('.hp-sec-card').length === HELP.length, 'reopened page not on home');
H.backFromHelp(); await sleep(30);
check(!H.helpPageOpen(), 'Back from home did not close the page');
console.log(fails ? `${fails} FAIL` : 'all checks passed');
fs.rmSync(tmp, { recursive: true, force: true }); process.exit(fails ? 1 : 0);
