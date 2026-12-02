// docedit.js — the editor's messages after they moved to the table (Decision 634): each message reads word for word as the previous module.
// Pairs the messages of the previous module with the keys of the new one in order, and runs two real inputs through both.
// Needs esbuild and fflate (setup.sh). Usage, from the repo root: node scripts/sandbox/docedit-check.mjs <previous docedit.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { zipSync, strToU8 } from 'fflate';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/docedit-check.mjs <previous docedit.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'de-'));
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const oldSrc = fs.readFileSync(prev, 'utf8'), newSrc = fs.readFileSync('src/js/docedit.js', 'utf8');
const oldMsgs = [...oldSrc.matchAll(/(?:EditError\(|TABLE_ERR = )('(?:[^'\\]|\\.)*')/g)].map((m) => eval(m[1]));
const newKeys = [...newSrc.matchAll(/(?:EditError\(|tableErr = \(\) => )tl\('(js\.docedit\.[a-z_]+)'\)/g)].map((m) => m[1]);
same('message count', String(oldMsgs.length), String(newKeys.length));
oldMsgs.forEach((m, i) => same(`message ${i} (${newKeys[i]})`, m, EN[newKeys[i]]));
same('no string literal left', '', (newSrc.match(/EditError\('/g) || []).join(','));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.docedit.') && !newSrc.includes(`'${k}'`)).join(','));
// real inputs through both modules: bad files, and every editing call that can refuse
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<body></body>');
for (const k of ['DOMParser', 'XMLSerializer', 'Node', 'document']) globalThis[k] = dom.window[k];
const A = await build(prev, 'old'), B = await build('src/js/docedit.js', 'new');
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const docx = (inner) => zipSync({ '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
  'word/document.xml': strToU8(`<?xml version="1.0"?><w:document xmlns:w="${W}"><w:body>${inner}</w:body></w:document>`) });
const cell = '<w:tc><w:p><w:r><w:t>x</w:t></w:r></w:p></w:tc>';
const bytes = docx(`<w:p><w:r><w:t>Intro</w:t></w:r></w:p><w:tbl><w:tblGrid><w:gridCol/></w:tblGrid><w:tr>${cell}</w:tr></w:tbl><w:p><w:r><w:t>After</w:t></w:r></w:p>`);
const attempt = (f) => { try { f(); return 'ok'; } catch (e) { return e.message; } };
const cases = [['empty zip', () => ['x', zipSync({ 'x.txt': strToU8('x') })]], ['not a zip', () => ['x', strToU8('plain text')]]];
for (const [label, mk] of cases) same(label, attempt(() => A.openDoc(mk()[1])), attempt(() => B.openDoc(mk()[1])));
const run = (M) => {
  const ed = M.openDoc(bytes), ps = ed.paragraphs(), out = [];
  const [intro, inCell, after] = ps;
  out.push(attempt(() => ed.cellOf(intro)));
  out.push(attempt(() => ed.cellOf(after)));
  out.push(attempt(() => ed.deleteRow(inCell)));
  out.push(attempt(() => ed.deleteColumn(inCell)));
  out.push(attempt(() => ed.insertRow(intro)));
  out.push(attempt(() => ed.format(intro, 'nonsense', true)));
  out.push(attempt(() => ed.setList(intro, 'nonsense')));
  out.push(attempt(() => ed.addComment(intro, 0, 2, '', 'a')));
  out.push(attempt(() => ed.addComment(intro, 0, 2, 'hello', 'a')));
  out.push(attempt(() => ed.removeComment('99')));
  out.push(attempt(() => ed.pictures(intro) && ed.removePicture(intro, 0)));
  out.push(attempt(() => ed.setList(intro, 'bullet')));
  return out;
};
const ra = run(A), rb = run(B);
ra.forEach((m, i) => same(`operation ${i}`, m, rb[i]));
console.log('messages reached:', [...new Set(ra)].join(' | '));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
