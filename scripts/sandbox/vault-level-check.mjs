// vault-level-check.mjs — changing the Vault's level (Decision 984) on a real SQLite database with vault.js, move.js and files.js:
// every level to every level, Off included; content unchanged; nothing left behind; a lock, a failed write, a failed update and
// a failed removal part way all resume. Usage, from the repo root: node scripts/sandbox/vault-level-check.mjs
import { DatabaseSync } from 'node:sqlite';
import { vmkToKey, fieldLevel, encryptPrivateNote, decryptPrivateNote, fieldAad } from '../../src/js/crypto.js';
import { initFiles, saveBytes, readBytes, fileLevel } from '../../src/js/files.js';
import { saveVaultEntry, loadVaultEntryContent, buildVaultIndex, clearVaultIndex, putVaultThumb, getVaultThumb } from '../../src/js/vault.js';
import { moveToVault, moveToHome } from '../../src/js/move.js';
import { insertEntry } from '../../src/js/db.js';
import { storedVaultLevel, levelPassPending, chooseVaultLevel, runLevelPass } from '../../src/js/vaultlevel.js';

let n = 0, fails = 0;
const ok = (label, cond) => { n++; if (!cond) { fails++; console.log('FAIL ' + label); } };
const bytes = (len, seed = 7) => Uint8Array.from({ length: len }, (_, i) => (i * 31 + seed) & 255);
const b64 = (u) => Buffer.from(u).toString('base64');
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));

const files = new Map();
let failAppend = false, failRemove = false;
const io = {
  async write(p, b) { files.set(p, Buffer.from(b)); },
  async append(p, b) { if (failAppend) throw new Error('disk full'); files.set(p, Buffer.concat([files.get(p), b])); },
  async read(p) { if (!files.has(p)) throw new Error('missing'); return new Uint8Array(files.get(p)); },
  async stat(p) { if (!files.has(p)) throw new Error('missing'); return files.get(p).length; },
  async remove(p) { if (failRemove) throw new Error('busy'); files.delete(p); },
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
let failUpdate = false;
const db = {
  async query(q, p = []) { return { values: sql.prepare(q).all(...p.map((v) => v ?? null)) }; },
  async run(q, p = []) { if (failUpdate && /^UPDATE entries/.test(q)) throw new Error('db busy'); sql.prepare(q).run(...p.map((v) => v ?? null)); return {}; }
};
// KT_CP set: the same checks on the Kotlin file engine (kotlin-engine-check.mjs says what goes in it).
const engine = process.env.KT_CP ? (await import('../../src/js/nativefiles.js')).nativeEngine({ ArklyCore: (await import('./kotlin/fake-core.mjs')).fakeCore(files, () => failAppend).core }) : null;
initFiles(db, { io, chunkSize: 64, engine });
const vmk = Uint8Array.from({ length: 32 }, (_, i) => i * 5);
let key = await vmkToKey(vmk);

const big = bytes(1000), legacy = b64(bytes(90, 3));
const ids = {};
ids.note = await saveVaultEntry(db, key, { type: 'note', label: 'Bank', description: 'd1', tags: ['a'], text: 'secret words' });
ids.money = await saveVaultEntry(db, key, { type: 'money', label: 'Rent', money: { kind: 'spent', amount: 50, category: 'Food', method: 'Cash' } });
ids.voice = await saveVaultEntry(db, key, { type: 'voice', label: 'Memo', fileData: b64(big), extension: 'm4a' });
ids.empty = await saveVaultEntry(db, key, { type: 'file', label: 'Empty', fileData: b64(new Uint8Array(1)), extension: 'txt' });
ids.trash = await saveVaultEntry(db, key, { type: 'image', label: 'Old photo', fileData: b64(bytes(200, 9)), ocrText: 'ocr here', extension: 'jpg' });
await db.run(`UPDATE entries SET deleted_at=5 WHERE id=?`, [ids.trash]);
ids.legacy = 'legacy-1'; // a row from before Decision 212: the file's bytes in the body
await insertEntry(db, { id: ids.legacy, type: 'file', label: 'Vault item', is_private: 1,
  encrypted_body: await encryptPrivateNote(key, JSON.stringify({ fileData: legacy }), fieldAad(ids.legacy, 'body')),
  encrypted_label: await encryptPrivateNote(key, 'Very old', fieldAad(ids.legacy, 'label')) });
await db.run(`INSERT INTO meta VALUES ('vault_note_draft', ?)`, [await encryptPrivateNote(key, 'half typed', 'draft|vault_note_draft')]);
await db.run(`INSERT INTO meta VALUES ('vault_form_draft_money', ?)`, [await encryptPrivateNote(key, 'half money', 'draft|vault_form_draft_money')]);
const stamps = () => sql.prepare('SELECT id, updated_at, created_at FROM entries ORDER BY id').all().map((r) => `${r.id}:${r.updated_at}:${r.created_at}`).join();
const before = stamps();

const entryRows = () => sql.prepare('SELECT * FROM entries WHERE is_private=1').all();
async function intact(label) {
  const load = async (id) => loadVaultEntryContent(db, key, id);
  const a = await load(ids.note), m = await load(ids.money), v = await load(ids.voice), t = await load(ids.trash), l = await load(ids.legacy);
  ok(`${label} note`, a.content.text === 'secret words' && a.row.label === 'Bank' && (await decryptPrivateNote(key, a.row.encrypted_description, fieldAad(ids.note, 'desc'))) === 'd1');
  ok(`${label} money`, m.content.money?.amount === 50 && m.row.label === 'Rent');
  ok(`${label} files`, v.content.fileData === b64(big) && t.content.fileData === b64(bytes(200, 9)) && t.content.ocrText === 'ocr here' && l.content.fileData === legacy);
  for (const [name, text] of [['vault_note_draft', 'half typed'], ['vault_form_draft_money', 'half money']]) {
    const value = sql.prepare('SELECT value FROM meta WHERE key=?').get(name).value;
    ok(`${label} draft`, (await decryptPrivateNote(key, value, `draft|${name}`)) === text);
  }
}
async function allAt(label, level) {
  for (const r of entryRows()) {
    for (const col of ['encrypted_label', 'encrypted_description', 'encrypted_meta', 'encrypted_body']) if (r[col]) ok(`${label} ${col} form`, fieldLevel(r[col]) === level);
    if (r.file_path) ok(`${label} file form`, fileLevel(r) === level && files.has(r.file_path));
  }
  for (const d of sql.prepare(`SELECT value FROM meta WHERE key LIKE '%draft%'`).all()) ok(`${label} draft form`, fieldLevel(d.value) === level);
  const voice = entryRows().find((r) => r.id === ids.voice);
  const onDisk = files.get(voice.file_path);
  ok(`${label} disk`, level === 0 ? same(onDisk, big) : onDisk.indexOf(Buffer.from(big.slice(0, 64))) < 0);
  const stored = [...files.keys()].filter((k) => k.startsWith('files/')).sort().join();
  const used = sql.prepare('SELECT file_path FROM entries WHERE file_path IS NOT NULL').all().map((r) => r.file_path).sort().join();
  ok(`${label} nothing left over`, stored === used);
}
const change = async (level, opts) => { await chooseVaultLevel(db, key, level); return runLevelPass(db, key, opts); };

await buildVaultIndex(db, key);
await putVaultThumb(db, key, { id: ids.trash, filePath: 'x' }, 'data:x');
await intact('start');
let from = 1;
for (const to of [2, 3, 0, 1, 0, 3, 2, 1, 2, 0, 2, 1]) {
  const label = `${from}>${to}`;
  clearVaultIndex();
  const r = await change(to);
  ok(`${label} done`, r.finished && r.unreadable === 0 && !(await levelPassPending(db)) && (await storedVaultLevel(db)) === to);
  ok(`${label} caches gone`, ![...files.keys()].some((k) => k.startsWith('vthumbs/')) && !sql.prepare(`SELECT 1 FROM meta WHERE key='vault_index_blob'`).get());
  await allAt(label, to);
  await intact(label);
  const index = await buildVaultIndex(db, key);
  ok(`${label} index`, index.length === 5 && index.find((e) => e.id === ids.note).label === 'Bank' && index.find((e) => e.id === ids.voice).sizeBytes === 1000);
  from = to;
}
ok('timestamps kept', stamps() === before);
clearVaultIndex();

// Cut short between items, then resumed, for every number of items done.
for (const to of [0, 3]) {
  for (let stop = 0; stop <= 6; stop++) {
    await change(1);
    let seen = 0;
    const r = await change(to, { alive: () => seen++ < stop });
    ok(`stop ${to}/${stop} pending`, !r.finished && await levelPassPending(db));
    await intact(`stop ${to}/${stop}`);
    const again = await runLevelPass(db, key);
    ok(`stop ${to}/${stop} resumed`, again.finished);
    await allAt(`stop ${to}/${stop}`, to);
  }
}
// A failed write, update or removal.
for (const to of [0, 2, 1]) {
  for (const [what, set] of [['write', (v) => { failAppend = v; }], ['update', (v) => { failUpdate = v; }]]) {
    await change(to === 1 ? 2 : 1);
    set(true);
    let threw = false;
    try { await change(to); } catch { threw = true; }
    set(false);
    ok(`${what} ${to} stops`, threw && await levelPassPending(db));
    await intact(`${what} ${to}`);
    await runLevelPass(db, key);
    await allAt(`${what} ${to} after`, to);
    await intact(`${what} ${to} after`);
  }
  await change(to === 1 ? 2 : 1);
  failRemove = true;
  await change(to);
  failRemove = false;
  await chooseVaultLevel(db, key, to);
  await runLevelPass(db, key);
  await intact(`remove ${to}`);
  await allAt(`remove ${to}`, to);
}
// A file that cannot be read stays as it is; the rest is converted.
await change(1);
const voiceRow = () => entryRows().find((r) => r.id === ids.voice);
const good = Buffer.from(files.get(voiceRow().file_path));
files.get(voiceRow().file_path)[40] ^= 1;
const damaged = await change(3);
ok('unreadable counted', damaged.finished && damaged.unreadable === 1 && fileLevel(voiceRow()) === 1);
files.set(voiceRow().file_path, good);
await chooseVaultLevel(db, key, 3); await runLevelPass(db, key);
await allAt('repaired', 3);
// The app died twice on one item: it is left, the rest is converted, and a fresh choice tries it again.
await change(1);
await chooseVaultLevel(db, key, 3);
await db.run(`INSERT OR REPLACE INTO meta VALUES ('vault_level_trying', ?)`, [JSON.stringify({ [ids.voice]: 2 })]);
const skipped = await runLevelPass(db, key);
ok('died twice: left', skipped.finished && skipped.unreadable === 1 && fileLevel(voiceRow()) === 1);
await intact('died twice');
await change(3);
await allAt('tried again', 3);
// Progress: the bar of the item in hand only moves forward, and stays within 0 to 1.
await change(1);
const seenParts = [];
await change(3, { onProgress: (p) => seenParts.push(p) });
ok('progress within', seenParts.every((p) => p.part >= 0 && p.part <= 1.000001 && p.done <= p.total));
ok('progress forward', seenParts.every((p, i) => !i || p.done > seenParts[i - 1].done || p.part >= seenParts[i - 1].part - 1e-9));
ok('progress moves inside a large item', seenParts.filter((p) => p.part > 0.1 && p.part < 0.9).length > 5);
// A new key from the same Vault key reads every form.
await change(0);
key = await vmkToKey(vmk, await storedVaultLevel(db));
await intact('reopened at Off');

// Move at Off: into the Vault plain, out of it encrypted.
const homeFile = await saveBytes(bytes(500, 11));
await insertEntry(db, { id: 'h1', type: 'pdf', label: 'Deed', file_path: homeFile.path, file_key: homeFile.fileKey, extension: 'pdf' });
const inVault = await moveToVault(db, key, 'h1');
const moved = entryRows().find((r) => r.id === inVault);
ok('to vault at Off is plain', fileLevel(moved) === 0 && same(files.get(moved.file_path), bytes(500, 11)));
const home = await moveToHome(db, key, inVault);
const h = sql.prepare('SELECT * FROM entries WHERE id=?').get(home);
ok('home is encrypted', fileLevel(h) === 1 && h.file_key.length > 40 && same(await readBytes(h), bytes(500, 11)) && files.get(h.file_path).indexOf(Buffer.from(bytes(64, 11))) < 0 && !files.has(moved.file_path));
for (const level of [1, 3]) {
  await change(level);
  const back = await moveToVault(db, key, (await db.query(`SELECT id FROM entries WHERE is_private=0 AND type='pdf'`)).values[0].id);
  ok(`to vault at ${level}`, fileLevel(entryRows().find((r) => r.id === back)) === level);
  await moveToHome(db, key, back);
}
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
