// office-convert.js after its warnings moved to the table (Decision 666). Round trip: the previous source with every moved literal replaced by its
// table call (the two sheet warnings with the name slotted) and the import added equals the new source byte for byte. Behaviour: the warnings of
// docToDocx, xlsToXlsx and pptToPptx on small models, and the refusal of a presentation without slides, equal the previous module's.
// Needs esbuild and fflate (setup.sh). Usage, from the repo root: node scripts/sandbox/officeconvert-check.mjs <previous office-convert.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/officeconvert-check.mjs <previous office-convert.js>'); process.exit(2); }
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${String(b).slice(0, 300)}\n  want ${String(a).slice(0, 300)}`); } };
const keys = Object.keys(EN).filter((k) => k.startsWith('js.officeconvert.'));
let s = fs.readFileSync(prev, 'utf8'); const used = new Set();
for (const k of keys) {
  const slot = /\{name\}/.test(EN[k]);
  const lit = slot ? '`' + EN[k].replace('{name}', '${name}') + '`' : `'${EN[k]}'`;
  if (s.includes(lit)) { s = s.split(lit).join(slot ? `tcv('${k}', { name })` : `tcv('${k}')`); used.add(k); }
}
const ls = s.split('\n'); const last = Math.max(...ls.map((l, i) => (l.startsWith('import ') ? i : -1))); ls.splice(last + 1, 0, "import { t as tcv } from './i18n.js';");
same('previous source with the table calls equals the new source', ls.join('\n'), fs.readFileSync('src/js/office-convert.js', 'utf8'));
same('every table key used', '', keys.filter((k) => !used.has(k)).join(','));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-'));
const build = async (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
const [A, B] = [await build(prev, 'old'), await build('src/js/office-convert.js', 'new')];
const out = (f) => { try { const r = f(); return 'ok ' + JSON.stringify(r.warnings); } catch (e) { return `throw ${e.message}`; } };
const doc = (extra) => ({ blocks: [{ t: 'p', runs: [{ text: 'a' }], pr: {} }], ...extra });
const wb = (flags) => ({ names: ['Alpha', 'Beta "q"'], load: (i) => ({ rows: [], ncols: 0, truncated: !!flags[i]?.truncated, hasDrawing: !!flags[i]?.hasDrawing }) });
const cases = {
  'doc': [(M) => M.docToDocx(doc({}))], 'doc long': [(M) => M.docToDocx(doc({ truncated: true }))],
  'xls plain': [(M) => M.xlsToXlsx(wb([]))], 'xls large': [(M) => M.xlsToXlsx(wb([{ truncated: true }]))], 'xls drawing': [(M) => M.xlsToXlsx(wb([{}, { hasDrawing: true }]))], 'xls both': [(M) => M.xlsToXlsx(wb([{ truncated: true, hasDrawing: true }, { truncated: true, hasDrawing: true }]))],
  'ppt no slides': [(M) => M.pptToPptx({ size: { w: 960, h: 540 }, count: 0, load: () => ({}) })],
};
const seen = new Set();
for (const [label, [f]] of Object.entries(cases)) { const a = out(() => f(A)), b = out(() => f(B)); same(label, a, b); seen.add(b); }
const all = [...seen].join('\n');
for (const k of ['doc_long', 'doc_carried', 'sheet_large', 'sheet_drawing', 'xls_formulas', 'ppt_no_slides']) same(`${k} reached`, 'true', String(all.includes(JSON.stringify(EN[`js.officeconvert.${k}`].replace('{name}', k.startsWith('sheet') ? 'Alpha' : '{name}').slice(0, 25)).slice(1, -1))));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
