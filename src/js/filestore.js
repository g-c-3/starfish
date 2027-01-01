// filestore.js — per-file encryption on disk (Decision 161). Web Crypto only, no network.
// On disk: files/<32 hex>, no extension. Layout: "DZF1" | nonce prefix (8) | chunk size (4, BE) | chunks.
// Chunk i = AES-GCM(plain chunk) under the file key; IV = prefix | i (4, BE); AAD = i (4, BE) | final flag (1).
// The flag and index make truncation, extension and reordering fail to decrypt.
// File key: random 256-bit, wrapped under the master key (AAD = path) and kept in entries.file_key.
// Master key: random 256-bit in the encrypted database (meta table); never in a backup.
// IO is injected: { write(path, bytes), append(path, bytes), read(path) -> Uint8Array, stat(path) -> size, remove(path) }.
// Above Good (Decision 981): "DZF2" | level (1) | nonce prefix (7) | chunk size (4) | chunks, each a levels.js blob under the file key,
// bound to the header, its index and the final flag. file_key then starts "L2." or "L3." (the format, so a size needs no read),
// and a file key wrapped under a Vault key above Good is itself a levels.js blob. Every level reads every form.

import { toBase64, fromBase64, vaultLevelOf, sealForVault, openFromVault } from './crypto.js';
import { LEVELS, createSealer, levelOf } from './levels.js';
import { t as tfs } from './i18n.js';

const READ_SHARE = 0.6;
const MAGIC = [0x44, 0x5a, 0x46, 0x31]; // "DZF1"
const MAGIC2 = [0x44, 0x5a, 0x46, 0x32]; // "DZF2"
// Bytes a chunk adds at each level: AES tag (Good); blob header, nonce(s) and tag(s) (Super, Supreme).
const OVERHEAD = { [LEVELS.good]: 16, [LEVELS.super]: 44, [LEVELS.supreme]: 72 };
const WRAPPED_GOOD = 60; // IV (12) + file key (32) + tag (16); anything longer is a sealed blob
const HEADER = 16;
const TAG = 16;
const WRAP_IV = 12;
const DEFAULT_CHUNK = 1024 * 1024;
const PARALLEL = 6; // chunks decrypted at once
const MASTER_META_KEY = 'file_master_key';
const FILES_DIR = 'files';

const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const utf8 = (s) => new TextEncoder().encode(s);

function chunkIv(prefix, i) {
  const iv = new Uint8Array(12);
  iv.set(prefix, 0);
  new DataView(iv.buffer).setUint32(8, i);
  return iv;
}
function chunkAad(i, final) {
  const a = new Uint8Array(5);
  new DataView(a.buffer).setUint32(0, i);
  a[4] = final ? 1 : 0;
  return a;
}
const sealedAad = (header, i, final) => `DZF2|${hex(header)}|${i}|${final ? 1 : 0}`;
// XChaCha runs on the page's own thread: let the screen move between chunks.
const breathe = () => new Promise((r) => setTimeout(r, 0));
function concat(a, b) {
  if (!a.length) return b;
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}
const importFileKey = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

// Master key from the meta table: created on first use. get(key) -> string|null, set(key, string).
async function loadMasterKey({ get, set }) {
  let b64 = await get(MASTER_META_KEY);
  if (!b64) {
    b64 = toBase64(rand(32));
    await set(MASTER_META_KEY, b64);
  }
  return importFileKey(new Uint8Array(fromBase64(b64)));
}

const formatMark = (fileKey) => /^L[023]\./.exec(fileKey)?.[0] ?? '';
const OFF_KEY = 'L0.'; // Off (Decision 984): the file holds its plain bytes and has no key
const markFor = (level) => (level === LEVELS.good ? '' : `L${level}.`);
// The level a stored file's contents are sealed at, from its file_key.
const fileLevelOf = (fileKey) => (formatMark(fileKey) ? Number(fileKey[1]) : LEVELS.good);

// A file key is wrapped under a CryptoKey with the file's path as additional data. Home files use the master key,
// Vault files the Vault key (Decision 212); Move re-wraps the key and leaves the file as it is.
async function wrapKeyWith(masterKey, fileKeyRaw, path) {
  if (vaultLevelOf(masterKey) > LEVELS.good) return toBase64(await sealForVault(masterKey, fileKeyRaw, path));
  const iv = rand(WRAP_IV);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(path) }, masterKey, fileKeyRaw));
  const out = new Uint8Array(WRAP_IV + ct.length);
  out.set(iv, 0);
  out.set(ct, WRAP_IV);
  return toBase64(out);
}
async function unwrapKeyWith(masterKey, wrapped, path) {
  const bytes = new Uint8Array(fromBase64(wrapped.slice(formatMark(wrapped).length)));
  if (bytes.length !== WRAPPED_GOOD) return openFromVault(masterKey, bytes, path);
  return new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.subarray(0, WRAP_IV), additionalData: utf8(path) }, masterKey, bytes.subarray(WRAP_IV)));
}
// Same file key, wrapped for another key and path. Throws when `from` is not the key that wrapped it.
async function rewrapFileKey(wrapped, fromPath, toPath, fromKey, toKey) {
  if (fileLevelOf(wrapped) === LEVELS.off) return OFF_KEY;
  return formatMark(wrapped) + await wrapKeyWith(toKey, await unwrapKeyWith(fromKey, wrapped, fromPath), toPath);
}
async function sameWrappedKey(wrappedA, pathA, keyA, wrappedB, pathB, keyB) {
  if (fileLevelOf(wrappedA) === LEVELS.off || fileLevelOf(wrappedB) === LEVELS.off) return wrappedA === wrappedB;
  const a = await unwrapKeyWith(keyA, wrappedA, pathA), b = await unwrapKeyWith(keyB, wrappedB, pathB);
  return a.length === b.length && a.every((x, i) => x === b[i]);
}
const newFilePath = () => `${FILES_DIR}/${hex(rand(16))}`;

// engine: nativefiles.js. When given, it writes every file; this module still makes the keys and wraps them (Decision 989).
function createFileStore({ io, getMasterKey, getLevel = async () => LEVELS.good, chunkSize = DEFAULT_CHUNK, engine = null }) {
  const wrap = async (fileKeyRaw, path) => wrapKeyWith(await getMasterKey(), fileKeyRaw, path);
  const unwrap = async (wrapped, path) => unwrapKeyWith(await getMasterKey(), wrapped, path);

  // Streaming writer. append() any sizes; finish() writes the last chunk and returns { path, fileKey }.
  async function begin() {
    const path = newFilePath();
    const keyRaw = rand(32);
    const level = await getLevel();
    if (engine) return beginNative(path, keyRaw, level);
    if (level === LEVELS.off) return beginPlain(path);
    const good = level === LEVELS.good;
    const key = good ? await importFileKey(keyRaw) : null;
    const sealer = good ? null : await createSealer(keyRaw);
    const prefix = rand(8);
    const header = new Uint8Array(HEADER);
    header.set(good ? MAGIC : MAGIC2, 0);
    header.set(prefix, 4);
    if (!good) header[4] = level;
    new DataView(header.buffer).setUint32(12, chunkSize);
    await io.write(path, header);
    let pending = new Uint8Array(0);
    let index = 0;
    let done = false;
    const seal = async (plain, final) => {
      const ct = good ? new Uint8Array(await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: chunkIv(prefix, index), additionalData: chunkAad(index, final) }, key, plain))
        : await sealer.seal(level, plain, sealedAad(header, index, final));
      if (!good) await breathe();
      index++;
      await io.append(path, ct);
    };
    return {
      path,
      async append(bytes) {
        if (done) throw new Error(tfs('js.filestore.finished'));
        pending = concat(pending, bytes);
        // Keep at least one byte back: the last chunk must be sealed as final.
        while (pending.length > chunkSize) {
          await seal(pending.subarray(0, chunkSize), false);
          pending = pending.subarray(chunkSize);
        }
      },
      async finish() {
        if (done) throw new Error(tfs('js.filestore.finished'));
        done = true;
        await seal(pending, true);
        pending = new Uint8Array(0);
        return { path, fileKey: markFor(level) + await wrap(keyRaw, path) };
      },
      async abort() { done = true; try { await io.remove(path); } catch { /* nothing written */ } }
    };
  }

  const keyFor = async (level, keyRaw, path) => (level === LEVELS.off ? OFF_KEY : markFor(level) + await wrap(keyRaw, path));

  async function beginNative(path, keyRaw, level) {
    const w = engine.writer(path, level, level === LEVELS.off ? null : keyRaw, chunkSize);
    let done = false;
    return {
      path,
      async append(bytes) {
        if (done) throw new Error(tfs('js.filestore.finished'));
        for (let i = 0; i < bytes.length; i += DEFAULT_CHUNK) {
          if (i) await breathe(); // the calls into Kotlin hold the page's thread
          w.append(bytes.subarray(i, i + DEFAULT_CHUNK));
        }
      },
      async finish() {
        if (done) throw new Error(tfs('js.filestore.finished'));
        done = true;
        w.finish();
        return { path, fileKey: await keyFor(level, keyRaw, path) };
      },
      async abort() { done = true; w.abort(); }
    };
  }

  // The file's own key, unwrapped; null for a plain file.
  const rawKey = async (row) => (!row.file_key || fileLevelOf(row.file_key) === LEVELS.off ? null : unwrap(row.file_key, row.file_path));

  // Engine only: `row`, whose file key is `fromKey`, written again at this store's level, read back and compared.
  async function rewrite(row, fromKey, onPath, onProgress) {
    const path = newFilePath();
    if (onPath) await onPath(path);
    const level = await getLevel();
    const keyRaw = rand(32);
    await engine.rewrite({ from: row.file_path, fromKey, to: path, level, toKey: level === LEVELS.off ? null : keyRaw, chunkSize }, onProgress);
    try { return { path, fileKey: await keyFor(level, keyRaw, path) }; }
    catch (err) { await io.remove(path).catch(() => {}); throw err; }
  }

  async function beginPlain(path) {
    await io.write(path, new Uint8Array(0));
    let done = false;
    return {
      path,
      async append(bytes) {
        if (done) throw new Error(tfs('js.filestore.finished'));
        for (let i = 0; i < bytes.length; i += chunkSize) await io.append(path, bytes.subarray(i, i + chunkSize));
      },
      async finish() {
        if (done) throw new Error(tfs('js.filestore.finished'));
        done = true;
        return { path, fileKey: OFF_KEY };
      },
      async abort() { done = true; try { await io.remove(path); } catch { /* nothing written */ } }
    };
  }

  async function write(bytes) {
    const w = await begin();
    try {
      await w.append(bytes);
      return await w.finish();
    } catch (err) { await w.abort(); throw err; }
  }

  // Checks the header and says how chunk i is opened.
  async function layout(enc, keyRaw) {
    if (enc.length < HEADER + TAG) throw new Error(tfs('js.filestore.damaged'));
    const sealed = MAGIC2.every((x, i) => enc[i] === x);
    if (!sealed && !MAGIC.every((x, i) => enc[i] === x)) throw new Error(tfs('js.filestore.damaged'));
    const level = sealed ? enc[4] : LEVELS.good;
    const overhead = OVERHEAD[level];
    const cs = new DataView(enc.buffer, enc.byteOffset, enc.byteLength).getUint32(12);
    if (!cs || !overhead || (sealed && level === LEVELS.good)) throw new Error(tfs('js.filestore.damaged'));
    const encLen = cs + overhead;
    const body = enc.length - HEADER;
    const n = Math.ceil(body / encLen);
    if (body - (n - 1) * encLen < overhead) throw new Error(tfs('js.filestore.damaged'));
    const header = enc.subarray(0, HEADER);
    const prefix = enc.subarray(4, 12);
    const key = sealed ? null : await importFileKey(keyRaw);
    const sealer = sealed ? await createSealer(keyRaw) : null;
    async function open(i) {
      const start = HEADER + i * encLen;
      const part = enc.subarray(start, Math.min(start + encLen, enc.length));
      try {
        if (!sealed) {
          return new Uint8Array(await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: chunkIv(prefix, i), additionalData: chunkAad(i, i === n - 1) }, key, part));
        }
        if (levelOf(part) !== level) throw new Error('level');
        await breathe();
        return await sealer.open(part, sealedAad(header, i, i === n - 1));
      } catch { throw new Error(tfs('js.filestore.not_decrypted')); }
    }
    return { n, size: body - n * overhead, open };
  }

  async function decryptAll(enc, keyRaw) {
    const { n, size: total, open } = await layout(enc, keyRaw);
    const out = new Uint8Array(total);
    let off = 0;
    for (let i = 0; i < n; i++) {
      const plain = await open(i);
      out.set(plain, off);
      off += plain.length;
    }
    return out;
  }

  // Same checks and chunks as decryptAll, but chunks are decrypted a few at a time and handed back as a list, so a long video is neither
  // decrypted one chunk after another nor copied into one array (Decision 329). onProgress(0..1) after each chunk.
  async function decryptParts(enc, keyRaw, onProgress) {
    const { n, open } = await layout(enc, keyRaw);
    const parts = new Array(n);
    let next = 0, done = 0;
    const worker = async () => {
      for (;;) {
        const i = next++;
        if (i >= n) return;
        try { parts[i] = await open(i); } catch (err) { next = n; throw err; }
        done++;
        if (onProgress) onProgress(done / n);
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, n) }, worker));
    return parts;
  }
  async function readParts(row, onProgress) {
    // Getting the bytes off storage is the longer part of a large file: it counts for READ_SHARE, decrypting for the rest.
    const plain = !row.file_key || fileLevelOf(row.file_key) === LEVELS.off;
    const share = plain ? 1 : READ_SHARE;
    const raw = await io.read(row.file_path, onProgress && ((f) => onProgress(f * share)));
    const rest = onProgress && ((f) => onProgress(share + (1 - share) * f));
    if (!row.file_key) return [raw];
    if (fileLevelOf(row.file_key) === LEVELS.off) {
      const parts = [];
      for (let i = 0; i === 0 || i < raw.length; i += chunkSize) parts.push(raw.subarray(i, i + chunkSize));
      if (onProgress) onProgress(1);
      return parts;
    }
    return decryptParts(raw, await unwrap(row.file_key, row.file_path), rest);
  }

  // row: { file_path, file_key }. file_key null = file from before this stage, stored plain.
  async function read(row) {
    const raw = await io.read(row.file_path);
    if (!row.file_key || fileLevelOf(row.file_key) === LEVELS.off) return raw;
    return decryptAll(raw, await unwrap(row.file_key, row.file_path));
  }

  const plainSize = (encSize, level = LEVELS.good) => {
    const body = encSize - HEADER;
    const overhead = OVERHEAD[level];
    return body < overhead ? 0 : body - Math.ceil(body / (chunkSize + overhead)) * overhead;
  };
  async function size(row) {
    const s = await io.stat(row.file_path);
    return row.file_key && fileLevelOf(row.file_key) !== LEVELS.off ? plainSize(s, fileLevelOf(row.file_key)) : s;
  }

  return { begin, write, read, readParts, rawKey, rewrite, size, plainSize, isEncrypted: (row) => !!row.file_key };
}

export { createFileStore, loadMasterKey, rewrapFileKey, sameWrappedKey, newFilePath, fileLevelOf, FILES_DIR, MASTER_META_KEY, DEFAULT_CHUNK };
