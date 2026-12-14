// Required-box marks in the name prompt and the password form (Decisions 788, 789): the two functions are taken from app.js and run on the real page.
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
if (bad) process.exit(1);
console.log('required-check passed');
