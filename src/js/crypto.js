// crypto.js — all local, no network calls. Uses Web Crypto API (available in Capacitor's WebView); Argon2id through levels.js.
import { LEVELS, createSealer, levelOf, wrapKeyArgon, unwrapKeyArgon } from './levels.js';

const ENC = new TextEncoder();
const DEC = new TextDecoder();

function toBase64(buf) {
  // Chunked: spreading a whole photo into String.fromCharCode overflows the call stack (~100 KB and up).
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
function fromBase64(b64) {
  // Plain index loop: Uint8Array.from with a callback is several times slower on a multi-MB string (backup chunks).
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
function randomBytes(len) {
  return crypto.getRandomValues(new Uint8Array(len));
}

// ---- Password hashing (for app-open password & private-notes PIN) ----
// Not reversible; used only to verify a match on unlock.
// New hashes use PASSWORD_HASH_ITERATIONS (Decision 172). The count is stored beside each hash (`*_iter` columns); a row with no
// count was made at LEGACY_HASH_ITERATIONS and is upgraded after a correct unlock. The Vault key keeps its own fixed count.
const PASSWORD_HASH_ITERATIONS = 600000;
const LEGACY_HASH_ITERATIONS = 210000;
async function hashPassword(password, saltB64 = null, iterations = PASSWORD_HASH_ITERATIONS) {
  const salt = saltB64 ? fromBase64(saltB64) : randomBytes(16);
  const keyMaterial = await crypto.subtle.importKey('raw', ENC.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return { hash: toBase64(bits), salt: toBase64(salt), iterations };
}

// `iterations` is the stored count; null or missing means a hash made before the count was stored.
async function verifyPassword(password, storedHashB64, storedSaltB64, iterations = null) {
  const { hash } = await hashPassword(password, storedSaltB64, iterations || LEGACY_HASH_ITERATIONS);
  return constantTimeEqual(hash, storedHashB64);
}

function needsRehash(iterations) {
  return (iterations || LEGACY_HASH_ITERATIONS) < PASSWORD_HASH_ITERATIONS;
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---- Key derivation for encryption (private notes & backups) ----
// "Mixing" the user's input with a stored/random salt through PBKDF2 IS the mixing —
// this is what makes the derived key unique to that passphrase+salt pair.
async function deriveAesKey(passphrase, saltB64 = null, iterations = 300000) {
  const salt = saltB64 ? fromBase64(saltB64) : randomBytes(16);
  const keyMaterial = await crypto.subtle.importKey('raw', ENC.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  return { key, salt: toBase64(salt) };
}

// ---- Generic AES-GCM encrypt/decrypt (used for private note bodies AND backup archives) ----
async function encryptBytes(key, plainBytesOrString) {
  const iv = randomBytes(12);
  const data = typeof plainBytesOrString === 'string' ? ENC.encode(plainBytesOrString) : plainBytesOrString;
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data);
  return { cipher: toBase64(cipher), iv: toBase64(iv) };
}

async function decryptBytes(key, cipherB64, ivB64) {
  const cipher = fromBase64(cipherB64);
  const iv = fromBase64(ivB64);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  return plain; // ArrayBuffer — caller decides text vs binary
}

// ---- Chunk helpers (backup format 2, Decision 159) ----
// One AES-GCM call per chunk. `aad` (the chunk's line number in the file) is authenticated but not stored,
// so a reordered, dropped or swapped line fails to decrypt.
async function encryptChunk(key, bytes, aad) {
  const iv = randomBytes(12);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: ENC.encode(String(aad)) }, key, bytes);
  return { iv: toBase64(iv), c: toBase64(cipher) };
}
async function decryptChunk(key, ivB64, cB64, aad) {
  return crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(ivB64), additionalData: ENC.encode(String(aad)) }, key, fromBase64(cB64)
  ); // ArrayBuffer; throws if the key is wrong or the line was altered or moved
}

// ---- Private note helpers ----
// A stored field can be bound to its entry id and field name (Decision 257): `aad` goes in as AES-GCM additional data and the blob
// is marked `v: 2`, written first so the random IV stays the last characters (the fingerprint of Decision 253 reads them). A bound
// blob opens only with the same `aad`; one copied to another entry or field, or stripped of its mark, fails. A blob with no mark
// (made before this) opens without `aad`, as before.
const fieldAad = (id, field) => `${id}|${field}`;
const isBoundField = (blob) => typeof blob === 'string' && /^\{"v":[023],/.test(blob); // Off has nothing to bind
// The level a stored field was written at.
function fieldLevel(blob) {
  if (blob.startsWith('{"v":0,')) return LEVELS.off;
  if (!blob.startsWith('{"v":3,')) return LEVELS.good;
  try { return levelOf(new Uint8Array(fromBase64(JSON.parse(blob).s))) || LEVELS.good; } catch { return LEVELS.good; }
}
// The Vault key's level (Decision 980). Good writes the v2 blob above. Super and Supreme write {v:3, s: a levels.js blob}, which is
// always bound. Every level reads every form. Nothing sets a level above Good yet.
const vaultKeys = new WeakMap(); // Vault CryptoKey -> { sealer, level }
function setVaultLevel(key, level) {
  const v = vaultKeys.get(key);
  if (!v || !Object.values(LEVELS).includes(level)) throw new Error('Not a Vault level.');
  v.level = level;
}
// Bytes under the Vault key at its level (Decision 981): the wrapper of a file key above Good. A key that is not a Vault key is Good.
const vaultLevelOf = (key) => vaultKeys.get(key)?.level ?? LEVELS.good;
async function sealForVault(key, bytes, aad) {
  const v = vaultKeys.get(key);
  return v.sealer.seal(v.level, bytes, aad);
}
async function openFromVault(key, blob, aad) {
  const v = vaultKeys.get(key);
  if (!v) throw new Error('This needs the Vault key.');
  return v.sealer.open(blob, aad);
}
async function encryptPrivateNote(pinDerivedKey, text, aad = null) {
  const v = vaultKeys.get(pinDerivedKey);
  // Off (Decision 984): the text as it is. The random part keeps two writes of one value apart, as an IV does (vault.js fingerprints).
  if (v && v.level === LEVELS.off) return JSON.stringify({ v: 0, p: text, r: toBase64(randomBytes(12)) });
  if (v && v.level !== LEVELS.good) {
    if (aad == null) throw new Error('A bound field needs its entry id and field name.');
    return JSON.stringify({ v: 3, s: toBase64(await v.sealer.seal(v.level, ENC.encode(text), aad)) });
  }
  if (aad == null) {
    const { cipher, iv } = await encryptBytes(pinDerivedKey, text);
    return JSON.stringify({ cipher, iv });
  }
  const iv = randomBytes(12);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: ENC.encode(String(aad)) }, pinDerivedKey, ENC.encode(text));
  return JSON.stringify({ v: 2, cipher: toBase64(cipher), iv: toBase64(iv) });
}
async function decryptPrivateNote(pinDerivedKey, blobJson, aad = null) {
  const o = JSON.parse(blobJson);
  if (o.v === 0) return o.p;
  if (o.v === 3) {
    const v = vaultKeys.get(pinDerivedKey);
    if (!v || aad == null) throw new Error('This field needs the Vault key, its entry id and field name.');
    return DEC.decode(await v.sealer.open(new Uint8Array(fromBase64(o.s)), aad));
  }
  if (o.v === 2) {
    if (aad == null) throw new Error('A bound field needs its entry id and field name.');
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(o.iv), additionalData: ENC.encode(String(aad)) }, pinDerivedKey, fromBase64(o.cipher));
    return DEC.decode(plain);
  }
  return DEC.decode(await decryptBytes(pinDerivedKey, o.cipher, o.iv));
}

// ---- Backup helpers ----
// New backups derive their key with this many PBKDF2 iterations (Decision 171). The count is written in each backup's header and read
// back on restore, so backups made with an earlier count (300000) still open. The Vault key does not use it.
const BACKUP_KDF_ITERATIONS = 600000;
// Backup file format (conceptually): { version, salt, kdfIterations, hintPlain, iv, cipher }
// salt + hint are the ONLY unencrypted fields — neither reveals the passkey itself.
async function encryptBackup(passphrase, plainBytes, hintPlain = '') {
  const { key, salt } = await deriveAesKey(passphrase, null, BACKUP_KDF_ITERATIONS);
  const { cipher, iv } = await encryptBytes(key, plainBytes);
  return {
    version: 1,
    salt,
    kdfIterations: BACKUP_KDF_ITERATIONS,
    hint: hintPlain,
    iv,
    cipher
  };
}

async function decryptBackup(passphrase, backupFileObj) {
  const { salt, kdfIterations, iv, cipher } = backupFileObj;
  const { key } = await deriveAesKey(passphrase, salt, kdfIterations);
  return decryptBytes(key, cipher, iv); // throws if passphrase wrong (GCM auth tag fails)
}

// ---- Vault master key (VMK), wrapped by the PIN (Decision 195, stage L; Argon2id, Decision 979) ----
// The VMK is random and stored only wrapped under a key derived from the PIN. A wrong PIN fails the AES-GCM unwrap, so nothing
// is kept to compare a PIN against. `kcv` is a check value of the VMK (a hash of a random 256-bit key), used to reject a stale
// copy held by biometric unlock without deriving anything from a PIN.
// New wrappers are v2 (Argon2id). A v1 wrapper (PBKDF2, `iter`) still opens, on this phone and in a backup, and is re-made as v2
// after a correct unlock.
const VMK_AAD = ENC.encode('arkly-vmk-1');
async function vmkCheckValue(vmk) {
  const tag = ENC.encode('arkly-kcv');
  const buf = new Uint8Array(tag.length + vmk.length);
  buf.set(tag); buf.set(vmk, tag.length);
  return toBase64((await crypto.subtle.digest('SHA-256', buf)).slice(0, 8));
}
async function wrapKeyFromPin(pin, salt, iterations) {
  const km = await crypto.subtle.importKey('raw', ENC.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
}
// The new wrapper is opened once before it is returned, so none is stored that this phone cannot open.
async function wrapVmk(vmk, pin) {
  const wrap = await wrapKeyArgon(vmk, pin);
  const back = await unwrapKeyArgon(pin, wrap);
  if (!back || back.length !== vmk.length || !back.every((x, i) => x === vmk[i])) throw new Error('The Vault key could not be protected.');
  return JSON.stringify({ ...JSON.parse(wrap), kcv: await vmkCheckValue(vmk) });
}
async function createVaultWrap(pin) {
  const vmk = randomBytes(32);
  return { vmk, wrap: await wrapVmk(vmk, pin) };
}
// Resolves { vmk, old } for the right PIN (`old`: a v1 wrapper), null for a wrong PIN or a wrapper that is not readable.
// Throws when Argon2id cannot run.
async function unwrapVault(pin, wrapJson) {
  let w;
  try { w = JSON.parse(wrapJson); } catch { return null; }
  if (w?.v === 2) {
    const vmk = await unwrapKeyArgon(pin, wrapJson);
    return vmk ? { vmk, old: false } : null;
  }
  try {
    if (w.v !== 1) return null;
    const wk = await wrapKeyFromPin(pin, new Uint8Array(fromBase64(w.salt)), w.iter);
    const vmk = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(fromBase64(w.iv)), additionalData: VMK_AAD }, wk, fromBase64(w.ct)));
    return { vmk, old: true };
  } catch { return null; }
}
async function vmkMatchesWrap(vmk, wrapJson) {
  try { return (await vmkCheckValue(vmk)) === JSON.parse(wrapJson).kcv; } catch { return false; }
}
async function vmkToKey(vmk, level = LEVELS.good) {
  const key = await crypto.subtle.importKey('raw', vmk, 'AES-GCM', false, ['encrypt', 'decrypt']);
  vaultKeys.set(key, { sealer: await createSealer(new Uint8Array(vmk)), level: LEVELS.good });
  setVaultLevel(key, level);
  return key;
}

export {
  wrapVmk, createVaultWrap, unwrapVault, vmkMatchesWrap, vmkToKey, setVaultLevel, vaultLevelOf, sealForVault, openFromVault,
  hashPassword, verifyPassword, needsRehash, PASSWORD_HASH_ITERATIONS, LEGACY_HASH_ITERATIONS, deriveAesKey,
  encryptBytes, decryptBytes,
  encryptPrivateNote, decryptPrivateNote, fieldAad, isBoundField, fieldLevel,
  encryptBackup, decryptBackup,
  encryptChunk, decryptChunk, toBase64, fromBase64, BACKUP_KDF_ITERATIONS
};
