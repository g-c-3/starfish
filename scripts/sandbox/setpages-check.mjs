// setpages-check.mjs — the Settings pages in a simulated page with the real index.html (Decision 607). Usage: node setpages-check.mjs [src_dir]
// Opening a hub and a card, a hub with one card, the Help and Tags rows, a card opened from a page, Back order, the card going back
// to its place, the unsaved-input question, a lock, a Vault lock leaving Home pages alone. Needs jsdom, esbuild (setup.sh).
import fs from 'fs'; import os from 'os'; import path from 'path'; import { execFileSync } from 'child_process'; import { JSDOM } from 'jsdom';
const SRC = process.argv[2] || '/home/claude/repo/src';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-'));
execFileSync('npx', ['esbuild', `${SRC}/js/setpages.js`, '--bundle', '--format=esm', '--loader:.css=empty', `--outfile=${tmp}/sp.mjs`, '--log-level=error']);
const dom = new JSDOM(fs.readFileSync(`${SRC}/index.html`, 'utf8'), { pretendToBeVisual: true });
for (const k of ['document', 'window', 'HTMLElement', 'Node']) globalThis[k] = dom.window[k];
dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const doc = dom.window.document, $ = (id) => doc.getElementById(id);
let fails = 0; const check = (ok, what) => { if (!ok) { fails++; console.log('FAIL', what); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SP = await import(`${tmp}/sp.mjs`);
let clean = true, closed = 0, helpClicks = 0, tagsClicks = 0;
SP.initSetPages({ leaveIfClean: async () => clean, pending: ['backup-passphrase'], afterClose: () => { closed++; } });
$('help-open-btn').addEventListener('click', () => helpClicks++); $('tags-manage-open-btn').addEventListener('click', () => tagsClicks++);
const vis = (id) => !$(id).classList.contains('hidden');
const home = (id) => $(id).parentElement.closest('.hub')?.id;

// headers become rows
const heads = doc.querySelectorAll('#settings-tab .hub-head, #vault-settings-view .hub-head');
check([...heads].every((h) => h.querySelector('.hub-chev') && h.getAttribute('role') === 'button' && h.tabIndex === 0), 'hub headers are not rows');
console.log(`hub headers: ${heads.length}`);

// a hub with several cards: list, then a card
heads[0].click(); // Security & privacy
check(vis('sp-l1') && !vis('sp-l2') && SP.setPageOpen(), 'hub page not open');
check($('sp-l1').querySelector('.sp-title').textContent === 'Security & privacy', 'hub title');
const rows = [...$('sp-l1').querySelectorAll('.sp-row')];
check(rows.map((r) => r.dataset.card).join() === 'app-lock-settings,vault-pin-app-settings,privacy-screen-settings,db-enc-settings', 'rows ' + rows.map((r) => r.dataset.card));
check(rows.every((r) => r.querySelector('.tile-icon') && r.querySelector('.hub-chev')), 'row icon or chevron');
rows[0].click();
check(vis('sp-l2') && $('sp-l2').querySelector('.sp-title').textContent === 'App lock', 'card page');
check($('sp-l2').querySelector('.sp-body').contains($('app-lock-settings')) && $('app-lock-settings').open, 'card not moved in, open');
check($('app-password-set-btn') && $('sp-l2').contains($('app-password-set-btn')), 'ids lost');
let tapped = 0; $('app-lock-idle-toggle').addEventListener('click', () => tapped++); $('app-lock-idle-toggle').click(); check(tapped === 1, 'handler of a moved card');
await SP.backFromSetPage();
check(!vis('sp-l2') && vis('sp-l1') && closed === 1, 'back from the card');
await sleep(320);
check(home('app-lock-settings') === 'hub-security' && !$('app-lock-settings').open, 'card not back at its place');
check([...$('hub-security').children].filter((c) => c.tagName === 'DETAILS').map((c) => c.id).join() === 'app-lock-settings,vault-pin-app-settings,privacy-screen-settings,db-enc-settings', 'card order after return');
await SP.backFromSetPage();
check(!vis('sp-l1') && !SP.setPageOpen(), 'back from the hub');
await sleep(320);
check($('sp-l1').querySelector('.sp-body').children.length === 0, 'page body not emptied');

// a hub with one card opens it at once
SP.openSetTarget('hub-storage');
check(vis('sp-l1') && !vis('sp-l2') && $('sp-l1').querySelector('.sp-title').textContent === 'Storage & data' && $('sp-l1').contains($('your-data-settings')), 'one-card hub');
// a card opened from a page goes one level deeper (Export now)
SP.openSetTarget('backup-settings');
check(vis('sp-l2') && $('sp-l2').contains($('backup-settings')) && $('sp-l2').querySelector('.sp-title').textContent === 'Backup & Restore (local)', 'card from a page');
SP.openSetTarget('drive-settings'); // a third level does not open
check($('sp-l2').contains($('backup-settings')) && !$('sp-l2').contains($('drive-settings')), 'third level opened');
// the unsaved question
clean = false; await SP.backFromSetPage();
check(vis('sp-l2'), 'left with unsaved input');
clean = true; await SP.backFromSetPage(); await SP.backFromSetPage();
check(!SP.setPageOpen(), 'stack not empty');
await sleep(320);
check(home('backup-settings') === 'hub-backup' && home('your-data-settings') === 'hub-storage', 'cards not back');

// Help and Tags rows
SP.openSetTarget('hub-about'); $('sp-l1').querySelector('[data-card="help-settings"]').click();
check(helpClicks === 1 && !vis('sp-l2'), 'Help row');
await SP.backFromSetPage(); await sleep(300);
SP.openSetTarget('hub-personal'); $('sp-l1').querySelector('[data-card="tags-settings"]').click();
check(tagsClicks === 1, 'Tags row');
await SP.backFromSetPage(); await sleep(300);

// a lock closes everything at once and clears typed passkeys
SP.openSetTarget('hub-backup'); $('sp-l1').querySelector('[data-card="backup-settings"]').click();
$('backup-passphrase').value = 'typed';
SP.closeSetPages();
check(!SP.setPageOpen() && !vis('sp-l1') && !vis('sp-l2'), 'lock left a page open');
check($('backup-passphrase').value === '' && home('backup-settings') === 'hub-backup' && !$('backup-settings').open, 'lock: field not cleared or card not back');
// a Vault lock leaves Home pages alone; closes Vault pages
SP.openSetTarget('hub-security'); SP.closeSetPages(true);
check(SP.setPageOpen(), 'Vault lock closed a Home page');
SP.closeSetPages();
SP.openSetTarget('hub-vault-unlock');
check(vis('sp-l1') && $('sp-l1').contains($('vault-settings-card')), 'vault hub (one card)');
SP.closeSetPages(true);
check(!SP.setPageOpen() && home('vault-settings-card') === 'hub-vault-unlock', 'Vault lock left a Vault page');
console.log(fails ? `${fails} FAIL` : 'all checks passed');
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(fails ? 1 : 0);
