// backup-kotlin-check.mjs — backups written by backup.js, read by ArklyBackupCore.kt (Decision 996).
// Usage, from the repo root: KT_CP=<classpath> node scripts/sandbox/backup-kotlin-check.mjs [backup.js that writes]
// KT_CP: BackupHarness.kt and ArklyBackupCore.kt compiled as package t, org.json and kotlin-stdlib. Needs npm ci.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'bk-'));
const writer = resolve('src/js/_bk_writer.js');
const given = process.argv[2];
if (given) copyFileSync(given, writer); // beside the current modules, so its imports resolve
const disk = new Map();
globalThis.__disk = disk;
const STUBS = {
  '@capacitor/filesystem': `const d = globalThis.__disk; export const Directory = { Data: 'data', Documents: 'docs' };
    export const Filesystem = { writeFile: async (o) => d.set(o.path, o.data), appendFile: async (o) => d.set(o.path, d.get(o.path) + o.data),
      deleteFile: async (o) => d.delete(o.path), getUri: async () => { throw new Error('no uri'); },
      readFile: async (o) => { const b = d.get(o.path); if (!b) throw new Error('missing'); return { data: Buffer.from(b).toString('base64') }; } };`,
  '@capacitor/core': 'export const Capacitor = { convertFileSrc: (x) => x };',
  '@capacitor/device': 'export const Device = { getInfo: async () => ({}) };',
  './files.js': `const d = globalThis.__disk; export const initFiles = () => {}; export const withKey = async (r) => r;
    export const readBytes = async (r) => { const b = d.get(r.file_path); if (!b) throw new Error('missing'); return b; };
    export const readParts = async (r, p) => { const b = await readBytes(r); p?.(0.5); p?.(1); return [b.subarray(0, 100), b.subarray(100)]; };
    export const readBase64 = async (r) => Buffer.from(await readBytes(r)).toString('base64');
    export const fileSize = async (r) => d.get(r.file_path)?.length || 0;
    export const saveBase64 = 0, beginFile = 0, removeFile = 0, beginRawFile = 0, writeRawBase64 = 0;`,
  './widget-inbox.js': 'export const transferInbox = async () => 0; export const clearInbox = 0;',
  './db.js': "export const VAULT_PLACEHOLDER_LABEL = 'Vault item';",
  './vaultrestore.js': 'export const planVaultRestore = 0, applyVaultPlan = 0;',
  './i18n.js': 'export const t = (k) => k;'
};
const out = join(dir, 'backup.mjs');
try {
  await build({
    entryPoints: [given ? writer : 'src/js/backup.js'], bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
    plugins: [{ name: 'stubs', setup(b) {
      b.onResolve({ filter: /.*/ }, (a) => (STUBS[a.path] ? { path: a.path, namespace: 'stub' } : undefined));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: STUBS[a.path], loader: 'js' }));
    } }]
  });
} finally { if (given) rmSync(writer); }
const { createBackup } = await import(out);

const bytes = (n, k) => Uint8Array.from({ length: n }, (_, i) => (i * k) & 255);
disk.set('files/big', bytes(7 * 1024 * 1024 + 5, 31)); // three chunks
disk.set('files/empty-vault', bytes(1000, 7));
const base = (id, type, more) => ({ id, type, label: 'नाम ' + id, body_text: null, is_private: 0, created_at: 1, deleted_at: null, ...more });
const entries = [
  base('note', 'note', { body_text: 'text “quoted” \n 😀' }),
  base('video', 'file', { file_path: 'files/big', file_key: 'k' }),
  base('lost', 'image', { file_path: 'files/gone', file_key: 'k' }),
  base('vfile', 'file', { is_private: 1, file_path: 'files/empty-vault', file_key: 'wrapped' }),
  base('vnote', 'note', { is_private: 1, encrypted_body: 'x'.repeat(2 * 1024 * 1024 + 9) }) // two body pieces
];
const meta = new Map();
const db = {
  async query(sql, v = []) {
    if (/FROM meta/.test(sql)) return { values: meta.has(v[0]) ? [{ value: meta.get(v[0]) }] : [] };
    if (/SELECT \* FROM entries WHERE id/.test(sql)) return { values: entries.filter((e) => e.id === v[0]).map((e) => ({ ...e })) };
    if (/FROM entries WHERE deleted_at IS NULL/.test(sql)) return { values: entries.map((e) => ({ ...e })) };
    return { values: [] };
  },
  async run(sql, v = []) { if (/INTO meta/.test(sql)) meta.set(v[0], v[1]); }
};
const PASS = 'पास key é 😀';
const parts = [];
const result = await createBackup(db, { passphrase: PASS, fileName: 'a.dz', onProgress: (p) => parts.push(p.part) });
const text = disk.get('Arkly/a.dz');
const file = join(dir, 'a.dz');
const read = (content, pass = PASS) => {
  writeFileSync(file, content);
  return execFileSync('java', ['-cp', process.env.KT_CP, 't.BackupHarnessKt', file, pass], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C.UTF-8' } });
};
let failed = 0, count = 0;
const ok = (cond, name) => { count++; if (!cond) { failed++; console.log('FAIL', name); } };

ok(result.ok && result.entries === 5 && result.skippedFiles === 1, 'written: ' + JSON.stringify(result));
ok(parts.every((p, i) => p >= (parts[i - 1] || 0) && p <= 1) && new Set(parts).size > entries.length && parts.at(-1) > 0.99, 'progress: ' + parts.map((p) => p.toFixed(2)));
if (!given) {
  ok(meta.get('backup_unfinished') === '[]', 'finished backup is not marked');
  let seen;
  const stop = { ...db, async query(sql, v) { if (/FROM entries WHERE id/.test(sql) && v[0] === 'video') { seen = meta.get('backup_unfinished'); throw new Error('stop'); } return db.query(sql, v); } };
  const cut = await createBackup(stop, { passphrase: PASS, fileName: 'b.dz' });
  ok(seen === '["b.dz"]', 'marked while written: ' + seen);
  ok(!cut.ok && !disk.has('Arkly/b.dz') && meta.get('backup_unfinished') === '[]', 'a failed backup leaves no file and no mark');
}
ok(read(text) === 'ok 5 2 1 1.00', 'read the same: ' + read(text));
const lines = text.split('\n').filter(Boolean);
const join_ = (l) => l.join('\n') + '\n';
ok(read(text, PASS + 'x').startsWith('no AEADBadTag'), 'wrong passkey');
ok(read(join_(lines.slice(0, -1))).includes('ends early'), 'no end record');
ok(read(text.slice(0, text.length - 40)).startsWith('no '), 'cut short');
ok(read(join_([...lines, lines.at(-1)])).includes('more lines'), 'a line too many');
const swapped = [...lines]; [swapped[2], swapped[3]] = [swapped[3], swapped[2]];
ok(read(join_(swapped)).startsWith('no AEADBadTag'), 'lines swapped');
const changed = [...lines]; const l = JSON.parse(changed[3]); l.c = (l.c[0] === 'A' ? 'B' : 'A') + l.c.slice(1); changed[3] = JSON.stringify(l);
ok(read(join_(changed)).startsWith('no AEADBadTag'), 'a byte changed');
ok(read('').includes('empty'), 'empty file');
ok(read('{"version":1}').includes('not a format 2'), 'format 1');

rmSync(dir, { recursive: true, force: true });
console.log(failed ? `${failed} of ${count} failed` : `all ${count} passed`);
process.exit(failed ? 1 : 0);
