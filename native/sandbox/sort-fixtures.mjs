// Expected name orders from the current app's browse() for SortCheck.kt.
// Names with spaces are left out: the JVM and ICU collators weigh a space differently.
// Usage: node native/sandbox/sort-fixtures.mjs <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
const code = readFileSync(new URL('../../src/js/browse.js', import.meta.url), 'utf8');
const line = code.split('\n').find((l) => l.startsWith('const byName'));
if (!line) throw new Error('byName not found in browse.js');
const byName = new Function(line + 'return byName;')();

let seed = 11;
const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
const BITS = ['a', 'B', 'c', 'milk', 'Note', '0', '1', '2', '10', '007'];
const name = () => Array.from({ length: rnd(5) }, () => BITS[rnd(BITS.length)]).join('');
const cases = [];
for (let k = 0; k < 6000; k++) {
  const a = name(), b = rnd(4) ? name() : a.toUpperCase();
  cases.push({ a, b, order: Math.sign(byName(a, b)) });
}
writeFileSync(process.argv[2], JSON.stringify({ cases }));
