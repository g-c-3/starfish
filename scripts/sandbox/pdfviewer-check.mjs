// pdfviewer.js — the one screen text of the viewer (the page button label) after it moved to the table (Decision 637): it reads
// "Page <n>" as the previous module did. The viewer needs the PDF engine and a worker, which esbuild cannot bundle here, so the
// check is static: both modules parse, the previous text sits in the previous source, the new call names a key that exists and is
// used, the table text with the number slotted in equals the previous text, and no other label text is written in the module.
// Needs esbuild (setup.sh). Usage, from the repo root: node scripts/sandbox/pdfviewer-check.mjs <previous pdfviewer.js>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/pdfviewer-check.mjs <previous pdfviewer.js>'); process.exit(2); }
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const parses = (f) => { try { execFileSync('npx', ['esbuild', f, '--log-level=error', '--outfile=/dev/null']); return 'parses'; } catch { return 'fails'; } };
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const oldSrc = fs.readFileSync(prev, 'utf8'), newSrc = fs.readFileSync('src/js/pdfviewer.js', 'utf8');
same('previous module parses', 'parses', parses(prev));
same('new module parses', 'parses', parses('src/js/pdfviewer.js'));
const old = [...oldSrc.matchAll(/'aria-label', `([^`]*)`/g)].map((m) => m[1]);
const keys = [...newSrc.matchAll(/'aria-label', tp\('(js\.pdfviewer\.[a-z_]+)', \{ n \}\)/g)].map((m) => m[1]);
same('one label before and after', String(old.length), String(keys.length));
same('label text', old[0].replace('${n}', '7'), EN[keys[0]].replace('{n}', '7'));
same('no other aria-label text', '', (newSrc.match(/'aria-label', [`'"]/g) || []).join(','));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.pdfviewer.') && !newSrc.includes(`'${k}'`)).join(','));
same('import present once', '1', String((newSrc.match(/import \{ t as tp \} from '\.\/i18n\.js'/g) || []).length));
same('alias not declared locally', '0', String((newSrc.match(/\b(const|let|var)\s+tp\b/g) || []).length));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
