// speech.js — the dictation messages after they moved to the table (Decision 646): the message for every reason (and an unknown or empty
// one) and the label of a language tag (with the phone's language, without a name, and with a failing name lookup) read word for word as
// the previous module. The rest of the module (the bridge calls) holds no text and is not run here. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/speech-check.mjs <previous speech.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/speech-check.mjs <previous speech.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-'));
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prev, 'old'), B = await build('src/js/speech.js', 'new');
const reasons = ['native', 'device', 'network', 'permission', 'check', 'language', 'busy', 'start', 'other', 'nonsense', '', undefined, null, 'constructor', 'toString'];
for (const r of reasons) same(`message ${r}`, A.speechMessage(r), B.speechMessage(r));
const tags = ['en-US', 'hi-IN', 'ta-IN', 'zh-CN', 'yue-Hant-HK', 'fr', 'xx-YY', 'en', 'not a tag', '', 'pt-BR', 'ar-AE'];
for (const lang of ['en-US', 'de-DE', undefined]) {
  Object.defineProperty(globalThis, 'navigator', { value: { language: lang }, configurable: true });
  for (const t of tags) same(`label ${t} @${lang}`, A.languageLabel(t), B.languageLabel(t));
}
console.log('sample:', ['en-US', 'ta-IN', 'xx-YY'].map((t) => B.languageLabel(t)).join(' | '), '|', B.speechMessage('network'));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/speech.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.speech\.[a-z_]+)'/g)].map((m) => m[1]));
same('every table key used', '', Object.keys(EN).filter((k) => /^js\.speech\.[a-z_]+$/.test(k) && !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
