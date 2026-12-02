// pptxedit.js — the editor's messages after they moved to the table (Decision 636): each message reads word for word as the previous module.
// Pairs the messages of the previous module with the keys of the new one in order, and runs bad files and every editing call that can refuse
// through both modules on a presentation file (python-pptx builds one; any one-slide file with a text box and a merged table works).
// Needs esbuild, jsdom and fflate (setup.sh). Usage, from the repo root: node scripts/sandbox/pptxedit-check.mjs <previous pptxedit.js> <sample.pptx>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { zipSync, strToU8 } from 'fflate';
import { JSDOM } from 'jsdom';

const [prev, sample] = process.argv.slice(2);
if (!prev || !sample) { console.log('usage: node scripts/sandbox/pptxedit-check.mjs <previous pptxedit.js> <sample.pptx>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-'));
const dom = new JSDOM('<body></body>');
for (const k of ['DOMParser', 'XMLSerializer', 'Node', 'document']) globalThis[k] = dom.window[k];
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const oldSrc = fs.readFileSync(prev, 'utf8'), newSrc = fs.readFileSync('src/js/pptxedit.js', 'utf8');
const oldMsgs = [...oldSrc.matchAll(/EditError\(('(?:[^'\\]|\\.)*')\)/g)].map((m) => eval(m[1]));
const newKeys = [...newSrc.matchAll(/EditError\(tl\('(js\.pptxedit\.[a-z_]+)'\)\)/g)].map((m) => m[1]);
same('message count', String(oldMsgs.length), String(newKeys.length));
oldMsgs.forEach((m, i) => same(`message ${i} (${newKeys[i]})`, m, EN[newKeys[i]]));
same('no string literal left', '', (newSrc.match(/EditError\('/g) || []).join(','));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.pptxedit.') && !newSrc.includes(`'${k}'`)).join(','));
const A = await build(prev, 'old'), B = await build('src/js/pptxedit.js', 'new');
const bytes = new Uint8Array(fs.readFileSync(sample));
const attempt = (f) => { try { const r = f(); return r === undefined ? 'ok' : 'ok:' + JSON.stringify(r).slice(0, 80); } catch (e) { return e.message; } };
for (const [label, b] of [['not a presentation', zipSync({ 'x.txt': strToU8('x') })]])
  same(label, attempt(() => A.openPptx(b)), attempt(() => B.openPptx(b)));
const run = (M) => {
  const ed = M.openPptx(bytes), out = [];
  const tb = ed.tables(0)[0], sh = ed.shapes(0);
  const calls = [() => ed.shapes(99), () => ed.setText(0, '99999', 'x'), () => ed.tables(99), () => ed.setCell(0, tb.id, 9, 9, 'x'), () => ed.setCell(0, tb.id, 0, 1, 'x'),
    () => ed.box(0, '99999'), () => ed.setBox(0, sh[0].id, { x: 0, y: 0, w: 0, h: 0 }), () => ed.addTextBox(0, ''), () => ed.addPicture(0, new Uint8Array([1, 2, 3])),
    () => ed.setNotes(0, 'note'), () => ed.setNotes(99, 'note'), () => ed.deleteSlide(0), () => ed.addSlide(99, 0), () => ed.duplicateSlide(9), () => ed.moveSlide(0, 5)];
  for (const c of calls) out.push(attempt(c));
  return out;
};
const ra = run(A), rb = run(B);
ra.forEach((m, i) => same(`operation ${i}`, m, rb[i]));
console.log('messages reached:', [...new Set(ra)].join(' | '));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
