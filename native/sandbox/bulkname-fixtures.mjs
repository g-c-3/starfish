// Expected names from the current app's planRename() and periodStart() for BulkNameCheck.kt.
// Names to order by are left without spaces: the JVM and ICU collators weigh a space differently.
// Usage: node native/sandbox/bulkname-fixtures.mjs <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
const read = (f) => readFileSync(new URL('../../src/js/' + f, import.meta.url), 'utf8');
const cut = (code, from, to) => { const a = code.indexOf(from), b = code.indexOf(to); if (a < 0 || b <= a) throw new Error('not found: ' + from); return code.slice(a, b); };
const rename = read('bulkrename.js');
const planRename = new Function(cut(rename, 'export const MAX_NAME', '// What the sheet can say').replaceAll('export ', '') + 'return planRename;')();
const periodStart = new Function(cut(read('browse.js'), 'function periodStart', 'const byName') + 'return periodStart;')();

let seed = 7;
const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
const pick = (a) => a[rnd(a.length)];
const make = (bits, max) => Array.from({ length: rnd(max) }, () => pick(bits)).join('');
const BITS = ['a', 'B', 'é', 'ß', 'Milk', 'note', '0', '2', '10', ' ', '  ', '\u00A0', '_', '-', '.', '(', '[', 'नम', '𝔸', '$', '*'];
const SEPS = { space: ' ', underscore: '_', dash: '-', none: '' };
const cases = [];
for (let k = 0; k < 6000; k++) {
  const mode = pick(['number', 'text', 'replace']), order = pick(['listed', 'name']);
  const bits = mode === 'number' && order === 'name' ? BITS.filter((b) => !/\s/.test(b) && /^[a-zA-Z0-9]+$/.test(b)) : BITS;
  const items = Array.from({ length: 1 + rnd(12) }, (_, i) => ({ id: 'i' + i, label: rnd(30) ? make(bits, 6) : 'x'.repeat(118) }));
  const sep = pick(Object.keys(SEPS));
  const o = { mode, order, base: make(BITS, 3), start: pick(['', '0', '1', '7', '98', '999999', '12345678']), minDigits: pick([0, 2, 3, 4]), sep, numberAt: pick(['after', 'before']),
    prefix: make(BITS, 3), suffix: make(BITS, 3), find: make(BITS, 3), replaceWith: make(BITS, 3), matchCase: !!rnd(2), caseMode: pick(['keep', 'lower', 'upper', 'title']) };
  cases.push({ items, o: { ...o, joiner: SEPS[sep] }, plan: planRename(items, o).map((p) => [p.id, p.newName, p.problem]) });
}
const periods = [];
for (let k = 0; k < 400; k++) { const now = 1.6e12 + rnd(2e9) * 100, p = pick(['any', 'today', 'week', 'month']); periods.push({ now, p, since: periodStart(p, now) }); }
writeFileSync(process.argv[2], JSON.stringify({ cases, periods }));
