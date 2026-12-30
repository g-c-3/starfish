// vault-field-check.mjs — Vault text at each level (Decision 980): fields written by the earlier code still open, Good writes the same
// form as before, Super and Supreme write bound v3 blobs that every level reads, and nothing unbound is written above Good.
// Never regenerate OLD. Usage, from the repo root: node scripts/sandbox/vault-field-check.mjs
import fs from 'fs';
import { vmkToKey, setVaultLevel, encryptPrivateNote, decryptPrivateNote, isBoundField } from '../../src/js/crypto.js';

const OLD = {"v1":"{\"cipher\":\"iQwaIg69zmd2p3UUohr4TJhGrjU+2lnsCa3p\",\"iv\":\"5y12plhM02y2z4sP\"}","v2":"{\"v\":2,\"cipher\":\"e6n8flLCm/zk+IyXtfGR4KllMyelLSLDEg==\",\"iv\":\"ptuSYJT1Wjl0Ggnb\"}"}; // key bytes i*3
let n = 0, fails = 0;
const ok = (label, cond) => { n++; if (!cond) { fails++; console.log('FAIL ' + label); } };
const refused = async (label, job) => { let threw = false; try { await job(); } catch { threw = true; } ok(label, threw); };
const vmk = Uint8Array.from({ length: 32 }, (_, i) => i * 3);
const key = await vmkToKey(vmk);
const texts = ['', 'plain', 'ümlaut ✓ 中', 'x'.repeat(200000)];
const written = [];
for (const level of [1, 2, 3]) {
  setVaultLevel(key, level);
  ok(`old unbound at ${level}`, (await decryptPrivateNote(key, OLD.v1)) === 'old unbound');
  ok(`old unbound given a binding at ${level}`, (await decryptPrivateNote(key, OLD.v1, 'draft|k')) === 'old unbound');
  ok(`old bound at ${level}`, (await decryptPrivateNote(key, OLD.v2, 'id-1|body')) === 'old bound');
  for (const t of texts) {
    const blob = await encryptPrivateNote(key, t, 'id|f');
    ok(`form ${level}`, blob.startsWith(level === 1 ? '{"v":2,' : '{"v":3,') && isBoundField(blob));
    ok(`round trip ${level}`, (await decryptPrivateNote(key, blob, 'id|f')) === t);
    written.push([blob, t]);
  }
  const one = await encryptPrivateNote(key, 'a', 'id|f');
  await refused(`moved ${level}`, () => decryptPrivateNote(key, one, 'id|g'));
  await refused(`no binding ${level}`, () => decryptPrivateNote(key, one));
  if (level > 1) await refused(`unbound write at ${level}`, () => encryptPrivateNote(key, 'a'));
}
setVaultLevel(key, 1);
for (const [blob, t] of written) ok('any level read at Good', (await decryptPrivateNote(key, blob, 'id|f')) === t);
const other = await vmkToKey(new Uint8Array(32));
await refused('other Vault key', () => decryptPrivateNote(other, written.at(-1)[0], 'id|f'));
await refused('Off is not a level yet', async () => setVaultLevel(key, 0));
ok('a key opened at a level writes it', (await encryptPrivateNote(await vmkToKey(vmk, 3), 'a', 'b')).startsWith('{"v":3,'));
// No Vault write in the app is left without a binding.
for (const f of fs.readdirSync('src/js').filter((x) => x.endsWith('.js') && x !== 'crypto.js')) {
  for (const line of fs.readFileSync('src/js/' + f, 'utf8').split('\n')) {
    const at = line.indexOf('encryptPrivateNote(');
    if (at >= 0 && !line.trimStart().startsWith('//') && !line.includes('import ')) ok(`${f}: unbound write: ${line.trim().slice(0, 90)}`, /Aad\(/.test(line.slice(at)));
  }
}
console.log(n + ' checks, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
