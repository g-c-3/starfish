// explorer-manage.js — the six messages after they moved to the table (Decision 656): every refusal of makeFolder, renameEntry, trashEntry and freeName
// (a name not allowed, a name taken, the trash folder, a storage, no free name), the same through trashEntries (the first reason), and the code, over an
// in-memory file system, read as the previous module. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/explorermanage-check.mjs <previous explorer-manage.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/explorermanage-check.mjs <previous explorer-manage.js>'); process.exit(2); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'x-'));
const build = async (file, name, plugins = []) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, plugins, loader: { '.css': 'empty' }, logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; if (fails < 8) console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const j = (v) => JSON.stringify(v);
const keysCheck = async (mod, file) => { const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
  const src = fs.readFileSync(file, 'utf8'); const used = new Set([...src.matchAll(new RegExp(`'(js\\.${mod}\\.[a-z_]+)'`, 'g'))].map((m) => m[1]));
  same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith(`js.${mod}.`) && !used.has(k)).join(','));
  same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(',')); };
const finish = () => { console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`); process.exit(fails ? 1 : 0); };

const A = await build(prev, 'old'), B = await build('src/js/explorer-manage.js', 'new');
const memfs = (files, alwaysExists = false) => { const m = new Map(Object.entries(files).map(([p, v]) => [p, { isDir: v === 'dir', size: 3, mtime: 1, text: v === 'dir' ? '' : String(v) }])); const log = [];
  const parent = (p) => p.slice(0, p.lastIndexOf('/')) || '/';
  const fsx = { log, async stat(p) { if (alwaysExists) return { isDir: false, size: 0, mtime: 0 }; const e = m.get(p); if (!e) throw new Error('missing'); return e; },
    async readdir(d) { return [...m].filter(([p]) => parent(p) === d.replace(/\/$/, '')).map(([p, e]) => ({ name: p.split('/').pop(), ...e })); },
    async mkdir(p) { log.push(['mkdir', p]); m.set(p, { isDir: true, size: 0, mtime: 1, text: '' }); }, async rename(a, b) { log.push(['rename', a.replace(/\.arkly-rename-\w+/, '.arkly-rename-X'), b.replace(/\.arkly-rename-\w+/, '.arkly-rename-X')]); const e = m.get(a); m.delete(a); m.set(b, e); },
    async deleteFile(p) { log.push(['delete', p]); m.delete(p); }, async rmdir(p) { log.push(['rmdir', p]); m.delete(p); }, async readText(p) { return m.get(p).text; }, async writeText(p, t) { log.push(['write', p, t.length]); m.set(p, { isDir: false, size: t.length, mtime: 1, text: t }); } };
  return fsx; };
const norm = (s) => s.replace(/[0-9a-f]{12}/g, 'ID');
const run = async (M, f, files, always) => { const fsx = memfs(files, always); let out; try { out = j(await f(M, fsx)); } catch (e) { out = `throw ${e.code}: ${e.message}`; } return norm(`${out} | ${j(fsx.log)}`); };
const vol = { path: '/storage' }, files = { '/storage': 'dir', '/storage/A.txt': 'a', '/storage/b.txt': 'b', '/storage/Docs': 'dir', '/storage/.arkly-trash': 'dir', '/storage/.arkly-trash/x': 'x' };
const entry = (p, isDir = false) => ({ path: p, name: p.split('/').pop(), isDir, size: 3 });
const cases = {
  'folder ok': (M, f) => M.makeFolder(f, '/storage', 'New'), 'folder empty': (M, f) => M.makeFolder(f, '/storage', ''), 'folder dot': (M, f) => M.makeFolder(f, '/storage', '.'), 'folder dotdot': (M, f) => M.makeFolder(f, '/storage', '..'),
  'folder slash': (M, f) => M.makeFolder(f, '/storage', 'a/b'), 'folder backslash': (M, f) => M.makeFolder(f, '/storage', 'a\\b'), 'folder nul': (M, f) => M.makeFolder(f, '/storage', 'a\u0000b'), 'folder long': (M, f) => M.makeFolder(f, '/storage', 'x'.repeat(300)),
  'folder null': (M, f) => M.makeFolder(f, '/storage', null), 'folder taken': (M, f) => M.makeFolder(f, '/storage', 'docs'), 'folder taken exact': (M, f) => M.makeFolder(f, '/storage', 'Docs'), 'folder spaces': (M, f) => M.makeFolder(f, '/storage', '  Neu  '),
  'rename ok': (M, f) => M.renameEntry(f, entry('/storage/b.txt'), 'c.txt', vol), 'rename same': (M, f) => M.renameEntry(f, entry('/storage/b.txt'), 'b.txt', vol), 'rename case only': (M, f) => M.renameEntry(f, entry('/storage/b.txt'), 'B.txt', vol),
  'rename bad': (M, f) => M.renameEntry(f, entry('/storage/b.txt'), '..', vol), 'rename taken': (M, f) => M.renameEntry(f, entry('/storage/b.txt'), 'a.TXT', vol), 'rename trash': (M, f) => M.renameEntry(f, entry('/storage/.arkly-trash', true), 'bin', vol),
  'rename inside trash': (M, f) => M.renameEntry(f, entry('/storage/.arkly-trash/x'), 'y', vol), 'rename no volume': (M, f) => M.renameEntry(f, entry('/storage/.arkly-trash/x'), 'y'),
  'trash ok': (M, f) => M.trashEntry(f, entry('/storage/b.txt'), vol, 1000), 'trash dir ok': (M, f) => M.trashEntry(f, entry('/storage/Docs', true), vol, 1000), 'trash the trash': (M, f) => M.trashEntry(f, entry('/storage/.arkly-trash', true), vol, 1),
  'trash inside trash': (M, f) => M.trashEntry(f, entry('/storage/.arkly-trash/x'), vol, 1), 'trash storage': (M, f) => M.trashEntry(f, entry('/storage', true), vol, 1),
  'trash many mixed': (M, f) => M.trashEntries(f, [entry('/storage/b.txt'), entry('/storage/.arkly-trash', true), entry('/storage', true)], vol, 5), 'trash many all fail': (M, f) => M.trashEntries(f, [entry('/storage', true), entry('/storage/.arkly-trash', true)], vol, 5),
  'free name ok': (M, f) => M.freeName(f, '/storage', 'A.txt'), 'free name dir': (M, f) => M.freeName(f, '/storage', 'Docs', true), 'free name new': (M, f) => M.freeName(f, '/storage', 'fresh.txt'),
};
const seen = new Set();
for (const [label, f] of Object.entries(cases)) { const a = await run(A, f, files), b = await run(B, f, files); same(label, a, b); const m = /^"?.*?throw \w+: ([^|]*?) \|/.exec(b); if (b.startsWith('throw')) seen.add(b.split(' | ')[0]); }
{ const a = await run(A, (M, f) => M.freeName(f, '/storage', 'A.txt'), files, true), b = await run(B, (M, f) => M.freeName(f, '/storage', 'A.txt'), files, true); same('no free name', a, b); seen.add(b.split(' | ')[0]); }
{ const a = await run(A, (M, f) => M.restoreItem(f, { from: '/storage/A.txt', volume: vol, payload: '/storage/.arkly-trash/x', record: '/storage/.arkly-trash/x.json', name: 'A.txt', isDir: false }), files), b = await run(B, (M, f) => M.restoreItem(f, { from: '/storage/A.txt', volume: vol, payload: '/storage/.arkly-trash/x', record: '/storage/.arkly-trash/x.json', name: 'A.txt', isDir: false }), files); same('restore', a, b); }
console.log('refusals reached:\n ' + [...seen].sort().join('\n '));
await keysCheck('explorermanage', 'src/js/explorer-manage.js'); finish();
