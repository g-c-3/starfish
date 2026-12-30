// levels-check.mjs — the level layer (Decision 978): every level round-trips, any change to a blob or its binding is refused, and the
// samples below, sealed by the first version of the format, still open. Never regenerate the samples. Usage: node scripts/sandbox/levels-check.mjs
import { createSealer, levelOf, wrapKeyArgon, unwrapKeyArgon } from '../../src/js/levels.js';

const SAMPLES = {"1": "QUwBAR/JNn/aGYqR29dBrFAcUuGxflrg5VTSdhUpgQahbdxSgQirUdZZ79u8Ng==", "2": "QUwBAkxgnQTI9t5uQPMb2CqpjVI+nvBugJw2/0OBGXdbatwnMrRG2jsdOJqjVp/jYmJQs/GUiY8F1A==", "3": "QUwBA0H5jV/Behk1JDe9igondgu72p2AN+xMt0fS5C1Nvo9VWRoeyyS9cd0gtKTJhLVbdQn5opJp8/p8ilHFNhtifThAq0nVIPd3x9ggvHqTerSuzjE="};
const WRAP = "{\"v\":2,\"m\":8,\"t\":1,\"salt\":\"G3pdkdxRPyM8nhC5t8EmMg==\",\"iv\":\"zSF9qz8vgcVVRo8i\",\"ct\":\"8lvIRyrlBEMwaVCNAXB5cnTE70W9C2t71qruxYtBVT1pRrEYxNgsOcJbR/d0+DkF\"}";

let n = 0, fails = 0;
const ok = (label, cond) => { n++; if (!cond) { fails++; if (fails < 10) console.log('FAIL ' + label); } };
const refused = async (label, job) => { let threw = false; try { await job(); } catch { threw = true; } ok(label, threw); };
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const bytes = (len) => { const b = new Uint8Array(len); for (let i = 0; i < len; i += 65536) crypto.getRandomValues(b.subarray(i, i + 65536)); return b; };

const root = Uint8Array.from({ length: 32 }, (_, i) => i);
const s = await createSealer(root);
const other = await createSealer(bytes(32));

for (const level of [1, 2, 3]) {
  const old = new Uint8Array(Buffer.from(SAMPLES[level], 'base64'));
  ok(`sample ${level}`, new TextDecoder().decode(await s.open(old, 'entry-1|body')) === 'Arkly sample ' + level);
  for (const len of [0, 1, 17, 1 << 20]) {
    const plain = bytes(len);
    const blob = await s.seal(level, plain, 'a|b');
    ok(`round trip ${level}/${len}`, levelOf(blob) === level && same(await s.open(blob, 'a|b'), plain));
  }
  const blob = await s.seal(level, bytes(40), 'a|b');
  ok(`fresh nonce ${level}`, !same(await s.seal(level, bytes(40), 'a|b'), blob));
  for (let i = 0; i < blob.length; i++) {
    const bad = blob.slice(); bad[i] ^= 1;
    await refused(`byte ${i} of level ${level}`, () => s.open(bad, 'a|b'));
  }
  for (const other_ of [1, 2, 3].filter((x) => x !== level)) {
    const bad = blob.slice(); bad[3] = other_;
    await refused(`level ${level} called ${other_}`, () => s.open(bad, 'a|b'));
  }
  await refused(`moved ${level}`, () => s.open(blob, 'a|c'));
  await refused(`other key ${level}`, () => other.open(blob, 'a|b'));
  await refused(`cut ${level}`, () => s.open(blob.subarray(0, blob.length - 1), 'a|b'));
}
await refused('Off seals nothing', () => s.seal(0, bytes(4), 'a'));
await refused('unbound', () => s.seal(1, bytes(4), ''));
await refused('plain bytes do not open', () => s.open(bytes(64).fill(7), 'a'));
await refused('short key', () => createSealer(bytes(16)));

ok('sample wrapper', same(await unwrapKeyArgon('2468', WRAP), root));
ok('wrong PIN', (await unwrapKeyArgon('2469', WRAP)) === null);
const wrap = await wrapKeyArgon(root, '13579', 64);
ok('wrapper round trip', same(await unwrapKeyArgon('13579', wrap), root));
for (const change of [{ m: 63 }, { t: 2 }, { v: 1 }, { m: 100000 }]) ok('changed wrapper ' + JSON.stringify(change), (await unwrapKeyArgon('13579', JSON.stringify({ ...JSON.parse(wrap), ...change }))) === null);

console.log(`${n} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
