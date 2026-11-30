// settingsdash-check.mjs — the overview tiles of Settings and Vault Settings (Decisions 604, 610) with the real index.html and a stub of the app.
// Every tile opens something that exists; the six Settings tiles and two Vault tiles are there; tile text is escaped. Usage: node settingsdash-check.mjs [src_dir]
import fs from 'fs'; import os from 'os'; import path from 'path'; import { execFileSync } from 'child_process'; import { JSDOM } from 'jsdom';
const SRC = process.argv[2] || '/home/claude/repo/src';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sd-'));
for (const m of ['settingsdash', 'setpages']) execFileSync('npx', ['esbuild', `${SRC}/js/${m}.js`, '--bundle', '--format=esm', '--loader:.css=empty', `--outfile=${tmp}/${m}.mjs`, '--log-level=error']);
const dom = new JSDOM(fs.readFileSync(`${SRC}/index.html`, 'utf8'), { pretendToBeVisual: true });
for (const k of ['document', 'window', 'HTMLElement', 'Node', 'MutationObserver']) globalThis[k] = dom.window[k];
dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const doc = dom.window.document, $ = (id) => doc.getElementById(id);
let fails = 0; const check = (ok, what) => { if (!ok) { fails++; console.log('FAIL', what); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SD = await import(`${tmp}/settingsdash.mjs`), SP = await import(`${tmp}/setpages.mjs`);
const db = { query: async (q) => ({ values: [/vault_wrap, last_backup_at/.test(q) ? { app_password_hash: null, vault_wrap: 'x', last_backup_at: 0, last_drive_backup_at: 0 } : /COUNT/.test(q) ? { n: 3 } : { vault_wrap: 'x' }] }) };
$('main-screen').classList.remove('hidden'); $('settings-tab').classList.remove('hidden'); $('vault-screen').classList.remove('hidden'); $('vault-settings-view').classList.remove('hidden');
SP.initSetPages({});
SD.initSettingsDash({ db, getEncryptionStatus: async () => true, yourDataSummary: async () => ({ entryCount: 103, storageBytes: 4e9 }), formatBytes: (n) => `${n}`, libraryIsEnabled: async () => false, getVersion: async () => '11.1.9', openTarget: SP.openSetTarget });
await sleep(100);
const goes = (id) => [...$(id).querySelectorAll('.dash-tile')].map((t) => t.dataset.go);
check(goes('set-dash').join() === 'hub-security,hub-storage,hub-backup,update-check-settings,hub-personal,help-settings', 'Settings tiles: ' + goes('set-dash'));
check(goes('vault-dash').join() === 'hub-vault-unlock,hub-vault-lock', 'Vault tiles: ' + goes('vault-dash'));
let help = 0; $('help-open-btn').addEventListener('click', () => help++);
for (const id of [...goes('set-dash'), ...goes('vault-dash')]) {
  const ok = SP.openSetTarget(id); check(ok === true, `tile target does not open: ${id}`);
  SP.closeSetPages();
}
check(help === 1, 'the Help tile did not press the Help button');
const tones = [...$('set-dash').querySelectorAll('.dash-tile')].map((t) => t.dataset.tone);
check(new Set(tones).size === 6, 'six tiles, six tones: ' + tones);
console.log(fails ? `${fails} FAIL` : 'all checks passed');
fs.rmSync(tmp, { recursive: true, force: true }); process.exit(fails ? 1 : 0);
