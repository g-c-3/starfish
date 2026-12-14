// i18n-check.mjs — checks the string table against index.html and the runtime (Decision 605). Usage: node i18n-check.mjs [src_dir]
// 1 every key in the markup is in the English table and the markup text equals it; 2 English applied changes nothing;
// 3 a pseudo-language reaches every marked element, keeps icons and inputs, leaves text that script changed; 4 t and tn.
// Needs jsdom, esbuild (setup.sh).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { JSDOM } from 'jsdom';
const SRC = process.argv[2] || '/home/claude/repo/src';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-'));
execFileSync('npx', ['esbuild', `${SRC}/js/i18n.js`, '--bundle', '--format=esm', `--outfile=${tmp}/i18n.mjs`, '--log-level=error']);
const html = fs.readFileSync(`${SRC}/index.html`, 'utf8');
let fails = 0;
const check = (ok, what) => { if (!ok) { fails++; console.log('FAIL', what); } };
const norm = (s) => s.replace(/\s+/g, ' ').trim();

const dom = new JSDOM(html, { pretendToBeVisual: true });
for (const k of ['document', 'window', 'HTMLElement', 'Node']) globalThis[k] = dom.window[k];
const doc = dom.window.document;
const firstKey = doc.querySelector('[data-i18n]').getAttribute('data-i18n');
const touched = doc.createElement('p'); touched.setAttribute('data-i18n', firstKey); const englishText = doc.querySelector('[data-i18n]').textContent; touched.textContent = englishText; doc.body.append(touched);
const withInput = new Set([...doc.querySelectorAll('label[data-i18n]')].filter((l) => l.querySelector('input')));
const before = doc.documentElement.outerHTML;
const I = await import(`${tmp}/i18n.mjs`); // applies English at import
const EN = I.LANGS.en.table;

// 1 markup against the table
const used = new Set();
for (const el of doc.querySelectorAll('[data-i18n]')) {
  const k = el.getAttribute('data-i18n'); used.add(k);
  check(k in EN, `key missing: ${k}`);
  const node = el.children.length ? [...el.childNodes].find((n) => n.nodeType === 3 && /\p{L}/u.test(n.data)) : null;
  check(norm(node ? node.data : el.textContent) === EN[k], `markup differs from table: ${k}`);
}
for (const el of doc.querySelectorAll('[data-i18n-attr]')) for (const p of el.getAttribute('data-i18n-attr').split(';')) {
  const [a, k] = p.split(':'); used.add(k);
  check(k in EN, `key missing: ${k}`);
  check(norm(el.getAttribute(a) || '') === EN[k], `attribute ${a} differs from table: ${k}`);
}
const orphans = Object.keys(EN).filter((k) => !used.has(k) && !/\.(one|other|zero|two|few|many)$/.test(k) && !k.startsWith('js.'));
check(orphans.length === 0, `table keys not in markup: ${orphans.slice(0, 5).join(', ')}`);
console.log(`markup: ${used.size} keys used, ${Object.keys(EN).length} in the table`);

// 1b keys written by script (js.*): each is named by a quoted literal in src/js, and each literal names a key in the table
{
  const dir = new URL('../../src/js/', import.meta.url), calls = new Set(), built = new Set(); // built: the start of a key put together from a value
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.js') || f.startsWith('strings-')) continue;
    const text = fs.readFileSync(new URL(f, dir), 'utf8');
    for (const m of text.matchAll(/'(js\.[\w.]+)'/g)) calls.add(m[1]);
    for (const m of text.matchAll(/`(js\.[\w.]+)\$\{/g)) built.add(m[1]);
  }
  const base = (k) => k.replace(/\.(one|other|zero|two|few|many)$/, '');
  const defined = new Set(Object.keys(EN).filter((k) => k.startsWith('js.')).map(base));
  const unknown = [...calls].filter((k) => !defined.has(base(k)));
  const unused = [...defined].filter((k) => !calls.has(k) && ![...built].some((b) => k.startsWith(b)));
  check(unknown.length === 0, `script keys not in the table: ${unknown.slice(0, 5).join(', ')}`);
  check(unused.length === 0, `table keys no script uses: ${unused.slice(0, 5).join(', ')}`);
  console.log(`script: ${calls.size} keys named in src/js, ${defined.size} defined`);
}

// 2 English applied: nothing written
if (doc.documentElement.outerHTML !== before) { const a = before, b = doc.documentElement.outerHTML; let i = 0; while (a[i] === b[i]) i++; console.log('first difference:', JSON.stringify(a.slice(i - 40, i + 60)), '=>', JSON.stringify(b.slice(i - 40, i + 60))); }
check(doc.documentElement.outerHTML === before, 'English changed the page');
console.log('English apply leaves the page as it was:', doc.documentElement.outerHTML === before);

// 3 pseudo-language
const PSEUDO = {}; for (const [k, v] of Object.entries(EN)) PSEUDO[k] = `«${v}»`;
I.LANGS.xx = { name: 'Pseudo', dir: 'rtl', table: PSEUDO };
const probe = doc.querySelector('[data-i18n]'); const probeKey = probe.getAttribute('data-i18n');
touched.textContent = 'set by script'; // after the first apply: script owns it from here
I.setLanguage('xx');
check(doc.documentElement.dir === 'rtl' && doc.documentElement.lang === 'xx', 'lang/dir not set');
let bad = 0, n = 0;
for (const el of doc.querySelectorAll('[data-i18n]')) {
  if (el === touched) continue; n++;
  const node = el.children.length ? [...el.childNodes].find((x) => x.nodeType === 3 && /\p{L}/u.test(x.data)) : null;
  if (!norm(node ? node.data : el.textContent).startsWith('«')) bad++;
}
check(bad === 0, `${bad} of ${n} elements not translated`);
for (const el of doc.querySelectorAll('[data-i18n-attr]')) for (const p of el.getAttribute('data-i18n-attr').split(';')) {
  const [a] = p.split(':'); if (!(el.getAttribute(a) || '').startsWith('«')) { check(false, `attribute ${a} not translated: ${p}`); break; }
}
check(doc.querySelectorAll('label input[type=checkbox]').length > 0, 'no checkbox label to test');
for (const lab of withInput) check(lab.querySelector('input') !== null, `input lost in label ${lab.getAttribute('data-i18n')}`);
console.log(`labels with an input checked: ${withInput.size}`);
check(touched.textContent === 'set by script', 'script text overwritten');
console.log(`pseudo-language: ${n} elements, ${bad} missed, dir=${doc.documentElement.dir}`);
I.setLanguage('en');
check(doc.documentElement.dir === 'ltr', 'dir not back to ltr');
const probeBack = norm(doc.querySelector(`[data-i18n="${probeKey}"]`).textContent);
check(probeBack === EN[probeKey], 'English not restored');
// the page is as before, apart from the text script set
touched.textContent = englishText;
doc.documentElement.removeAttribute('dir'); // the one attribute left behind: dir="ltr", the same as none
const flat = (h) => h.replace(/\s+/g, ' '); // switching writes the table's text, which has its whitespace collapsed
if (flat(doc.documentElement.outerHTML) !== flat(before)) { const a = flat(before), b = flat(doc.documentElement.outerHTML); let i = 0; while (a[i] === b[i]) i++; console.log('first difference:', JSON.stringify(a.slice(i - 40, i + 60)), '=>', JSON.stringify(b.slice(i - 40, i + 60))); }
check(flat(doc.documentElement.outerHTML) === flat(before), 'switching back did not restore the page');

// 4 t and tn
check(I.t('nope.key') === 'nope.key', 't missing key');
EN['js.items.one'] = '{n} item'; EN['js.items.other'] = '{n} items'; EN['js.hello'] = 'Hello {name}';
check(I.t('js.hello', { name: 'Ann' }) === 'Hello Ann', 't params');
check(I.tn('js.items', 1) === '1 item' && I.tn('js.items', 3) === '3 items', 'tn plural');
console.log(fails ? `${fails} FAIL` : 'all checks passed');
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(fails ? 1 : 0);
