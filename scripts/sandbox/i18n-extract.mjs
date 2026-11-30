// i18n-extract.mjs — tags the static strings of src/index.html for the string table (Decision 605).
// Text of an element with no child element gets data-i18n="key"; placeholder, aria-label, title and alt
// get data-i18n-attr="attr:key;…". The English stays in the markup as the fallback. Writes
// src/js/strings-en.js. Run again after index.html changes: tagged elements keep their key.
// Needs parse5 (sandbox only; not a dependency of the app).
import fs from 'node:fs';
import { parse } from 'parse5';

const [, , htmlPath, tablePath] = process.argv;
const src = fs.readFileSync(htmlPath, 'utf8');
const doc = parse(src, { sourceCodeLocationInfo: true });

const SKIP = new Set(['script', 'style', 'svg', 'template', 'noscript', 'head']);
const PLAIN = new Set(['input', 'svg', 'img', 'use']);
const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const slug = (s) => norm(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').split('_').slice(0, 5).join('_') || 'text';
const hasLetter = (s) => /\p{L}/u.test(s);
const attrOf = (n, name) => (n.attrs || []).find((a) => a.name === name);

const table = new Map(); // key -> English
const keyFor = (scope, text) => {
  const base = `${scope}.${slug(text)}`;
  for (let i = 0; ; i++) {
    const k = i ? `${base}_${i + 1}` : base;
    if (!table.has(k) || table.get(k) === text) return k;
  }
};
const edits = []; // [offset, insertion]
const skipped = []; // mixed content, left in the markup
let leaf = 0, attrCount = 0, existing = 0;

function tagEnd(n) { // offset to insert at: before ">" or "/>" of the start tag
  const end = n.sourceCodeLocation.startTag.endOffset - 1;
  return src[end - 1] === '/' ? end - 1 : end;
}

function walk(n, scope) {
  if (n.nodeName === '#text' || n.nodeName === '#comment' || n.nodeName === '#documentType') return;
  const tag = n.tagName;
  if (tag) {
    if (SKIP.has(tag)) return;
    const id = attrOf(n, 'id');
    if (id) scope = id.value;
    if (n.sourceCodeLocation && n.sourceCodeLocation.startTag) {
      // text of a leaf element
      const kids = n.childNodes || [];
      const elems = kids.filter((c) => c.tagName);
      const texts = kids.filter((c) => c.nodeName === '#text').map((c) => c.value).join('');
      const tagged = attrOf(n, 'data-i18n');
      const lettered = kids.filter((c) => c.nodeName === '#text' && hasLetter(c.value));
      const plain = elems.every((c) => PLAIN.has(c.tagName)); // child elements that carry no words of their own
      if (tagged) { table.set(tagged.value, norm(lettered.map((c) => c.value).join(''))); existing++; }
      else if (lettered.length === 1 && plain) { // one run of words; icons and inputs beside it stay
        const text = norm(lettered[0].value), key = keyFor(scope, text);
        table.set(key, text); edits.push([tagEnd(n), ` data-i18n="${key}"`]); leaf++;
      } else if (lettered.length) skipped.push(`${scope}: <${tag}> ${norm(texts).slice(0, 50)}`);
      // attributes
      const pairs = [];
      const tagAttr = attrOf(n, 'data-i18n-attr');
      if (tagAttr) for (const p of tagAttr.value.split(';')) { const [a, k] = p.split(':'); const v = attrOf(n, a); if (v) table.set(k, norm(v.value)); existing++; }
      else for (const a of ATTRS) {
        const v = attrOf(n, a);
        if (v && hasLetter(v.value)) { const text = norm(v.value), key = keyFor(scope, text); table.set(key, text); pairs.push(`${a}:${key}`); attrCount++; }
      }
      if (pairs.length) edits.push([tagEnd(n), ` data-i18n-attr="${pairs.join(';')}"`]);
    }
  }
  for (const c of n.childNodes || []) walk(c, scope);
  if (n.content) walk(n.content, scope);
}
walk(doc, 'app');

let out = src;
for (const [o, s] of edits.sort((a, b) => b[0] - a[0])) out = out.slice(0, o) + s + out.slice(o);
fs.writeFileSync(htmlPath, out);

// keys written by script (js.*, Decision 614) are not in the markup: keep them from the table as it stands
if (fs.existsSync(tablePath)) {
  for (const m of fs.readFileSync(tablePath, 'utf8').matchAll(/^\s*("js\.[^"]+"):\s*(".*"),\s*$/gm)) table.set(JSON.parse(m[1]), JSON.parse(m[2]));
}
const rows = [...table.entries()].sort((a, b) => a[0].localeCompare(b[0]));
const esc = (s) => JSON.stringify(s);
fs.writeFileSync(tablePath, `// strings-en.js — English table for the strings tagged in index.html (Decision 605). One key, one text.\n// Keys follow <section id>.<first words>. Written by scripts/sandbox/i18n-extract.mjs; edited by hand after.\nexport const EN = {\n${rows.map(([k, v]) => `  ${esc(k)}: ${esc(v)},`).join('\n')}\n};\n`);
console.log(JSON.stringify({ leaf, attrCount, existing, keys: table.size, skipped: skipped.length }));
fs.writeFileSync('/tmp/i18n-skipped.txt', skipped.join('\n'));
