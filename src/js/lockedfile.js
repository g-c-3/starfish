// Opening password-protected statement files (Decision 787): .xlsx (ECMA-376 agile and standard) and .zip (ZipCrypto, WinZip AES).
// Web Crypto only. Every function throws { code: 'wrong' } for a wrong password. Nothing is stored.
import { inflateSync } from 'fflate';
import { readOle2 } from './ole2.js';

const sub = globalThis.crypto.subtle;
const wrong = () => Object.assign(new Error('wrong password'), { code: 'wrong' });
const join = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of a) { out.set(x, o); o += x.length; } return out; };
const le32 = (n) => new Uint8Array([n, n >>> 8, n >>> 16, n >>> 24]);
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const hash = async (alg, ...parts) => new Uint8Array(await sub.digest(alg, join(...parts)));
const utf16 = (s) => { const o = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) { o[i * 2] = s.charCodeAt(i); o[i * 2 + 1] = s.charCodeAt(i) >> 8; } return o; };
const aesKey = (raw) => sub.importKey('raw', raw, 'AES-CBC', false, ['encrypt', 'decrypt']);

// AES-CBC without padding: a padding block is made and appended, so Web Crypto accepts the data.
async function cbc(key, iv, data) {
  const last = data.subarray(data.length - 16);
  const pad = new Uint8Array(await sub.encrypt({ name: 'AES-CBC', iv: last }, key, new Uint8Array(0)));
  return new Uint8Array(await sub.decrypt({ name: 'AES-CBC', iv }, key, join(data, pad)));
}
async function ecb(key, data) {
  const out = await cbc(key, new Uint8Array(16), data);
  for (let i = 16; i < out.length; i++) out[i] ^= data[i - 16];
  return out;
}
async function spun(alg, salt, password, count) {
  let h = await hash(alg, salt, utf16(password));
  for (let i = 0; i < count; i++) h = await hash(alg, le32(i), h);
  return h;
}
const sizeOf = (pack) => new DataView(pack.buffer, pack.byteOffset).getUint32(0, true);

export async function unlockXlsx(bytes, password) {
  const ole = readOle2(bytes);
  const info = ole.stream('EncryptionInfo'), pack = ole.stream('EncryptedPackage');
  if (!info || !pack) throw new Error('not a locked workbook');
  const dv = new DataView(info.buffer, info.byteOffset, info.byteLength);
  return dv.getUint16(0, true) === 4 && dv.getUint16(2, true) === 4 ? agile(new TextDecoder().decode(info.subarray(8)), pack, password) : standard(info, dv, pack, password);
}

async function agile(xml, pack, password) {
  const tag = (name) => {
    const body = xml.match(new RegExp(`<(?:\\w+:)?${name}\\s([^>]*)>`))?.[1];
    if (!body) throw new Error('unsupported lock');
    return Object.fromEntries(Array.from(body.matchAll(/(\w+)="([^"]*)"/g), (m) => [m[1], m[2]]));
  };
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const data = tag('keyData'), enc = tag('encryptedKey');
  const alg = (a) => a.hashAlgorithm.replace('SHA', 'SHA-');
  const spin = Number(enc.spinCount);
  if (!(spin <= 1e6)) throw new Error('unsupported lock');
  const salt = b64(enc.saltValue), h = await spun(alg(enc), salt, password, spin), len = enc.keyBits / 8;
  const open = async (block, value) => cbc(await aesKey(join(await hash(alg(enc), h, new Uint8Array(block)), new Uint8Array(32).fill(0x36)).subarray(0, len)), salt.subarray(0, 16), b64(value));
  const input = await open([0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79], enc.encryptedVerifierHashInput);
  const check = await open([0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e], enc.encryptedVerifierHashValue);
  const got = await hash(alg(enc), input.subarray(0, Number(enc.saltSize)));
  if (!same(got, check.subarray(0, got.length))) throw wrong();
  const key = await aesKey((await open([0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6], enc.encryptedKeyValue)).subarray(0, data.keyBits / 8));
  const out = new Uint8Array(pack.length - 8), keySalt = b64(data.saltValue);
  for (let o = 0, n = 0; o < out.length; o += 4096, n++) {
    const iv = (await hash(alg(data), keySalt, le32(n))).subarray(0, 16);
    const part = pack.subarray(8 + o, 8 + o + 4096);
    out.set(await cbc(key, iv, part.subarray(0, part.length - (part.length % 16))), o);
  }
  return out.subarray(0, sizeOf(pack));
}

async function standard(info, dv, pack, password) {
  const head = dv.getUint32(8, true), keyBytes = dv.getUint32(12 + 16, true) / 8, v = 12 + head;
  const salt = info.subarray(v + 4, v + 20);
  const h = await hash('SHA-1', await spun('SHA-1', salt, password, 50000), le32(0));
  const xor = (fill) => { const b = new Uint8Array(64).fill(fill); h.forEach((x, i) => { b[i] ^= x; }); return hash('SHA-1', b); };
  const key = await aesKey(join(await xor(0x36), await xor(0x5c)).subarray(0, keyBytes));
  const verifier = await ecb(key, info.subarray(v + 20, v + 36)), check = await ecb(key, info.subarray(v + 40, v + 72));
  if (!same(await hash('SHA-1', verifier), check.subarray(0, 20))) throw wrong();
  const body = pack.subarray(8);
  return (await ecb(key, body.subarray(0, body.length - (body.length % 16)))).subarray(0, sizeOf(pack));
}

// The first statement file inside a .zip: { name, locked, open(password) }, else null.
export function zipEntry(bytes, max = 5 * 1024 * 1024) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (o) => dv.getUint16(o, true), u32 = (o) => dv.getUint32(o, true);
  let end = bytes.length - 22;
  while (end >= 0 && u32(end) !== 0x06054b50) end--;
  if (end < 0) return null;
  for (let o = u32(end + 16), i = 0; i < u16(end + 10); i++) {
    const flags = u16(o + 8), csize = u32(o + 20), nameLen = u16(o + 28), extraLen = u16(o + 30), at = u32(o + 42);
    const name = new TextDecoder().decode(bytes.subarray(o + 46, o + 46 + nameLen));
    if (/\.(pdf|csv|xlsx)$/i.test(name)) {
      let method = u16(o + 10), strength = 0;
      for (let e = o + 46 + nameLen; e < o + 46 + nameLen + extraLen; e += 4 + u16(e + 2)) if (u16(e) === 0x9901) { strength = bytes[e + 8]; method = u16(e + 9); }
      if (u32(o + 24) > max) throw new Error('too large');
      const start = at + 30 + u16(at + 26) + u16(at + 28);
      const entry = { flags, method, strength, crc: u32(o + 16), time: u16(o + 12), size: u32(o + 24), data: bytes.subarray(start, start + csize) };
      return { name, locked: !!(flags & 1), open: (password) => openEntry(entry, password) };
    }
    o += 46 + nameLen + extraLen + u16(o + 32);
  }
  return null;
}

const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crcStep = (c, b) => (CRC[(c ^ b) & 255] ^ (c >>> 8)) >>> 0;

async function openEntry({ flags, method, strength, crc, time, size, data }, password) {
  let plain = data;
  if (flags & 1 && strength) {
    const len = 8 + strength * 8, salt = data.subarray(0, len / 2);
    const base = await sub.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await sub.deriveBits({ name: 'PBKDF2', hash: 'SHA-1', salt, iterations: 1000 }, base, (len * 2 + 2) * 8));
    if (!same(bits.subarray(len * 2), data.subarray(len / 2, len / 2 + 2))) throw wrong();
    const key = await sub.importKey('raw', bits.subarray(0, len), 'AES-CTR', false, ['encrypt']);
    const body = data.subarray(len / 2 + 2, data.length - 10);
    plain = new Uint8Array(body.length);
    for (let o = 0, n = 1; o < body.length; o += 16, n++) { // the counter of this format is little-endian, so one block at a time
      const counter = new Uint8Array(16); counter.set(le32(n));
      plain.set(new Uint8Array(await sub.encrypt({ name: 'AES-CTR', counter, length: 128 }, key, body.subarray(o, o + 16))), o);
    }
  } else if (flags & 1) {
    let k0 = 0x12345678, k1 = 0x23456789, k2 = 0x34567890;
    const update = (c) => { k0 = crcStep(k0, c); k1 = (Math.imul((k1 + (k0 & 255)) >>> 0, 134775813) + 1) >>> 0; k2 = crcStep(k2, k1 >>> 24); };
    new TextEncoder().encode(password).forEach(update);
    const all = data.map((c) => { const t = (k2 | 2) & 0xffff, p = c ^ ((Math.imul(t, t ^ 1) >>> 8) & 255); update(p); return p; });
    if (all[11] !== (flags & 8 ? time >>> 8 : crc >>> 24)) throw wrong();
    plain = all.subarray(12);
  }
  let out;
  try { out = method === 8 ? inflateSync(plain, { out: new Uint8Array(size) }) : plain; } catch { throw flags & 1 ? wrong() : new Error('damaged'); }
  if (flags & 1 && !strength && (out.reduce(crcStep, 0xffffffff) ^ 0xffffffff) >>> 0 !== crc) throw wrong();
  return out;
}
