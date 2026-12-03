// moneyui.js — the texts of the money form and the repayment dialog after they moved to the table (Decision 658): the form for a new entry, an edit with
// repayments (the kind locked and its hint), every refusal (no amount, no date, a repayment with no amount, too large, already repaid, no repayment date, a
// repayment typed but not added), adding and removing repayments (markup of the list), Continue and Cancel, and the repayment dialog with its hint, read as the
// previous module. The tag control is stubbed; the clock is held. Needs esbuild and jsdom (setup.sh).
// Usage, from the repo root: node scripts/sandbox/moneyui-check.mjs <previous moneyui.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/moneyui-check.mjs <previous moneyui.js>'); process.exit(2); }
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


const stub = { name: 'stubs', setup(b) {
  b.onResolve({ filter: /^\.\/tags\.js$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ loader: 'js', contents: `export const MAX_TAGS = 3; export const createTagControl = () => ({ get: () => ['food'], typed: () => '', commitTyped() {} });` })); } };
const A = await build(prev, 'old', { plugins: [stub] }), B = await build('src/js/moneyui.js', 'new', { plugins: [stub] });
const FORM = `<div id="money-dialog" class="hidden"><h3 id="mf-heading"></h3><span id="mf-symbol"></span><input id="mf-amount"><input id="mf-method"><textarea id="mf-notes"></textarea><input id="mf-when" type="datetime-local"><input id="mf-person"><input id="mf-due" type="date">
  <div id="mf-tags"></div><div id="mf-method-chips"></div><div id="mf-kind"><button data-kind="spent"></button><button data-kind="received"></button><button data-kind="lent"></button><button data-kind="borrowed"></button></div>
  <div id="mf-loan"></div><div id="mf-repay"><input id="mf-rep-amount"><input id="mf-rep-when" type="datetime-local"><input id="mf-rep-method"><input id="mf-rep-note"><div id="mf-rep-chips"></div><div id="mf-rep-list"></div><button id="mf-rep-add"></button></div>
  <div id="mf-status"></div><button id="mf-continue-btn"></button><button id="mf-cancel-btn"></button></div>
  <div id="repay-dialog" class="hidden"><input id="rp-amount"><input id="rp-when" type="datetime-local"><input id="rp-method"><input id="rp-note"><div id="rp-method-chips"></div><div id="rp-hint"></div><div id="rp-status"></div><button id="rp-add-btn"></button><button id="rp-cancel-btn"></button></div>`;
const FIXED = Date.UTC(2026, 5, 15, 10, 30);
const scenario = async (M) => {
  page(); document.body.innerHTML = FORM; const realNow = Date.now; Date.now = () => FIXED; const out = [], q = (id) => document.getElementById(id);
  const snap = (l) => out.push(`${l}: status=${q('mf-status').textContent} | heading=${q('mf-heading').textContent} | list=${q('mf-rep-list').innerHTML} | loan hidden=${q('mf-loan').classList.contains('hidden')} | kind=${[...q('mf-kind').children].map((b) => `${b.classList.contains('active') ? '*' : ''}${b.disabled ? 'x' : ''}`).join('')}`);
  const set = (id, v) => { q(id).value = v; };
  const open = (o) => { const p = M.openMoneyForm({ symbol: '₹', ...o }); return p; };
  try {
    let p = open({}); snap('new'); q('mf-continue-btn').click(); snap('no amount'); set('mf-amount', '50'); set('mf-when', ''); q('mf-continue-btn').click(); snap('no date'); set('mf-when', '2026-06-15T10:30');
    q('mf-kind').children[2].click(); snap('lent'); set('mf-amount', ''); q('mf-rep-add').click(); snap('rep: no total'); set('mf-amount', '100'); q('mf-rep-add').click(); snap('rep: no amount'); set('mf-rep-amount', 'abc'); q('mf-rep-add').click(); snap('rep: bad amount');
    set('mf-rep-amount', '500'); q('mf-rep-add').click(); snap('rep: too large'); set('mf-rep-amount', '40'); set('mf-rep-when', ''); q('mf-rep-add').click(); snap('rep: no date'); set('mf-rep-when', '2026-06-16T09:00'); set('mf-rep-method', 'Cash <b>'); set('mf-rep-note', 'first'); q('mf-rep-add').click(); snap('rep added');
    q('mf-kind').children[0].click(); snap('kind locked'); set('mf-rep-amount', '60'); q('mf-rep-add').click(); snap('rep full'); set('mf-rep-amount', '1'); q('mf-rep-add').click(); snap('already repaid'); set('mf-rep-amount', '5'); q('mf-continue-btn').click(); snap('typed not added');
    set('mf-rep-amount', ''); q('mf-rep-list').querySelector('.rep-del').click(); snap('rep removed'); q('mf-continue-btn').click(); const r1 = await Promise.race([p, wait(20).then(() => 'pending')]); out.push(`continue: ${j(r1)}`);
    p = open({ details: { kind: 'lent', amount: 10000, method: 'Card', at: FIXED, person: 'Sam', due: null, repayments: [{ amount: 4000, at: FIXED, method: 'Cash', note: 'x' }] }, heading: 'Edit entry', items: [{ method: 'Card', repayments: [{ method: 'UPI' }] }] }); snap('edit with repayments'); q('mf-cancel-btn').click(); out.push(`cancel: ${j(await p)}`);
    p = open({ hooks: { leave: () => out.push('leave asked') } }); q('mf-cancel-btn').click(); snap('cancel with leave hook'); const lv = await Promise.race([p, wait(20).then(() => 'pending')]); out.push(`pending: ${j(lv)}`); q('mf-continue-btn').click();
    const det = { kind: 'borrowed', amount: 30000, method: 'Cash', at: FIXED, person: 'Ann', due: null, repayments: [{ amount: 10000, at: FIXED, method: '', note: '' }] };
    p = M.openRepayDialog({ details: det, items: [], symbol: '₹' }); out.push(`repay: hint=${q('rp-hint').textContent} amount=${q('rp-amount').value} chips=${q('rp-method-chips').innerHTML}`); set('rp-amount', ''); q('rp-add-btn').click(); out.push(`repay no amount: ${q('rp-status').textContent}`); set('rp-amount', '999'); q('rp-add-btn').click(); out.push(`repay too much: ${q('rp-status').textContent}`);
    set('rp-amount', '50'); q('rp-add-btn').click(); const rp = await p; out.push(`repay done: ${j(rp && rp.repayments && rp.repayments.length)}`);
    p = M.openRepayDialog({ details: det, items: [] }); q('rp-cancel-btn').click(); out.push(`repay cancel: ${j(await p)} extras ${j(M.moneyFormExtras())}`);
  } finally { Date.now = realNow; }
  return out.join('\n');
};
const a = await scenario(A), b = await scenario(B); const la = a.split('\n'), lb = b.split('\n');
same('line count', String(la.length), String(lb.length)); la.forEach((l, i) => same(`line ${i}: ${l.slice(0, 40)}`, l, lb[i]));
const want = ['New money entry', 'Edit entry', 'Enter the amount first.', 'Pick a date and time.', 'is left to repay.', 'Already fully repaid.', 'Pick a repayment date.', 'Tap + to add the repayment, or clear the amount.', 'The kind is fixed once repayments exist.', 'aria-label="Remove repayment"', 'Remaining ₹'];
const seen = want.filter((x) => b.includes(x)); console.log('lines compared:', la.length, '| texts seen:', seen.length, 'of', want.length); if (seen.length < want.length) console.log('missing:', want.filter((x) => !b.includes(x)).join(' | '));
await keysCheck('moneyui', 'src/js/moneyui.js'); finish();
