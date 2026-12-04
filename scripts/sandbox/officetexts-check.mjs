// The Office readers, the renderer and the editors after their shared sentences moved to the table (Decision 665). Two proofs.
// 1 Round trip: the previous source of each module, with every moved literal replaced by its table call and the import line added,
//   equals the new source byte for byte, so nothing else changed and no sentence was missed or changed on the way.
// 2 Behaviour: every reader the modules export, given files that are empty, not a zip, a zip without its main part, with a bad
//   content part and an OLE2 header with nothing behind it, refuses with the same message as the previous module did.
// Needs esbuild and fflate (setup.sh). Usage, from the repo root: node scripts/sandbox/officetexts-check.mjs <dir of previous modules>
// (the previous office-read.js, office-doc.js, office-odf.js, office-xls.js, office-ppt.js, odpedit.js, odsedit.js, xlsxedit.js)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { zipSync } from 'fflate';
import { pathToFileURL } from 'node:url';

const prevDir = process.argv[2];
if (!prevDir) { console.log('usage: node scripts/sandbox/officetexts-check.mjs <dir of previous modules>'); process.exit(2); }
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${String(b).slice(0, 200)}\n  want ${String(a).slice(0, 200)}`); } };
const FILES = ['office-read', 'office-doc', 'office-odf', 'office-xls', 'office-ppt', 'odpedit', 'odsedit', 'xlsxedit']; // office-render.js has its own check (officerender-check.mjs, Decision 667)
const keys = Object.keys(EN).filter((k) => k.startsWith('js.office.'));
const used = new Set();
for (const f of FILES) {
  const old = fs.readFileSync(path.join(prevDir, `${f}.js`), 'utf8'), cur = fs.readFileSync(`src/js/${f}.js`, 'utf8');
  let s = old;
  for (const k of keys) { const lit = `'${EN[k]}'`; if (s.includes(lit)) { s = s.split(lit).join(`tof('${k}')`); used.add(k); } }
  const ls = s.split('\n'); const last = Math.max(...ls.map((l, i) => (l.startsWith('import ') ? i : -1)));
  ls.splice(last + 1, 0, "import { t as tof } from './i18n.js';");
  same(`${f}: previous source with the table calls equals the new source`, ls.join('\n'), cur);
}
const render = fs.readFileSync('src/js/office-render.js', 'utf8'); // its three sentences are still table calls there
for (const k of keys) if (render.includes(`tof('${k}')`)) used.add(k);
same('every table key used', '', keys.filter((k) => !used.has(k)).join(','));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'of-'));
const build = async (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, logLevel: 'error', external: [] }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
const enc = new TextEncoder();
const inputs = {
  empty: new Uint8Array(0), noise: Uint8Array.from({ length: 300 }, (_, i) => (i * 37 + 11) & 255),
  zipOther: zipSync({ 'x.txt': enc.encode('hi') }), zipBadContent: zipSync({ mimetype: enc.encode('application/vnd.oasis.opendocument.text'), 'content.xml': enc.encode('<a/>') }),
  zipBadMain: zipSync({ '[Content_Types].xml': enc.encode('<Types/>'), 'word/document.xml': enc.encode('<x/>'), 'xl/workbook.xml': enc.encode('<x/>'), 'ppt/presentation.xml': enc.encode('<x/>') }),
  ole: Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Array(600).fill(0)]),
};
const outcome = async (f, bytes) => { try { const r = await f(bytes); return r && typeof r === 'object' ? 'ok ' + Object.keys(r).join(',') : `ok ${r}`; } catch (e) { return `${e.constructor.name}: ${e.message}`; } };
const messages = new Set();
for (const f of ['office-read', 'office-doc', 'office-odf', 'office-xls', 'office-ppt', 'odpedit', 'odsedit', 'xlsxedit']) {
  const [A, B] = [await build(path.join(prevDir, `${f}.js`), `${f}o`), await build(`src/js/${f}.js`, `${f}n`)];
  const names = Object.keys(B).filter((k) => typeof B[k] === 'function' && /^(read|open|load|parse|edit)/i.test(k) && !/^(readOle2|readChart|readXlsChart)$/.test(k));
  same(`${f}: same exports`, Object.keys(A).sort().join(','), Object.keys(B).sort().join(','));
  for (const name of names) for (const [label, bytes] of Object.entries(inputs)) {
    const a = await outcome((x) => A[name](x), bytes), b = await outcome((x) => B[name](x), bytes); same(`${f}.${name}(${label})`, a, b); messages.add(b.split(': ').slice(1).join(': ')); }
}
console.log('messages reached:\n ' + [...messages].filter((m) => m && !m.startsWith('ok')).slice(0, 14).join('\n '));
for (const k of ['not_valid', 'protected_or_damaged']) same(`${k} reached by behaviour`, 'true', String(messages.has(EN[`js.office.${k}`])));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
