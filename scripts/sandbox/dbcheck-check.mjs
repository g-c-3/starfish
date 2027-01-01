// dbcheck-check.mjs — dbcheck.js on a real SQLite database with a stand-in for window.ArklyCore. The Kotlin reading itself
// (ArklyDbCheck.kt) needs Android. Usage, from the repo root: node scripts/sandbox/dbcheck-check.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { checkKotlinDb, pageReport } from '../../src/js/dbcheck.js';

let n = 0, fails = 0;
const ok = (label, cond) => { n++; if (!cond) { fails++; console.log('FAIL ' + label); } };
const sql = new DatabaseSync(':memory:');
sql.exec(`CREATE TABLE entries (id TEXT, label TEXT, body_text TEXT); CREATE TABLE meta (key TEXT);
  CREATE VIRTUAL TABLE entries_fts USING fts5(id UNINDEXED, label, body_text);
  INSERT INTO entries VALUES ('a','One',NULL), ('b','दो 😀','text'); INSERT INTO entries_fts VALUES ('a','One','');`);
const db = { async query(q) { return { values: sql.prepare(q).all() }; } };
const page = await pageReport(db);
ok('report', page.tables.entries === 2 && page.tables.meta === 0 && page.fts === 1 && page.text === 11 && !('entries_fts' in page.tables));
const core = (answers) => { let at = -1; return { dbReport: () => ++at, state: () => JSON.stringify(answers[Math.min(at, answers.length - 1)]) }; };
const good = { done: true, error: null, r: JSON.stringify(page) };
const bad = { done: true, error: null, r: JSON.stringify({ ...page, tables: { entries: 1 }, text: 0 }) };
ok('no Kotlin part', (await checkKotlinDb(db, {})) === null);
let r = await checkKotlinDb(db, { ArklyCore: core([good]) });
ok('match', r.differ.length === 0 && r.total === 2);
r = await checkKotlinDb(db, { ArklyCore: core([bad, good]) });
ok('a difference is read again', r.differ.length === 0);
r = await checkKotlinDb(db, { ArklyCore: core([bad]) });
ok('differences named', r.differ.join() === 'entries,meta,text');
const err = await checkKotlinDb(db, { ArklyCore: core([{ done: true, error: 'no stored key' }]) }).then(() => null, (e) => e);
ok('a failure is told', err?.message === 'no stored key');
// The file name: the plugin's rule applied to the page's database name.
const name = readFileSync('src/js/db.js', 'utf8').match(/const DB_NAME = '([^']+)'/)[1];
const file = readFileSync('scripts/kotlin/ArklyDbCheck.kt', 'utf8').match(/const val ARKLY_DB_FILE = "([^"]+)"/)[1];
ok('Kotlin opens the file the plugin writes', file === `${name.replace(/\.db$/, '')}SQLite.db`);
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
