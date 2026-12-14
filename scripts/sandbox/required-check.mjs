// Required-box marks in the name prompt, the password form and Compress (Decisions 788, 789): the functions are taken from the source and run on the real page.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
const app = readFileSync('/home/claude/repo/src/js/app.js', 'utf8');
const cut = (name) => app.match(new RegExp(`^function ${name}\\([\\s\\S]*?\\n}\\n`, 'm'))[0];
const dir = mkdtempSync('/tmp/req-');
writeFileSync(`${dir}/in.js`, `import { check, unflag } from '/home/claude/repo/src/js/fieldcheck.js';
let activeText = null; const tap = (k) => k, updateBackButtonState = () => {}, setPasswordField = (i, p) => { i.type = p ? 'password' : 'text'; }, hidePasswords = () => {};
${cut('askText')}\n${cut('openSecretForm')}
export { askText, openSecretForm };`);
execFileSync('npx', ['esbuild', `${dir}/in.js`, '--bundle', '--format=esm', `--outfile=${dir}/out.mjs`, '--log-level=error']);
const dom = new JSDOM(readFileSync('/home/claude/repo/src/index.html', 'utf8'));
Object.assign(globalThis, { window: dom.window, document: dom.window.document });
const { askText, openSecretForm } = await import(`${dir}/out.mjs`);
const $ = (id) => document.getElementById(id), wait = () => new Promise((r) => setTimeout(r, 10));
let bad = 0;
const eq = (what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('FAIL', what, got); } };
const marked = () => document.querySelectorAll('.modal-overlay:not(.hidden) input.invalid').length;
const open = (id) => !$(id).classList.contains('hidden');
const type = (el, v) => { el.value = v; el.dispatchEvent(new window.Event('input')); };

for (const [what, opts] of [['passkey', { password: true }], ['name', { validate: (v) => (v.trim() ? null : 'Enter a name') }]]) {
  const p = askText(opts);
  $('text-ok-btn').onclick();
  eq(`${what}: blank is marked and stays`, [marked(), open('text-dialog')], [1, true]);
  type($('text-input'), 'abc');
  eq(`${what}: typing clears`, marked(), 0);
  $('text-ok-btn').onclick();
  eq(`${what}: accepted`, await p, 'abc');
}
let sent = null;
const done = openSecretForm({ title: 't', fields: [{ key: 'next', label: 'New' }, { key: 'again', label: 'Repeat' }, { key: 'hint', label: 'Hint', optional: true }], onSubmit: (v) => { sent = v; return null; } });
$('secret-ok-btn').onclick(); await wait();
eq('form: both blanks marked, hint not', [marked(), sent], [2, null]);
const boxes = $('secret-fields').querySelectorAll('input');
type(boxes[0], 'a'); type(boxes[1], 'a');
eq('form: typing clears', marked(), 0);
$('secret-ok-btn').onclick(); await wait();
eq('form: submitted', [sent?.next, await done], ['a', true]);
// Compress: the sheet's code from explorer.js, with plain stand-ins for its helpers.
const ex = readFileSync('/home/claude/repo/src/js/explorer.js', 'utf8');
writeFileSync(`${dir}/pack.js`, `import { check } from '/home/claude/repo/src/js/fieldcheck.js';
const tex = (k) => k, plural = (n) => String(n), FORMATS = [], LEVELS = [], radios = () => document.createElement('div');
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; };
const checkRow = () => { const box = el('input'); box.type = 'checkbox'; return { box, row: box }; };
const btn = (x, c, f) => { const b = el('button', c, x); b.onclick = f; return b; };
const askSheet = (title, build) => new Promise((done) => build(document.body.appendChild(el('div', 'pack-host')), done));
${ex.match(/^  const askPack = [\s\S]*?\n  }\);\n/m)[0]}
export { askPack };`);
execFileSync('npx', ['esbuild', `${dir}/pack.js`, '--bundle', '--format=esm', `--outfile=${dir}/pack.mjs`, '--log-level=error']);
const { askPack } = await import(`${dir}/pack.mjs`);
const packed = askPack(2), host = document.querySelector('.pack-host'), [pw, pw2] = host.querySelectorAll('input[type=password]');
const go = () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'js.explorer.compress').onclick();
pw.value = 'a'; pw2.value = 'b'; go();
eq('compress: the repeat is marked', [pw2.classList.contains('invalid'), pw.classList.contains('invalid')], [true, false]);
type(pw2, 'a'); eq('compress: typing clears', pw2.classList.contains('invalid'), false);
go(); eq('compress: accepted', (await packed).password, 'a');
if (bad) process.exit(1);
console.log('required-check passed');
