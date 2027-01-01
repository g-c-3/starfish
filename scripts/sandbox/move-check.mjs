// move.js, fileactions.js, vault.js and the Move flow of app.js after their messages moved to the table (Decision 660): the outcome of moveToVault and
// moveToHome (the message, the writes made) over every refusal and failure, compared with the previous move.js with db.js, vault.js, crypto.js and files.js
// stubbed; and every text of the Move dialogs and toasts compared with the previous wording. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/move-check.mjs <previous move.js> <previous app.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';

const [prevMove, prevApp] = process.argv.slice(2);
if (!prevMove || !prevApp) { console.log('usage: node scripts/sandbox/move-check.mjs <previous move.js> <previous app.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-'));
const M = () => globalThis.__m;
const stubs = {
  './db.js': `export const insertEntry = async (db, r) => { globalThis.__m.log.push(['insert', r.type, r.label]); };
export const permanentlyDeleteEntry = async (db, id) => { globalThis.__m.log.push(['delete', id]); };`,
  './vault.js': `export const saveVaultEntry = async (db, key, o) => { globalThis.__m.log.push(['saveVault', o.type, o.label]); return 'cid'; };
export const loadVaultEntryContent = async (db, key, id, o) => { const l = globalThis.__m.loaded; if (l instanceof Error) throw l; return l; };
export const vaultRowLabel = async (key, r) => r.label;`,
  './crypto.js': `export const decryptPrivateNote = async (k, v) => v; export const fieldAad = () => 'aad'; export const toBase64 = (b) => 'b64'; export const fromBase64 = () => new Uint8Array(0);`,
  './files.js': `export const initFiles = () => {}; export const readBytes = async () => { const e = globalThis.__m.readErr; if (e !== undefined) throw e; return new Uint8Array([1]); };
export const saveBase64 = async () => ({ path: 'p', fileKey: 'k' }); export const removeFile = async (r) => { if (globalThis.__m.logRemove) globalThis.__m.log.push(['removeFile', r.file_path]); };
export const fitsVault = () => globalThis.__m.fits !== false; export const fileLevel = () => 1; export const homeLevel = async () => 1; export const copyToHome = async () => ({ path: 'h', fileKey: 'k' }); export const copyToVault = async () => { const e = globalThis.__m.copyErr; if (e !== undefined) throw e; return { path: 'copy', fileKey: 'L2.k' }; }; export const keysMatch = async () => true;
export const rewrapForVault = async () => { const e = globalThis.__m.wrapErr; if (e !== undefined) throw e; return 'wk'; }; export const rewrapForHome = async () => 'hk';`,
};
const plugin = { name: 'stubs', setup(b) {
  b.onResolve({ filter: /^\.\/(db|vault|crypto|files)\.js$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.path], loader: 'js', resolveDir: process.cwd() }));
} };
const build = async (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, plugins: [plugin], logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prevMove, 'old'), B = await build('src/js/move.js', 'new');
const j = (v) => JSON.stringify(v);
const mkDb = (rows) => ({ async query(sql) { const m = globalThis.__m;
    if (/FROM tags/.test(sql)) return { values: [] };
    if (/is_private=0/.test(sql)) return { values: m.home ? [m.home] : [] };
    if (/is_private=1/.test(sql)) return { values: m.vault ? [m.vault] : [] };
    if (/SELECT id FROM tags/.test(sql)) return { values: [{ id: 1 }] };
    return { values: [] }; }, async run(sql) { globalThis.__m.log.push(['run', sql.slice(0, 24)]); } });
const run = async (Mod, f, mock) => { globalThis.__m = { log: [], ...mock }; let out;
  try { out = 'ok ' + j(await f(Mod, mkDb())); } catch (e) { out = `throw ${e.message}`; } return `${out} | ${j(globalThis.__m.log)}`.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '<uuid>'); };
const base = { id: 'h1', type: 'note', label: 'L', body_text: 'hello', description: '', created_at: 1, updated_at: 2, is_private: 0 };
const vrow = (o) => ({ id: 'v1', type: 'note', label: 'L', encrypted_label: null, encrypted_description: null, deleted_at: null, created_at: 1, updated_at: 2, ...o });
const reached = new Set();
const errs = [new Error('boom.'), new Error('plain'), 'text', { message: 'obj msg.' }, undefined];
const toVault = [
  ['no key', null, { home: base }], ['not found', 'K', {}], ['expense', 'K', { home: { ...base, type: 'expense' } }],
  ['reminder no time', 'K', { home: { ...base, type: 'reminder', fire_at: null } }], ['location none', 'K', { home: { ...base, type: 'location', latitude: null, longitude: 3 } }],
  ['money none', 'K', { home: { ...base, type: 'money', money_json: null } }], ['file no path', 'K', { home: { ...base, type: 'pdf', file_path: null } }],
  ['note mismatch', 'K', { home: base, loaded: { row: vrow({ label: 'L' }), content: { text: 'other' } } }],
  ['note label mismatch', 'K', { home: base, loaded: { row: vrow({ label: 'X' }), content: { text: 'hello' } } }],
  ['note ok', 'K', { home: base, loaded: { row: vrow({ label: 'L' }), content: { text: 'hello' } } }],
  ['reminder ok', 'K', { home: { ...base, type: 'reminder', fire_at: 5, repeat_rule: null, body_text: null }, loaded: { row: vrow({ type: 'reminder', fire_at: 5, repeat_rule: null }), content: { text: '' } } }],
];
for (const [label, key, mock] of toVault) { const f = (Mod, db) => Mod.moveToVault(db, key, 'h1'); const a = await run(A, f, mock), b = await run(B, f, mock); same(`toVault ${label}`, a, b); reached.add(b.split(' | ')[0]); }
for (const e of errs) for (const [label, extra] of [['keyed file', { file_key: 'fk' }], ['plain file', {}]]) {
  const mock = { home: { ...base, type: 'pdf', file_path: 'f/p', ...extra }, wrapErr: e, readErr: e };
  const f = (Mod, db) => Mod.moveToVault(db, 'K', 'h1'); const a = await run(A, f, mock), b = await run(B, f, mock); same(`toVault ${label} ${j(e)}`, a, b); reached.add(b.split(' | ')[0]); }
// A Home file that does not fit the Vault's level is written again (Decision 981): the original goes only after the copy checks out.
const above = async (label, mock, want, has, hasNot) => { const out = await run(B, (Mod, db) => Mod.moveToVault(db, 'K', 'h1'), { home: { ...base, type: 'pdf', file_path: 'f/p', file_key: 'fk' }, fits: false, logRemove: true, ...mock });
  n++; if (!out.startsWith(want) || has.some((x) => !out.includes(x)) || hasNot.some((x) => out.includes(x))) { fails++; console.log(`FAIL above ${label}\n  ${out}`); } };
await above('moved', { loaded: null, vault: { ...vrow({ type: 'pdf' }), file_path: 'copy' } }, 'ok "cid"', ['["delete","h1"]'], ['removeFile']);
await above('copy fails', { copyErr: new Error('disk full') }, 'throw', [], ['saveVault', 'delete']);
await above('copy not stored', { vault: { ...vrow({ type: 'pdf' }), file_path: 'other' } }, 'throw', ['["delete","cid"]'], ['["delete","h1"]']);
const toHome = [
  ['no key', null, {}], ['deleted', 'K', { loaded: { row: vrow({ deleted_at: 9 }), content: {} } }], ['expense', 'K', { loaded: { row: vrow({ type: 'expense' }), content: {} } }],
  ['reminder no time', 'K', { loaded: { row: vrow({ type: 'reminder', fire_at: null }), content: {} } }], ['location none', 'K', { loaded: { row: vrow({ type: 'location' }), content: {} } }],
  ['money none', 'K', { loaded: { row: vrow({ type: 'money' }), content: {} } }], ['file no bytes', 'K', { loaded: { row: vrow({ type: 'image', file_path: null }), content: {} } }],
  ['note mismatch', 'K', { loaded: { row: vrow({}), content: { text: 'hello' } }, home: { ...base, id: 'x', label: 'Z' } }],
  ['note ok', 'K', { loaded: { row: vrow({}), content: { text: 'hello' } }, home: { ...base, id: 'x', body_text: 'hello', description: null, extension: null, auto_category: null } }],
];
for (const [label, key, mock] of toHome) { const f = (Mod, db) => Mod.moveToHome(db, key, 'v1'); const a = await run(A, f, mock), b = await run(B, f, mock); same(`toHome ${label}`, a, b); reached.add(b.split(' | ')[0]); }
for (const e of [new Error('unreadable'), 'str']) { const f = (Mod, db) => Mod.moveToHome(db, 'K', 'v1'); const mock = { loaded: e instanceof Error ? e : { row: vrow({}), content: {} } }; if (e instanceof Error) { const a = await run(A, f, mock), b = await run(B, f, mock); same('toHome load error', a, b); } }
console.log('outcomes reached:\n ' + [...reached].filter((x) => x.startsWith('throw')).join('\n '));

// App flow texts: the previous wording, built the way the previous code built it.
const { t, tn } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/i18n.js')));
const NOTE = ' The Vault is locked, so you will unlock it next.';
const V1 = 'It is encrypted under your Vault PIN and removed from Home, including Home search and label suggestions. It does not go to the trash.';
const H1 = 'It leaves the Vault. Its name and text become searchable in Home, and it is no longer under the Vault PIN. It does not go to the trash.';
for (const rem of [false, true]) for (const locked of [false, true]) {
  const old = V1 + (rem ? ' Its notification will read Vault Reminder.' : '') + (locked ? NOTE : '');
  same(`single vault text rem=${rem} locked=${locked}`, old, t(rem ? (locked ? 'js.move.ask_vault_text_reminder_locked' : 'js.move.ask_vault_text_reminder') : (locked ? 'js.move.ask_vault_text_locked' : 'js.move.ask_vault_text')));
}
same('single home text', H1, t('js.move.ask_home_text')); same('single home text reminder', H1 + ' Its notification will show its name.', t('js.move.ask_home_text_reminder'));
same('titles', 'Move to the Vault?|Move to Home?|Unlock and move|Move|Cancel', [t('js.move.ask_vault_title'), t('js.move.ask_home_title'), t('js.move.unlock_and_move'), t('js.move.move'), t('js.move.cancel')].join('|'));
const V2 = 'They are encrypted under your Vault PIN and removed from Home, including Home search and label suggestions. They do not go to the trash. Reminders will read Vault Reminder.';
same('bulk vault text', V2, t('js.move.ask_vault_many_text')); same('bulk vault text locked', V2 + NOTE, t('js.move.ask_vault_many_text_locked'));
same('bulk home text', 'They leave the Vault. Names and text become searchable in Home, and they are no longer under the Vault PIN. They do not go to the trash. Reminders will show their names.', t('js.move.ask_home_many_text'));
for (const c of [1, 2, 3, 10, 101]) {
  same(`bulk vault title ${c}`, `Move ${c} item${c > 1 ? 's' : ''} to the Vault?`, tn('js.move.ask_vault_many_title', c));
  same(`bulk home title ${c}`, `Move ${c} item${c > 1 ? 's' : ''} to Home?`, tn('js.move.ask_home_many_title', c));
  same(`unlock many ${c}`, `Enter your Vault PIN to move ${c} item${c > 1 ? 's' : ''}.`, tn('js.move.unlock_many', c));
}
same('unlock one', 'Enter your Vault PIN to move this item.', t('js.move.unlock_one'));
same('toasts', 'The Vault locked. Nothing was moved.|Moving…|Moving 2 of 5…|Moved to the Vault|Moved to Home', [t('js.move.locked_nothing_moved'), t('js.move.moving'), t('js.move.moving_progress', { i: 2, n: 5 }), t('js.move.moved_vault'), t('js.move.moved_home')].join('|'));
for (const toVault of [true, false]) {
  const p = 'no alarm';
  same(`notify ${toVault}`, `${toVault ? 'Moved to the Vault' : 'Moved to Home'}, but its notification could not be updated: ${p}`, t(toVault ? 'js.move.moved_vault_notify' : 'js.move.moved_home_notify', { problem: p }));
  same(`sum moved ${toVault}`, `3 moved ${toVault ? 'to the Vault' : 'to Home'}`, t(toVault ? 'js.move.sum_moved_vault' : 'js.move.sum_moved_home', { moved: 3 }));
}
same('not moved', 'Not moved: boom. The original is unchanged.', t('js.move.not_moved', { reason: 'boom' }));
same('summary parts', '2 not moved (bad), left where they were|1 cannot be moved|a reminder notification could not be updated: x', [t('js.move.sum_failed', { failed: 2, error: 'bad' }), t('js.move.sum_skipped', { skipped: 1 }), t('js.move.sum_notify', { problem: 'x' })].join('|'));

// The old sentences are gone from the new files; every other use is a key. The previous app.js held them, so the check means something.
const oldApp = fs.readFileSync(prevApp, 'utf8');
for (const s of ["'Vault locked'", "'Move to the Vault?'", 'Nothing was moved', 'The original is unchanged', 'LOCKED_NOTE', "'Moving…'"]) { same(`previous app.js held ${s}`, 'true', String(oldApp.includes(s))); same(`app.js no longer holds ${s}`, 'false', String(fs.readFileSync('src/js/app.js', 'utf8').includes(s))); }
for (const [f, s] of [['fileactions.js', "'Entry not found'"], ['fileactions.js', "'This entry has no readable amount.'"], ['fileactions.js', "'This entry has no readable coordinates.'"], ['vault.js', "'This entry has no file.'"], ['move.js', "new Error('Vault locked')"]]) same(`${f} no longer holds ${s}`, 'false', String(fs.readFileSync(`src/js/${f}`, 'utf8').includes(s)));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = ['move.js', 'fileactions.js', 'vault.js', 'app.js'].map((f) => fs.readFileSync(`src/js/${f}`, 'utf8')).join('\n');
const used = new Set([...src.matchAll(/'(js\.move\.[a-z_.]+)'/g)].map((m) => m[1].replace(/\.(one|other)$/, '')));
const bases = new Set(Object.keys(EN).filter((k) => k.startsWith('js.move.')).map((k) => k.replace(/\.(one|other)$/, '')));
same('every table key used', '', [...bases].filter((k) => !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => !bases.has(k)).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
