// pdfmath.js — the three load-failure messages after they moved to the table (Decision 638): each reads word for word as the previous
// module for the same error, and the helpers that hold no text still give the same numbers. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/pdfmath-check.mjs <previous pdfmath.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/pdfmath-check.mjs <previous pdfmath.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-'));
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prev, 'old'), B = await build('src/js/pdfmath.js', 'new');
const errs = [{ name: 'PasswordException' }, { name: 'InvalidPDFException' }, { name: 'FormatError', message: 'x' }, { name: 'Other', message: 'boom' }, new Error('plain failure'), 'a string', null, undefined, {}];
errs.forEach((e, i) => same(`message ${i}`, A.pdfErrorMessage(e), B.pdfErrorMessage(e)));
console.log('messages:', [...new Set(errs.map((e) => B.pdfErrorMessage(e)))].join(' | '));
const j = (v) => JSON.stringify(v);
same('fitScale', j([A.fitScale(400, 600), A.fitScale(400, 600, 2), A.fitScale(300, 200, 1.5, 8)]), j([B.fitScale(400, 600), B.fitScale(400, 600, 2), B.fitScale(300, 200, 1.5, 8)]));
same('canvasRatio', j([A.canvasRatio(1000, 1400, 3), A.canvasRatio(300, 400, 2)]), j([B.canvasRatio(1000, 1400, 3), B.canvasRatio(300, 400, 2)]));
same('nextZoom', j([A.nextZoom(1, 1), A.nextZoom(3, 1), A.nextZoom(1, -1)]), j([B.nextZoom(1, 1), B.nextZoom(3, 1), B.nextZoom(1, -1)]));
same('constants', j([A.ZOOM_STEPS, A.ZOOM_MAX]), j([B.ZOOM_STEPS, B.ZOOM_MAX]));
same('base64ToBytes', j([...A.base64ToBytes('aGVsbG8=')]), j([...B.base64ToBytes('aGVsbG8=')]));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/pdfmath.js', 'utf8');
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.pdfmath.') && !src.includes(`'${k}'`)).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
