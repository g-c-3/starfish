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

// a hub with several cards: list, then a card
SP.openSetTarget('hub-security'); // the Security tile
check(vis('sp-l1') && !vis('sp-l2') && SP.setPageOpen(), 'hub page not open');
check($('sp-l1').querySelector('.sp-title').textContent === 'Security & privacy', 'hub title');
const rows = [...$('sp-l1').querySelectorAll('.sp-row')];
check(rows.map((r) => r.dataset.card).join() === 'app-lock-settings,vault-pin-app-settings,privacy-settings,encryption-settings', 'rows ' + rows.map((r) => r.dataset.card));
check(rows.every((r) => r.querySelector('.tile-icon') && !r.querySelector('.hub-chev') && !r.querySelector('svg.hub-chev')), 'row icon missing or a chevron present');
check(!doc.documentElement.classList.contains('sp-on'), 'screen covered at once, before the page has arrived');
await sleep(260);
check(doc.documentElement.classList.contains('sp-on'), 'screen under the pages not hidden after the page arrived');
check($('sp-l1').dataset.tone === 'green' && !$('sp-l1').querySelector('.sp-sub').hidden && /Locks/.test($('sp-l1').querySelector('.sp-sub').textContent), 'hub page: tone or description line');
check(rows.every((r) => r.querySelector('.sp-row-t b') && r.querySelector('.sp-row-t small')), 'every row has a name and a line under it');
rows[0].click();
check($('sp-l2').dataset.tone === 'green' && $('sp-l2').querySelector('.sp-sub').hidden, 'card page: tone, no description line');
check(vis('sp-l2') && $('sp-l2').querySelector('.sp-title').textContent === 'App lock', 'card page');
check(doc.documentElement.classList.contains('sp-on'), 'cover dropped between L1 and L2');
const groupsOf = (id) => [...$(id).querySelectorAll(':scope > .sp-group')];
check(groupsOf('app-lock-settings').length >= 2 && groupsOf('app-lock-settings')[0].classList.contains('sp-intro'), 'App lock groups / intro');
check($('sp-l2').querySelector('.sp-body').contains($('app-lock-settings')) && $('app-lock-settings').open, 'card not moved in, open');
check($('app-password-set-btn') && $('sp-l2').contains($('app-password-set-btn')), 'ids lost');
let tapped = 0; $('app-lock-idle-toggle').addEventListener('click', () => tapped++); $('app-lock-idle-toggle').click(); check(tapped === 1, 'handler of a moved card');
await SP.backFromSetPage();
check(!vis('sp-l2') && vis('sp-l1') && closed === 1, 'back from the card');
check(doc.documentElement.classList.contains('sp-on'), 'cover dropped when only L2 closed');
await sleep(320);
check(home('app-lock-settings') === 'hub-security' && !$('app-lock-settings').open, 'card not back at its place');
check([...$('hub-security').children].filter((c) => c.tagName === 'DETAILS').map((c) => c.id).join() === 'app-lock-settings,vault-pin-app-settings,privacy-settings,encryption-settings', 'card order after return');
await SP.backFromSetPage();
check(!vis('sp-l1') && !SP.setPageOpen(), 'back from the hub');
check(!doc.documentElement.classList.contains('sp-on'), 'screen not shown again when the last page leaves');
await sleep(320);
check($('sp-l1').querySelector('.sp-body').children.length === 0, 'page body not emptied');

// Storage and backup share a hub (Decision 1003)
SP.openSetTarget('hub-backup');
check(vis('sp-l1') && $('sp-l1').querySelector('.sp-title').textContent === 'Storage & backup' && [...$('sp-l1').querySelectorAll('.sp-row')].map((r) => r.dataset.card).join() === 'your-data-settings,backup-settings,drive-settings', 'storage and backup rows');
// a card opened from a page goes one level deeper (Export now)
SP.openSetTarget('backup-settings');
check(vis('sp-l2') && $('sp-l2').contains($('backup-settings')) && $('sp-l2').querySelector('.sp-title').textContent === 'Backup & Restore', 'card from a page');
SP.openSetTarget('drive-settings'); // a third level does not open
check($('sp-l2').contains($('backup-settings')) && !$('sp-l2').contains($('drive-settings')), 'third level opened');
// the unsaved question
clean = false; await SP.backFromSetPage();
check(vis('sp-l2'), 'left with unsaved input');
clean = true; await SP.backFromSetPage(); await SP.backFromSetPage();
check(!SP.setPageOpen(), 'stack not empty');
await sleep(320);
check(home('backup-settings') === 'hub-backup' && home('your-data-settings') === 'hub-backup', 'cards not back');

// Help and Tags rows
SP.openSetTarget('hub-about'); $('sp-l1').querySelector('[data-card="help-settings"]').click();
check(helpClicks === 1 && !vis('sp-l2'), 'Help row');
await SP.backFromSetPage(); await sleep(300);
SP.openSetTarget('hub-personal'); $('sp-l1').querySelector('[data-card="tags-settings"]').click();
check(tagsClicks === 1, 'Tags row');
await SP.backFromSetPage(); await sleep(300);

// the Backup & Restore card: four blocks, each led by its heading; reopened, not wrapped twice
SP.openSetTarget('hub-backup'); $('sp-l1').querySelector('[data-card="backup-settings"]').click();
const bg = groupsOf('backup-settings');
check(bg.length === 4 && bg.every((g) => g.firstElementChild.tagName === 'H4'), 'backup card blocks: ' + bg.length);
check(bg.every((g) => !g.classList.contains('sp-intro')) && $('backup-categories') && bg[0].contains($('backup-now-btn')) && bg[3].contains($('restore-btn')), 'backup card content in the wrong block');
await SP.backFromSetPage(); await SP.backFromSetPage(); await sleep(320);
SP.openSetTarget('backup-settings'); check(groupsOf('backup-settings').length === 4, 'blocks wrapped twice'); SP.closeSetPages(); await sleep(10);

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
SP.openSetTarget('hub-vault-lock');
check(vis('sp-l1') && $('sp-l1').contains($('vault-lock-card')), 'vault hub (one card)');
SP.closeSetPages(true);
check(!SP.setPageOpen() && home('vault-lock-card') === 'hub-vault-lock', 'Vault lock left a Vault page');
// Unlock and the encryption level share a hub (Decision 984): a list of two, each opening its card
SP.openSetTarget('hub-vault-unlock');
check(vis('sp-l1') && $('sp-l1').textContent.includes('Encryption level') && $('sp-l1').textContent.includes('Unlock'), 'vault hub lists both cards');
SP.closeSetPages(true);
SP.openSetTarget('vault-level-card');
check(SP.setPageOpen() && $('vault-level-card').closest('.hub') === null && $('vault-level-card').contains($('vault-level-select')), 'level card opens as a page');
SP.closeSetPages(true);
check(!SP.setPageOpen() && home('vault-level-card') === 'hub-vault-unlock' && home('vault-settings-card') === 'hub-vault-unlock', 'cards not back after a Vault lock');
console.log(fails ? `${fails} FAIL` : 'all checks passed');
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(fails ? 1 : 0);
