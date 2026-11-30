// doc-check.mjs — the Word 97 reader on a bold written as 0x81 (Decision 617). Usage: node doc-check.mjs [src_dir]; builds its files with make_doc.py.
import fs from 'fs';
import { execFileSync } from 'child_process';
const SRC = process.argv[2] || new URL('../../src/js/', import.meta.url).pathname;
const dir = '/tmp/doc-check'; execFileSync('python3', [new URL('make_doc.py', import.meta.url).pathname, dir], { stdio: 'pipe' });
const { readDoc } = await import(`${SRC}/office-doc.js`);
let fails = 0; const check = (ok, msg) => { if (!ok) { fails++; console.log('FAIL', msg); } };
const boldOf = (f) => { const m = readDoc(new Uint8Array(fs.readFileSync(`${dir}/${f}`))); return { m, bold: m.blocks.flatMap((b) => (b.runs || []).filter((r) => r.text && r.b).map((r) => r.text.trim())) }; };
const a = boldOf('plain.doc'), b = boldOf('toggle.doc');
check(a.bold.length >= 3, 'plain.doc has bold runs: ' + a.bold);
check(JSON.stringify(a.bold) === JSON.stringify(b.bold), `0x81 bold reads as bold: ${b.bold} (plain: ${a.bold})`);
check(!/"(b|i|s|sc|caps)":2\b/.test(JSON.stringify(b.m.blocks)), 'no unsettled toggle is left in the model');
check(b.m.blocks.every((x) => (x.runs || []).every((r) => !r.text || r.font === 'Arial')), 'font kept');
console.log(fails ? `${fails} FAIL` : 'all checks passed');
process.exit(fails ? 1 : 0);
