// Expected outputs from the current app's money.js, balance.js and acctdetails.js for CloseCheck.kt. Usage: node native/sandbox/close-fixtures.mjs <out.json>
import { writeFileSync } from 'node:fs';
import * as M from '../../src/js/money.js';
import { accountsOf, balances, accountKey } from '../../src/js/balance.js';

let seed = 20261220;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const T0 = new Date(2026, 0, 10).getTime(), DAY = 86400000;
const names = ['HDFC', 'hdfc ', 'Visa', 'Wallet', 'Cash in hand', 'Zeta'];
const longText = (n) => 'x'.repeat(n) + ' ';
function item() {
  const kind = pick(['opening', 'opening', 'deposit', 'withdrawal', 'spent', 'adjust', 'details', 'details', 'details']);
  const d = { kind, amount: 100 * (1 + Math.floor(rnd() * 50)), at: T0 + Math.floor(rnd() * 5) * DAY, category: '', method: '' };
  d.account = pick(names);
  if (kind === 'opening') { d.acctType = pick(['bank', 'credit', 'prepaid']); if (rnd() < 0.3) d.amount = 0; }
  if (kind === 'adjust') d.dir = pick(['up', 'down']);
  if (kind === 'deposit' || kind === 'withdrawal') d.counter = pick(names);
  if (kind === 'details') {
    d.amount = 0; d.number = pick(['', '1234', ' 55 ', longText(60)]); d.notes = pick(['', 'a note', longText(250)]); d.loanName = pick(['', 'Car', longText(50)]);
    if (rnd() < 0.5) d.closedAt = d.at;
  }
  return d;
}
const cases = [];
for (let n = 0; n < 300; n++) {
  const items = Array.from({ length: 1 + Math.floor(rnd() * 14) }, item);
  const map = accountsOf(items);
  const visible = new Set(balances(items).accounts.map((a) => a.key));
  const cash = accountKey('Cash in hand');
  const details = {}; for (const [k, a] of map) details[k] = { number: a.details.number, notes: a.details.notes, loanName: a.details.loanName, closedAt: a.details.closedAt };
  cases.push({ items, closed: [...map.keys()].filter((k) => k !== cash && map.get(k).details.closedAt !== null && !visible.has(k)).sort(), details });
}
const actions = [];
for (let n = 0; n < 120; n++) {
  const latest = rnd() < 0.15 ? null : { kind: 'details', amount: 0, account: 'HDFC', number: pick(['', '1234', ' 55 ', longText(60)]), notes: pick(['', 'a note', longText(250)]), loanName: pick(['', 'Car', longText(50)]), at: 1 };
  const account = pick(['HDFC', ' Visa ', 'A'.repeat(50)]);
  const closedAt = rnd() < 0.5 ? null : T0 + Math.floor(rnd() * 99) * DAY;
  const at = T0 + Math.floor(rnd() * 99) * DAY;
  const r = M.normalize({ ...(latest || {}), kind: 'details', account, closedAt, at });
  actions.push({ latest, account, closedAt, at, summary: M.summary(r.value), json: JSON.parse(M.toJson(r.value)) });
}
writeFileSync(process.argv[2], JSON.stringify({ cases, actions }));
