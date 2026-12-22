// Expected history lines from the current app's balance.js for LedgerCheck.kt. Usage: node native/sandbox/ledger-fixtures.mjs <out.json>
import { writeFileSync } from 'node:fs';
import { accountsOf, ledger, matchUp, describeLine } from '../../src/js/balance.js';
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
  const lines = ledger(items, key).lines.map((l) => {
    const e = l.entry, across = l.role === 'counter';
    let w = across && !e.account ? { title: e.link || KIND_LABELS[e.kind] } : describeLine(l);
    // Decision 879, unlike the current app: a move between two accounts reads "<its name> to|from <the other>".
    if (l.kind === 'move' && (e.kind === 'deposit' || e.kind === 'withdrawal')) {
      const other = across ? e.account : e.counter, label = e.link || KIND_LABELS[e.kind];
      const name = other ? `${label} ${(e.kind === 'deposit') !== across ? 'from' : 'to'} ${other}` : label;
      w = across ? { title: name } : { ...w, title: e.person ? `${name} · ${e.person}` : name };
    }
    return [l.at, l.delta, l.balance, l.kind, w.title, [w.sub, w.note].filter(Boolean).join('|')].join('~');
  });
  const L = ledger(items, key), ls = L ? L.lines : [], off = ls.map((l, i) => i).filter((i) => i % 3 === 1);
  const close = L ? L.close : 0, statement = close + (cases.length % 4 === 0 ? 0 : (ls[cases.length % (ls.length || 1)]?.delta || 7));
  const m = matchUp({ lines: ls, close, statement, unticked: new Set(off.map((i) => ls[i].seq)) });
  cases.push({ items, key, lines, off, statement, match: [m.cleared, m.diff, ...(m.hint || []).map((l) => ls.indexOf(l))].join(',') });
}
writeFileSync(process.argv[2], JSON.stringify({ cases }));
