// vault-wrap-check.mjs — the Vault key under the PIN (Decision 979): a wrapper made by the PBKDF2 code (v1) still opens, a new one
// is Argon2id (v2), and a wrong PIN, a changed wrapper or another key is refused. Never regenerate V1.
// Usage: node scripts/sandbox/vault-wrap-check.mjs
import { wrapVmk, createVaultWrap, unwrapVault, vmkMatchesWrap } from '../../src/js/crypto.js';

const V1 = "{\"v\":1,\"salt\":\"Sgq9sUYoFdEYWWDORryfMQ==\",\"iter\":600000,\"iv\":\"g5POrgw6Jn89q3TK\",\"ct\":\"PS7oeIPCEKyoBJXgbaHRQ+c6HEI2NPFr9P12Hk10T7ICUgIn0jS5lXS/FxdMZIVY\",\"kcv\":\"sbnOMkFF2bs=\"}"; // key bytes 255 down to 224, PIN 4826
let n = 0, fails = 0;
const ok = (label, cond) => { n++; if (!cond) { fails++; console.log('FAIL ' + label); } };
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const vmk = Uint8Array.from({ length: 32 }, (_, i) => 255 - i);

const old = await unwrapVault('4826', V1);
ok('v1 opens', old && old.old === true && same(old.vmk, vmk));
ok('v1 wrong PIN', (await unwrapVault('4827', V1)) === null);
ok('v1 check value', await vmkMatchesWrap(vmk, V1));

const wrap = await wrapVmk(old.vmk, '4826'); // the upgrade after unlock
const w = JSON.parse(wrap);
ok('v2 is Argon2id at 64 MiB', w.v === 2 && w.m === 64 && w.t === 3);
ok('check value unchanged', w.kcv === JSON.parse(V1).kcv && await vmkMatchesWrap(vmk, wrap));
const now = await unwrapVault('4826', wrap);
ok('v2 opens', now && now.old === false && same(now.vmk, vmk));
ok('v2 wrong PIN', (await unwrapVault('4827', wrap)) === null);
ok('v2 empty PIN', (await unwrapVault('', wrap)) === null);
ok('v2 cipher changed', (await unwrapVault('4826', JSON.stringify({ ...w, ct: (w.ct[0] === 'A' ? 'B' : 'A') + w.ct.slice(1) }))) === null);
for (const bad of ['', 'x', 'null', '{}', '{"v":3}']) ok('unreadable ' + bad, (await unwrapVault('4826', bad)) === null);
const made = await createVaultWrap('1234');
ok('new Vault', made.vmk.length === 32 && same((await unwrapVault('1234', made.wrap)).vmk, made.vmk));

console.log(n + ' checks, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
