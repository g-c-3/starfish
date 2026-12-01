// passcheck-check.mjs — passcheck.js and pdfopen.js after their strings moved to the table (Decision 628): English output must equal
// the previous hard-coded text for every credential and length, and every key they name must be in the table.
// Needs esbuild (setup.sh). Run from the repo root: node scripts/sandbox/passcheck-check.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-'));
const bundle = (name) => { const out = path.join(tmp, name + '.mjs'); execFileSync('npx', ['esbuild', `src/js/${name}.js`, '--bundle', '--format=esm', `--outfile=${out}`, '--log-level=error']); return import(pathToFileURL(out)); };
const { weakness, MIN } = await bundle('passcheck');
const { openPdfDocument } = await bundle('pdfopen');
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));

// the previous implementation, kept here as the reference
const NAME = { password: 'password', pin: 'Vault PIN', passkey: 'backup passkey' };
function before(kind, secret) {
  if (!MIN[kind]) return null;
  const chars = Array.from(String(secret || ''));
  if (!chars.length) return null;
  const title = `Weak ${NAME[kind]}`;
  if (chars.length < MIN[kind]) return { title, text: `${chars.length} character${chars.length === 1 ? '' : 's'}. A ${NAME[kind]} of ${MIN[kind]} or more is harder to guess.` };
  if (new Set(chars).size === 1) return { title, text: 'One character repeated is easy to guess.' };
  return null;
}

let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.log(`FAIL ${label}\n  got  ${JSON.stringify(a)}\n  want ${JSON.stringify(b)}`); } };
for (const kind of [...Object.keys(MIN), 'other']) {
  const secrets = ['', undefined, null, 'a', 'ab', 'abcde', 'abcdefg', 'abcdefgh', 'abcdefghi', 'abcdefghij', 'abcdefghijk', 'aaaaaaaaaaaa', 'aaaaaa', '😀😀😀😀😀😀😀😀😀😀', '😀a😀a😀a', '111111', '123456', 'correct horse battery'];
  for (const s of secrets) same(`${kind} ${JSON.stringify(s)}`, weakness(kind, s), before(kind, s));
}
// every key named exists
for (const kind of Object.keys(MIN)) for (const k of [`js.passcheck.title.${kind}`, `js.passcheck.short.${kind}.one`, `js.passcheck.short.${kind}.other`]) { n++; if (!EN[k]) { fails++; console.log('FAIL missing key', k); } }
for (const k of ['js.passcheck.repeat', 'js.pdfopen.password_needed']) { n++; if (!EN[k]) { fails++; console.log('FAIL missing key', k); } }
// pdfopen: a person who gives up gets the same error
const fakePdfjs = { PasswordResponses: { INCORRECT_PASSWORD: 2 }, getDocument() { const task = { destroy: async () => {}, promise: null }; task.promise = new Promise((_, rej) => setTimeout(async () => { await task.onPassword(() => {}, 1); rej(new Error('x')); }, 0)); return task; } };
try { await openPdfDocument(fakePdfjs, new Uint8Array(1), async () => null); same('pdfopen gives up', 'no error', 'error'); } catch (e) { same('pdfopen gives up', [e.name, e.message], ['PasswordException', 'A password is needed to open this PDF.']); }
console.log(fails ? `FAILED (${fails} of ${n})` : `ALL PASSED (${n} checks)`);
process.exit(fails ? 1 : 0);
