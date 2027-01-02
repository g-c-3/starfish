// keepalive-check.mjs — src/js/keepalive.js: when the service is started, worded and stopped (Decisions 998, 999).
// Usage, from the repo root: node scripts/sandbox/keepalive-check.mjs
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const out = await build({
  entryPoints: ['src/js/keepalive.js'], bundle: true, format: 'esm', write: false, logLevel: 'error',
  plugins: [{ name: 'stubs', setup(b) {
    b.onResolve({ filter: /i18n\.js$/ }, () => ({ path: 'i18n', namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: "export const t = () => 'ch';" }));
  } }]
});
const { hold, keepRunning } = await import(`data:text/javascript,${encodeURIComponent(out.outputFiles[0].text)}`);
const log = [];
const s = { ArklyWork: { start: (c, l) => log.push(`start ${l}`), progress: (l, p) => log.push(`${l} ${p}`), stop: () => log.push('stop') } };

assert.equal(await keepRunning('A', async (tell) => { tell(0.101); tell(0.109); tell(0.5, 'half'); tell(NaN); return 7; }, s), 7);
assert.deepEqual(log.splice(0), ['start A', 'A 10', 'half 50', 'A -1', 'stop']);

// A second job neither restarts nor rewords the first; when the first ends, the second's line shows.
const one = hold('A', s), two = hold('B', s);
one.tell(0.2); two.tell(0.9);
assert.deepEqual(log.splice(0), ['start A', 'A 20']);
one.release(); one.release();
assert.deepEqual(log.splice(0), ['B 90']);
two.release(); two.tell(1);
assert.deepEqual(log.splice(0), ['stop']);

await assert.rejects(keepRunning('A', async () => { throw new Error('x'); }, s));
assert.deepEqual(log.splice(0), ['start A', 'stop']);
assert.equal(await keepRunning('A', async (tell) => { tell(1); return 2; }, {}), 2);
assert.deepEqual(log, []);
console.log('all passed');
