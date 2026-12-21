// Expected history lines from the current app's balance.js for LedgerCheck.kt. Usage: node native/sandbox/ledger-fixtures.mjs <out.json>
import { writeFileSync } from 'node:fs';
import { accountsOf, ledger, describeLine } from '../../src/js/balance.js';
import { KIND_LABELS } from '../../src/js/money.js';

let seed = 20261221;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const DAY = 86400000, T0 = new Date(2026, 0, 10).getTime();
const names = ['Cash in hand', 'HDFC', 'hdfc ', 'ICICI Card', 'Wallet', 'Loan 2'];
const time = () => T0 + Math.floor(rnd() * 6) * DAY + pick([0, 3600000, 7200000]);
const amt = () => 100 * (1 + Math.floor(rnd() * 500));
function item() {
  const kind = pick(['spent', 'spent', 'received', 'deposit', 'withdrawal', 'topay', 'toreceive', 'opening', 'adjust', 'details']);
  const d = { kind, amount: amt(), at: time(), category: pick(['', 'Food', 'a, b ,']), method: pick(['', 'UPI']) };
  if (rnd() < 0.85) d.account = pick(names);
  if (rnd() < 0.3) d.person = pick(['Ann', '']);
  if (kind === 'opening') { d.account = pick(names); d.acctType = pick(['bank', 'credit', 'loan', 'prepaid']); }
  if (kind === 'adjust') { d.account = pick(names); d.dir = pick(['up', 'down']); d.reason = pick(['starting', 'missed', 'wrong', 'fee', 'interest', 'cash', 'reconciled', 'other']); d.note = pick(['', 'x']); }
  if (kind === 'deposit' || kind === 'withdrawal') { if (rnd() < 0.7) d.counter = pick(names); if (rnd() < 0.3) d.link = pick(['Transfer', 'Top-up', 'Bill Payment']); }
  if ((kind === 'topay' || kind === 'toreceive') && rnd() < 0.6) d.doneAt = time();
  if ((kind === 'spent' || kind === 'received') && rnd() < 0.25) d.splits = [{ method: 'Cash', amount: 100, account: pick(names) }, { method: 'UPI', amount: 200 }];
  return d;
}
const cases = [];
for (let n = 0; n < 400; n++) {
  const items = Array.from({ length: 1 + Math.floor(rnd() * 25) }, item);
  const key = pick([...accountsOf(items).keys()]);
  const lines = ledger(items, key).lines.map((l) => { const w = l.role === 'counter' && !l.entry.account ? { title: l.entry.link || KIND_LABELS[l.entry.kind] } : describeLine(l); const e = l.entry;
    // Decision 878, beyond the current app: the receiving side names the other account.
    const other = l.role !== 'counter' && l.kind === 'move' && e.counter && (e.kind === 'deposit' || e.kind === 'withdrawal') ? `Transfer ${e.kind === 'deposit' ? 'from' : 'to'} ${e.counter}` : '';
    return [l.at, l.delta, l.balance, l.kind, w.title, [w.sub, w.note, other].filter(Boolean).join('|')].join('~'); });
  cases.push({ items, key, lines });
}
writeFileSync(process.argv[2], JSON.stringify({ cases }));
