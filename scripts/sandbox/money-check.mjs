// money.js — the texts after they moved to the table (Decision 659): the kind labels, the status labels, the fifteen currency names and the fifteen error texts
// of parseAmount, validateSymbol and normalize, with every other function of the module (summary, formatAmount, status, toJson, fromJson,
// cleanSymbol, the totals) over many inputs, read as the previous module; and, in a test language, that the labels, names and errors follow it while
// summary() keeps its English words (it is stored in an entry's label and search index and compared when a name is edited). Needs esbuild and jsdom (setup.sh).
// Usage, from the repo root: node scripts/sandbox/money-check.mjs <previous money.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/money-check.mjs <previous money.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'x-'));
const build = async (file, name, { plugins = [], define = {} } = {}) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, plugins, define, loader: { '.css': 'empty' }, logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; if (fails < 8) console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const j = (v) => JSON.stringify(v);
const page = () => { const dom = new JSDOM('<!doctype html><body></body>'); globalThis.window = dom.window; globalThis.document = dom.window.document; return dom; };
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const keysCheck = async (mod, file) => { const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
  const src = fs.readFileSync(file, 'utf8'); const used = new Set([...src.matchAll(new RegExp(`'(js\\.${mod}\\.[a-z_]+)'`, 'g'))].map((m) => m[1]));
  same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith(`js.${mod}.`) && !used.has(k)).join(','));
  same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(',')); };
const finish = () => { console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`); process.exit(fails ? 1 : 0); };


const buildSrc = async (source, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.writeFileSync(entry, source);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, loader: { '.css': 'empty' }, logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
const A = await build(prev, 'old'); const B = await buildSrc("export * from './money.js'; export { LANGS, setLanguage } from './i18n.js';", 'newwrap');
const dump = (M, f) => { try { return j(f(M)); } catch (e) { return `throw ${e.message}`; } };
const cmp = (label, f) => same(label, dump(A, f), dump(B, f));
for (const k of ['DEFAULT_SYMBOL', 'MAX_MINOR', 'CURRENCIES']) cmp(k, (M) => M[k]);
// Lent and Borrowed are gone (Decision 758): kinds, labels and statuses are stated, not compared with the previous module.
same('KINDS', j(['spent', 'received', 'deposit', 'withdrawal', 'topay', 'toreceive', 'opening', 'adjust', 'limit', 'details']), j(B.KINDS));
same('KIND_LABELS keys', j(['details', 'limit', 'spent', 'received', 'deposit', 'withdrawal', 'topay', 'toreceive', 'opening', 'adjust']), j(Object.keys(B.KIND_LABELS)));
same('STATUS_LABELS keys', j(['open', 'overdue', 'done']), j(Object.keys(B.STATUS_LABELS)));
same('no loan exports', '', ['LOAN_KINDS', 'isLoan', 'repaid', 'remaining', 'addRepayment', 'loanTotals'].filter((k) => k in B).join(','));
for (const kind of ['lent', 'borrowed']) same(`${kind} is refused`, 'false', String(B.normalize({ kind, amount: 100, at: 1 }).ok)); cmp('CURRENCIES names', (M) => M.CURRENCIES.map((c) => `${c.symbol}=${c.name}`));
const amounts = [12.5, 0, -3, NaN, Infinity, 1e15, 1e11, 100000000000.01, '', ' ', '12', '12.5', '12.345', '1,234.56', '1.234,56', '1 234', '₹5', 'abc', '0', '0.00', '0.001', '99999999999999', '100000000000.00', '100000000000.01', '.5', '5.', '-5', '+5', null, undefined, {}, [], true, '१२'];
const msgs = new Set();
for (const a of amounts) { cmp(`parseAmount ${j(a)}`, (M) => M.parseAmount(a)); const r = B.parseAmount(a); if (!r.ok) msgs.add(r.error); }
for (const s of ['', ' ', '₹', 'ABCDEF', 'abc', '\u0001', 'Rs', 'R$', '  $  ', null, undefined, 12, 'toolong!']) { cmp(`validateSymbol ${j(s)}`, (M) => M.validateSymbol(s)); cmp(`cleanSymbol ${j(s)}`, (M) => M.cleanSymbol(s)); const r = B.validateSymbol(s); if (!r.ok) msgs.add(r.error); }
const NOW = Date.UTC(2026, 5, 15, 10, 30), D = 86400000;
const rep = (amount, at = NOW, extra = {}) => ({ amount, at, method: '', note: '', ...extra });
const details = [null, undefined, {}, { kind: 'bogus', amount: 100 }, { kind: 'spent', amount: 0 }, { kind: 'spent', amount: 1.5 }, { kind: 'spent', amount: 1e14 }, { kind: 'spent', amount: 12345, category: 'Food, Fun', method: 'Cash', at: NOW, person: 'ignored', repayments: [rep(1)] },
  { kind: 'received', amount: 500, at: NOW }, { kind: 'topay', amount: 3000, person: 'Sam', due: NOW + D, at: NOW }, { kind: 'toreceive', amount: 1000, at: NOW, due: NOW - D, doneAt: NOW }, { kind: 'topay', amount: 1000, at: NOW }, { kind: 'toreceive', amount: 30000, person: 'Ann', at: NOW, due: NOW + D, category: 'Rent' }];
for (const [i, d] of details.entries()) {
  cmp(`normalize ${i}`, (M) => M.normalize(d, NOW)); const r = B.normalize(d, NOW); if (!r.ok) msgs.add(r.error);
  const v = r.ok ? r.value : d;
  for (const f of ['status', 'summary', 'toJson']) cmp(`${f} ${i}`, (M) => (v && (f === 'summary' || f === 'toJson') && !v.kind ? null : M[f](v)));
  if (r.ok) { cmp(`fromJson ${i}`, (M) => M.fromJson(M.toJson(v))); cmp(`formatAmount ${i}`, (M) => M.formatAmount(v.amount, ['₹', '$', 'Rs', 'R$', undefined][i % 5])); }
}
for (const m of [0, 1, 99, 100, 123456, -250, 1e12]) for (const sym of ['₹', 'Rs', '$', 'R$', 'x', undefined]) cmp(`formatAmount ${m} ${sym}`, (M) => M.formatAmount(m, sym));
console.log('error texts reached:', msgs.size, '|', [...msgs].sort().join(' | ').slice(0, 400));
// the language follows; the stored summary does not
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const dom = page(); B.LANGS.xx = { name: 'xx', dir: 'ltr', table: Object.fromEntries(Object.entries(EN).map(([k, v]) => [k, k.startsWith('js.money.') ? `«${v}` : v])) };
const lent = { kind: 'topay', amount: 12345, person: 'Sam', due: NOW, at: NOW }, spent = { kind: 'spent', amount: 500, category: 'Food', at: NOW }, recd = { kind: 'received', amount: 900, at: NOW };
const before = [B.summary(lent), B.summary(spent), B.summary(recd)];
same('language switch', 'true', String(B.setLanguage('xx')));
same('labels follow: kind', `«${EN['js.money.kind_topay']}`, B.KIND_LABELS.topay); same('labels follow: status', `«${EN['js.money.status_open']}`, B.STATUS_LABELS.open); same('labels follow: currency', '«Indian rupee', B.CURRENCIES[0].name);
same('errors follow', '«Enter an amount.', B.parseAmount('').error); same('errors follow: normalize', '«Pick a kind.', B.normalize({}).error);
same('summary stays English', j(before), j([B.summary(lent), B.summary(spent), B.summary(recd)])); same('summary reads as before', j([dump(A, (M) => M.summary(lent)), dump(A, (M) => M.summary(spent)), dump(A, (M) => M.summary(recd))]), j([j(B.summary(lent)), j(B.summary(spent)), j(B.summary(recd))]));
same('switch back', 'true', String(B.setLanguage('en'))); same('labels back', EN['js.money.kind_topay'], B.KIND_LABELS.topay);
const src = fs.readFileSync('src/js/money.js', 'utf8'); const used = new Set([...src.matchAll(/'(js\.money\.[a-z_]+)'/g)].map((m) => m[1]));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.money.') && !used.has(k)).join(',')); same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(','));
finish();
