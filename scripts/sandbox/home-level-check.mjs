// home-level-check.mjs — the Home level (Decision 990) on a real SQLite database with files.js, vaultlevel.js and move.js: every level
// to every level, Trash included; content unchanged; nothing left behind; a lock, a failed write and a failed update resume; Move
// between different levels. KT_CP set: on the Kotlin file engine. Usage, from the repo root: node scripts/sandbox/home-level-check.mjs
import { DatabaseSync } from 'node:sqlite';
import { vmkToKey } from '../../src/js/crypto.js';
import { initFiles, saveBytes, readBytes, fileLevel } from '../../src/js/files.js';
import { loadVaultEntryContent } from '../../src/js/vault.js';
import { moveToVault, moveToHome } from '../../src/js/move.js';
import { insertEntry } from '../../src/js/db.js';
import { storedHomeLevel, homePassPending, chooseHomeLevel, runHomeLevelPass, chooseVaultLevel } from '../../src/js/vaultlevel.js';

let n = 0, fails = 0;
const ok = (label, cond) => { n++; if (!cond) { fails++; console.log('FAIL ' + label); } };
const bytes = (len, seed = 7) => Uint8Array.from({ length: len }, (_, i) => (i * 31 + seed) & 255);
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));

const files = new Map();
let failAppend = false, failUpdate = false;
const io = {
  async write(p, b) { files.set(p, Buffer.from(b)); },
  async append(p, b) { if (failAppend) throw new Error('disk full'); files.set(p, Buffer.concat([files.get(p), b])); },
  async read(p) { if (!files.has(p)) throw new Error('missing'); return new Uint8Array(files.get(p)); },
  async stat(p) { if (!files.has(p)) throw new Error('missing'); return files.get(p).length; },
  async remove(p) { files.delete(p); },
  async list(dir) { return [...files.keys()].filter((k) => k.startsWith(dir + '/')).map((k) => k.slice(dir.length + 1)); }
};
const sql = new DatabaseSync(':memory:');
sql.exec(`CREATE TABLE entries (id TEXT PRIMARY KEY, type TEXT, label TEXT, body_text TEXT, is_private INTEGER, encrypted_body TEXT, file_path TEXT, file_key TEXT,
  extension TEXT, auto_category TEXT, noise_reduction INTEGER, latitude REAL, longitude REAL, amount REAL, expense_category TEXT, replied INTEGER, fire_at INTEGER,
  repeat_rule TEXT, snoozed_until INTEGER, notified INTEGER, completed_at INTEGER, description TEXT, encrypted_description TEXT, encrypted_label TEXT, money_json TEXT,
  encrypted_meta TEXT, created_at INTEGER, updated_at INTEGER, deleted_at INTEGER);
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT); CREATE TABLE tags (id INTEGER PRIMARY KEY, name TEXT UNIQUE);
  CREATE TABLE entry_tags (entry_id TEXT, tag_id INTEGER, UNIQUE(entry_id, tag_id)); CREATE TABLE label_history (type TEXT, label TEXT, use_count INTEGER, UNIQUE(type, label));
  CREATE VIRTUAL TABLE entries_fts USING fts5(id UNINDEXED, label, body_text); CREATE TABLE widget_inbox (file_path TEXT); CREATE TABLE location_tiles (entry_id TEXT); CREATE TABLE location_tiles2 (entry_id TEXT); CREATE TABLE reminder_log (entry_id TEXT);`);
const db = {
  async query(q, p = []) { return { values: sql.prepare(q).all(...p.map((v) => v ?? null)) }; },
  async run(q, p = []) { if (failUpdate && /^UPDATE entries/.test(q)) throw new Error('db busy'); sql.prepare(q).run(...p.map((v) => v ?? null)); return {}; }
};
const engine = process.env.KT_CP ? (await import('../../src/js/nativefiles.js')).nativeEngine({ ArklyCore: (await import('./kotlin/fake-core.mjs')).fakeCore(files, () => failAppend).core }) : null;
initFiles(db, { io, chunkSize: 64, engine });

const data = { a: bytes(1000), b: bytes(64, 3), c: bytes(0, 4), d: bytes(200, 9) };
for (const [id, value] of Object.entries(data)) {
  const s = await saveBytes(value);
  await insertEntry(db, { id, type: 'file', label: id, is_private: 0, file_path: s.path, file_key: s.fileKey, extension: 'bin' });
}
await db.run(`UPDATE entries SET deleted_at=5 WHERE id='d'`);
const row = (id) => sql.prepare('SELECT * FROM entries WHERE id=?').get(id);
const stamps = () => sql.prepare('SELECT id, updated_at, created_at FROM entries ORDER BY id').all().map((r) => `${r.id}:${r.updated_at}:${r.created_at}`).join();
const before = stamps();
const stored = () => [...files.keys()].filter((k) => k.startsWith('files/')).sort();
async function intact(label) {
  for (const [id, value] of Object.entries(data)) ok(`${label} ${id} reads`, same(await readBytes(row(id)), value));
}
async function at(level, label) {
  ok(`${label}: every file at the level`, Object.keys(data).every((id) => fileLevel(row(id)) === level));
  ok(`${label}: nothing left behind`, same(stored().join(), Object.keys(data).map((id) => row(id).file_path).sort().join()));
  ok(`${label}: not pending`, !(await homePassPending(db)));
  await intact(label);
}

ok('Good until chosen', (await storedHomeLevel(db)) === 1);
const seen = [];
for (const from of [0, 1, 2, 3]) {
  for (const to of [0, 1, 2, 3]) {
    await chooseHomeLevel(db, from); await runHomeLevelPass(db);
    await chooseHomeLevel(db, to);
    const r = await runHomeLevelPass(db, { onProgress: (p) => seen.push(p) });
    ok(`${from} to ${to} finishes`, r.finished && r.unreadable === 0);
    await at(to, `${from} to ${to}`);
  }
}
ok('one bar: never back within a pass, ends full', seen.every((p, i) => p.all >= 0 && p.all <= 1.000001 && (!i || p.all >= seen[i - 1].all || seen[i - 1].all > 0.999999)) && seen.at(-1).all > 0.999999);
ok('progress stays in range', seen.length > 0 && seen.every((p) => p.part >= 0 && p.part <= 1.000001 && p.done <= p.total));
ok('entry dates untouched', stamps() === before);

// A lock between files, a failed write, a failed update.
await chooseHomeLevel(db, 1); await runHomeLevelPass(db);
await chooseHomeLevel(db, 3);
let calls = 0;
const stopped = await runHomeLevelPass(db, { alive: () => ++calls < 3 });
ok('a lock stops it, pending', !stopped.finished && await homePassPending(db));
await intact('after a lock');
await runHomeLevelPass(db); await at(3, 'resumed after a lock');
for (const [what, set, to] of [['a failed write', (v) => { failAppend = v; }, 2], ['a failed write from Off', (v) => { failAppend = v; }, 1], ['a failed update', (v) => { failUpdate = v; }, 3]]) {
  if (to === 1) { await chooseHomeLevel(db, 0); await runHomeLevelPass(db); }
  await chooseHomeLevel(db, to);
  set(true);
  let threw = false;
  try { await runHomeLevelPass(db); } catch { threw = true; }
  set(false);
  ok(`${what} stops, pending`, threw && await homePassPending(db));
  await intact(what);
  await runHomeLevelPass(db); await at(to, `resumed after ${what}`);
}

// A file that cannot be read is counted and left; the rest change.
const good = Buffer.from(files.get(row('a').file_path));
files.get(row('a').file_path)[good.length - 1] ^= 1;
await chooseHomeLevel(db, 1);
const r = await runHomeLevelPass(db);
ok('a damaged file is counted', r.finished && r.unreadable === 1 && fileLevel(row('a')) === 3 && fileLevel(row('b')) === 1);
files.set(row('a').file_path, good);
await chooseHomeLevel(db, 1); await runHomeLevelPass(db); await at(1, 'repaired');

// Move between every pair of levels: the copy is at the destination's level.
const vmk = Uint8Array.from({ length: 32 }, (_, i) => i * 5);
for (const home of [0, 1, 2, 3]) {
  for (const vault of [0, 1, 2, 3]) {
    await chooseHomeLevel(db, home); await runHomeLevelPass(db);
    const key = await vmkToKey(vmk, vault);
    await chooseVaultLevel(db, key, vault);
    const id = (await db.query(`SELECT id FROM entries WHERE is_private=0 AND label='a' AND deleted_at IS NULL`)).values[0].id;
    const inVault = await moveToVault(db, key, id);
    ok(`move in, Home ${home} Vault ${vault}`, fileLevel(row(inVault)) === vault && same(Buffer.from((await loadVaultEntryContent(db, key, inVault)).content.fileData, 'base64'), data.a));
    const back = await moveToHome(db, key, inVault);
    ok(`move out, Vault ${vault} Home ${home}`, fileLevel(row(back)) === home && same(await readBytes(row(back)), data.a));
    data.moved = data.a; // the copy has a new id
    sql.prepare('UPDATE entries SET id=? WHERE id=?').run('a', back);
    delete data.moved;
    ok(`move ${home}/${vault}: one file per entry`, stored().length === Object.keys(data).length);
  }
}

console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
