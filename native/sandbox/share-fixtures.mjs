// Expected share texts from the current app's shareEntry for ShareCheck.kt.
// Usage: node native/sandbox/share-fixtures.mjs <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
import * as M from '../../src/js/money.js';
import { plainNoteText, joinNoteStyle } from '../../src/js/notestyle.js';
import * as strings from '../../src/js/strings-en.js';
const S = Object.values(strings)[0];

const code = readFileSync(new URL('../../src/js/fileactions.js', import.meta.url), 'utf8');
const cut = (from, to) => {
  const a = code.indexOf(from), b = code.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error('not found: ' + from);
  return code.slice(a, b);
};
const tfa = (k, v = {}) => { if (!(k in S)) throw new Error(k); return S[k].replace(/\{(\w+)\}/g, (_, n) => v[n]); };
const REPEAT = { daily: 'js.reminders.repeats_daily', weekly: 'js.reminders.repeats_weekly', monthly: 'js.reminders.repeats_monthly' };
let shared, entry;
const make = new Function('tfa', 'lf', 'Money', 'plainNoteText', 'repeatLabel', 'Share', 'initFiles', 'getEntryCategory', 'FILE_BEARING_CATEGORIES', 'plainUriFor',
  `${cut('const stamp = (ms)', '// A Vault entry\'s note')}
   ${cut('const withNote', 'const TEXT_EXPORT_TYPES')}
   ${cut('async function shareEntry', 'function moneyPlainText')}
   ${cut('function moneyPlainText', 'function mimeTypeFor')}
   return shareEntry;`);
const share = make(tfa, { dateTime: (d) => 'T' + d.getTime(), date: (d) => 'D' + d.getTime() }, M, plainNoteText, (r) => tfa(REPEAT[r] || 'js.reminders.does_not_repeat'),
  { share: async (x) => { shared = x; } }, () => {}, async () => ({ row: entry, cat: entry.cat }), new Set(['voice']), async () => 'file');

let seed = 9;
const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
const pick = (a) => a[rnd(a.length)];
const NOW = Date.now(), DAY = 86400000;
const word = () => pick(['', 'Milk', 'Asha', 'Rent · May', 'മലയാളം', 'two\nlines']);
const money = () => {
  const kind = pick(M.KINDS), at = NOW - rnd(90) * DAY;
  const c = { kind, amount: 1 + rnd(10000000), category: word(), person: word(), method: pick(['', 'Cash', 'UPI']), account: pick(['', 'Bank']), counter: pick(['', 'Wallet']),
    via: pick(['', 'atm', 'challan', 'draft', 'cheque']), link: pick(['', 'Own transfer']), at, due: NOW + (rnd(9) - 4) * DAY, doneAt: rnd(3) ? null : at, dir: pick(['up', 'down']),
    reason: 'other', limit: 1 + rnd(1000), splits: rnd(4) ? undefined : [{ method: 'Cash', amount: 100 }, { method: 'UPI', amount: 250 }] };
  const r = M.normalize(c);
  return r.ok ? M.toJson(r.value) : null;
};
const cases = [];
for (let k = 0; cases.length < 3000 && k < 20000; k++) {
  const type = pick(['note', 'location', 'reminder', 'money', 'money', 'money', 'voice', 'expense']);
  const e = { type, label: word(), description: pick([null, '', 'Gate code', 'two\nlines']), created_at: NOW - rnd(400) * DAY };
  if (type === 'note') e.body_text = rnd(2) ? word() : joinNoteStyle(word(), [], { title: 'T', named: true });
  if (type === 'location') { if (rnd(4)) { e.latitude = (rnd(1800000) - 900000) / 10000; e.longitude = (rnd(3600000) - 1800000) / 10000; } else e.body_text = word(); }
  if (type === 'reminder') Object.assign(e, { fire_at: NOW + rnd(90) * DAY, repeat_rule: pick([null, 'daily', 'weekly', 'monthly']), completed_at: rnd(3) ? null : NOW - rnd(9) * DAY });
  if (type === 'money') { e.money_json = money(); if (!e.money_json) continue; }
  if (type === 'expense') Object.assign(e, { amount: (1 + rnd(100000)) / 100, expense_category: pick(['uncategorized', 'Food', null]) });
  if (type === 'voice') Object.assign(e, { shelf_file: 'abc', file_path: 'abc' });
  entry = { ...e, cat: type, id: 'x' };
  await share({ query: async () => ({ values: [] }) }, 'x');
  cases.push({ entry: e, text: shared.url ? null : shared.text });
}
writeFileSync(process.argv[2], JSON.stringify({ now: NOW, cases }));
