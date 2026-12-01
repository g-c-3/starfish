// settingsdash.js — the overview tiles at the top of Settings and of Vault Settings (Decision 604). Read-only: each tile shows live
// status and opens the page it describes (setpages.js). Nothing here changes a setting, and nothing is stored or sent.
import * as lf from './fmt.js';
import '../css/settings.css';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let ctx = null, timer = null;

function ago(ts) {
  if (!ts) return 'Never';
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) { const h = Math.floor(s / 3600); return `${h} hour${h === 1 ? '' : 's'} ago`; }
  const d = Math.floor(s / 86400);
  return d < 30 ? `${d} day${d === 1 ? '' : 's'} ago` : lf.date(new Date(ts));
}
const check = (label, on, yes = 'on', no = 'off') =>
  `<li class="${on ? 'on' : 'off'}"><span class="dash-mark" aria-hidden="true">${on ? '✓' : '–'}</span><span>${esc(label)}</span><span class="sr">${on ? yes : no}</span></li>`;
const tile = (go, tone, key, big, small, sub, list = '') =>
  `<button type="button" class="dash-tile" data-go="${go}" data-tone="${tone}"><span class="dash-k">${esc(key)}</span>
   <span class="dash-big">${big}${small ? `<small>${small}</small>` : ''}</span><span class="dash-sub">${esc(sub)}</span>${list ? `<ul class="dash-list">${list}</ul>` : ''}</button>`;

async function renderSettings() {
  const el = $('set-dash');
  if (!el || !ctx) return;
  const cred = ((await ctx.db.query(`SELECT app_password_hash, vault_wrap, last_backup_at, last_drive_backup_at FROM credentials WHERE id=1`)).values || [])[0] || {};
  const enc = await ctx.getEncryptionStatus().catch(() => false);
  const screenOn = !!$('privacy-screen-toggle')?.checked;
  const marks = [['App lock', !!cred.app_password_hash], ['Vault PIN', !!cred.vault_wrap], ['Database encrypted', !!enc], ['Privacy Screen', screenOn]];
  const on = marks.filter((m) => m[1]).length;
  const data = await ctx.yourDataSummary().catch(() => ({ entryCount: 0, storageBytes: null }));
  const last = Math.max(cred.last_backup_at || 0, cred.last_drive_backup_at || 0);
  const driveOn = !!$('drive-connected-view') && !$('drive-connected-view').classList.contains('hidden');
  const contOn = await ctx.libraryIsEnabled().catch(() => false);
  const version = await ctx.getVersion().catch(() => '');
  const bytes = data.storageBytes === null ? '—' : ctx.formatBytes(data.storageBytes);
  el.innerHTML =
    tile('hub-security', 'green', 'Security', String(on), '/4', 'protections on', marks.map((m) => check(m[0], m[1])).join('')) +
    tile('hub-storage', 'blue', 'Storage', esc(bytes), '', `${data.entryCount} ${data.entryCount === 1 ? 'entry' : 'entries'} on this device`) +
    tile('hub-backup', 'amber', 'Backup', esc(ago(last)), '', last ? 'last backup' : 'no backup yet',
      check('Google Drive', driveOn, 'connected', 'not connected') + check('Continuous backup', contOn)) +
    tile('update-check-settings', 'violet', 'Arkly', esc(version ? 'v' + version : '—'), '', 'tap to check for updates') +
    tile('hub-personal', 'rose', 'Personalise', $('dark-mode-toggle')?.checked ? 'Dark' : 'Light', '', 'appearance, tags and currency') +
    tile('help-settings', 'teal', 'Help', 'Guide', '', 'how every feature works');
}

async function renderVault() {
  const el = $('vault-dash');
  if (!el || !ctx) return;
  const cred = ((await ctx.db.query(`SELECT vault_wrap FROM credentials WHERE id=1`)).values || [])[0] || {};
  const n = (((await ctx.db.query(`SELECT COUNT(*) AS n FROM entries WHERE is_private=1 AND deleted_at IS NULL`)).values || [])[0] || {}).n || 0;
  const bio = $('vault-biometric-row') && !$('vault-biometric-row').classList.contains('hidden');
  const bioOn = !!$('vault-biometric-toggle')?.checked;
  const idle = !!$('vault-lock-idle-toggle')?.checked, mins = $('vault-auto-lock-select')?.value || '5';
  const bg = !!$('vault-lock-background-toggle')?.checked, scr = !!$('vault-lock-screenoff-toggle')?.checked;
  el.innerHTML =
    tile('hub-vault-unlock', 'amber', 'Vault', String(n), '', n === 1 ? 'private item' : 'private items',
      check('Vault PIN', !!cred.vault_wrap, 'set', 'not set') + (bio ? check('Fingerprint unlock', bioOn) : '')) +
    tile('hub-vault-lock', 'amber', 'Auto-lock', idle ? esc(mins) : 'Off', idle ? ' min' : '', idle ? 'idle time before it locks' : 'idle lock is off',
      check('Lock when backgrounded', bg) + check('Lock when screen locks', scr));
}

const visible = (id) => !!$(id) && !$(id).classList.contains('hidden');
function refresh() {
  if (visible('settings-tab')) renderSettings().catch(() => {});
  if (visible('vault-settings-view')) renderVault().catch(() => {});
}
const soon = () => { clearTimeout(timer); timer = setTimeout(refresh, 350); }; // a change inside settings updates the tiles a moment later

export function initSettingsDash(c) {
  ctx = c;
  for (const id of ['set-dash', 'vault-dash']) $(id)?.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) ctx.openTarget?.(b.dataset.go); });
  const watch = new MutationObserver(refresh);
  for (const id of ['settings-tab', 'vault-settings-view', 'sp-root']) { // the pages hold the cards while they are open
    const el = $(id);
    if (!el) continue;
    if (id !== 'sp-root') watch.observe(el, { attributes: true, attributeFilter: ['class'] });
    el.addEventListener('change', soon);
    el.addEventListener('click', soon);
  }
  refresh();
}
export const refreshSettingsDash = refresh;
