// update-patch-check.mjs — tests the patch choice in update-check.js and the patch-or-whole flow in update-install.js (Decision 620)
// against stub Capacitor plugins and a stub window.ArklyPatch. Run from the repo root: node scripts/sandbox/update-patch-check.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'upc-'));
const log = [];
globalThis.__stub = { fs: {}, opener: {} };
fs.writeFileSync(path.join(tmp, 'fsstub.mjs'), `export const Directory = { Cache: 'CACHE' };
export const Filesystem = {
  rmdir: async (o) => { __log.push('rmdir'); },
  mkdir: async () => { __log.push('mkdir'); },
  downloadFile: async (o) => { __log.push('download:' + o.url); if (__stub.fs.failUrl === o.url) throw new Error('boom'); },
  getUri: async (o) => ({ uri: 'file:///cache/' + o.path })
};
export const FileOpener = { open: async (o) => { __log.push('open:' + o.filePath); if (__stub.opener.fail) throw new Error('no installer'); } };
`);
globalThis.__log = log;
for (const f of ['update-check.js', 'update-install.js']) {
  let t = fs.readFileSync(path.join('src/js', f), 'utf8');
  t = t.replace(/from '@capacitor\/filesystem'/, `from './fsstub.mjs'`).replace(/from '@capacitor-community\/file-opener'/, `from './fsstub.mjs'`).replace(/from '\.\/i18n\.js'/, `from '${pathToFileURL(path.resolve('src/js/i18n.js')).href}'`);
  fs.writeFileSync(path.join(tmp, f.replace('.js', '.mjs')), t);
}
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
const { checkForUpdate } = await import(pathToFileURL(path.join(tmp, 'update-check.mjs')));
const { downloadAndInstallUpdate } = await import(pathToFileURL(path.join(tmp, 'update-install.mjs')));

let fails = 0;
const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`}`); };

const asset = (name) => ({ name, browser_download_url: `https://dl/${name}` });
const rel = (tag, names) => ({ tag_name: tag, draft: false, prerelease: false, assets: names.map(asset) });
const mk = (releases) => async () => ({ ok: true, status: 200, json: async () => releases });

// ---- update-check
let r = await checkForUpdate({ currentVersion: '11.2.6', fetchImpl: mk([rel('v11.2.8', ['Arkly-11.2.8.apk', 'Arkly-patch-1126-to-1128.arkp', 'Arkly-patch-1127-to-1128.arkp'])]) });
eq('patch for the installed build is chosen', [r.status, r.downloadUrl, r.patchUrl], ['update_available', 'https://dl/Arkly-11.2.8.apk', 'https://dl/Arkly-patch-1126-to-1128.arkp']);
r = await checkForUpdate({ currentVersion: '11.2.2', fetchImpl: mk([rel('v11.2.8', ['Arkly-11.2.8.apk', 'Arkly-patch-1126-to-1128.arkp'])]) });
eq('no patch from an older build: whole APK only', [r.status, r.patchUrl], ['update_available', null]);
r = await checkForUpdate({ currentVersion: '11.2.6', fetchImpl: mk([rel('v11.2.8', ['app-release.apk'])]) });
eq('older release shape (app-release.apk) still works', [r.status, r.downloadUrl, r.patchUrl], ['update_available', 'https://dl/app-release.apk', null]);
r = await checkForUpdate({ currentVersion: '11.2.8', fetchImpl: mk([rel('v11.2.8', ['Arkly-11.2.8.apk'])]) });
eq('up to date', r.status, 'up_to_date');
r = await checkForUpdate({ currentVersion: '11.2.6', fetchImpl: mk([rel('v11.2.8', ['Arkly-patch-1126-to-1128.arkp'])]) });
eq('a patch alone is not an APK', [r.status, r.reason], ['error', 'no_apk']);
r = await checkForUpdate({ currentVersion: '0.9.9', fetchImpl: mk([rel('v1.0.0', ['Arkly-1.0.0.apk', 'Arkly-patch-99-to-100.arkp'])]) });
eq('run numbers below 100 compare right', [r.status, r.patchUrl], ['update_available', 'https://dl/Arkly-patch-99-to-100.arkp']);

// ---- update-install
const bridge = (states, { supported = true, start = true } = {}) => { let i = 0; return { supported: () => supported, start: () => start, status: () => JSON.stringify(states[Math.min(i++, states.length - 1)]) }; };
const run = async (opts, stub = {}) => { log.length = 0; __stub.fs = stub.fs || {}; __stub.opener = stub.opener || {}; const status = []; let out; try { out = await downloadAndInstallUpdate({ wait: async () => {}, onStatus: (t) => status.push(t), ...opts }); } catch (e) { out = 'ERR ' + e.message; } return { out, log: [...log], status }; };
const A = 'https://dl/a.apk', P = 'https://dl/p.arkp';

let x = await run({ assetUrl: A, patchUrl: P, bridge: bridge([{ state: 'running' }, { state: 'done' }]) });
eq('patch path: patch downloaded, no whole APK, installer opened on the built APK', [x.out, x.log.filter((l) => l.startsWith('download') || l.startsWith('open'))], ['patch', ['download:' + P, 'open:file:///cache/update/arkly-update.apk']]);
x = await run({ assetUrl: A, patchUrl: P, bridge: bridge([{ state: 'error', code: 'bad_checksum' }]) });
eq('patch fails (checksum): falls back to the whole APK', [x.out, x.log.filter((l) => l.startsWith('download') || l.startsWith('open')), x.status.length], ['full', ['download:' + P, 'download:' + A, 'open:file:///cache/update/arkly-update.apk'], 2]);
eq('status texts of the fallback read as before (Decision 661)', x.status, ['Downloading the small update…', 'Small update not usable. Downloading the full update…']);
x = await run({ assetUrl: A, patchUrl: P, bridge: bridge([{ state: 'done' }], { supported: false }) });
eq('bridge says unsupported: patch never downloaded', [x.out, x.log.filter((l) => l.startsWith('download'))], ['full', ['download:' + A]]);
x = await run({ assetUrl: A, patchUrl: P, bridge: null });
eq('no bridge (browser): whole APK', [x.out, x.log.filter((l) => l.startsWith('download'))], ['full', ['download:' + A]]);
x = await run({ assetUrl: A, patchUrl: P, bridge: bridge([{ state: 'done' }]) }, { fs: { failUrl: P } });
eq('patch download fails: whole APK', [x.out, x.log.filter((l) => l.startsWith('download'))], ['full', ['download:' + P, 'download:' + A]]);
x = await run({ assetUrl: A, patchUrl: P, bridge: bridge([{ state: 'done' }], { start: false }) });
eq('start refused: whole APK', x.out, 'full');
x = await run({ assetUrl: A, patchUrl: null, bridge: bridge([{ state: 'done' }]) });
eq('no patch offered: whole APK, bridge untouched', [x.out, x.log.filter((l) => l.startsWith('download'))], ['full', ['download:' + A]]);
x = await run({ assetUrl: A, patchUrl: null, bridge: null }, { fs: { failUrl: A } });
eq('whole download fails: plain error', x.out, 'ERR Download failed: boom');
x = await run({ assetUrl: A, patchUrl: P, bridge: bridge([{ state: 'done' }]) }, { opener: { fail: true } });
eq('installer cannot open: plain error, no fallback', [x.out, x.log.filter((l) => l.startsWith('download'))], ['ERR Could not open the installer: no installer', ['download:' + P]]);
x = await run({ assetUrl: A, patchUrl: P, bridge: bridge([{ state: 'running' }]) });
eq('job never ends: timeout falls back', x.out, 'full');
// The install session (Decision 977): used where offered, the file opened otherwise.
const session = (states, { supported = true, start = true } = {}) => { let i = 0; return { supported: () => supported, start: () => start, status: () => states[Math.min(i++, states.length - 1)] }; };
const opens = (r) => r.log.filter((l) => l.startsWith('open:')).length;
x = await run({ assetUrl: A, installer: session(['running', 'done']) });
eq('session install: no file opened', [x.out, opens(x)], ['full', 0]);
x = await run({ assetUrl: A, installer: session(['running', 'error']) });
eq('session fails: file opened', [x.out, opens(x)], ['full', 1]);
x = await run({ assetUrl: A, installer: session([], { supported: false }) });
eq('older Android: file opened', opens(x), 1);
x = await run({ assetUrl: A, installer: session([], { start: false }) });
eq('session refused: file opened', opens(x), 1);
console.log(fails ? 'FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
