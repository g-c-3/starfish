// intents.js — the words it hands to the screen (the default reminder label and the five suggested labels for a scanned page) after they
// moved to the table (Decision 644): intent detection, the reminder offer and the label suggestion read as the previous module over many
// typed phrases and scanned texts, with the clock held at several times. The matching rules are unchanged. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/intents-check.mjs <previous intents.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/intents-check.mjs <previous intents.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'in-'));
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prev, 'old'), B = await build('src/js/intents.js', 'new');
const RealDate = Date; let fixed = RealDate.now();
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(fixed); } static now() { return fixed; } };
const phrases = ['remind me at 5pm for shopping', 'remind me tomorrow at 9am to call mom', 'Remind me', 'remind me today', 'remind me tonight at 8', 'remind me at 12am to sleep', 'remind me at 12pm lunch',
  'remind me at 3 for the bus', 'remind me at 14:30 dentist', 'please remind me to, pay rent.', 'remind me at 7:15pm - gym -', 'call mom', '', 'remind me at 1', 'remind me tomorrow', 'REMIND ME AT 9 am FOR tea'];
const scans = ['Invoice No 123 total due', 'UPI paid to Ravi transaction id 9', 'Prescription Rx dosage 5 mg', 'Passport number', 'Aadhaar card', 'driving licence', 'Identity card', 'Receipt thank you for your purchase', 'Bill To: X', 'nothing here', '', null, 'RX', 'a 500 mg tablet'];
for (const at of ['2026-12-02T09:00', '2026-12-02T12:00', '2026-12-02T20:30', '2026-12-02T00:10', '2026-12-31T23:59'].map((s) => new RealDate(s).getTime())) {
  fixed = at;
  for (const ph of phrases) {
    same(`detect ${ph} @${at}`, JSON.stringify(A.detectIntent(ph)), JSON.stringify(B.detectIntent(ph)));
    same(`offer ${ph} @${at}`, JSON.stringify(A.reminderOffer(ph)), JSON.stringify(B.reminderOffer(ph)));
    same(`offer(now) ${ph} @${at}`, JSON.stringify(A.reminderOffer(ph, at + 1)), JSON.stringify(B.reminderOffer(ph, at + 1)));
    same(`epoch ${ph} @${at}`, String(A.parseTimeToEpoch(ph)), String(B.parseTimeToEpoch(ph)));
  }
}
for (const sc of scans) same(`suggest ${sc}`, String(A.suggestLabel(sc)), String(B.suggestLabel(sc)));
console.log('labels:', [...new Set(scans.map((s) => B.suggestLabel(s)).filter(Boolean))].join(' | '), '| default:', B.detectIntent('remind me').data.label);
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/intents.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.intents\.[a-z_]+)'/g)].map((m) => m[1]));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.intents.') && !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
