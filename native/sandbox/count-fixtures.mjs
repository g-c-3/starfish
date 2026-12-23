// Cases for CountCheck.kt, answered by the current app's askCount with a stand-in for its dialog. Run: node native/sandbox/count-fixtures.mjs out.json
import { writeFileSync } from 'node:fs';

const els = new Map();
let buttons = [];
const el = (id) => {
  if (!els.has(id)) {
    const e = { id, textContent: '', checked: false, classList: { add() {}, remove() {}, toggle() {} }, onclick: null,
      set innerHTML(h) { buttons = [...h.matchAll(/data-i="(\d+)">([^<]*)</g)].map((m) => ({ dataset: { i: m[1] }, label: m[2].replace(/&#39;/g, "'"), onclick: null })); },
      querySelectorAll: () => buttons };
    els.set(id, e);
  }
  return els.get(id);
};
globalThis.document = { getElementById: el, querySelector: () => null, querySelectorAll: () => [], activeElement: null, addEventListener() {}, documentElement: { lang: 'en', dir: 'ltr', getAttribute: () => null, setAttribute() {}, style: {} } };
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
const { askCount } = await import('../../src/js/moneyui.js');

let s = 895;
const rnd = (n) => { s = (s * 48271) % 2147483647; return s % n; };
const pool = [['HDFC', 'bank'], ['axis', 'bank'], ['SBI', 'bank'], ['Visa', 'credit'], ['amex', 'credit'], ['Wallet', 'prepaid'], ['Car', 'loan'], ['Ravi', 'finance']];
const cases = [];
for (let c = 0; c < 600; c++) {
  const items = pool.filter(() => rnd(2)).map(([account, acctType], n) => ({ kind: 'opening', account, acctType, amount: 100, at: 1000 + n }));
  const kind = ['spent', 'received', 'deposit', 'withdrawal', 'topay', 'toreceive'][rnd(6)];
  const method = ['', 'UPI', 'card', ' Upi '][rnd(4)];
  const defaults = {};
  const key = kind === 'deposit' || kind === 'withdrawal' ? `@${kind}` : method.trim().toLowerCase() || '@none';
  if (rnd(3) === 0) defaults[key] = { a: ['HDFC', 'Gone', '', 'Cash in hand', 'Visa'][rnd(5)], ...(rnd(2) ? { c: 1 } : {}) };
  const picks = Array.from({ length: 3 }, () => [rnd(12), rnd(2) === 1]);
  const asked = [];
  let step = 0;
  const hooks = { open: () => queueMicrotask(() => {
    const [i, tick] = picks[step++];
    const b = buttons[i % buttons.length];
    const canRemember = tick;
    el('cd-remember').checked = canRemember;
    asked.push(buttons.map((x) => x.label).join('|'));
    b.onclick();
  }), close() {} };
  const value = { kind, method, amount: 500 };
  const res = await askCount({ value, items, defaults, canRemember: true, hooks });
  const rem = res.remember[0];
  cases.push({ items, kind, method, defaults, picks: picks.map(([i, t]) => ({ i, t })), want: [asked.join(';'), res.value.account || '', res.value.counter || '', rem ? `${rem[0]}=${rem[1].a},${rem[1].c ?? '-'}` : ''].join(' / ') });
}
writeFileSync(process.argv[2], JSON.stringify(cases));
console.log(cases.filter((c) => c.want.includes('=')).length, 'remembering cases');
