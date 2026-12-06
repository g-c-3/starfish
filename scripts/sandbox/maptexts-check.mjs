// A module whose texts moved to the table by a list of edits (Decisions 668 and after), checked three ways. The list is scripts/sandbox/edits/<module>.json:
// { file, importLine, prefix, edits: [[old fragment, new fragment, count]], pieces: { key: [text pieces] } }.
// An empty importLine means the module already imports `t`.
// 1 The edits: the previous source with every edit applied (each old fragment counted first) and the import line added equals the new source,
//   so nothing else in the module changed.
// 2 The texts: for every edit, each table text its new fragment names, with the slots taken out, is found in the old fragment with its expressions
//   taken out (escapes read as the characters they write). A text written in pieces around a condition lists its pieces in `pieces`.
//   Plural keys (`.one`, `.other`) are checked by their forms with the count slot filled.
// 3 The keys: every table key under the prefix is used by the module and every key the module uses is in the table.
// Usage, from the repo root: node scripts/sandbox/maptexts-check.mjs <previous module> scripts/sandbox/edits/<module>.json
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [prev, listFile] = process.argv.slice(2);
if (!listFile) { console.log('usage: node scripts/sandbox/maptexts-check.mjs <previous module> scripts/sandbox/edits/<module>.json'); process.exit(2); }
const L = JSON.parse(fs.readFileSync(listFile, 'utf8'));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${String(b).slice(0, 300)}\n  want ${String(a).slice(0, 300)}`); } };
let s = fs.readFileSync(prev, 'utf8');
for (const [o, w, c] of L.edits) { const k = s.split(o).length - 1; same(`edit found ${c}x: ${o.slice(0, 50)}`, String(c), String(k)); s = s.split(o).join(w); }
const ls = s.split('\n'); let last = Math.max(...ls.map((l, i) => (l.startsWith('import ') ? i : -1))); while (last >= 0 && !ls[last].trimEnd().endsWith(';')) last++;
if (L.importLine && last >= 0) ls.splice(last + 1, 0, L.importLine);
same('previous source with the edits equals the new source', ls.join('\n'), fs.readFileSync(`src/js/${L.file}`, 'utf8'));

const strip = (x) => { let out = '', d = 0, q = ''; for (let i = 0; i < x.length; i++) { if (d === 0 && x[i] === '$' && x[i + 1] === '{') { d = 1; i++; continue; } if (d > 0) { if (q) { if (x[i] === q) q = ''; else if (x[i] === '$' && x[i + 1] === '{') { i++; d++; } else if (q === '`' && x[i] === '}' && d > 1) d--; else out += x[i]; continue; } if (x[i] === '`' || x[i] === "'") { q = x[i]; continue; } if (x[i] === '{') d++; else if (x[i] === '}') d--; continue; } out += x[i]; } return out; };
const unesc = (x) => x.replace(/\\u([0-9a-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\'/g, "'");
const baseOf = (m) => m.replace(/\.(one|other)$/, '');
const keyRe = new RegExp(`'(${L.prefix.replace(/\./g, '\\.')}[a-z0-9_]+)'`, 'g');
for (const [o, w] of L.edits) {
  const keys = new Set([...w.matchAll(keyRe)].map((m) => m[1]));
  const oldText = unesc(strip(o));
  for (const k of keys) for (const form of Object.keys(EN).filter((e) => baseOf(e) === k)) {
    const skeleton = unesc(EN[form].replace(/\{\w+\}/g, '')).trim();
    const pieces = (L.pieces || {})[form] || [skeleton];
    same(`${form}: its text is written by the old fragment`, 'true', String(pieces.every((p) => oldText.includes(p))));
  }
}
const src = fs.readFileSync(`src/js/${L.file}`, 'utf8');
const used = new Set([...src.matchAll(keyRe)].map((m) => m[1]));
const defined = new Set(Object.keys(EN).filter((k) => k.startsWith(L.prefix)).map(baseOf));
same('every table key used', '', [...defined].filter((k) => !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => !defined.has(k)).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
