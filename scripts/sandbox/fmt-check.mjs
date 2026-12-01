// fmt-check.mjs — tests the locale helper src/js/fmt.js and the amount code in src/js/money.js (Decision 626) under several phone
// locales and both clock settings. It starts itself once per locale (LC_ALL) and compares with what that locale's Intl gives.
// Run from the repo root: node scripts/sandbox/fmt-check.mjs
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const LOCALES = ['en_US', 'de_DE', 'fr_FR', 'hi_IN'];
if (!process.env.FMT_CHILD) {
  let bad = 0;
  for (const l of LOCALES) {
    const r = spawnSync(process.execPath, [process.argv[1]], { env: { ...process.env, FMT_CHILD: l, LC_ALL: `${l}.UTF-8`, LANG: `${l}.UTF-8` }, encoding: 'utf8' });
    process.stdout.write(r.stdout); if (r.stderr) process.stderr.write(r.stderr); if (r.status) bad++;
  }
  console.log(bad ? 'FAILED' : 'ALL PASSED'); process.exit(bad ? 1 : 0);
}

const root = process.cwd();
const fmt = await import(pathToFileURL(path.join(root, 'src/js/fmt.js')));
const money = await import(pathToFileURL(path.join(root, 'src/js/money.js')));
const tag = process.env.FMT_CHILD;
const loc = Intl.DateTimeFormat().resolvedOptions().locale;
let fails = 0;
const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  [${tag}] ${label}${ok ? '' : `  got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };

// separators follow the locale
const sep = new Intl.NumberFormat(loc, { minimumFractionDigits: 1 }).formatToParts(12345.6);
eq('separators', fmt.separators(), { decimal: sep.find((p) => p.type === 'decimal').value, group: (sep.find((p) => p.type === 'group') || { value: ',' }).value });
// amounts: the locale's separators, symbol first, two decimals; Indian grouping only for the rupee symbols
eq('amount plain', fmt.amount(123456), (1234.56).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
eq('amount indian', money.formatAmount(10000000, '₹'), '₹' + (100000).toLocaleString('en-IN', { minimumFractionDigits: 2 }));
eq('amount euro', money.formatAmount(123456, '€'), '€' + (1234.56).toLocaleString(undefined, { minimumFractionDigits: 2 }));
eq('amount negative', money.formatAmount(-5, '$'), '-$' + (0.05).toLocaleString(undefined, { minimumFractionDigits: 2 }));
eq('amount text symbol', money.formatAmount(100, 'Rs'), 'Rs ' + (1).toLocaleString('en-IN', { minimumFractionDigits: 2 }));
eq('formatPlain stays fixed', money.formatPlain(123456), '1,234.56');
// parsing: what a person types in any locale
const p = (s) => { const r = money.parseAmount(s); return r.ok ? r.minor : r.error; };
const dotGroup = fmt.separators().group === '.';
for (const [s, want] of [['12.50', 1250], ['12,50', 1250], ['1,234.50', 123450], ['1.234,50', 123450], ['1,234', 123400], ['12', 1200], ['0,5', 50], ['1 234,5', 123450], ['1,00,000', 10000000], ['1,2,3,4', 123400]]) eq(`parse "${s}"`, p(s), want);
eq('parse "1.234" follows the phone', p('1.234'), dotGroup ? 123400 : 'Use digits with at most two decimals.');
for (const s of ['', 'abc', '1.234,567', '12.345.6', '-5', '0', '12,50,5x']) eq(`parse rejects "${s}"`, typeof p(s) === 'string', true);
// the input field round trip
eq('input round trip', p((1250 / 100).toFixed(2).replace(/\.00$/, '').replace('.', fmt.separators().decimal)), 1250);
// numbers
eq('num digits', fmt.num(1234.5, 1), (1234.5).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
eq('num plain', fmt.num(1234567), (1234567).toLocaleString());
// dates and the clock
const d = new Date(2026, 8, 5, 15, 7, 0);
eq('monthYear', fmt.monthYear(d), d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }));
eq('date short', fmt.date(d, { day: 'numeric', month: 'short', year: 'numeric' }), d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }));
eq('time without a bridge is the locale default', fmt.time(d, { hour: '2-digit', minute: '2-digit' }), d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }));
globalThis.window = { ArklyNav: { hourFormat: () => '24' } };
eq('24 hour setting', /^15[:.]07$/.test(fmt.time(d, { hour: '2-digit', minute: '2-digit' })), true);
eq('24 hour has no hour 24 at midnight', /^00[:.]05/.test(fmt.dateTime(new Date(2026, 8, 5, 0, 5), { hour: '2-digit', minute: '2-digit' }).split(' ').pop()) || /00[:.]05/.test(fmt.dateTime(new Date(2026, 8, 5, 0, 5), { hour: '2-digit', minute: '2-digit' })), true);
globalThis.window = { ArklyNav: { hourFormat: () => '12' } };
eq('12 hour setting', /(3[:.]07|03[:.]07)\s?(PM|pm|p\. m\.|م)/i.test(fmt.time(d, { hour: 'numeric', minute: '2-digit' })) || /3[:.]07/.test(fmt.time(d, { hour: 'numeric', minute: '2-digit' })), true);
globalThis.window = { ArklyNav: { hourFormat: () => { throw new Error('no bridge'); } } };
eq('a failing bridge falls back', fmt.time(d, { hour: '2-digit', minute: '2-digit' }), d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }));
eq('caller choice wins', fmt.time(d, { hour: 'numeric', minute: '2-digit', hour12: false }) === d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: false }), true);
process.exit(fails ? 1 : 0);
