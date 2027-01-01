// dbkotlin-check.mjs — db.js on the Kotlin plugin's calls (Decision 994), with a stand-in over node:sqlite that behaves as
// ArklyDbPlugin.kt says. The Kotlin itself needs Android. Usage, from the repo root: node scripts/sandbox/dbkotlin-check.mjs
import { DatabaseSync } from 'node:sqlite';
import { initDb, databaseOwner, insertEntry, searchEntries, softDelete, listTrash } from '../../src/js/db.js';
import { kotlinDb, splitStatements } from '../../src/js/dbkotlin.js';

let n = 0, fails = 0;
const ok = (label, cond) => { n++; if (!cond) { fails++; console.log('FAIL ' + label); } };

function engine() {
  const sql = new DatabaseSync(':memory:');
  const bind = (v) => v.map((x) => (typeof x === 'boolean' ? Number(x) : x));
  const wire = (x) => JSON.parse(JSON.stringify(x)); // what crosses the bridge
  const tx = (work) => { sql.exec('BEGIN'); try { work(); sql.exec('COMMIT'); } catch (e) { sql.exec('ROLLBACK'); throw e; } };
  return {
    sql, opened: 0, closed: 0,
    async open() { this.opened++; sql.exec('PRAGMA foreign_keys=ON'); },
    async query(o) { const { statement, values } = wire(o); return { values: sql.prepare(statement).all(...bind(values)).map((r) => ({ ...r })) }; },
    async run(o) { const { statement, values } = wire(o); tx(() => sql.prepare(statement).run(...bind(values))); return {}; },
    async execute(o) { tx(() => { for (const s of wire(o).statements) sql.prepare(s).run(); }); return {}; },
    async close() { this.closed++; }
  };
}
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
// The database plugin's connection takes the same SQL as plain arguments.
const conn = () => { const e = engine(); const k = kotlinDb(e); return { e, open: () => e.open(), query: k.query, run: k.run, execute: k.execute, close: () => e.close(), get sql() { return e.sql; }, get opened() { return e.opened; } }; };
const pluginDb = conn();
const sqlite = {
  checkConnectionsConsistency: async () => ({}), isDatabase: async () => ({ result: true }), isDatabaseEncrypted: async () => ({ result: false }),
  isSecretStored: async () => ({ result: true }), isConnection: async () => ({ result: false }), setEncryptionSecret: async () => {},
  createConnection: async () => pluginDb, closeConnection: async () => {}
};
const schema = (e) => e.sql.prepare(`SELECT type, name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name`).all().map((r) => `${r.type} ${r.name}`).join();

const kotlin = engine();
const db = await initDb(sqlite, { kotlin });
ok('Kotlin runs it', databaseOwner().kotlin && kotlin.opened === 1 && pluginDb.opened === 0);
const plain = conn();
sqlite.createConnection = async () => plain;
await initDb(sqlite);
ok('without Kotlin the plugin does', !databaseOwner().kotlin && plain.opened === 1);
ok('the same schema either way', schema(kotlin) === schema(plain) && schema(kotlin).includes('table entries_fts'));
await initDb(sqlite, { kotlin });
ok('a second start on the same database', databaseOwner().kotlin);

await insertEntry(db, { id: 'a', type: 'note', label: 'Quarterly plan', body_text: 'numbers; "quoted" -- dashes' });
ok('search finds it', (await searchEntries(db, 'quart')).some((r) => r.id === 'a'));
ok('text kept as typed', (await db.query('SELECT body_text, file_path FROM entries WHERE id=?', ['a'])).values[0].body_text === 'numbers; "quoted" -- dashes');
await softDelete(db, 'a');
ok('Trash', (await listTrash(db)).some((r) => r.id === 'a'));

const broken = engine();
broken.open = async () => { throw new Error('no stored key'); };
const fallback = conn();
sqlite.createConnection = async () => fallback;
const other = await initDb(sqlite, { kotlin: broken });
ok('Kotlin failing falls back, and says why', other === fallback && databaseOwner().reason === 'no stored key' && broken.closed === 2);
const half = engine();
half.execute = async () => { throw new Error('bad statement'); };
sqlite.createConnection = async () => conn();
await initDb(sqlite, { kotlin: half });
ok('a failure while preparing falls back too', !databaseOwner().kotlin && half.closed === 2);

ok('statements split', splitStatements("-- a; b\nCREATE TABLE a (x); -- y;\nCREATE TABLE b (\n  y -- z\n);").length === 2);
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
