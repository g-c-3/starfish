// vault-file-check.mjs — Vault files at each level (Decision 981): a file and wrapped key written by the earlier code still open,
// Good writes the same form as before, Super and Supreme write DZF2 with a sealed key wrapper that every level reads, sizes come
// out without a read, changed or cut files are refused, a Home file is written again when it joins a Vault above Good.
// Never regenerate OLD. Usage, from the repo root: node scripts/sandbox/vault-file-check.mjs
import { levelOf } from '../../src/js/levels.js';
import { vmkToKey, setVaultLevel } from '../../src/js/crypto.js';
import { createFileStore, rewrapFileKey, sameWrappedKey, fileLevelOf } from '../../src/js/filestore.js';
import { initFiles, beginVaultFile, readVaultBytes, vaultFileSize, rewrapForHome, readBytes, fileSize, saveBytes, fitsVault, copyToVault } from '../../src/js/files.js';

const OLD = {"path": "files/ca6947d59d44efa0dd93f6297f6499b3", "fileKey": "/Oedja+45XPcsOT6NOdbaLBuDw88Ewzy1stwh/vCOr8cfS3l0scARt18s4F5px3pZW7R0gjLDd+6wkco", "disk": "RFpGMeacQ02XBjEDAAAAQKI6v9sR/4QN5g8x1Mm9zp/oyGhdTVH96QUyc2DwcumJbWzoK2tWKs8+zEY4Nh0d3AcTQ/BFKMXkp5miuzSrJPUJN0q8Alh7YPnS0xGO8HH7yBrWPBrHeQiMp1YxidI9JL/9rF/C55BXzJjDn7nCJ/GPpHT1llSTHvt3qMQLfra2fZOhJyaPUiXLz7oKwhl6QrZEAWx54n8zgBY2jWaGbCkj0ge0+zBgoGmXvhLWg1j7GWvFnoU5KOne0cdSUTVBISfPLfovmg=="}; // chunk 64, 150 bytes, Vault key bytes i*5
let n = 0, fails = 0;
const ok = (label, cond) => { n++; if (!cond) { fails++; console.log('FAIL ' + label); } };
const refused = async (label, job) => { let threw = false; try { await job(); } catch { threw = true; } ok(label, threw); };
const bytes = (len) => Uint8Array.from({ length: len }, (_, i) => (i * 31 + 7) & 255);
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const joined = (parts) => Buffer.concat(parts);
const files = new Map();
const io = {
  async write(p, b) { files.set(p, Uint8Array.from(b)); },
  async append(p, b) { files.set(p, Uint8Array.from(Buffer.concat([files.get(p), b]))); },
  async read(p) { if (!files.has(p)) throw new Error('missing'); return Uint8Array.from(files.get(p)); },
  async stat(p) { return files.get(p).length; },
  async remove(p) { files.delete(p); }
};
const meta = new Map();
const db = { async query(sql, [k]) { return { values: meta.has(k) ? [{ value: meta.get(k) }] : [] }; }, async run(sql, [k, v]) { meta.set(k, v); } };
initFiles(db, { io, chunkSize: 64 });
const vmk = Uint8Array.from({ length: 32 }, (_, i) => i * 5);
const key = await vmkToKey(vmk);
files.set(OLD.path, Uint8Array.from(Buffer.from(OLD.disk, 'base64')));
const oldRow = { file_path: OLD.path, file_key: OLD.fileKey };
const write = async (data) => { const w = await beginVaultFile(key); await w.append(data); const s = await w.finish(); return { file_path: s.path, file_key: s.fileKey }; };

const written = [];
for (const level of [1, 2, 3]) {
  setVaultLevel(key, level);
  ok(`old file at ${level}`, same(await readVaultBytes(key, oldRow), bytes(150)));
  ok(`old size at ${level}`, (await vaultFileSize(key, oldRow)) === 150);
  for (const len of [0, 1, 63, 64, 65, 128, 1000]) {
    const row = await write(bytes(len));
    const disk = files.get(row.file_path);
    ok(`magic ${level}`, Buffer.from(disk.subarray(0, 4)).toString() === (level === 1 ? 'DZF1' : 'DZF2'));
    ok(`mark ${level}`, fileLevelOf(row.file_key) === level && (level === 1 ? row.file_key.length === 80 : row.file_key.startsWith(`L${level}.`)));
    const wrapper = Buffer.from(row.file_key.replace(/^L\d\./, ''), 'base64');
    ok(`wrapper ${level}`, levelOf(Uint8Array.from(wrapper)) === (level === 1 ? 0 : level));
    ok(`size ${level}/${len}`, (await vaultFileSize(key, row)) === len);
    ok(`read ${level}/${len}`, same(await readVaultBytes(key, row), bytes(len)));
    written.push([row, len]);
  }
}
for (const level of [1, 2, 3]) {
  setVaultLevel(key, level);
  for (const [row, len] of written) {
    ok(`cross ${level}`, same(await readVaultBytes(key, row), bytes(len)));
  }
}
for (const level of [2, 3]) {
  setVaultLevel(key, level);
  const row = await write(bytes(200));
  const disk = files.get(row.file_path);
  const over = level === 2 ? 44 : 72;
  ok(`overhead ${level}`, disk.length === 16 + 200 + 4 * over);
  const bad = async (label, b) => { files.set(row.file_path, b); await refused(`${label} ${level}`, () => readVaultBytes(key, row)); files.set(row.file_path, disk); };
  for (const at of [4, 5, 15, 16, 19, 40, disk.length - 1]) { const b = Uint8Array.from(disk); b[at] ^= 1; await bad(`byte ${at}`, b); }
  const enc = 64 + over;
  await bad('cut at a chunk', disk.slice(0, 16 + 2 * enc));
  await bad('chunks swapped', Uint8Array.from(Buffer.concat([disk.subarray(0, 16), disk.subarray(16 + enc, 16 + 2 * enc), disk.subarray(16, 16 + enc), disk.subarray(16 + 2 * enc)])));
  await refused(`other path ${level}`, () => readVaultBytes(key, { file_path: written[0][0].file_path, file_key: row.file_key }));
  await refused(`other vault ${level}`, async () => readVaultBytes(await vmkToKey(new Uint8Array(32)), row));
  // Home, and back: the key is re-wrapped, the file is not touched, the format mark stays.
  const home = { file_path: row.file_path, file_key: await rewrapForHome(key, row) };
  ok(`home mark ${level}`, fileLevelOf(home.file_key) === level);
  ok(`home read ${level}`, same(await readBytes(home), bytes(200)) && (await fileSize(home)) === 200);
  ok(`fits ${level}`, fitsVault(key, home) && !fitsVault(key, oldRow));
  // Restore under another Vault key at Good (backup.js).
  const other = await vmkToKey(Uint8Array.from({ length: 32 }, (_, i) => i));
  files.set('files/moved', disk);
  const moved = { file_path: 'files/moved', file_key: await rewrapFileKey(row.file_key, row.file_path, 'files/moved', key, other) };
  ok(`rekey ${level}`, same(await readVaultBytes(other, moved), bytes(200)) && (await vaultFileSize(other, moved)) === 200);
  ok(`same key ${level}`, await sameWrappedKey(row.file_key, row.file_path, key, moved.file_key, 'files/moved', other));
  // A Good Home file joining this Vault is written again.
  const plain = await saveBytes(bytes(500));
  const homeRow = { file_path: plain.path, file_key: plain.fileKey };
  ok(`home is good ${level}`, fileLevelOf(plain.fileKey) === 1 && !fitsVault(key, homeRow));
  const copy = await copyToVault(key, homeRow);
  ok(`copy ${level}`, fileLevelOf(copy.fileKey) === level && same(await readVaultBytes(key, { file_path: copy.path, file_key: copy.fileKey }), bytes(500)));
  ok(`original kept ${level}`, same(await readBytes(homeRow), bytes(500)));
  const before = files.size;
  const realAppend = io.append;
  let writes = 0;
  io.append = async (p, b) => { if (++writes === 3) throw new Error('disk full'); return realAppend(p, b); };
  await refused(`copy fails ${level}`, () => copyToVault(key, homeRow));
  io.append = realAppend;
  ok(`no leftover ${level}`, files.size === before);
}
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
