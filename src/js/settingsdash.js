// settingsdash.js — the overview tiles at the top of Settings and of Vault Settings (Decision 604). Read-only: each tile shows live
// status and opens the page it describes (setpages.js). Nothing here changes a setting, and nothing is stored or sent.
import * as lf from './fmt.js';
import { t, tn } from './i18n.js';
import '../css/settings.css';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let ctx = null, timer = null;

function ago(ts) {
  if (!ts) return t('js.settingsdash.never');
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return t('js.settingsdash.just_now');
  if (s < 3600) return t('js.settingsdash.min_ago', { n: Math.floor(s / 60) });
  if (s < 86400) return tn('js.settingsdash.hours_ago', Math.floor(s / 3600));
  const d = Math.floor(s / 86400);
  return d < 30 ? tn('js.settingsdash.days_ago', d) : lf.date(new Date(ts));
}
const check = (label, on, yes = t('js.settingsdash.on'), no = t('js.settingsdash.off')) =>
  `<li class="${on ? 'on' : 'off'}"><span class="dash-mark" aria-hidden="true">${on ? '✓' : '–'}</span><span>${esc(label)}</span><span class="sr">${on ? yes : no}</span></li>`;
const tile = (go, tone, key, big, small, sub, list = '') =>
  `<button type="button" class="dash-tile" data-go="${go}" data-tone="${tone}"><span class="dash-k">${esc(key)}</span>
   <span class="dash-big">${big}${small ? `<small>${small}</small>` : ''}</span><span class="dash-sub">${esc(sub)}</span>${list ? `<ul class="dash-list">${list}</ul>` : ''}</button>`;

// A Settings tile: its name, one or two figures side by side, then its marks.
const wide = (go, tone, key, stats, list = '') =>
  `<button type="button" class="dash-tile" data-go="${go}" data-tone="${tone}"><span class="dash-k">${esc(key)}</span>
   <span class="dash-stats">${stats.map(([big, small, sub]) => `<span class="dash-stat"><span class="dash-big">${big}${small ? `<small>${small}</small>` : ''}</span><span class="dash-sub">${esc(sub)}</span></span>`).join('')}</span>${list ? `<ul class="dash-list">${list}</ul>` : ''}</button>`;

async function renderSettings() {
  const el = $('set-dash');
  if (!el || !ctx) return;
  const cred = ((await ctx.db.query(`SELECT app_password_hash, vault_wrap, last_backup_at, last_drive_backup_at FROM credentials WHERE id=1`)).values || [])[0] || {};
  const enc = await ctx.getEncryptionStatus().catch(() => false);
  const screenOn = !!$('privacy-screen-toggle')?.checked;
  const marks = [[t('js.settingsdash.app_lock'), !!cred.app_password_hash], [t('js.settingsdash.vault_pin'), !!cred.vault_wrap], [t('js.settingsdash.db_encrypted'), !!enc], [t('js.settingsdash.privacy_screen'), screenOn]];
  const on = marks.filter((m) => m[1]).length;
  const data = await ctx.yourDataSummary().catch(() => ({ entryCount: 0, storageBytes: null }));
  const last = Math.max(cred.last_backup_at || 0, cred.last_drive_backup_at || 0);
  const driveOn = !!$('drive-connected-view') && !$('drive-connected-view').classList.contains('hidden');
  const contOn = await ctx.libraryIsEnabled().catch(() => false);
  const version = await ctx.getVersion().catch(() => '');
  const bytes = data.storageBytes === null ? '—' : ctx.formatBytes(data.storageBytes);
  const theme = $('dark-mode-toggle')?.checked ? t('js.settingsdash.dark') : t('js.settingsdash.light');
  el.innerHTML = // four wide tiles, one column (Decision 1003)
    wide('hub-security', 'green', t('js.settingsdash.security'), [[String(on), '/4', t('js.settingsdash.protections_on')]], marks.map((m) => check(m[0], m[1])).join('')) +
    wide('hub-backup', 'amber', t('js.settingsdash.storage_backup'),
      [[esc(bytes), '', tn('js.settingsdash.entries_on_device', data.entryCount)], [esc(ago(last)), '', last ? t('js.settingsdash.last_backup') : t('js.settingsdash.no_backup')]],
      check(t('js.settingsdash.google_drive'), driveOn, t('js.settingsdash.connected'), t('js.settingsdash.not_connected')) + check(t('js.settingsdash.continuous'), contOn)) +
    wide('hub-personal', 'violet', t('js.settingsdash.arkly_personalise'),
      [[esc(version ? 'v' + version : '—'), '', t('js.settingsdash.version')], [esc(theme), '', t('js.settingsdash.theme')]]) +
    wide('help-settings', 'teal', t('js.settingsdash.help'), [[t('js.settingsdash.guide'), '', t('js.settingsdash.how_features')]]);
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
    tile('hub-vault-unlock', 'amber', t('js.settingsdash.vault'), String(n), '', tn('js.settingsdash.private_items', n),
      check(t('js.settingsdash.vault_pin'), !!cred.vault_wrap, t('js.settingsdash.set'), t('js.settingsdash.not_set')) + (bio ? check(t('js.settingsdash.fingerprint'), bioOn) : '')) +
    tile('hub-vault-lock', 'amber', t('js.settingsdash.auto_lock'), idle ? esc(mins) : t('js.settingsdash.off_big'), idle ? t('js.settingsdash.min_unit') : '', idle ? t('js.settingsdash.idle_time') : t('js.settingsdash.idle_off'),
      check(t('js.settingsdash.lock_bg'), bg) + check(t('js.settingsdash.lock_screen'), scr));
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
