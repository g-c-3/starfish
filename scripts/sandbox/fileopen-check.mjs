// fileopen.js — the messages after they moved to the table (Decision 650): the error of every outcome of openStoredFile, openDecryptedFile and
// plainUriFor (no app, file not found, other failure, no stored file, unreadable file), the calls made to the plugins, and the type tables, read
// as the previous module. The plugins and files.js are replaced by stubs. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/fileopen-check.mjs <previous fileopen.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/fileopen-check.mjs <previous fileopen.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fo-'));
const stubs = {
  '@capacitor/filesystem': `const m = () => globalThis.__m;
export const Directory = { Cache: 'CACHE', Data: 'DATA' };
export const Filesystem = { async writeFile(o) { m().log.push(['write', o.path, o.directory, o.data.length]); }, async appendFile(o) { m().log.push(['append', o.path, o.data.length]); },
  async rmdir(o) { m().log.push(['rmdir', o.path]); }, async getUri(o) { m().log.push(['uri', o.path, o.directory]); return { uri: 'file:///' + o.directory + '/' + o.path }; } };`,
  '@capacitor-community/file-opener': `export const FileOpener = { async open(o) { globalThis.__m.log.push(['open', o.filePath, o.contentType, o.openWithDefault]); if (globalThis.__m.openError !== undefined) throw globalThis.__m.openError; } };`,
  './files.js': `export const withKey = async (r) => r; export const readParts = async () => globalThis.__m.parts;`,
};
const plugin = { name: 'stubs', setup(b) {
  b.onResolve({ filter: /^(@capacitor\/filesystem|@capacitor-community\/file-opener|\.\/files\.js)$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.path], loader: 'js', resolveDir: process.cwd() }));
} };
const build = async (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, plugins: [plugin], logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
globalThis.FileReader = class { readAsDataURL(blob) { if (globalThis.__m.readFails) { this.error = globalThis.__m.readFails === 'null' ? null : new Error('read failed'); setTimeout(() => this.onerror()); return; }
  blob.arrayBuffer().then((ab) => { this.result = 'data:;base64,' + Buffer.from(ab).toString('base64'); this.onload(); }); } };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prev, 'old'), B = await build('src/js/fileopen.js', 'new');
const j = (v) => JSON.stringify(v);
const run = async (M, f, mock) => { globalThis.__m = { log: [], parts: [new Uint8Array([1, 2, 3])], ...mock }; let out;
  try { out = j(await f(M)); } catch (e) { out = `throw ${e.constructor.name}: ${e.message}`; } return `${out} | ${j(globalThis.__m.log)}`; };
const errs = [{ code: '8' }, { code: 8 }, { code: '9' }, { code: 9 }, { code: 'x', message: 'boom' }, { message: 'only message' }, 'plain text', null, 0, { code: '10' }, new Error('real error')];
const reached = new Set();
for (const e of errs) {
  const cases = { 'stored plain': (M) => M.openStoredFile({ id: 1, file_path: 'files/a.pdf', extension: 'pdf' }), 'stored encrypted': (M) => M.openStoredFile({ id: 2, file_path: 'f/b', file_key: 'k', extension: '.docx' }),
    decrypted: (M) => M.openDecryptedFile(3, 'png', 'QUJD'), 'decrypted big': (M) => M.openDecryptedFile(4, '', 'A'.repeat(4 * 1024 * 1024 + 8)) };
  for (const [label, f] of Object.entries(cases)) { const mock = { openError: e }; const a = await run(A, f, mock), b = await run(B, f, mock); same(`${label} error ${j(e)}`, a, b); reached.add(b.split(' | ')[0]); }
}
for (const [label, f] of Object.entries({ ok: (M) => M.openStoredFile({ id: 1, file_path: 'files/a.pdf', extension: 'pdf' }), 'no file path': (M) => M.openStoredFile({ id: 1, extension: 'pdf' }), 'no file path plain': (M) => M.plainUriFor({ id: 1, file_path: '' }),
  uri: (M) => M.plainUriFor({ id: 5, file_path: 'x', file_key: 'k', extension: 'zip' }), 'empty parts': (M) => M.plainUriFor({ id: 6, file_path: 'x', file_key: 'k' }), purge: (M) => M.purgeOpenCopies() })) {
  const mock = label === 'empty parts' ? { parts: [] } : {}; same(label, await run(A, f, mock), await run(B, f, mock)); reached.add((await run(B, f, mock)).split(' | ')[0]); }
for (const rf of ['err', 'null']) for (const [label, f] of Object.entries({ 'unreadable encrypted': (M) => M.plainUriFor({ id: 7, file_path: 'x', file_key: 'k', extension: 'pdf' }), 'unreadable open': (M) => M.openStoredFile({ id: 8, file_path: 'x', file_key: 'k' }) })) {
  const mock = { readFails: rf }; const a = await run(A, f, mock), b = await run(B, f, mock); same(`${label} ${rf}`, a, b); reached.add(b.split(' | ')[0]); }
console.log('outcomes reached:\n ' + [...reached].filter((x) => x.startsWith('throw')).join('\n '));
for (const ext of ['pdf', '.PDF', 'Docx', '7z', '3gp', 'unknown', '', null, undefined, 'mp4', '.MKV', 'heic']) { same(`mime ${ext}`, A.mimeForExtension(ext), B.mimeForExtension(ext)); same(`video ${ext}`, j(A.isVideoExt(ext)), j(B.isVideoExt(ext))); }
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/fileopen.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.fileopen\.[a-z_]+)'/g)].map((m) => m[1]));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.fileopen.') && !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
