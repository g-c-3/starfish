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
type('940'); $('match-fix-btn').onclick();
const r = await done;
eq('correction', [r.kind, r.dir, r.amount, r.from, r.to], ['adjust', 'down', 1000, 95000, 94000]);
eq('reason', !!r.reason, true);
if (bad) process.exit(1);
console.log('match-check passed');
