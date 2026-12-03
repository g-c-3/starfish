// gdrive.js — the two messages after they moved to the table (Decision 657): ensureSignedIn through the browser session (token, no token, quiet or not),
// in a build without Drive (message, or the quiet reason) and in a build with it (quiet sign-in, account chooser, a failure quiet and loud), read as the
// previous module. The plugin, the browser sign-in, the backup and the inbox are stubbed. Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/gdrive-check.mjs <previous gdrive.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/gdrive-check.mjs <previous gdrive.js>'); process.exit(2); }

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

const stubs = {
  '@codetrix-studio/capacitor-google-auth': `const m = () => globalThis.__g;
export const GoogleAuth = { async initialize() { m().log.push('init'); }, async refresh() { m().log.push('refresh'); if (m().refreshFails) throw new Error('no account'); return { accessToken: 'quiet-token', idToken: m().idToken }; },
  async signIn() { m().log.push('signIn'); if (m().signInFails) throw new Error('cancelled'); return { authentication: { accessToken: 'chooser-token' }, email: 'p@example.com' }; }, async signOut() { m().log.push('signOut'); } };`,
  './gauth-browser.js': `const m = () => globalThis.__g;
export const hasBrowserSession = async () => { if (m().sessionThrows) throw new Error('x'); return m().session; }; export const browserAccessToken = async () => m().token; export const browserSignOut = async () => { m().log.push('browserSignOut'); };`,
  './backup.js': `export const buildBackupPayload = () => ({}), estimateBackupSize = () => 0, decryptBackupPayload = () => ({}), restoreBackup = () => ({}), backupFileName = () => 'x';`,
  './crypto.js': `export const encryptBackup = async () => ({});`,
  './widget-inbox.js': `export const transferInbox = async () => ({});`,
};
const plugin = { name: 'stubs', setup(b) {
  b.onResolve({ filter: /^(@codetrix-studio\/capacitor-google-auth|\.\/gauth-browser\.js|\.\/backup\.js|\.\/crypto\.js|\.\/widget-inbox\.js)$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.path], loader: 'js', resolveDir: process.cwd() })); } };
const make = (file, name, configured) => build(file, name, { plugins: [plugin], define: { __GDRIVE_CONFIGURED__: String(configured) } });
const mods = { old: { off: await make(prev, 'oldoff', false), on: await make(prev, 'oldon', true) }, new: { off: await make('src/js/gdrive.js', 'newoff', false), on: await make('src/js/gdrive.js', 'newon', true) } };
const cases = [];
for (const configured of ['off', 'on']) for (const session of [false, true]) for (const token of [null, { accessToken: 'b-token', email: 'b@example.com' }]) for (const silent of [false, true]) for (const refreshFails of [false, true]) for (const signInFails of [false, true]) cases.push({ configured, session, token, silent, refreshFails, signInFails });
const msgs = new Set(); let ran = 0;
for (const c of cases) {
  const one = async (which) => { globalThis.__g = { log: [], session: c.session, token: c.token, refreshFails: c.refreshFails, signInFails: c.signInFails, idToken: 'x.' + Buffer.from(JSON.stringify({ email: 'q@example.com' })).toString('base64') + '.y' };
    let out; try { out = j(await mods[which][c.configured].ensureSignedIn({ silent: c.silent })); } catch (e) { out = `throw ${e.message}`; } return `${out} | ${j(globalThis.__g.log)}`; };
  const a = await one('old'), b = await one('new'); same(j(c), a, b); ran++; if (b.startsWith('throw')) msgs.add(b.split(' | ')[0]);
}
console.log('cases:', ran, '| messages reached:\n ' + [...msgs].sort().join('\n '));
await keysCheck('gdrive', 'src/js/gdrive.js'); finish();
