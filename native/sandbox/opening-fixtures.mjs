// Expected outputs from the current app's money.js for OpeningCheck.kt. Usage: node native/sandbox/opening-fixtures.mjs <out.json>
import { writeFileSync } from 'node:fs';
import * as M from '../../src/js/money.js';

let seed = 861;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const MAX = 10_000_000_000_000;
const cases = [];
for (let n = 0; n < 200; n++) {
  const c = {
    account: pick(['HDFC', ' Car loan ', 'Ravi', 'A'.repeat(50)]),
    type: pick(['cash', 'bank', 'credit', 'prepaid', 'loan', 'finance']),
    amount: pick([0, 100, 123456, MAX]),
    at: 1_700_000_000_000 + n,
    party: pick(['', ' ', 'SBI', ' Bank of X ', 'L'.repeat(60)]),
    total: pick([null, 0, 1, 500000, MAX, MAX + 1]),
    purpose: pick(['', ' ', 'Shop', ' Medical ', 'P'.repeat(100)]),
  };
  const r = M.normalize({ kind: 'opening', amount: c.amount, account: c.account, acctType: c.type, at: c.at, party: c.party, total: c.total ?? undefined, purpose: c.purpose });
  cases.push({ ...c, json: JSON.parse(M.toJson(r.value)) });
}
writeFileSync(process.argv[2], JSON.stringify({ cases }));
