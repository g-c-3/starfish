// odtedit.js — the editor's messages after they moved to the table (Decision 635): each message reads word for word as the previous module.
// Pairs the messages of the previous module with the keys of the new one in order, and runs bad files and every editing call that can refuse
// through both modules on a sample with a table and a list. Needs esbuild, jsdom and fflate (setup.sh).
// Usage, from the repo root: node scripts/sandbox/odtedit-check.mjs <previous odtedit.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { strToU8 } from 'fflate';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/odtedit-check.mjs <previous odtedit.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'odt-'));
const dom = new JSDOM('<body></body>');
for (const k of ['DOMParser', 'XMLSerializer', 'Node', 'document']) globalThis[k] = dom.window[k];
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const oldSrc = fs.readFileSync(prev, 'utf8'), newSrc = fs.readFileSync('src/js/odtedit.js', 'utf8');
const oldMsgs = [...oldSrc.matchAll(/(?:EditError\(|TABLE_ERR = |NOT_FIRST = )('(?:[^'\\]|\\.)*')/g)].map((m) => eval(m[1]));
const newKeys = [...newSrc.matchAll(/(?:EditError\(|tableErr = \(\) => |notFirst = \(\) => )tl\('(js\.odtedit\.[a-z_]+)'\)/g)].map((m) => m[1]);
same('message count', String(oldMsgs.length), String(newKeys.length));
oldMsgs.forEach((m, i) => same(`message ${i} (${newKeys[i]})`, m, EN[newKeys[i]]));
same('no string literal left', '', (newSrc.match(/EditError\('/g) || []).join(','));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.odtedit.') && !newSrc.includes(`'${k}'`)).join(','));
const A = await build(prev, 'old'), B = await build('src/js/odtedit.js', 'new');
class EditError extends Error { constructor(m) { super(m); this.office = true; } }
const O = 'urn:oasis:names:tc:opendocument:xmlns:office:1.0', T = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0', TB = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0';
const xml = (inner) => `<?xml version="1.0"?><office:document-content xmlns:office="${O}" xmlns:text="${T}" xmlns:table="${TB}" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"><office:body><office:text>${inner}</office:text></office:body></office:document-content>`;
const files = (c) => ({ 'content.xml': strToU8(c) });
const sample = xml('<text:p>Intro</text:p><table:table><table:table-column/><table:table-row><table:table-cell><text:p>x</text:p></table:table-cell></table:table-row></table:table><text:p>After</text:p><text:list><text:list-item><text:p>one</text:p></text:list-item></text:list>');
const attempt = (f) => { try { f(); return 'ok'; } catch (e) { return e.message; } };
for (const [label, c] of [['not xml', '<<<'], ['no text body', xml('').replace('<office:text></office:text>', '')]])
  same(label, attempt(() => A.openOdt(files(c), EditError)), attempt(() => B.openOdt(files(c), EditError)));
const run = (M) => {
  const ed = M.openOdt(files(sample), EditError), ps = ed.paragraphs(), out = [];
  const [intro, inCell, after, inList] = ps;
  const calls = [() => ed.cellOf(intro), () => ed.deleteRow(inCell), () => ed.deleteColumn(inCell), () => ed.insertRow(intro), () => ed.format(intro, 'nonsense', true),
    () => ed.setList([intro], 'nonsense'), () => ed.setList([inList], 'number'), () => ed.setList([inList], 'none'), () => ed.setList([intro, inList], 'bullet'), () => ed.shiftLevel([inList], 1), () => ed.addComment(intro, 0, 2, '', 'a'),
    () => ed.removeComment('99'), () => ed.removePicture(intro, 0), () => ed.remove(inCell), () => ed.mergeNext(inCell)];
  for (const c of calls) out.push(attempt(c));
  return out;
};
const ra = run(A), rb = run(B);
ra.forEach((m, i) => same(`operation ${i}`, m, rb[i]));
console.log('messages reached:', [...new Set(ra)].join(' | '));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
