// exprtexts-check.mjs — a text with a number or a name, moved to the string table, reads the same as before.
// For each sample of an edit list in edits/<module>.json ({ old, new, vars, pre? }), evaluates the old expression and the new one with
// the same variables and compares the strings. `tap` and `tnap` are the table's t and tn. Usage: node exprtexts-check.mjs <edit list>
import fs from 'fs'; import { JSDOM } from 'jsdom';
const w = new JSDOM('').window; globalThis.document = w.document; globalThis.window = w;
const { t, tn } = await import(process.cwd() + '/src/js/i18n.js');
const L = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let bad = 0, n = 0;
const run = (expr, vars, pre) => new Function(...Object.keys(vars), 'tap', 'tnap', `${pre || ''}; return (${expr});`)(...Object.values(vars), t, tn);
for (const s of L.samples || []) {
  n++; let a, b;
  try { a = run(s.old, s.vars, s.pre); b = run(s.new, s.vars, s.pre); } catch (e) { bad++; console.log('ERROR', e.message, '\n ', s.new.slice(0, 90)); continue; }
  if (a !== b) { bad++; console.log('DIFF\n old', JSON.stringify(a), '\n new', JSON.stringify(b)); }
}
console.log(bad ? `${bad} FAIL of ${n}` : `all ${n} samples read the same`);
process.exit(bad ? 1 : 0);
