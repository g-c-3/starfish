// Expected matches from the current app's substring search for SearchCheck.kt, run on SQLite (node:sqlite).
// Usage: node native/sandbox/search-fixtures.mjs <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
const code = readFileSync(new URL('../../src/js/db.js', import.meta.url), 'utf8');
const a = code.indexOf('const like = (t) =>'), b = code.indexOf('const sub = (await', a);
if (a < 0 || b < 0) throw new Error('search not found in db.js');
const { like, clause } = new Function(code.slice(a, b) + 'return { like, clause };')();
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE entries (label TEXT, body_text TEXT, description TEXT)');
const add = db.prepare('INSERT INTO entries VALUES (?,?,?)');

let seed = 5;
const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
const BITS = ['milk', 'Tea', 'RICE', '1073', '.png', '%', '_', '\\', ' ', ' ', '\n', 'മലയാളം', 'café', 's'];
const some = (n) => Array.from({ length: rnd(n) }, () => BITS[rnd(BITS.length)]).join('');
const MARK = '\n\u2063\u2063\u2063';
const cases = [];
for (let k = 0; k < 4000; k++) {
  const label = some(5), body = some(8) + (rnd(3) ? '' : `${MARK}{"v":1,"s":[],"t":"milk"}`), description = rnd(2) ? some(4) : '';
  const query = Array.from({ length: 1 + rnd(3) }, () => some(3) || BITS[rnd(8)]).join(rnd(2) ? ' ' : '  ');
  const terms = query.trim().split(/\s+/).filter(Boolean);
  if (!terms.length) continue;
  db.exec('DELETE FROM entries');
  add.run(label, body, description);
  const found = db.prepare(`SELECT 1 FROM entries WHERE ${terms.map(() => clause).join(' AND ')}`).all(...terms.map(like)).length > 0;
  cases.push({ label, body, description, query, found });
}
writeFileSync(process.argv[2], JSON.stringify({ cases }));
