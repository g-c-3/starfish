// explorerops-browse-check.mjs — explorer-ops.js and browse.js after their strings moved to the table (Decision 629): English output must
// equal the previous hard-coded text, and every key they name must be in the table. The previous code is kept here as the reference.
// Needs esbuild (setup.sh). Run from the repo root: node scripts/sandbox/explorerops-browse-check.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eb-'));
const bundle = (name) => { const out = path.join(tmp, name + '.mjs'); execFileSync('npx', ['esbuild', `src/js/${name}.js`, '--bundle', '--format=esm', `--outfile=${out}`, '--log-level=error']); return import(pathToFileURL(out)); };
const ops = await bundle('explorer-ops');
const br = await bundle('browse');
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.log(`FAIL ${label}\n  got  ${JSON.stringify(a)}\n  want ${JSON.stringify(b)}`); } };

// ---- explorer-ops: the previous implementation
const parentOf = (p) => { const i = p.replace(/\/+$/, '').lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); };
const plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
function oldDest(op, dest, sources) {
  if (dest.split('/').includes('.arkly-trash')) return 'Nothing can be copied or moved into the trash folder.';
  for (const s of sources) if (s.isDir && (dest === s.path || dest.startsWith(`${s.path}/`))) return `"${s.name}" cannot go into itself.`;
  if (op === 'move' && sources.every((s) => parentOf(s.path) === dest)) return 'Already in this folder.';
  return '';
}
function oldResult(op, r) {
  const past = op === 'copy' ? 'copied' : 'moved';
  if (r.state === 'cancelled') return r.items ? `Cancelled. ${plural(r.items, 'item')} already ${past}; the one in progress was removed.` : 'Cancelled. Nothing was changed.';
  if (r.state === 'error') return r.code === 'space' ? 'There is not enough free space on the destination. Nothing more was copied.' : (r.message || 'The job failed.');
  const parts = [`${plural(r.items, 'item')} ${past}.`];
  if (r.failed) parts.push(`${r.failed} could not be ${past}${r.message ? `: ${r.message.replace(/\.$/, '')}` : ''}.`);
  if (r.skipped) parts.push(`${plural(r.skipped, 'link')} skipped.`);
  return parts.join(' ');
}
const dirs = [['/a/b', [{ path: '/a/b/c', name: 'c', isDir: false }]], ['/a/.arkly-trash/x', [{ path: '/a/q', name: 'q', isDir: false }]], ['/a/b/c/d', [{ path: '/a/b/c', name: 'c', isDir: true }]], ['/a/b/c', [{ path: '/a/b/c', name: 'My "dir"', isDir: true }]], ['/a', [{ path: '/a/f', name: 'f', isDir: false }, { path: '/a/g', name: 'g', isDir: true }]], ['/', [{ path: '/f', name: 'f', isDir: false }]]];
for (const op of ['copy', 'move']) for (const [dest, src] of dirs) same(`destProblem ${op} ${dest}`, ops.destProblem(op, dest, src), oldDest(op, dest, src));
const results = [];
for (const state of ['cancelled', 'error', 'done']) for (const items of [0, 1, 2, 7]) for (const failed of [0, 1, 3]) for (const skipped of [0, 1, 4]) for (const message of [undefined, '', 'No space left.', 'Permission denied']) for (const code of [undefined, 'space', 'io']) results.push({ state, items, failed, skipped, message, code });
for (const op of ['copy', 'move']) for (const r of results) same(`resultText ${op} ${JSON.stringify(r)}`, ops.resultText(op, r), oldResult(op, r));
// startOps: the messages it makes itself
const noBridge = { start() { return ''; }, status() { return 'not json'; }, release() {}, cancel() {} };
same('busy message', (await ops.startOps(noBridge, 'copy', '/d', ['/a']).done).message, 'Another copy or move is still running, or the destination is not available.');
const badStatus = { start() { return 'id1'; }, status() { return 'not json'; }, release() {}, cancel() {} };
same('no answer message', (await ops.startOps(badStatus, 'copy', '/d', ['/a'], { pollMs: 0, wait: async () => {} }).done).message, 'The job did not answer.');

// ---- browse: the previous toolbar and periods
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const OLDPERIODS = [['any', 'Any time'], ['today', 'Today'], ['week', 'Last 7 days'], ['month', 'Last 30 days']];
function oldToolbar({ types, total, type, labelOf, sorts, sort, periods = null, period = 'any' }) {
  const chip = (value, label, count) => `<button type="button" class="bt-chip" data-type="${esc(value)}" aria-pressed="${type === value}">${esc(label)}<span class="bt-count">${count}</span></button>`;
  const select = (key, label, options, current) => `<label class="bt-field"><span>${esc(label)}</span><select class="bt-select" data-key="${key}">${options.map(([v, l]) => `<option value="${esc(v)}"${v === current ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  return `
    <div class="bt-chips" role="group" aria-label="Filter by type">${chip('all', 'All', total)}${types.map((t) => chip(t.type, labelOf(t.type), t.count)).join('')}</div>
    <div class="bt-selects">${select('sort', 'Sort', sorts, sort)}${periods ? select('period', 'When', periods, period) : ''}</div>`;
}
same('periods', br.periods(), OLDPERIODS);
const sorts = [['default', 'Default'], ['new', 'Newest first']];
for (const withPeriods of [false, true]) for (const type of ['all', 'note']) {
  const a = { types: [{ type: 'note', count: 2 }, { type: 'pdf', count: 1 }], total: 3, type, labelOf: (t) => t.toUpperCase(), sorts, sort: 'new', period: 'week' };
  same(`toolbar periods=${withPeriods} type=${type}`, br.toolbarHtml({ ...a, periods: withPeriods ? br.periods() : null }), oldToolbar({ ...a, periods: withPeriods ? OLDPERIODS : null }));
}
// every key the two modules name exists
for (const f of ['explorer-ops', 'browse']) {
  const src = fs.readFileSync(`src/js/${f}.js`, 'utf8');
  for (const m of src.matchAll(/'(js\.[a-z0-9_.]+)'/g)) { n++; const k = m[1]; if (!(k in EN) && !(`${k}.one` in EN && `${k}.other` in EN)) { fails++; console.log('FAIL missing key', k); } }
}
console.log(fails ? `FAILED (${fails} of ${n})` : `ALL PASSED (${n} checks)`);
process.exit(fails ? 1 : 0);
