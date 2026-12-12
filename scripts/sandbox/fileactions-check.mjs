// fileactions.js after its texts moved to the table (Decision 662): the text Share and Download hand out for a location, a reminder and a money entry
// (Home and Vault, with and without a note, every loan line), the lock refusals of Share, Download and Edit, the bulk-action refusal and Entry not found,
// compared character for character with the previous module. The plugins and the other modules are stubs. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/fileactions-check.mjs <previous fileactions.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/fileactions-check.mjs <previous fileactions.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fa-'));
const stubs = {
  '@capacitor/filesystem': `export const Directory = { ExternalStorage: 'EXT' };
export const Filesystem = { async stat() { throw new Error('none'); }, async writeFile(o) { globalThis.__m.log.push(['write', o.path, o.data]); } };`,
  '@capacitor/share': `export const Share = { async share(o) { globalThis.__m.log.push(['share', o.text ?? null, o.title]); } };`,
  './backup.js': `export const ENTRY_CATEGORIES = { notes: (e) => e.type === 'note' && !e.is_private, reminders: (e) => e.type === 'reminder' && !e.is_private, locations: (e) => e.type === 'location' && !e.is_private, money: (e) => e.type === 'money' && !e.is_private, expenses: (e) => e.type === 'expense', private_vault: (e) => e.is_private === 1 };
export const FILE_BEARING_CATEGORIES = new Set(['voice', 'images', 'pdfs', 'files']);`,
  './vault.js': `export const loadVaultEntryContent = async () => globalThis.__m.loaded; export const saveVaultEntry = async () => 'x'; export const updateVaultFileContent = async () => {};
export const base64ToBlobUrl = () => 'blob:x'; export const buildVaultPlaintext = () => '';`,
  './db.js': `export const VAULT_PLACEHOLDER_LABEL = 'Vault item'; export const softDelete = async () => {}; `,
  './files.js': `export const initFiles = () => {}; export const readBase64 = async () => ''; export const fileSize = async () => 0;`,
  './fileopen.js': `export const plainUriFor = async () => 'file:///x'; export const mimeForExtension = () => '*/*';`,
  './reminders.js': `export const repeatLabel = (r) => 'RPT:' + r;`,
  './notestyle.js': `export const plainNoteText = (t) => t || '';`,
  './crypto.js': `export const decryptPrivateNote = async (k, v) => v; export const encryptPrivateNote = async (k, v) => v; export const fieldAad = () => 'aad';`,
};
const re = /^(@capacitor\/(filesystem|share)|\.\/(backup|vault|db|files|fileopen|reminders|notestyle|crypto)\.js)$/;
const plugin = { name: 'stubs', setup(b) {
  b.onResolve({ filter: re }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.path], loader: 'js', resolveDir: process.cwd() }));
} };
const build = async (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, plugins: [plugin], logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
// The previous module reads the loan helpers that Decision 758 removed from money.js: its loan block is cut out, nothing else changes.
const prevSrc = fs.readFileSync(prev, 'utf8'); const cutFrom = prevSrc.indexOf('  if (Money.isLoan(d)) {'), cutTo = prevSrc.indexOf("  return lines.join('\\n');", cutFrom);
const prevFile = path.join(tmp, 'prev-fileactions.js'); fs.writeFileSync(prevFile, cutFrom < 0 ? prevSrc : prevSrc.slice(0, cutFrom) + prevSrc.slice(cutTo));
const A = await build(prevFile, 'old'), B = await build('src/js/fileactions.js', 'new');
const Money = await import(pathToFileURL(path.join(process.cwd(), 'src/js/money.js')));
const j = (v) => JSON.stringify(v);
const dbOf = (row) => ({ async query() { return { values: row ? [row] : [] }; }, async run() { globalThis.__m.log.push(['run']); } });
const run = async (Mod, f, row, mock) => { globalThis.__m = { log: [], ...mock }; let out; try { out = 'ok ' + j(await f(Mod, dbOf(row))); } catch (e) { out = 'throw ' + e.message; } return `${out} | ${j(globalThis.__m.log)}`; };
const T = Date.UTC(2026, 4, 17, 9, 30);
const home = { id: 'e1', is_private: 0, label: 'Item', description: '', created_at: T, updated_at: T, extension: null };
const loan = (extra = {}) => { const r = Money.normalize({ kind: 'topay', amount: 100000, person: 'Sam', method: 'UPI', due: T + 86400000, at: T, ...extra }); return Money.toJson(r.value); };
const rows = {
  'location full': { ...home, type: 'location', latitude: 12.5, longitude: 77.25, description: 'by the gate' },
  'location no note': { ...home, type: 'location', latitude: 12.5, longitude: 77.25 }, 'location no coords': { ...home, type: 'location', latitude: null, longitude: null },
  'reminder open': { ...home, type: 'reminder', fire_at: T, repeat_rule: 'daily', description: 'bring it' }, 'reminder done': { ...home, type: 'reminder', fire_at: T, repeat_rule: null, completed_at: T + 5000 },
  'money upcoming': { ...home, type: 'money', money_json: loan(), description: 'back soon' }, 'money upcoming done': { ...home, type: 'money', money_json: loan({ method: '', doneAt: T + 1000 }) },
  'money spent': { ...home, type: 'money', money_json: Money.toJson(Money.normalize({ kind: 'spent', amount: 2500, category: 'Food', at: T }).value) },
  'money unreadable': { ...home, type: 'money', money_json: null }, 'expense': { ...home, type: 'expense', amount: 12.5, expense_category: 'fuel', description: 'trip' }, 'note': { ...home, type: 'note', body_text: 'hello' },
};
const reached = new Set();
for (const [label, row] of Object.entries(rows)) for (const [an, f] of [['share', (M, db) => M.shareEntry(db, 'e1')], ['download', (M, db) => M.downloadPlain(db, 'e1')]]) {
  const a = await run(A, f, row), b = await run(B, f, row); same(`${an} ${label}`, a, b); reached.add(b.slice(0, 300)); }
const vrow = (type) => ({ ...home, is_private: 1, type, label: 'Vault item', encrypted_description: 'secret note' });
const vloaded = { location: { row: { label: 'Spot' }, content: { location: { latitude: 1.5, longitude: 2.5 } } }, reminder: { row: { label: 'Rem' }, content: { text: '' } }, money: { row: { label: 'Cash' }, content: { money: Money.fromJson(loan()) } } };
for (const type of ['location', 'reminder', 'money']) for (const [an, f] of [['share', (M, db) => M.shareEntry(db, 'e1', { privateSessionKey: 'K' })], ['download', (M, db) => M.downloadPlain(db, 'e1', { privateSessionKey: 'K' })]]) {
  const row = type === 'reminder' ? { ...vrow(type), fire_at: T, repeat_rule: 'weekly' } : vrow(type); const mock = { loaded: vloaded[type] }; const a = await run(A, f, row, mock), b = await run(B, f, row, mock); same(`vault ${an} ${type}`, a, b); reached.add(b.slice(0, 300)); }
for (const type of ['location', 'money']) for (const [an, f] of [['share', (M, db) => M.shareEntry(db, 'e1', { privateSessionKey: 'K' })], ['download', (M, db) => M.downloadPlain(db, 'e1', { privateSessionKey: 'K' })]]) {
  const mock = { loaded: { row: { label: 'x' }, content: {} } }; const a = await run(A, f, vrow(type), mock), b = await run(B, f, vrow(type), mock); same(`vault ${an} ${type} unreadable`, a, b); }
const refusals = { 'share locked': (M, db) => M.shareEntry(db, 'e1'), 'download locked': (M, db) => M.downloadPlain(db, 'e1'), 'edit text locked': (M, db) => M.editEntry(db, 'e1', { text: 'x' }),
  'edit label locked': (M, db) => M.editEntry(db, 'e1', { label: 'x' }), 'edit description locked': (M, db) => M.editEntry(db, 'e1', { description: 'x' }), 'bulk unknown': (M, db) => M.runBulkAction(db, 'bogus', ['e1']) };
for (const [label, f] of Object.entries(refusals)) { const a = await run(A, f, vrow('note')), b = await run(B, f, vrow('note')); same(label, a, b); reached.add(b.slice(0, 120)); }
for (const [label, f] of Object.entries({ share: (M, db) => M.shareEntry(db, 'zz'), download: (M, db) => M.downloadPlain(db, 'zz'), edit: (M, db) => M.editEntry(db, 'zz', { label: 'x' }) })) { const a = await run(A, f, null), b = await run(B, f, null); same(`${label} not found`, a, b); }
console.log(`texts reached: ${reached.size}`);
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/fileactions.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.fileactions\.[a-z_]+)'/g)].map((m) => m[1]));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.fileactions.') && !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
