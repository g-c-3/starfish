// geoparse.js — the messages of coordinate parsing and short-link resolving after they moved to the table (Decision 647): the result of
// parseCoordinates for many typed and pasted texts, and of resolveShortLink for every outcome (outside host, unreachable, unreadable
// Location, no coordinates behind the link, too many redirects, success), read as the previous module. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/geoparse-check.mjs <previous geoparse.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/geoparse-check.mjs <previous geoparse.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'geo-'));
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prev, 'old'), B = await build('src/js/geoparse.js', 'new');
const j = (v) => JSON.stringify(v);
const texts = ['11.2416, 76.9632', '11.2416 76.9632', '91, 10', '10, 181', '-91.5; 200', 'abc', '', '   ', '12.5N 45.3E', '12.5N, 45.3W', '95N 10E', '10N 190E', 'Enter 1,2 please',
  'https://www.google.com/maps/@11.2416,76.9632,15z', 'https://www.google.com/maps/place/X/@11.2416,76.9632,17z', 'https://www.google.com/maps?q=11.2416,76.9632', 'https://www.google.com/maps?q=95,10',
  'https://www.google.com/maps/place/Somewhere', 'https://example.com/maps?q=1,2', 'see https://maps.google.com/?ll=10.5,20.5 now', 'https://maps.app.goo.gl/abc', 'http://www.google.com/maps/@1,2,3z', 'geo:11.2416,76.9632', 'NaN, NaN', '1e3, 5'];
for (const t of texts) same(`parse ${t}`, j(A.parseCoordinates(t)), j(B.parseCoordinates(t)));
const R = (status, headers, url) => ({ status, headers, url });
const scenarios = {
  'outside host': ['https://evil.example.com/x', () => R(200, {}, '')],
  'not https': ['http://maps.app.goo.gl/x', () => R(200, {}, '')],
  unreachable: ['https://maps.app.goo.gl/x', () => { throw new Error('offline'); }],
  'bad location': ['https://maps.app.goo.gl/x', () => R(302, { location: 'http://[bad' }, '')],
  'location outside': ['https://maps.app.goo.gl/x', () => R(302, { Location: 'https://evil.example.com/y' }, '')],
  'no coordinates behind': ['https://maps.app.goo.gl/x', () => R(200, {}, 'https://www.google.com/maps/place/Nowhere')],
  'no response': ['https://maps.app.goo.gl/x', () => null],
  loop: ['https://maps.app.goo.gl/x', () => R(302, { location: 'https://maps.app.goo.gl/y' }, '')],
  success: ['https://maps.app.goo.gl/x', (() => { let k = 0; return () => (k++ ? R(200, {}, 'https://www.google.com/maps/@9.5,8.5,15z') : R(302, { location: 'https://www.google.com/maps/place/X' }, '')); })],
  'success at once': ['https://maps.app.goo.gl/x', () => R(302, { location: 'https://www.google.com/maps/@9.5,8.5,15z' }, '')],
};
const reached = new Set();
for (const [label, [url, mk]] of Object.entries(scenarios)) for (const hops of [5, 2, 0]) {
  const run = async (M) => { const f = mk.length === 0 && mk.toString().includes('let k') ? mk() : mk; return j(await M.resolveShortLink(url, f, hops)); };
  const a = await run(A), b = await run(B); same(`resolve ${label} hops ${hops}`, a, b); reached.add(JSON.parse(b).error || 'ok');
}
console.log('messages reached:', [...reached].join(' | '));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/geoparse.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.geoparse\.[a-z_]+)'/g)].map((m) => m[1]));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.geoparse.') && !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
