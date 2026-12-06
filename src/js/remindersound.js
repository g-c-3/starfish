// remindersound.js — sound and vibration settings for reminders and their bridge to the native side (Decisions 359, 363).
// window.ArklySound exists only in the Android app (patch-reminder-sound.js). Without it the dialog says so and nothing changes.
// One setting for all reminders and, optionally, one for a single reminder; both are kept natively, so they are there when a
// reminder fires with the app closed. They are device settings and are not part of backups. No network, nothing leaves the phone.

import { t as trs } from './i18n.js';

const bridge = () => (typeof window !== 'undefined' && window.ArklySound) || null;
const parse = (text, fallback) => { try { return JSON.parse(text); } catch { return fallback; } };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAX_FILE_BYTES = 12 * 1024 * 1024; // the native side refuses more

// The channel a reminder is scheduled on: the native one for its setting (its own, else the global one), else `fallback`
// (the plain banner channel, when there is no native side).
function currentChannelId(fallback, entryId = '') {
  const b = bridge();
  if (!b) return fallback;
  try { return (entryId ? b.channelForEntry(entryId) : b.channelId()) || fallback; } catch { return fallback; }
}

// Ends a reminder sound that is playing (Done or Snooze tapped in the app).
function stopSound() { try { bridge()?.stop(); } catch { /* nothing playing */ } }

// A reminder's own setting ({ mode, uri, title, rise, vibrate }), or null when it follows the global one.
function getReminderAlert(entryId) {
  const b = bridge();
  if (!b || !entryId) return null;
  try { return parse(b.getReminderConfig(entryId), null) || null; } catch { return null; }
}
// cfg null: follow the global setting again. Returns false when the choice was refused or there is no native side.
function setReminderAlert(entryId, cfg) {
  const b = bridge();
  if (!b || !entryId) return false;
  try { return !!b.setReminderConfig(entryId, cfg ? JSON.stringify(cfg) : ''); } catch { return false; }
}
// 'all' (follows the global setting), 'custom', or 'silent' (its own setting with no sound and no vibration); null without a native side.
function reminderAlertState(entryId) {
  if (!bridge()) return null;
  const c = getReminderAlert(entryId);
  if (!c) return 'all';
  return c.mode === 'none' && !c.vibrate ? 'silent' : 'custom';
}
const MODE_TEXT = () => ({ default: trs('js.remindersound.mode_default'), notification: trs('js.remindersound.mode_notification'), alarm: trs('js.remindersound.mode_alarm'), file: trs('js.remindersound.mode_file'), none: trs('js.remindersound.mode_none') });
const alertSummary = (c) => (c ? (c.vibrate ? trs('js.remindersound.summary_vibrate', { sound: MODE_TEXT()[c.mode] || MODE_TEXT().default }) : (MODE_TEXT()[c.mode] || MODE_TEXT().default)) : trs('js.remindersound.same_as_all'));

function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Android 14 and later keep the reminder screen over the lock screen (Decision 368) behind a switch the person turns on in the phone's
// settings. true when it is on, or not needed, or there is no native side.
function lockScreenAllowed() {
  const b = bridge();
  try { return !b || !b.canFullScreen || !!b.canFullScreen(); } catch { return true; }
}
function openLockScreenSettings(leaving) {
  try { if (leaving) leaving(); bridge()?.openFullScreenSettings(); } catch { /* nothing to open */ }
}
let offeredThisSession = false;
// Asked once, ever (Decision 429), when the switch is off: explains it and opens the phone's page for it. An update can put a switch
// back to off on some phones; the person is not asked again, and the reminder sound dialog keeps its Allow row for it.
// askYesNo, metaGet and metaSet as in app.js.
async function offerLockScreen({ askYesNo, leaving, metaGet, metaSet }) {
  if (offeredThisSession) return;
  const asked = async (k) => { try { return !!metaGet && (await metaGet(k, 'false')) === 'true'; } catch { return false; } };
  const remember = async (k) => { try { if (metaSet) await metaSet(k, 'true'); } catch { /* asked again next time at worst */ } };
  if (lockScreenAllowed()) { // the card over other apps (Decision 373)
    const b = bridge();
    let overlayOk = true;
    try { overlayOk = !b || !b.canOverlay || !!b.canOverlay(); } catch { /* assume yes */ }
    if (overlayOk || await asked('offered_overlay')) return;
    offeredThisSession = true;
    await remember('offered_overlay');
    const go = await askYesNo({ title: trs('js.remindersound.overlay_title'), text: trs('js.remindersound.overlay_text'), yes: trs('js.remindersound.open_settings'), no: trs('js.remindersound.not_now') });
    if (go) { try { if (leaving) leaving(); b.openOverlaySettings(); } catch { /* nothing to open */ } }
    return;
  }
  if (await asked('offered_lockscreen')) return;
  offeredThisSession = true;
  await remember('offered_lockscreen');
  const yes = await askYesNo({ title: trs('js.remindersound.lock_title'), text: trs('js.remindersound.lock_text'), yes: trs('js.remindersound.open_settings'), no: trs('js.remindersound.not_now') });
  if (yes) openLockScreenSettings(leaving);
}

// The dialog. With no `reminder` option it edits the setting for all reminders and applies it itself (resolves true when saved).
// With `reminder: { initial }` it edits one reminder's own setting and does not apply it: it resolves { cfg } (cfg null = follow the
// global setting) or null when cancelled; the caller keeps it or hands it to setReminderAlert.
// register({ finish }) / register(null) lets a lock or Back close it. leaving(): the file chooser must not count as leaving the app.
// onApplied(): after a saved global choice, so every reminder is scheduled again on its channel.
function openSoundDialog({ toast, register, leaving, onApplied, reminder = null } = {}) {
  return new Promise(async (resolve) => {
    const b = bridge();
    const single = !!reminder;
    const el = document.createElement('div');
    el.id = 'reminder-sound-dialog';
    el.className = 'modal-overlay';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    let done = false;
    const finish = (v) => { if (done) return; done = true; try { b?.stopPreview(); } catch { /* none */ } el.remove(); if (register) register(null); resolve(v); };
    const title = trs(single ? 'js.remindersound.sound_for_this' : 'js.remindersound.reminder_sound');
    if (!b) {
      el.innerHTML = `<div class="modal-box rs-box"><h3>${title}</h3><p class="rs-note">${trs('js.remindersound.android_only')}</p><button type="button" class="rs-cancel">${trs('js.remindersound.close')}</button></div>`;
      document.body.appendChild(el);
      el.querySelector('.rs-cancel').onclick = () => finish(single ? null : false);
      if (register) register({ finish: () => finish(single ? null : false) });
      return;
    }
    const glob = parse(b.getConfig(), { mode: 'default' });
    const own = single ? (reminder.initial || null) : null;
    const cfg = own || glob; // what the controls start from
    const notif = parse(b.listSounds('notification'), []);
    const alarm = parse(b.listSounds('alarm'), []);
    const opts = (list, sel) => list.map((s) => `<option value="${esc(s.u)}"${s.u === sel ? ' selected' : ''}>${esc(s.t)}</option>`).join('');
    const radio = (v, label, extra = '') => `<label class="rs-opt"><input type="radio" name="rs-mode" value="${v}"${(cfg.mode || 'default') === v && !(single && !own) ? ' checked' : ''}${extra}> ${label}</label>`;
    const fileLine = single
      ? `<span class="rs-fname">${glob.hasFile ? esc(glob.fileTitle || trs('js.remindersound.saved_file')) : trs('js.remindersound.none_saved')}</span>`
      : `<div class="rs-filerow"><button type="button" class="secondary-btn rs-pick">${trs('js.remindersound.choose_file')}</button><span class="rs-fname">${glob.hasFile ? esc(glob.fileTitle || trs('js.remindersound.saved_file')) : trs('js.remindersound.no_file_chosen')}</span></div><input type="file" class="rs-file hidden" accept="audio/*">`;
    el.innerHTML = `<div class="modal-box rs-box">
      <h3>${title}</h3>
      ${single ? `<label class="rs-opt rs-same"><input type="radio" name="rs-mode" value="same"${own ? '' : ' checked'}> ${trs('js.remindersound.same_as_all')}</label>` : ''}
      <div class="rs-group">
      ${radio('default', trs('js.remindersound.mode_default'))}
      ${radio('notification', trs('js.remindersound.choose_notification'))}
      <select class="rs-notif" aria-label="${esc(trs('js.remindersound.mode_notification'))}">${opts(notif, cfg.mode === 'notification' ? cfg.uri : '')}</select>
      ${radio('alarm', trs('js.remindersound.choose_alarm'))}
      <select class="rs-alarm" aria-label="${esc(trs('js.remindersound.mode_alarm'))}">${opts(alarm, cfg.mode === 'alarm' ? cfg.uri : '')}</select>
      ${radio('file', single ? trs('js.remindersound.file_saved') : trs('js.remindersound.file_phone'), single && !glob.hasFile ? ' disabled' : '')}
      ${fileLine}
      ${radio('none', trs('js.remindersound.mode_none'))}
      <label class="rs-opt rs-rise"><input type="checkbox" class="rs-riseck"${cfg.rise ? ' checked' : ''}> ${trs('js.remindersound.rise')}</label>
      <label class="rs-opt rs-vib"><input type="checkbox" class="rs-vibck"${cfg.vibrate ? ' checked' : ''}> ${trs('js.remindersound.vibrate')}</label>
      </div>
      <p class="rs-note">${trs(single ? 'js.remindersound.note_single' : 'js.remindersound.note')}</p>
      ${lockScreenAllowed() ? '' : `<div class="rs-lock"><span>${trs('js.remindersound.lock_off')}</span><button type="button" class="secondary-btn rs-lockbtn">${trs('js.remindersound.allow')}</button></div>`}
      <p class="rs-err" aria-live="polite"></p>
      <button type="button" class="secondary-btn rs-test">${trs('js.remindersound.test')}</button>
      <button type="button" class="rs-save">${trs('js.remindersound.save')}</button>
      <button type="button" class="secondary-btn rs-cancel">${trs('js.remindersound.cancel')}</button>
    </div>`;
    document.body.appendChild(el);
    const q = (s) => el.querySelector(s);
    const err = q('.rs-err');
    const mode = () => (el.querySelector('input[name="rs-mode"]:checked') || {}).value || 'default';
    const syncSame = () => q('.rs-group').classList.toggle('rs-dim', mode() === 'same');
    el.addEventListener('change', syncSame); syncSame();
    const pickSelect = (sel, m) => { q(sel).onfocus = () => { el.querySelector(`input[name="rs-mode"][value="${m}"]`).checked = true; syncSame(); }; };
    pickSelect('.rs-notif', 'notification'); pickSelect('.rs-alarm', 'alarm');
    const label = (sel) => { const s = q(sel); return s.options[s.selectedIndex]?.text || ''; };
    q('.rs-cancel').onclick = () => finish(single ? null : false);
    const lockBtn = q('.rs-lockbtn');
    if (lockBtn) lockBtn.onclick = () => openLockScreenSettings(leaving);
    if (!single) {
      q('.rs-pick').onclick = () => { if (leaving) leaving(); q('.rs-file').click(); };
      q('.rs-file').onchange = async (e) => {
        const f = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!f) return;
        err.textContent = '';
        if (f.size > MAX_FILE_BYTES) { err.textContent = trs('js.remindersound.file_too_big'); return; }
        try {
          const name = b.saveFile(f.name, toBase64(new Uint8Array(await f.arrayBuffer())));
          if (!name) { err.textContent = trs('js.remindersound.file_not_saved'); return; }
          q('.rs-fname').textContent = name;
          el.querySelector('input[name="rs-mode"][value="file"]').checked = true;
          glob.hasFile = true;
        } catch { err.textContent = trs('js.remindersound.file_not_read'); }
      };
    }
    q('.rs-test').onclick = () => {
      err.textContent = '';
      // "Same as all reminders" tests the setting for all reminders; otherwise the controls as they are now.
      const same = mode() === 'same';
      const m = same ? (glob.mode || 'default') : mode();
      const vib = same ? !!glob.vibrate : q('.rs-vibck').checked;
      const uri = same ? (glob.uri || '') : (m === 'alarm' ? q('.rs-alarm').value : m === 'notification' ? q('.rs-notif').value : '');
      const hasFile = !!glob.hasFile;
      if (vib) { try { b.vibrateTest(); } catch { /* an older build */ } }
      if (m === 'none') { err.textContent = vib ? '' : trs('js.remindersound.no_sound_played'); return; }
      let ok;
      if (m === 'default') { const first = notif[0]; ok = !!first && b.preview('uri', first.u, false); }
      else if (m === 'file') ok = hasFile && b.preview('file', '', true);
      else ok = b.preview('uri', uri, m === 'alarm');
      if (!ok) err.textContent = m === 'file' && !hasFile ? trs('js.remindersound.choose_audio_first') : trs('js.remindersound.sound_not_played');
    };
    q('.rs-save').onclick = async () => {
      err.textContent = '';
      const m = mode();
      if (single && m === 'same') { finish({ cfg: null }); return; }
      if (m === 'file' && !glob.hasFile) { err.textContent = trs('js.remindersound.choose_audio_first'); return; }
      const sel = m === 'alarm' ? '.rs-alarm' : '.rs-notif';
      const uri = m === 'alarm' || m === 'notification' ? q(sel).value : '';
      const name = m === 'file' ? (glob.fileTitle || q('.rs-fname')?.textContent || '') : (uri ? label(sel) : '');
      const rise = q('.rs-riseck').checked && (m === 'alarm' || m === 'file');
      const vibrate = q('.rs-vibck').checked;
      if (single) { finish({ cfg: { mode: m, uri, title: name, rise, vibrate } }); return; }
      const channel = b.setConfig(m, uri, name, rise, vibrate);
      if (!channel) { err.textContent = trs('js.remindersound.choice_not_saved'); return; }
      try { if (onApplied) await onApplied(); } catch { /* the next launch schedules again */ }
      if (toast) toast(trs('js.remindersound.toast_saved'));
      finish(true);
    };
    if (register) register({ finish: () => finish(single ? null : false) });
  });
}

export { offerLockScreen, openSoundDialog, currentChannelId, stopSound, getReminderAlert, setReminderAlert, reminderAlertState, alertSummary };
