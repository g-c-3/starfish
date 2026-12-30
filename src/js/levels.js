// levels.js — the encryption levels (Decisions 817, 818, 978). Web Crypto, @noble/ciphers and hash-wasm only; no own cipher.
// Off is no encryption: a caller keeps the plain bytes and never calls seal(). open() never accepts a plain or Off blob.
//
// A sealed blob: 'A' 'L', format 1, level, nonce(s), ciphertext.
//   Good    AES-256-GCM, 12-byte nonce.
//   Super   XChaCha20-Poly1305, 24-byte nonce.
//   Supreme AES-256-GCM, then XChaCha20-Poly1305 over it; both nonces, AES first.
// Both layers authenticate the 4-byte header and the caller's `aad` (what the blob belongs to), so a blob cannot be
// re-labelled with another level, stripped of a layer or moved to another place. The two ciphers take separate keys,
// each derived (HKDF-SHA-256) from the one 32-byte root key.
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { argon2id } from 'hash-wasm';

const LEVELS = Object.freeze({ off: 0, good: 1, super: 2, supreme: 3 });
const HEAD = 4;
const IV = 12;
const NONCE = 24;
const ENC = new TextEncoder();

const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
function join(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

async function createSealer(rootKey) {
  if (!(rootKey instanceof Uint8Array) || rootKey.length !== 32) throw new Error('A level key is 32 bytes.');
  const hkdf = await crypto.subtle.importKey('raw', rootKey, 'HKDF', false, ['deriveBits']);
  const derive = async (info) => new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: ENC.encode(info) }, hkdf, 256));
  const aesKey = await crypto.subtle.importKey('raw', await derive('arkly-level-aes-1'), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const chachaKey = await derive('arkly-level-xchacha-1');

  const bound = (head, aad) => join(head, ENC.encode(String(aad)));
  const gcm = (iv, additionalData) => ({ name: 'AES-GCM', iv, additionalData });

  async function seal(level, plain, aad) {
    if (level !== LEVELS.good && level !== LEVELS.super && level !== LEVELS.supreme) throw new Error('Not a level that encrypts.');
    if (aad == null || aad === '') throw new Error('A sealed blob is bound to what it belongs to.');
    const head = Uint8Array.of(0x41, 0x4c, 1, level);
    const ad = bound(head, aad);
    let body = plain;
    let iv = new Uint8Array(0);
    let nonce = new Uint8Array(0);
    if (level !== LEVELS.super) {
      iv = rand(IV);
      body = new Uint8Array(await crypto.subtle.encrypt(gcm(iv, ad), aesKey, body));
    }
    if (level !== LEVELS.good) {
      nonce = rand(NONCE);
      body = xchacha20poly1305(chachaKey, nonce, ad).encrypt(body);
    }
    return join(head, iv, nonce, body);
  }

  async function open(blob, aad) {
    const level = levelOf(blob);
    if (!level) throw new Error('Not a sealed blob.');
    const head = blob.subarray(0, HEAD);
    const ad = bound(head, aad);
    let at = HEAD;
    const take = (n) => blob.subarray(at, at += n);
    const iv = level !== LEVELS.super ? take(IV) : null;
    const nonce = level !== LEVELS.good ? take(NONCE) : null;
    let body = blob.subarray(at);
    if (nonce) body = xchacha20poly1305(chachaKey, nonce, ad).decrypt(body);
    if (iv) body = new Uint8Array(await crypto.subtle.decrypt(gcm(iv, ad), aesKey, body));
    return body;
  }

  return { seal, open };
}

// The level a blob says it was sealed at, or 0 when it is not a sealed blob. Proven only by open().
function levelOf(blob) {
  if (!(blob instanceof Uint8Array) || blob.length < HEAD || blob[0] !== 0x41 || blob[1] !== 0x4c || blob[2] !== 1) return 0;
  return blob[3] >= LEVELS.good && blob[3] <= LEVELS.supreme ? blob[3] : 0;
}

// ---- Vault key under the PIN through Argon2id (Decisions 818, 978) ----
// Memory per level in MiB. Not fixed until timed on the phone; the count used is stored in the wrapper, so it can change.
const ARGON_MIB = Object.freeze({ 1: 64, 2: 128, 3: 256 });
const ARGON_PASSES = 3;
const WRAP_AAD = 'arkly-vmk-2';

const b64 = (bytes) => { let s = ''; for (const x of bytes) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const wrapAad = (w) => ENC.encode(`${WRAP_AAD}|${w.m}|${w.t}`);

async function pinKey(pin, salt, m, t, usage) {
  const raw = await argon2id({ password: pin, salt, memorySize: m * 1024, iterations: t, parallelism: 1, hashLength: 32, outputType: 'binary' });
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [usage]);
}
async function wrapKeyArgon(vmk, pin, mib = ARGON_MIB[LEVELS.good], passes = ARGON_PASSES) {
  const salt = rand(16);
  const iv = rand(IV);
  const w = { v: 2, m: mib, t: passes };
  const key = await pinKey(pin, salt, mib, passes, 'encrypt');
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: wrapAad(w) }, key, vmk));
  return JSON.stringify({ ...w, salt: b64(salt), iv: b64(iv), ct: b64(ct) });
}
// The Vault key for the right PIN; null for a wrong PIN or a wrapper that is not readable. Stored sizes are bounded.
// Throws when Argon2id itself cannot run (no memory): that says nothing about the PIN.
async function unwrapKeyArgon(pin, wrapJson) {
  let w, salt, iv, ct;
  try {
    w = JSON.parse(wrapJson);
    if (w.v !== 2 || !(w.m >= 8 && w.m <= 512) || !(w.t >= 1 && w.t <= 10)) return null;
    salt = unb64(w.salt); iv = unb64(w.iv); ct = unb64(w.ct);
  } catch { return null; }
  if (!pin) return null;
  const key = await pinKey(pin, salt, w.m, w.t, 'decrypt');
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: wrapAad(w) }, key, ct));
  } catch { return null; }
}

export { LEVELS, ARGON_MIB, createSealer, levelOf, wrapKeyArgon, unwrapKeyArgon };
