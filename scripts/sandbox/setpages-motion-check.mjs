// setpages-motion-check.mjs — which page leaves and which arrives when a Settings page opens and closes (Decision 607). Real index.html
// and motion.js in a simulated page; the animations themselves do not run here (a device does that). Usage: node setpages-motion-check.mjs [src_dir]
import fs from 'fs'; import os from 'os'; import path from 'path'; import { execFileSync } from 'child_process'; import { JSDOM } from 'jsdom';
const SRC = process.argv[2] || '/home/claude/repo/src';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spm-'));
execFileSync('npx', ['esbuild', `${SRC}/js/motion.js`, '--bundle', '--format=esm', '--loader:.css=empty', `--outfile=${tmp}/m.mjs`, '--log-level=error']);
const dom = new JSDOM(fs.readFileSync(`${SRC}/index.html`, 'utf8'), { pretendToBeVisual: true });
for (const k of ['document', 'window', 'HTMLElement', 'Node', 'MutationObserver']) globalThis[k] = dom.window[k];
dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const doc = dom.window.document, $ = (id) => doc.getElementById(id);
let fails = 0; const check = (ok, what) => { if (!ok) { fails++; console.log('FAIL', what); } };
const tick = () => new Promise((r) => setTimeout(r, 20));
$('lock-screen').classList.add('hidden'); $('main-screen').classList.remove('hidden');
await import(`${tmp}/m.mjs`); await tick();
const has = (id, c) => $(id).classList.contains(c);
// L1 opens over the screen on view
$('sp-l1').classList.remove('hidden'); await tick();
check(has('sp-l1', 'mx-in') && has('sp-l1', 'mx-from-r'), 'L1 does not arrive from the right');
check(has('main-screen', 'mx-u-out'), 'the screen under does not leave');
await new Promise((r) => setTimeout(r, 800)); // arrival done (failsafe)
// L2 opens over L1: L1 leaves, not the screen
$('sp-l2').classList.remove('hidden'); await tick();
check(has('sp-l2', 'mx-in') && has('sp-l1', 'mx-u-out') && !has('main-screen', 'mx-u-out'), 'L2 over L1: ' + [...$('sp-l1').classList].join(' '));
await new Promise((r) => setTimeout(r, 800));
// L2 closes: it leaves to the right, L1 returns
$('sp-l2').classList.add('hidden'); await tick();
check(has('sp-l2', 'mx-out') && has('sp-l2', 'mx-to-r') && has('sp-l1', 'mx-u-in'), 'L2 close: ' + [...$('sp-l2').classList].join(' '));
await new Promise((r) => setTimeout(r, 800));
// Help opens over L1: L1 leaves with it
$('help-screen').classList.remove('hidden'); await tick();
check(has('help-screen', 'mx-in') && has('sp-l1', 'mx-u-out'), 'Help over a Settings page does not move the page: ' + [...$('sp-l1').classList].join(' '));
await new Promise((r) => setTimeout(r, 800));
$('help-screen').classList.add('hidden'); await tick();
check(has('sp-l1', 'mx-u-in'), 'the page does not return after Help');
console.log(fails ? `${fails} FAIL` : 'all checks passed');
fs.rmSync(tmp, { recursive: true, force: true }); process.exit(fails ? 1 : 0);
