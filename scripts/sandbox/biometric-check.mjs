// biometric.js — the prompt texts after they moved to the table (Decision 653): the arguments of every fingerprint prompt (enabling, unlocking, for the app and
// for the Vault, with a fingerprint that is accepted, declined or unreadable) and the other plugin calls read as the previous module's; the plugin is a stub.
// Needs esbuild (setup.sh). Usage, from the repo root: node scripts/sandbox/biometric-check.mjs <previous biometric.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/biometric-check.mjs <previous biometric.js>'); process.exit(2); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'x-'));
const build = async (file, name, plugins = []) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, plugins, logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; if (fails < 8) console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const page = () => { const dom = new JSDOM('<!doctype html><body></body>'); globalThis.window = dom.window; globalThis.document = dom.window.document; return dom; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const keysCheck = async (mod, file) => { const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
  const src = fs.readFileSync(file, 'utf8'); const used = new Set([...src.matchAll(new RegExp(`'(js\\.${mod}\\.[a-z_]+)'`, 'g'))].map((m) => m[1]));
  same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith(`js.${mod}.`) && !used.has(k)).join(','));
  same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(',')); };
const finish = () => { console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`); process.exit(fails ? 1 : 0); };

const stub = { name: 'stub', setup(b) {
  b.onResolve({ filter: /^@capgo\/capacitor-native-biometric$/ }, (a) => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ loader: 'js', contents: `const m = () => globalThis.__b;
export const NativeBiometric = { async isAvailable() { m().log.push(['isAvailable']); return { isAvailable: m().available }; },
  async verifyIdentity(o) { m().log.push(['verify', o]); if (m().verifyFails) throw new Error('declined'); }, async setCredentials(o) { m().log.push(['set', o]); },
  async getCredentials(o) { m().log.push(['get', o.server]); if (m().getFails) throw new Error('gone'); return { password: m().password }; }, async deleteCredentials() { m().log.push(['delete']); } };` })); } };
const A = await build(prev, 'old', [stub]), B = await build('src/js/biometric.js', 'new', [stub]);
const j = (v) => JSON.stringify(v);
const run = async (M, f, mock) => { globalThis.__b = { log: [], available: true, password: 'secret', ...mock }; let out; try { out = j(await f(M)); } catch (e) { out = `throw ${e.message}`; } return `${out} | ${j(globalThis.__b.log)}`; };
const flows = { 'enable app': (M) => M.enableBiometric('app', 'pw'), 'enable vault': (M) => M.enableBiometric('vault', '1234'), 'enable unknown': (M) => M.enableBiometric('other', 'x'),
  'disable app': (M) => M.disableBiometric('app'), 'unlock app': (M) => M.unlockWithBiometricEx('app', 1), 'unlock vault': (M) => M.unlockWithBiometricEx('vault', 1), 'unlock simple app': (M) => M.unlockWithBiometric('app'),
  'unlock simple vault': (M) => M.unlockWithBiometric('vault'), available: (M) => M.isBiometricAvailable() };
const mocks = { 'accepted': {}, 'declined': { verifyFails: true }, 'unreadable': { getFails: true }, 'off marker': { password: 'off' }, 'empty password': { password: '' }, 'not available': { available: false } };
let texts = new Set();
for (const [fl, f] of Object.entries(flows)) for (const [ml, mock] of Object.entries(mocks)) { const a = await run(A, f, mock), b = await run(B, f, mock); same(`${fl} / ${ml}`, a, b); for (const m of b.matchAll(/"(?:title|description)":"([^"]+)"/g)) texts.add(m[1]); }
console.log('prompt texts reached:', [...texts].sort().join(' | '));
await keysCheck('biometric', 'src/js/biometric.js'); finish();
