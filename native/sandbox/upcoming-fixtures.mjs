// Expected outputs from the current app's money.js for UpcomingCheck.kt. Usage: TZ=<zone> node native/sandbox/upcoming-fixtures.mjs <out.json>
import { writeFileSync } from 'node:fs';
import { status, dueAfter, nextDue, markPaid, setDone, normalize, summary, toJson, reschedule } from '../../src/js/money.js';
import { upcomingAlerts } from '../../src/js/upcomingnotify.js';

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
// New Upcoming entries with an end day and the notify switch (Decision 852).
const ups = [];
for (let n = 0; n < 200; n++) {
  const due = pick(dues);
  const i = { kind: pick(['topay', 'toreceive']), amount: 100 * (1 + Math.floor(rnd() * 900)), category: pick(['', 'Rent']), method: pick(['', 'UPI']), at: due - 86400000, person: pick(['', 'Ann', ' Bob ']), due, doneAt: null };
  if (rnd() < 0.8) i.repeat = pick(['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'bogus']);
  if (rnd() < 0.6) i.until = due + 86400000 * Math.floor(rnd() * 400 - 3) + Math.floor(rnd() * 86400000);
  if (rnd() < 0.3) i.notify = false;
  const r = normalize(i);
  ups.push({ i, out: r.ok ? canon({ v: 1, ...r.value }) : null });
}
// Reschedule of an open Upcoming entry (Decision 735) and the form's changes to an entry (Decision 854).
const moves = [];
for (let n = 0; n < 300; n++) {
  const due = pick(dues);
  const d = { kind: pick(['topay', 'toreceive', 'spent']), amount: 500, category: '', method: '', at: due - 86400000, person: 'Ann', due, doneAt: rnd() < 0.15 ? due : null };
  if (rnd() < 0.7) { d.repeat = pick(['daily', 'weekly', 'monthly', 'quarterly', 'yearly']); if (rnd() < 0.4) d.slot = due - 86400000 * Math.floor(rnd() * 10); if (rnd() < 0.5) d.until = due + 86400000 * Math.floor(rnd() * 60); }
  const r0 = normalize(d); if (!r0.ok) continue;
  const to = rnd() < 0.15 ? due + Math.floor(rnd() * 86400000) : pick(dues) + Math.floor(rnd() * 86400000);
  const r = reschedule(r0.value, to);
  moves.push({ d: canon({ v: 1, ...r0.value }), to, out: r.ok ? canon({ v: 1, ...r.value }) : null });
}
const FORM = ['kind', 'amount', 'category', 'method', 'person', 'due', 'day', 'until', 'repeat', 'slot', 'notify', 'account', 'via', 'counter', 'doneAt'];
const isUp = (k) => k === 'topay' || k === 'toreceive';
const edits = [];
for (let n = 0; n < 400; n++) {
  const due = pick(dues);
  const kind0 = pick(['topay', 'toreceive', 'spent', 'received', 'deposit', 'withdrawal']);
  const d = { kind: kind0, amount: 700, category: 'Rent', method: 'UPI', at: due - 86400000, person: 'Ann', account: pick(['', 'HDFC']) };
  if (isUp(kind0)) { d.due = due; d.doneAt = rnd() < 0.2 ? due : null; if (rnd() < 0.6) { d.repeat = pick(['weekly', 'monthly', 'yearly']); if (rnd() < 0.4) d.slot = due - 86400000 * 3; if (rnd() < 0.4) d.until = due + 86400000 * 90; } if (rnd() < 0.2) d.notify = false; }
  if (kind0 === 'deposit' || kind0 === 'withdrawal') { d.via = 'atm'; d.counter = 'Wallet'; }
  const r0 = normalize(d); if (!r0.ok) continue;
  const old = r0.value;
  const kind = rnd() < 0.7 ? kind0 : pick(['topay', 'toreceive', 'spent', 'received', 'deposit', 'withdrawal']);
  const up = isUp(kind);
  const sameDue = up && old.due && rnd() < 0.5;
  const nd = up ? (sameDue ? old.due + Math.floor(rnd() * 3600000) : pick(dues)) : null;
  const repeat = up && rnd() < 0.7 ? (rnd() < 0.5 && old.repeat ? old.repeat : pick(['weekly', 'monthly', 'yearly', 'bogus'])) : '';
  const until = up && rnd() < 0.4 ? (nd + 86400000 * Math.floor(rnd() * 200 - 3)) : null;
  const nv = { kind, amount: pick([100, 12345, 0]), category: pick(['', 'Food']), method: pick(['', 'Cash']), person: pick(['', 'Bob ']), account: pick(['', 'HDFC']), via: pick(['', 'atm', 'zzz']), counter: pick(['', 'Wallet']), notify: rnd() < 0.7, due: nd, repeat, until };
  // The model of the form's rule: keep what the form does not own, and `day` and `slot` while the due day and the repeat stay.
  const m = { ...old }; for (const k of FORM) delete m[k];
  Object.assign(m, { kind, amount: nv.amount, category: nv.category, method: nv.method });
  if (up) {
    Object.assign(m, { person: nv.person, due: nd, doneAt: isUp(old.kind) ? (old.doneAt || null) : null });
    if (repeat) { m.repeat = repeat; if (until !== null) m.until = until; }
    if (!nv.notify) m.notify = false;
    const same = isUp(old.kind) && old.due && new Date(nd).toDateString() === new Date(old.due).toDateString() && (old.repeat || '') === repeat;
    if (same && repeat) { if (old.day !== undefined) m.day = old.day; if (old.slot !== undefined) m.slot = old.slot; }
  } else {
    Object.assign(m, { person: nv.person, account: nv.account });
    if (kind === 'deposit' || kind === 'withdrawal') Object.assign(m, { via: nv.via, counter: nv.counter });
  }
  const r = normalize(m);
  edits.push({ old: canon({ v: 1, ...old }), nv, out: r.ok ? canon({ v: 1, ...r.value }) : null });
}
// Editing a done entry changes what was paid, never its schedule (Decision 856).
const dones = [];
for (let n = 0; n < 250; n++) {
  const due = pick(dues);
  const k0 = pick(['topay', 'toreceive']);
  const d = { kind: k0, amount: 900, category: 'Rent', method: 'UPI', at: due - 86400000, person: pick(['', 'Ann']), due, doneAt: due + 3600000 };
  if (rnd() < 0.7) { d.repeat = pick(['daily', 'weekly', 'monthly', 'yearly']); if (rnd() < 0.5) d.until = due + 86400000 * Math.floor(rnd() * 90); if (rnd() < 0.3) d.slot = due - 86400000 * 3; }
  if (rnd() < 0.3) d.notify = false;
  const r0 = normalize(d); if (!r0.ok) continue;
  const nv = { kind: rnd() < 0.7 ? k0 : pick(['topay', 'toreceive', 'spent']), amount: pick([100, 4500]), category: pick(['', 'Food']), method: pick(['', 'Cash']), person: pick(['', 'Bob ']) };
  const r = normalize({ ...r0.value, ...nv });
  dones.push({ old: canon({ v: 1, ...r0.value }), nv, out: r.ok ? canon({ v: 1, ...r.value }) : null });
}
// Due-day notifications (Decision 851): sets of entries, some done, some switched off, some past, with the JS alerts they give.
const alerts = [];
for (let n = 0; n < 150; n++) {
  const now = day(2026, 1 + Math.floor(rnd() * 12), 1 + Math.floor(rnd() * 28)) + Math.floor(rnd() * 86400000);
  const rows = [];
  for (let k = 0, size = 1 + Math.floor(rnd() * 8); k < size; k++) {
    const due = day(2026, 1 + Math.floor(rnd() * 12), 1 + Math.floor(rnd() * 28));
    const d = { kind: pick(['topay', 'toreceive', 'spent']), amount: 500, category: '', method: '', at: due, person: pick(['', 'Ann', 'Rent Co']), due, doneAt: rnd() < 0.2 ? due : null };
    if (rnd() < 0.2) d.notify = false;
    const r = normalize(d);
    if (r.ok) rows.push({ id: `e${n}-${k}`, type: 'money', money_json: toJson(r.value) });
  }
  const out = upcomingAlerts(rows, now).map((a) => ({ id: a.id, at: a.at, title: a.title, body: a.body }));
  alerts.push({ now, rows, out });
}
writeFileSync(process.argv[2], JSON.stringify({ cases, after, banks, adjusts, alerts, ups, moves, edits, dones }));
