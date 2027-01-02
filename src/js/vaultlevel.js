// vaultlevel.js — the Vault's encryption level and the pass that rewrites the Vault to it (Decision 984).
// The level and a "pending" mark are stored before anything is rewritten; new writes use the level at once. The pass converts
// what is not at the level: each entry in one UPDATE, a file written again, read back and compared before the row points at it.
// Every level reads every form, so a pass cut short loses nothing and runs again at the next unlock.
import { LEVELS } from './levels.js';
import { encryptPrivateNote, decryptPrivateNote, fieldAad, fieldLevel, setVaultLevel, vaultLevelOf } from './crypto.js';
import { fileLevelOf } from './filestore.js';
import { initFiles, rewriteVaultFile, rewriteHomeFile, homeLevel, fileSize, removeFile, removePath, listPaths } from './files.js';

const LEVEL_KEY = 'vault_level', PENDING_KEY = 'vault_level_pending', JOURNAL_KEY = 'vault_level_files', TRYING_KEY = 'vault_level_trying'; // meta rows, not in backups
const MAX_TRIES = 2; // the app dying this often on one item (a file too large for the phone) leaves it as it is
const FIELDS = [['encrypted_label', 'label'], ['encrypted_description', 'desc'], ['encrypted_meta', 'meta'], ['encrypted_body', 'body']];

const draftAad = (name) => `draft|${name}`; // as app.js binds a Vault draft (Decision 980)
const rows = async (db, sql, params = []) => (await db.query(sql, params)).values || [];
const getMeta = async (db, key) => (await rows(db, `SELECT value FROM meta WHERE key=?`, [key]))[0]?.value;
const setMeta = (db, key, value) => db.run(`INSERT INTO meta (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, [key, value]);

async function storedVaultLevel(db) {
  const v = await getMeta(db, LEVEL_KEY);
  return v != null && Object.values(LEVELS).includes(Number(v)) ? Number(v) : LEVELS.good;
}
const levelPassPending = async (db) => (await getMeta(db, PENDING_KEY)) === '1';
const markLevelPass = (db) => setMeta(db, PENDING_KEY, '1');
// The new level, for this key from now on. The pending mark goes in first: a level never stands without it.
async function chooseVaultLevel(db, key, level) {
  await markLevelPass(db);
  await setMeta(db, TRYING_KEY, '{}'); // a fresh choice tries every item again
  await setMeta(db, LEVEL_KEY, String(level));
  setVaultLevel(key, level);
}
const forgetVaultLevel = (db) => db.run(`DELETE FROM meta WHERE key IN (?,?,?,?)`, [LEVEL_KEY, PENDING_KEY, JOURNAL_KEY, TRYING_KEY]); // a new Vault

// The files of rewrites not yet tidied: old and new paths. Whichever no entry points at is removed, and a removal that did not
// happen stays listed for the next time (a plain file from Off must not be left behind).
async function readJournal(db, journal) {
  try { return JSON.parse((await getMeta(db, journal)) || '[]'); } catch { return []; } // damaged: nothing to remove
}
const noteFiles = async (db, journal, ...paths) => setMeta(db, journal, JSON.stringify([...new Set([...(await readJournal(db, journal)), ...paths])]));
async function sweepJournal(db, journal = JOURNAL_KEY) {
  const paths = await readJournal(db, journal);
  if (!paths.length) return;
  const loose = [];
  for (const path of paths) {
    if (!(await rows(db, `SELECT id FROM entries WHERE file_path=?`, [path])).length) { await removeFile({ file_path: path }); loose.push(path); }
  }
  const there = new Set((await listPaths('files')).map((name) => `files/${name}`));
  await setMeta(db, journal, JSON.stringify(loose.filter((path) => there.has(path))));
}

// An unreadable value stays as it is and is counted. A failed write throws: the pass stays pending.
async function convertEntry(db, key, level, id, onFile) {
  const row = (await rows(db, `SELECT * FROM entries WHERE id=? AND is_private=1`, [id]))[0];
  if (!row) return 0; // removed since the list was read
  let unreadable = 0;
  const set = {};
  for (const [col, name] of FIELDS) {
    const v = row[col];
    if (!v || fieldLevel(v) === level) continue;
    let plain;
    try { plain = await decryptPrivateNote(key, v, fieldAad(id, name)); } catch { unreadable++; continue; }
    set[col] = await encryptPrivateNote(key, plain, fieldAad(id, name));
  }
  let saved = null;
  if (row.file_path && row.file_key && fileLevelOf(row.file_key) !== level) {
    try {
      saved = await rewriteVaultFile(key, row, (path) => noteFiles(db, JOURNAL_KEY, row.file_path, path), onFile);
      set.file_path = saved.path;
      set.file_key = saved.fileKey;
    } catch (err) { if (!err?.source) throw err; unreadable++; }
  }
  const cols = Object.keys(set);
  if (cols.length) {
    try { await db.run(`UPDATE entries SET ${cols.map((c) => `${c}=?`).join(',')} WHERE id=?`, [...cols.map((c) => set[c]), id]); }
    catch (err) { if (saved) await sweepJournal(db).catch(() => {}); throw err; }
  }
  if (saved) await sweepJournal(db);
  return unreadable;
}

// Unfinished Vault drafts are Vault text too.
async function convertDrafts(db, key, level) {
  let unreadable = 0;
  for (const { key: name, value } of await rows(db, `SELECT key, value FROM meta WHERE key LIKE 'vault\\_%draft%' ESCAPE '\\'`)) {
    if (!value || fieldLevel(value) === level) continue;
    let plain;
    try { plain = await decryptPrivateNote(key, value, draftAad(name)); } catch { unreadable++; continue; }
    await setMeta(db, name, await encryptPrivateNote(key, plain, draftAad(name)));
  }
  return unreadable;
}

// How often the app went away while each item was being converted.
async function readTries(db) {
  try { return JSON.parse((await getMeta(db, TRYING_KEY)) || '{}'); } catch { return {}; } // damaged: counts from zero
}

// One bar for the whole pass (Decisions 986, 991): an item weighs its file's bytes plus what any item costs.
const ITEM_COST = 64 * 1024, FILE_COST = 1024 * 1024;
async function passMeter(items, onProgress) {
  const weights = [];
  for (const item of items) weights.push(item.file_path ? FILE_COST + await fileSize(item) : ITEM_COST);
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const before = [0];
  for (const w of weights) before.push(before[before.length - 1] + w);
  return (done, part) => onProgress?.({ done, total: items.length, part, all: done >= items.length ? 1 : (before[done] + part * weights[done]) / total });
}

let running = null;
const levelPassRunning = () => !!running;
// -> { finished, unreadable }. alive() false (the Vault locked) stops between entries. Throws when a write fails.
function runLevelPass(db, key, { onProgress, alive = () => true } = {}) {
  if (running) return running;
  running = (async () => {
    initFiles(db);
    const level = vaultLevelOf(key);
    await sweepJournal(db);
    const items = await rows(db, `SELECT id, file_path, file_key FROM entries WHERE is_private=1`); // the Vault Trash too
    const ids = items.map((r) => r.id);
    const report = await passMeter(items, onProgress);
    let unreadable = 0, done = 0;
    for (const id of ids) {
      if (!alive()) return { finished: false, unreadable };
      report(done, 0);
      done++;
      const tries = await readTries(db);
      if (tries[id] >= MAX_TRIES) { unreadable++; continue; }
      await setMeta(db, TRYING_KEY, JSON.stringify({ ...tries, [id]: (tries[id] || 0) + 1 }));
      const item = done - 1;
      try { unreadable += await convertEntry(db, key, level, id, (part) => report(item, part)); }
      finally { // an error that returns is not a death
        const after = await readTries(db);
        delete after[id];
        await setMeta(db, TRYING_KEY, JSON.stringify(after));
      }
    }
    if (!alive()) return { finished: false, unreadable };
    unreadable += await convertDrafts(db, key, level);
    // Caches hold copies of Vault text and pictures: dropped, and made again at the new level.
    await db.run(`DELETE FROM meta WHERE key IN ('vault_index_blob','vault_text_blob')`);
    for (const name of await listPaths('vthumbs')) await removePath(`vthumbs/${name}`);
    await setMeta(db, PENDING_KEY, '0');
    report(ids.length, 0);
    return { finished: true, unreadable };
  })().finally(() => { running = null; });
  return running;
}

// ---- Home files (Decision 990): the same pass over every Home file, Trash included. Typed text is not covered (Decision 995).
// Rows with no file_key are plain files from before per-file encryption: migratePlainFiles writes those, at the level.
const HOME_PENDING = 'home_level_pending', HOME_JOURNAL = 'home_level_files';
const storedHomeLevel = (db) => { initFiles(db); return homeLevel(); };
const homePassPending = async (db) => (await getMeta(db, HOME_PENDING)) === '1';
async function chooseHomeLevel(db, level) {
  await setMeta(db, HOME_PENDING, '1'); // first: a level never stands without it
  await setMeta(db, 'home_level', String(level));
}
let homeRunning = null;
// -> { finished, unreadable }. alive() false (the app locked) stops between files. Throws when a write fails.
function runHomeLevelPass(db, { onProgress, alive = () => true } = {}) {
  if (homeRunning) return homeRunning;
  homeRunning = (async () => {
    initFiles(db);
    const level = await homeLevel();
    await sweepJournal(db, HOME_JOURNAL);
    const todo = (await rows(db, `SELECT id, file_path, file_key FROM entries WHERE is_private=0 AND file_path IS NOT NULL AND file_key IS NOT NULL`))
      .filter((r) => fileLevelOf(r.file_key) !== level);
    let unreadable = 0;
    const report = await passMeter(todo, onProgress);
    for (let done = 0; done < todo.length; done++) {
      if (!alive()) return { finished: false, unreadable };
      const step = (part) => report(done, part);
      step(0);
      // Read again: the entry may have been removed or moved since the list.
      const row = (await rows(db, `SELECT id, file_path, file_key FROM entries WHERE id=? AND is_private=0`, [todo[done].id]))[0];
      if (!row?.file_path || !row.file_key || fileLevelOf(row.file_key) === level) continue;
      let saved;
      try { saved = await rewriteHomeFile(row, (path) => noteFiles(db, HOME_JOURNAL, row.file_path, path), step); }
      catch (err) { if (!err?.source) throw err; unreadable++; continue; }
      try { await db.run(`UPDATE entries SET file_path=?, file_key=? WHERE id=?`, [saved.path, saved.fileKey, row.id]); }
      finally { await sweepJournal(db, HOME_JOURNAL); }
    }
    report(todo.length, 0);
    await setMeta(db, HOME_PENDING, '0');
    return { finished: true, unreadable };
  })().finally(() => { homeRunning = null; });
  return homeRunning;
}

export { storedHomeLevel, homePassPending, chooseHomeLevel, runHomeLevelPass };
export { storedVaultLevel, levelPassPending, markLevelPass, chooseVaultLevel, forgetVaultLevel, runLevelPass, levelPassRunning };
