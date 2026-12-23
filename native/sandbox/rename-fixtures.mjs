// Cases for RenameCheck.kt, answered by the current app. Run: node native/sandbox/rename-fixtures.mjs out.json
import { writeFileSync } from 'node:fs';
import { renameAccountIn, accountKey } from '../../src/js/balance.js';
import { summary } from '../../src/js/money.js';

let s = 897;
const rnd = (n) => { s = (s * 48271) % 2147483647; return s % n; };
const names = ['HDFC', 'hdfc', 'SBI', 'Wallet', '', undefined];
const cases = Array.from({ length: 600 }, () => {
  const d = { kind: ['spent', 'deposit', 'opening', 'adjust', 'details'][rnd(5)], amount: rnd(100000), account: names[rnd(6)], counter: names[rnd(6)] };
  if (rnd(3) === 0) d.splits = [{ account: names[rnd(6)], amount: 1 }, { account: names[rnd(6)], amount: 2 }];
  if (d.kind === 'adjust') d.dir = rnd(2) ? 'up' : 'down';
  const clean = JSON.parse(JSON.stringify(d));
  const from = accountKey(['HDFC', 'SBI'][rnd(2)]);
  const after = renameAccountIn(clean, from, 'New Bank');
  const label = rnd(2) ? summary(clean) : 'My own words';
  return { d: clean, from, label, after, labelAfter: after && label === summary(clean) ? summary(after) : label };
});
writeFileSync(process.argv[2], JSON.stringify(cases));
