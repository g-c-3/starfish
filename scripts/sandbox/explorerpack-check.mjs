// explorer-pack.js — the texts of the compress job after they moved to the table (Decision 639): the level names and hints, the default
// archive name, the busy and no-answer outcomes, and every result line (cancelled, no space, failed with and without a reason, created
// with one or many files, with and without a size, with and without left-out items) read word for word as the previous module.
// Needs esbuild (setup.sh). Usage, from the repo root: node scripts/sandbox/explorerpack-check.mjs <previous explorer-pack.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/explorerpack-check.mjs <previous explorer-pack.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ep-'));
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prev, 'old'), B = await build('src/js/explorer-pack.js', 'new');
const j = (v) => JSON.stringify(v);
same('formats', j(A.FORMATS), j(B.FORMATS));
same('levels', j(A.LEVELS.map((l) => ({ ...l }))), j(B.LEVELS.map((l) => ({ ...l }))));
same('level ids', j(A.LEVELS.map((l) => l.id)), j(B.LEVELS.map((l) => l.id)));
for (const [items, folder] of [[[{ name: 'a.txt', isDir: false }], ''], [[{ name: 'dir', isDir: true }], ''], [[{ name: 'a' }, { name: 'b' }], ''], [[{ name: 'a' }, { name: 'b' }], 'Photos'], [[{ name: '.hidden', isDir: false }], '']])
  same(`baseName ${j(items)} ${folder}`, A.packBaseName(items, folder), B.packBaseName(items, folder));
const results = [{ state: 'cancelled' }, { state: 'error', code: 'space' }, { state: 'error', code: 'io', message: 'disk fault.' }, { state: 'error' }, { state: 'error', code: 'io', message: '' }];
for (const files of [0, 1, 2, 11]) for (const skipped of [0, 1, 4]) for (const dest of ['', '/s/out/My.zip']) results.push({ state: 'done', files, skipped, dest });
let count = 0;
for (const r of results) for (const size of ['', '1.2 MB']) { same(`result ${j(r)} ${size}`, A.packResultText(r, size), B.packResultText(r, size)); count++; }
console.log('lines compared:', count, '| sample:', B.packResultText({ state: 'done', files: 2, skipped: 1, dest: '/s/My.zip' }, '1.2 MB'));
// failure paths of startPack
const run = async (M, bridge) => { const job = M.startPack(bridge, '/d', 'x', { paths: ['/a'], wait: () => Promise.resolve() }); return j(await job.done); };
const bridges = [{ start: () => '' }, { start: () => { throw new Error('x'); } }, { start: () => 'id1', status: () => { throw new Error('x'); }, release() {} },
  { start: () => 'id2', status: () => '{"state":"done","files":3,"skipped":0,"dest":"/d/x.zip"}', release() {} }];
for (const [i, b] of bridges.entries()) same(`startPack ${i}`, await run(A, b), await run(B, b));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/explorer-pack.js', 'utf8');
const base = (k) => k.replace(/\.(one|other)$/, '');
same('every table key used', '', [...new Set(Object.keys(EN).filter((k) => k.startsWith('js.explorerpack.')).map(base))].filter((k) => !src.includes(`'${k}'`)).join(','));
same('no plural helper left', '0', String((src.match(/\bplural\(/g) || []).length));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
