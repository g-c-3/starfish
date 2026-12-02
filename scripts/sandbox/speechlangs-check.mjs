// speechlangs.js — the language names after their fixed words moved to the table (Decision 640): for every tag of the list the name and
// the native name read word for word as the previous module, and so does the default language. The platform's own region and language
// names still come from Intl. Needs esbuild (setup.sh). Usage, from the repo root: node scripts/sandbox/speechlangs-check.mjs <previous speechlangs.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/speechlangs-check.mjs <previous speechlangs.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sl-'));
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prev, 'old'), B = await build('src/js/speechlangs.js', 'new');
same('list', JSON.stringify(A.SPEECH_LANGS), JSON.stringify(B.SPEECH_LANGS));
for (const tag of [...A.SPEECH_LANGS, 'xx-YY', 'fil-PH', 'en']) {
  same(`langName ${tag}`, A.langName(tag), B.langName(tag));
  same(`nativeName ${tag}`, A.nativeName(tag), B.nativeName(tag));
}
for (const [recent, phone] of [[['de-DE'], []], [[], ['ta-IN']], [[], ['xx-YY', 'en-GB']], [[], ['pt-AO']], [['zz'], ['fr-CA']], [null, null]])
  same(`default ${JSON.stringify([recent, phone])}`, A.defaultLanguage(recent, phone), B.defaultLanguage(recent, phone));
const shown = ['yue-Hant-HK', 'zh-CN', 'zh-TW', 'en-US', 'en-GB', 'ar-AE', 'ta-IN', 'es-MX'].map((t) => B.langName(t));
console.log('sample:', shown.join(' | '));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/speechlangs.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.speechlangs\.[a-z_]+)'/g)].map((m) => m[1]));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.speechlangs.') && !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
