// Cases for ClockCheck.kt answered by the current app's parseTimeToEpoch (src/js/intents.js), for the forms both read.
// Run: node native/sandbox/clock-fixtures.mjs out.json
import { writeFileSync } from 'node:fs';
const Real = Date;
let NOW = 0;
globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
globalThis.document = { addEventListener() {}, documentElement: { getAttribute: () => null, setAttribute() {}, style: {} }, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
const { parseTimeToEpoch } = await import('../../src/js/intents.js');
let s = 911;
const rnd = (n) => { s = (s * 48271) % 2147483647; return s % n; };
const cases = Array.from({ length: 2000 }, () => {
  NOW = new Real(2026, 11, 1 + rnd(28), rnd(24), rnd(60), rnd(60)).getTime();
  const half = ['', '', 'am', 'pm', ' am', ' pm'][rnd(6)];
  const hour = half ? 1 + rnd(12) : rnd(24);
  const day = ['', '', ' tomorrow', ' today', ' tonight'][rnd(5)];
  const text = `remind me${day} at ${hour}${rnd(2) ? `:${String(rnd(60)).padStart(2, '0')}` : ''}${half} to call`;
  return { text, now: NOW, at: parseTimeToEpoch(text) };
});
writeFileSync(process.argv[2], JSON.stringify(cases));
