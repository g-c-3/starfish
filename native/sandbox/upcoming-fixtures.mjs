// Expected outputs from the current app's money.js for UpcomingCheck.kt. Usage: TZ=<zone> node native/sandbox/upcoming-fixtures.mjs <out.json>
import { writeFileSync } from 'node:fs';
import { status, dueAfter, nextDue, markPaid, setDone, normalize, summary } from '../../src/js/money.js';

let seed = 4242;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const day = (y, m, d) => new Date(y, m - 1, d).getTime();
const dues = [day(2026, 1, 31), day(2024, 2, 29), day(2026, 3, 7), day(2026, 10, 25), day(2026, 12, 18), day(2026, 3, 28), day(2026, 8, 31), day(2026, 11, 30)];
const canon = (v) => (v === null || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(canon) : Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, canon(v[k])])));
const cases = [];
for (let n = 0; n < 400; n++) {
  const due = pick(dues);
  const d = { kind: pick(['topay', 'toreceive', 'topay', 'spent']), amount: 12345, category: '', method: '', at: due - 86400000, person: 'Ann', due, doneAt: rnd() < 0.2 ? due : null };
  if (rnd() < 0.7) { d.repeat = pick(['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'bogus']); if (rnd() < 0.6) d.day = 1 + Math.floor(rnd() * 31); if (rnd() < 0.3) d.slot = due - 86400000 * Math.floor(rnd() * 10); if (rnd() < 0.4) d.until = due + 86400000 * Math.floor(rnd() * 120); }
  const now = due + 86400000 * Math.floor(rnd() * 6 - 2) + Math.floor(rnd() * 86400000);
  const mp = markPaid(d, now);
  const sd = setDone(d, rnd() < 0.5, now);
  const c = { d, now, status: status(d, now), nextDue: nextDue(d) };
  c.mp = mp.ok ? { paid: canon(mp.paid), next: canon(mp.next), inPlace: mp.inPlace } : null;
  c.sdDone = setDone(d, true, now); c.sdOpen = setDone(d, false, now);
  c.sdDone = c.sdDone.ok ? canon(c.sdDone.value) : null; c.sdOpen = c.sdOpen.ok ? canon(c.sdOpen.value) : null;
  cases.push(c);
}
const after = [];
for (const due of dues) for (const repeat of ['daily', 'weekly', 'monthly', 'quarterly', 'yearly']) for (const steps of [1, 2, 13]) for (const dd of [undefined, 29, 31]) {
  after.push({ due, repeat, steps, day: dd ?? null, out: dueAfter(due, repeat, steps, dd) });
}
// Bank entries, corrections and their summary words (Decision 843).
const banks = [];
for (let n = 0; n < 120; n++) {
  const kind = pick(['deposit', 'withdrawal']);
  const i = { kind, amount: 100 * (1 + Math.floor(rnd() * 900)), category: pick(['', 'Rent', 'Food']), method: pick(['', 'Cash']), at: 1790000000000 + n, account: pick(['', 'HDFC', ' Wallet ']), via: pick(['', 'atm', 'challan', 'draft', 'cheque', 'bogus']), counter: pick(['', 'Cash in hand', 'Wallet']), person: pick(['', 'Ann']) };
  const r = normalize(i);
  banks.push({ i, out: r.ok ? canon({ v: 1, ...r.value }) : null, summary: r.ok ? summary(r.value) : null });
}
const adjusts = [];
for (let n = 0; n < 120; n++) {
  const i = { kind: 'adjust', account: pick(['', 'HDFC', 'Cash in hand']), dir: pick(['up', 'down']), amount: pick([0, 1, 250, 99999]), reason: pick(['starting', 'missed', 'fee', 'other', 'bogus']), note: pick(['', 'bank fee', '  x  ']), at: 1790000000000 + n, ...(rnd() < 0.5 ? { from: 1000, to: 1250 } : {}) };
  const r = normalize(i);
  adjusts.push({ i, out: r.ok ? canon({ v: 1, ...r.value }) : null, summary: r.ok ? summary(r.value) : null });
}
writeFileSync(process.argv[2], JSON.stringify({ cases, after, banks, adjusts }));
