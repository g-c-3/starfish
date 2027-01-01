// kotlin-engine-check.mjs — the Kotlin file engine (Decision 989) against filestore.js: each opens what the other wrote, at every level,
// and vaultlevel.js and files.js run on it through nativefiles.js. The Java classpath of Harness.kt + ArklyFileCore.kt (package t) with
// Tink, jsr305, error_prone_annotations and kotlin-stdlib goes in KT_CP. Usage, from the repo root:
//   KT_CP=... node scripts/sandbox/kotlin-engine-check.mjs
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createFileStore } from '../../src/js/filestore.js';
import { nativeEngine } from '../../src/js/nativefiles.js';
import { fakeCore } from './kotlin/fake-core.mjs';

const files = new Map(); // what the app's storage holds
const io = {
  async write(p, b) { files.set(p, Buffer.from(b)); },
  async append(p, b) { files.set(p, Buffer.concat([files.get(p), b])); },
  async read(p) { if (!files.has(p)) throw new Error('missing'); return new Uint8Array(files.get(p)); },
  async stat(p) { if (!files.has(p)) throw new Error('missing'); return files.get(p).length; },
  async remove(p) { files.delete(p); },
  async list(d) { return [...files.keys()].filter((k) => k.startsWith(d + '/')).map((k) => k.slice(d.length + 1)); }
};
let n = 0, fails = 0;
const ok = (label, cond) => { n++; if (!cond) { fails++; console.log('FAIL ' + label); } };
const bytes = (len) => Uint8Array.from({ length: len }, (_, i) => (i * 31 + 7) & 255);
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));
const master = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
const fake = fakeCore(files);
const { core, dir, java, put } = fake;
const disk = (name) => join(dir, name);
const engine = nativeEngine({ ArklyCore: core });
let level = 1;
const store = (native) => createFileStore({ io, getMasterKey: async () => master, getLevel: async () => level, chunkSize: 64, engine: native ? engine : null });
const js = store(false), kt = store(true);
const row = (s) => ({ file_path: s.path, file_key: s.fileKey });

for (level of [0, 1, 2, 3]) {
  for (const len of [0, 1, 63, 64, 65, 128, 1000]) {
    const data = bytes(len), tag = `level ${level}, ${len} bytes`;
    const a = await js.write(data), b = await kt.write(data);
    ok(`${tag}: same size on disk`, files.get(a.path).length === files.get(b.path).length);
    ok(`${tag}: same header`, same(files.get(a.path).subarray(0, level ? (level === 1 ? 4 : 5) : 0), files.get(b.path).subarray(0, level ? (level === 1 ? 4 : 5) : 0)));
    const key = await js.rawKey(row(a));
    ok(`${tag}: Kotlin reads the old file`, java('read', key ? Buffer.from(key).toString('hex') : '-', put('in', files.get(a.path)), put('out')) === 'ok' && same(readFileSync(disk('out')), data));
    ok(`${tag}: the old code reads Kotlin's file`, same(await js.read(row(b)), data));
  }
}

const data = bytes(777);
for (const from of [0, 1, 2, 3]) {
  level = from;
  const a = await js.write(data);
  for (level of [0, 1, 2, 3]) {
    const b = await kt.rewrite(row(a), await js.rawKey(row(a)));
    ok(`rewrite ${from} to ${level}`, b.path !== a.path && same(await js.read(row(b)), data) && files.has(a.path));
  }
}

level = 3;
const good = await js.write(data);
const key = await js.rawKey(row(good));
const count = () => files.size;
for (const [label, spoil] of [['a flipped byte', (f) => { f[f.length - 1] ^= 1; return f; }], ['a cut file', (f) => f.subarray(0, f.length - 90)]]) {
  const saved = Buffer.from(files.get(good.path)), before = count();
  files.set(good.path, spoil(Buffer.from(saved)));
  const err = await kt.rewrite(row(good), key).then(() => null, (e) => e);
  ok(`${label}: refused as the source's fault, no copy left`, err && err.source === true && count() === before);
  files.set(good.path, saved);
}
fake.fail(true);
const before = count();
const err = await kt.rewrite(row(good), key).then(() => null, (e) => e);
ok('a failed write: not the source, no copy left', err && err.source === false && count() === before);
fake.fail(false);

rmSync(dir, { recursive: true, force: true });
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass (${fake.runs()} Kotlin runs)`);
process.exit(fails ? 1 : 0);
