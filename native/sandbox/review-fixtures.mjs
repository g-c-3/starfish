// Cases for ReviewCheck.kt, answered by the current app: unassignedOf, then the steps of app.js reviewUnassigned with askCount and a
// stand-in for its dialog; and the Opening balance Edit account writes (money.js). Run: node native/sandbox/review-fixtures.mjs out.json
import { writeFileSync } from 'node:fs';

const els = new Map();
let buttons = [];
const el = (id) => {
  if (!els.has(id)) {
    els.set(id, { id, textContent: '', checked: false, classList: { add() {}, remove() {}, toggle() {} }, onclick: null,
      set innerHTML(h) { buttons = [...h.matchAll(/data-i="(\d+)">([^<]*)</g)].map((m) => ({ dataset: { i: m[1] }, label: m[2].replace(/&#39;/g, "'"), onclick: null })); },
      querySelectorAll: () => buttons });
  }
  return els.get(id);
};
globalThis.document = { getElementById: el, querySelector: () => null, querySelectorAll: () => [], activeElement: null, addEventListener() {}, documentElement: { lang: 'en', dir: 'ltr', getAttribute: () => null, setAttribute() {}, style: {} } };
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
const { askCount } = await import('../../src/js/moneyui.js');
const { unassignedOf } = await import('../../src/js/balance.js');
const { normalize } = await import('../../src/js/money.js');

let s = 899;
const rnd = (n) => { s = (s * 48271) % 2147483647; return s % n; };
const pool = [['HDFC', 'bank'], ['axis', 'bank'], ['SBI', 'bank'], ['Visa', 'credit'], ['amex', 'credit'], ['Wallet', 'prepaid'], ['Car', 'loan'], ['Ravi', 'finance']];
const some = (list) => list[rnd(list.length)];
const reviews = [];
for (let c = 0; c < 500; c++) {
  const items = pool.filter(() => rnd(2)).map(([account, acctType], n) => ({ kind: 'opening', account, acctType, amount: 100, at: 1000 + n }));
  if (items.length && rnd(3) === 0) items.push({ kind: 'details', account: some(items).account, closedAt: 5000, at: 5000 });
  for (let n = 0; n < 4; n++) {
    const d = { kind: some(['spent', 'received', 'deposit', 'withdrawal', 'topay', 'toreceive']), amount: 500, method: some(['', 'UPI', 'card']), at: 2000 + rnd(1000) };
    if (rnd(4) === 0) d.account = some(['HDFC', 'Visa']);
    if (rnd(4) === 0) d.counter = some(['Cash in hand', 'SBI']);
    if (rnd(6) === 0) d.link = 'Transfer';
    if ((d.kind === 'topay' || d.kind === 'toreceive') && rnd(2)) d.doneAt = 3000 + rnd(1000);
    if (!['deposit', 'withdrawal'].includes(d.kind) && rnd(4) === 0) d.splits = [{ method: 'Cash', amount: 200, ...(rnd(2) ? { account: 'HDFC' } : {}) }, { method: some(['UPI', '']), amount: 300 }];
    items.push(d);
  }
  const rows = unassignedOf(items.map((d, i) => ({ id: String(i), details: d })));
  const runs = [];
  for (const r of rows) {
    const value = { ...r.details };
    if (value.kind === 'deposit' || value.kind === 'withdrawal') delete value.counter;
    const picks = Array.from({ length: 4 }, () => rnd(12));
    const asked = [];
    let step = 0;
    const hooks = { open: () => queueMicrotask(() => { const b = buttons[picks[step++] % buttons.length]; asked.push(buttons.map((x) => x.label).join('|')); b.onclick(); }), close() {} };
    const res = await askCount({ value, items, hooks });
    const same = JSON.stringify([r.details.account, r.details.splits]) === JSON.stringify([res.value.account, res.value.splits]);
    runs.push({ id: r.id, picks, asked: asked.join(';'), after: same ? null : res.value });
  }
  reviews.push({ items, runs });
}

const openings = Array.from({ length: 400 }, () => {
  const type = some(['cash', 'bank', 'credit', 'prepaid', 'loan', 'finance']);
  const lent = type === 'loan' || type === 'finance';
  const old = { kind: 'opening', amount: rnd(100000), account: 'Old', acctType: type, at: 1700000000000 + rnd(100000) * 1000, ...(rnd(3) === 0 ? { cur: '$' } : {}) };
  const change = { amount: rnd(3) ? rnd(100000) : old.amount, days: rnd(2) ? rnd(61) - 30 : 0, party: some(['', 'Bank X']), total: rnd(2) ? rnd(100000) + 1 : null, purpose: some(['', 'Bike']) };
  const at = new Date(old.at); at.setDate(at.getDate() + change.days);
  const want = normalize({ kind: 'opening', cur: old.cur, amount: change.amount, account: 'New', acctType: type, at: at.getTime(), party: type === 'loan' ? change.party : '', total: lent ? change.total ?? undefined : undefined, purpose: type === 'finance' ? change.purpose : '' }).value;
  return { old, change, want };
});
writeFileSync(process.argv[2], JSON.stringify({ reviews, openings }));
console.log(reviews.reduce((n, r) => n + r.runs.length, 0), 'reviews,', reviews.reduce((n, r) => n + r.runs.filter((x) => x.after).length, 0), 'written');
