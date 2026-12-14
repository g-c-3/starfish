// Match statement (Decision 784): the sums, the hints and the dialog on the real page.
import { readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
const dir = mkdtempSync('/tmp/match-');
const load = async (n) => { execFileSync('npx', ['esbuild', `/home/claude/repo/src/js/${n}.js`, '--bundle', '--format=esm', '--loader:.css=empty', `--outfile=${dir}/${n}.mjs`, '--log-level=error']); return import(`${dir}/${n}.mjs`); };
const dom = new JSDOM(readFileSync('/home/claude/repo/src/index.html', 'utf8'));
Object.assign(globalThis, { window: dom.window, document: dom.window.document });
const { openMatchDialog } = await load('accountbook');
let bad = 0;
const eq = (what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('FAIL', what, got); } };
const at = (d) => new Date(2026, 0, d).getTime();
const items = [{ kind: 'opening', account: 'HDFC', type: 'bank', accountType: 'bank', amount: 100000, at: at(1) },
  { kind: 'spent', account: 'HDFC', amount: 3000, at: at(2) }, { kind: 'spent', account: 'HDFC', amount: 2000, at: at(3) }];
const $ = (id) => document.getElementById(id);
const done = openMatchDialog({ items, key: 'hdfc', now: () => at(10) });
await new Promise((r) => setTimeout(r, 0));
const type = (v) => { $('match-balance').value = v; $('match-balance').oninput(); };
type('950'); eq('matches', [/Matches/.test($('match-sum').textContent), $('match-fix-btn').classList.contains('hidden')], [true, true]);
type('980'); eq('one-line hint', /untick .*30\.00/.test($('match-hint').textContent), true);
type('1000'); eq('two-line hint', ($('match-hint').textContent.match(/untick/g) || []).length, 2);
// A statement file: two pairs to confirm, one row the book does not have.
const { parseCsv, readRows, propose } = await import('/home/claude/repo/src/js/statementfile.js');
const csv = 'Bank of Test\nTxn Date,Narration,Debit,Credit\n02/01/2026,"Shop, A",30.00,\n03/01/2026,B,20.00,\n04-Jan-26,C,,"1,00,000.50"\n';
const got = readRows(parseCsv(csv));
eq('rows', got.entries.map((e) => [e.delta, e.text]), [[-3000, 'Shop, A'], [-2000, 'B'], [10000050, 'C']]);
eq('card', readRows(parseCsv('Date;Amount;Type\n2026-01-02;30;DR\n'), { owed: true }).entries[0].delta, 3000);
// Dates with an apostrophe year, a balance column, a minus sign a font turned into a digit, and a PDF's positioned text. Made-up figures.
const sl = readRows([['DATE', 'DETAILS', 'DEBIT', 'CREDIT', 'BALANCE'], ["01 Dec '26", 'In', '', '₹10.00', '₹110.00'], ["02 Dec '26", 'Out', '₹40.00', '', '₹70.00']]);
eq('apostrophe and closing', [sl.entries.map((e) => e.delta), sl.closing], [[1000, -4000], 7000]);
const { pdfRows } = await import('/home/claude/repo/src/js/statementfile.js');
const it = (s, x, y, w) => ({ s, x, y, w });
const pdf = readRows(pdfRows([[it('DATE', 32, 400, 15), it('DETAILS', 92, 400, 24), it('AMOUNT', 442, 400, 25), it('BALANCE', 535, 400, 28), it("02 Dec '26", 32, 380, 39), it('Shop', 92, 380, 40), it('4₹7,500', 438, 380, 29), it('₹111.64', 536, 380, 27), it('more', 92, 369, 30)],
  [it("03 Dec '26", 32, 700, 39), it('Pay', 92, 700, 20), it('₹500', 447, 700, 20), it('₹611.64', 536, 700, 27)]]));
eq('pdf rows', [pdf.entries.map((e) => [e.delta, e.text]), pdf.closing], [[[-750000, 'Shop'], [50000, 'Pay']], 61164]);
const pr = propose(got.entries, [{ seq: 1, kind: 'move', at: at(2), delta: -3000 }]);
eq('pairs', [pr.pairs.length, pr.missing.length], [1, 2]);
window.HTMLInputElement.prototype.click = function () { Object.defineProperty(this, 'files', { value: [{ name: 's.csv', size: 10, arrayBuffer: async () => new TextEncoder().encode(csv).buffer }] }); this.onchange(); };
$('match-file-btn').onclick();
await new Promise((r) => setTimeout(r, 10));
const confirms = () => $('match-proposals').querySelectorAll('button[data-i]');
const ticked = () => $('match-list').querySelectorAll('input:checked').length;
eq('loaded', [confirms().length, ticked()], [2, 0]);
confirms()[0].onclick();
eq('confirmed', [confirms().length, ticked()], [1, 1]);
confirms()[0].onclick();
type('940'); $('match-fix-btn').onclick();
const r = await done;
eq('correction', [r.kind, r.dir, r.amount, r.from, r.to], ['adjust', 'down', 1000, 95000, 94000]);
eq('reason', !!r.reason, true);
if (bad) process.exit(1);
console.log('match-check passed');
