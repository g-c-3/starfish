// device-read-check.mjs — files.js's device read with progress (Decision 985), Capacitor stood in for: the bytes come out the same
// piece by piece, progress climbs to 1, a short or long stream falls back to the plugin's read, and a cancel is not swallowed.
// Usage, from the repo root: node scripts/sandbox/device-read-check.mjs   (needs esbuild)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dr-'));
const stub = { name: 'stub', setup(b) {
  b.onResolve({ filter: /^@capacitor\// }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: a.path === '@capacitor/core'
    ? 'export const Capacitor = { convertFileSrc: (u) => u };'
    : `export const Directory = { Data: 'D' }; export const Filesystem = {
        getUri: async () => ({ uri: 'file:x' }), stat: async () => ({ size: globalThis.__size }),
        readFile: async () => { globalThis.__plugin++; return { data: Buffer.from(globalThis.__file).toString('base64') }; } };` }));
} };
await build({ entryPoints: ['src/js/files.js'], bundle: true, format: 'esm', platform: 'node', outfile: path.join(dir, 'f.mjs'), plugins: [stub], logLevel: 'error' });
const { initFiles, readBytes, readParts } = await import(path.join(dir, 'f.mjs'));
const file = Uint8Array.from({ length: 100000 }, (_, i) => (i * 7) & 255);
globalThis.__file = file;
let sent = file.length;
globalThis.fetch = async () => ({ ok: true,
  arrayBuffer: async () => file.slice().buffer,
  body: new ReadableStream({ start(c) { for (let i = 0; i < sent; i += 9000) c.enqueue(new Uint8Array(sent > file.length ? sent : file.buffer, i, Math.min(9000, sent - i))); c.close(); } }) });
initFiles({ query: async () => ({ values: [] }), run: async () => {} });
const row = { file_path: 'files/a', file_key: null };
let n = 0, fails = 0;
const ok = (label, cond) => { n++; if (!cond) { fails++; console.log('FAIL ' + label); } };
const same = (parts) => Buffer.concat(parts).equals(Buffer.from(file));
for (const [label, size, length, plugin] of [['whole', file.length, file.length, 0], ['shorter than said', file.length + 5, file.length, 1], ['longer than said', file.length - 5, file.length, 1]]) {
  globalThis.__size = size; sent = length; globalThis.__plugin = 0;
  const seen = [];
  ok(`${label} bytes`, same(await readParts(row, (f) => seen.push(f))));
  ok(`${label} way`, globalThis.__plugin === plugin);
  ok(`${label} progress`, seen.every((f, i) => f >= 0 && f <= 1 && (plugin || !i || f >= seen[i - 1])) && (plugin || seen.length > 5));
}
globalThis.__size = file.length; sent = file.length; globalThis.__plugin = 0;
ok('no progress asked: one read', same([await readBytes(row)]) && globalThis.__plugin === 0);
let cancelled = false;
try { await readParts(row, () => { throw Object.assign(new Error('cancelled'), { cancelled: true }); }); } catch (e) { cancelled = !!e.cancelled; }
ok('cancel reaches the caller', cancelled && globalThis.__plugin === 0);
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
