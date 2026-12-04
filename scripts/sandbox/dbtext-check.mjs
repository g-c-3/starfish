// db.js after its one text moved to the table (Decision 664): the refusal at start when the database is encrypted and its key is missing reads as the
// previous module wrote it, and a start with the key present still opens the connection. The plugin is a stub. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/dbtext-check.mjs <previous db.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/dbtext-check.mjs <previous db.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'db-'));
const plugin = { name: 'stubs', setup(b) {
  b.onResolve({ filter: /^\.\/(notestyle|notifications)\.js$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: a.path === './notestyle.js' ? 'export const plainNoteText = (t) => t || "";' : 'export {};', loader: 'js' }));
} };
const build = async (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, plugins: [plugin], logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const stub = (o) => { const log = []; const conn = { async open() { log.push('open'); }, async execute() { return {}; }, async query() { return { values: [] }; }, async run() { return {}; }, async getVersion() { return { version: 1 }; } };
  return { log, async checkConnectionsConsistency() {}, async isDatabase() { return { result: o.exists }; }, async isDatabaseEncrypted() { return { result: o.encrypted }; },
    async isSecretStored() { return { result: o.secret }; }, async setEncryptionSecret() { log.push('secret'); }, async createConnection() { log.push('create'); return conn; }, async closeConnection() {}, async retrieveConnection() { return conn; } }; };
const [A, B] = [await build(prev, 'old'), await build('src/js/db.js', 'new')];
const run = async (M, o) => { const s = stub(o); let r; try { await M.initDb(s); r = 'ok'; } catch (e) { r = `throw ${e.message}`; } return `${r} | ${JSON.stringify(s.log)}`; };
const seen = new Set();
for (const o of [{ exists: true, encrypted: true, secret: false }, { exists: true, encrypted: true, secret: true }, { exists: false, encrypted: false, secret: true }, { exists: true, encrypted: false, secret: false }]) {
  const a = await run(A, o), b = await run(B, o); same(`initDb ${JSON.stringify(o)}`, a, b); seen.add(b.split(' | ')[0]); }
same('the refusal was reached', 'true', String([...seen].some((x) => x.startsWith('throw The database is encrypted but its key is missing'))));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/db.js', 'utf8'); const used = new Set([...src.matchAll(/'(js\.db\.[a-z_]+)'/g)].map((m) => m[1]));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.db.') && !used.has(k)).join(',')); same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
