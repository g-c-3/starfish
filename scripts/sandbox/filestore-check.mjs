// filestore.js — the three messages after they moved to the table (Decision 657): files of many sizes written and read back whole and in parts, then damaged
// in each way the reader tells apart (too short, wrong marker, a zero chunk size, a last chunk too small, a changed byte in the first, a middle and the last chunk)
// and a finished writer used again; the outcome and the text of every case, read as the previous module. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/filestore-check.mjs <previous filestore.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/filestore-check.mjs <previous filestore.js>'); process.exit(2); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'x-'));
const build = async (file, name, { plugins = [], define = {} } = {}) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, plugins, define, loader: { '.css': 'empty' }, logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; if (fails < 8) console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const j = (v) => JSON.stringify(v);
const page = () => { const dom = new JSDOM('<!doctype html><body></body>'); globalThis.window = dom.window; globalThis.document = dom.window.document; return dom; };
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const keysCheck = async (mod, file) => { const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
  const src = fs.readFileSync(file, 'utf8'); const used = new Set([...src.matchAll(new RegExp(`'(js\\.${mod}\\.[a-z_]+)'`, 'g'))].map((m) => m[1]));
  same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith(`js.${mod}.`) && !used.has(k)).join(','));
  same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(',')); };
const finish = () => { console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`); process.exit(fails ? 1 : 0); };

const A = await build(prev, 'old'), B = await build('src/js/filestore.js', 'new');
const master = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
const mkio = () => { const files = new Map(); return { files, async write(p, b) { files.set(p, Uint8Array.from(b)); }, async append(p, b) { const o = files.get(p); const m = new Uint8Array(o.length + b.length); m.set(o); m.set(b, o.length); files.set(p, m); },
  async read(p) { return Uint8Array.from(files.get(p)); }, async stat(p) { return files.get(p).length; }, async remove(p) { files.delete(p); } }; };
const digest = (d) => { let h = 2166136261; for (const v of d) h = Math.imul(h ^ v, 16777619) >>> 0; return `${d.length}:${h}`; };
const bytes = (len) => Uint8Array.from({ length: len }, (_, i) => (i * 31 + 7) & 255);
const CH = 64, TAG = 16, HEADER = 16, ENC = CH + TAG;
const outcome = async (f) => { try { const r = await f(); return Array.isArray(r) ? `ok ${digest(r.reduce((a, p) => { const m = new Uint8Array(a.length + p.length); m.set(a); m.set(p, a.length); return m; }, new Uint8Array(0)))}` : `ok ${digest(r)}`; } catch (e) { return `throw ${e.message}`; } };
const run = async (M) => {
  const out = []; const io = mkio(); const store = M.createFileStore({ io, getMasterKey: async () => master, chunkSize: CH });
  const rows = {};
  for (const len of [0, 1, CH - 1, CH, CH + 1, 3 * CH + 5]) { const w = await store.write(bytes(len)); rows[len] = { file_path: w.path, file_key: w.fileKey };
    out.push(`size ${len}: whole ${await outcome(() => store.read(rows[len]))} parts ${await outcome(() => store.readParts(rows[len]))} expect ${digest(bytes(len))}`); }
  const row = rows[3 * CH + 5]; const orig = Uint8Array.from(io.files.get(row.file_path)); const tryFile = async (label, mutate) => {
    const m = Uint8Array.from(orig); const data = mutate(m) || m; io.files.set(row.file_path, data);
    out.push(`${label}: whole ${await outcome(() => store.read(row))} parts ${await outcome(() => store.readParts(row))}`); io.files.set(row.file_path, Uint8Array.from(orig)); };
  await tryFile('too short', (m) => m.subarray(0, HEADER + TAG - 1)); await tryFile('empty', () => new Uint8Array(0)); await tryFile('wrong marker', (m) => { m[2] ^= 1; }); await tryFile('zero chunk size', (m) => { m.fill(0, 12, 16); });
  await tryFile('last chunk too small', (m) => m.subarray(0, HEADER + ENC * 2 + 5)); await tryFile('first chunk changed', (m) => { m[HEADER + 3] ^= 1; }); await tryFile('middle chunk changed', (m) => { m[HEADER + ENC + 3] ^= 1; });
  await tryFile('last chunk changed', (m) => { m[m.length - 20] ^= 1; }); await tryFile('truncated at a chunk edge', (m) => m.subarray(0, HEADER + ENC * 2)); await tryFile('extended', (m) => { const e = new Uint8Array(m.length + ENC); e.set(m); return e; });
  const w = await store.begin(); await w.append(bytes(10)); const f = await w.finish(); out.push(`finished ok ${j(Object.keys(f))}`);
  for (const [label, fn] of [['append after finish', () => w.append(bytes(1))], ['finish twice', () => w.finish()]]) { try { await fn(); out.push(`${label}: ok`); } catch (e) { out.push(`${label}: throw ${e.message}`); } }
  const plain = { file_path: 'files/plain', file_key: null }; io.files.set(plain.file_path, bytes(5)); out.push(`plain whole ${await outcome(() => store.read(plain))} parts ${await outcome(() => store.readParts(plain))}`);
  const other = { file_path: row.file_path, file_key: rows[CH].file_key }; out.push(`wrong wrapped key: ${await outcome(() => store.read(other))}`);
  return out.join('\n').replace(/files\/[0-9a-f]{32}/g, 'files/ID');
};
const a = await run(A), b = await run(B); const la = a.split('\n'), lb = b.split('\n');
same('line count', String(la.length), String(lb.length)); la.forEach((l, i) => same(`line ${i}: ${l.slice(0, 50)}`, l, lb[i]));
const msgs = new Set([...b.matchAll(/throw ([^\n]*?)(?= parts|\n|$)/g)].map((m) => m[1])); console.log('lines compared:', la.length, '| messages reached:', [...msgs].sort().join(' | '));
await keysCheck('filestore', 'src/js/filestore.js'); finish();
