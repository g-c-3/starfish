// app.js — bootstraps the app: auth gate -> main UI.
// Control flow and key logic: auth gate, capture pipeline, folders, viewers, Money, Vault.

import { t as tap, tn as tnap } from './i18n.js';
import { nativeBackupCheck } from './nativefiles.js';
import { hold, keepRunning } from './keepalive.js';
import '../css/range.css';
import { registerPlugin } from '@capacitor/core';
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';
import { initDb, databaseOwner, getEncryptionStatus, requestEncryption, getEncryptionResult, insertEntry, searchEntries, softDelete, listTrash, restoreFromTrash, permanentlyDeleteEntry, purgeOldTrash, listAllTags, listLabelHistory, listTagsForScope, MAX_TAGS } from './db.js';
import { hashPassword, verifyPassword, needsRehash, PASSWORD_HASH_ITERATIONS, createVaultWrap, unwrapVault, wrapVmk, vmkToKey, vmkMatchesWrap, toBase64, fromBase64, encryptPrivateNote, decryptPrivateNote } from './crypto.js';
import { reminderOffer, suggestLabel } from './intents.js';
import { retireOldChannel, scheduleReminder, refillRepeatingReminders, cancelReminder, cancelSnooze, snoozeReminder, listenForReminderActions, requestPermissions, registerActionTypes } from './notifications.js';
import { syncUpcoming as syncUpcomingIn } from './upcomingnotify.js';
import { reminderStatus, reminderNextDue, isReminderActive, repeatLabel, reminderTabItems } from './reminders.js';
import { logClosedOccurrence, loadReminderLog } from './reminderlog.js';
import { openSoundDialog, stopSound, getReminderAlert, setReminderAlert, reminderAlertState, alertSummary } from './remindersound.js';
import '../css/remindertabs.css';
import { ALL_CATEGORIES, createBackup, restoreBackup, readBackupHeader, listPhoneBackups, listBackupsForView, deletePhoneBackup, getPhoneBackupFile, RESTORE_FROM_LIST_MAX } from './backup.js';
import { isDue, DEFAULT_TIME } from './autoschedule.js';
import { initWidgetCapture, handleWidgetBack, closeWidgetCapture } from './widget.js';
import { transferInbox } from './widget-inbox.js';
import {
  ensureSignedIn, signOut, backupToDrive, listDriveBackups, previewDriveBackup,
  restoreFromDrive
} from './gdrive.js';
import {
  startLibraryLoop, onLibraryStatus, libraryStatusText, libraryIsEnabled, libraryExists, enableLibrary, unlockLibrary, disableLibrary, restoreLibrary
} from './drivelib.js';
import { initSettingsDash, refreshSettingsDash } from './settingsdash.js';
import { browserAuthAvailable, browserSignIn, initBrowserAuth } from './gauth-browser.js';
import { getSelectableEntries, runBulkAction, shareEntry, downloadPlain, editEntry, saveStatementPdf, shareStatementPdf } from './fileactions.js';
import * as Money from './money.js';
import { splitByCurrency, bookOf, accountCurrencies, relabel } from './currency.js';
import { chartHtml, bucketReadout } from './moneychart.js';
import { canMove, moveToVault, moveToHome } from './move.js';
import { askCount, openMoneyForm, moneyFormExtras } from './moneyui.js';
import { openStatementDialog } from './statementui.js';
import '../css/imgedit.css';
import { openBalanceDialog, openReviewDialog } from './balanceui.js';
import { unassignedOf } from './balance.js';
import { openHistoryDialog } from './acchistory.js';
import { openMoneySettings, openClosedDialog, openUpcomingDialog, openCurrencyDialog, openRememberedDialog } from './moneysettings.js';
import { pickMonth, pickYear } from './monthyear.js';
import { openAccountPage, openMatchDialog, openAdjustDialog, openAddAccountDialog, openLimitDialog } from './accountbook.js';
import { renameAccountIn, removeAccountIn, isBookEntryOf, accountsOf, ledger as ledgerOf, accountKey as acctKey, balances } from './balance.js';
import { comingUpItems, paintComingUp, openItemMenu, askDone } from './comingup.js';
import { openHelpPage, closeHelpPage, backFromHelp, helpPageOpen } from './help.js';
import { initSetPages, openSetTarget, setPageOpen, backFromSetPage, closeSetPages } from './setpages.js';
import { initTags, listKnownTags, createTagControl, tagPickerOpen, closeTagPicker, tagsPageOpen, closeTagsPage, closeTagsUi, openTagsPage } from './tags.js';
import { parseFormDraft, resolveFormDraft } from './autosave.js';
import { checkForUpdate } from './update-check.js';
import { check, unflag } from './fieldcheck.js';
import { downloadAndInstallUpdate, purgeUpdateDownload } from './update-install.js';
import { openStoredFile, openDecryptedFile, purgeOpenCopies, isVideoExt, mimeForExtension } from './fileopen.js';
import { splitNoteStyle, joinNoteStyle, plainNoteText } from './notestyle.js';
import { DEFAULT_COLS, clampCols, attachGridPinch, pinchBlocked } from './gallerygrid.js';
import { DEFAULT_COLS as NOTE_DEFAULT_COLS, clampCols as clampNoteCols, attachNoteGridPinch } from './notegrid.js';
import { attachDragSelect, dragBlocked } from './dragselect.js';
import { attachVideoPlayer } from './videoplayer.js';
import { openPhoneGallery, mediaAvailable, mediaAccess, requestMediaAccess, openCamera, cameraSince, newCameraMedia, streamPhoneFile, phoneExtension, phoneThumb, phoneThumbError } from './phonegallery.js';
import { initFiles, readVaultParts, migratePlainFiles, fileSize, saveBase64, beginFile, beginVaultFile, removeFile, readBytes as rawReadBytes, readParts as rawReadParts, putHomeThumb, getHomeThumb, sweepHomeThumbs } from './files.js';
import { base64ToBytes, pdfErrorMessage } from './pdfmath.js';
import { weakness } from './passcheck.js';
import { App } from '@capacitor/app';
import { Preferences } from '@capacitor/preferences';
import { parseCoordinates, resolveShortLink } from './geoparse.js';
import { openLiveFix, accWords } from './locfix.js';
import { openProviderDialog, loadProviders, renderMap, stampSource, START_Z } from './mapprov.js';
import { hasTiles } from './maptiles.js';
import { groupedHtml, upcomingLabel } from './dategroup.js';
import { chromeOnScroll } from './chrome-scroll.js';
import '../css/topbar.css';
import { parseFind, hasFind, dateMatches, nameMatches } from './folderfind.js';
import { VoiceRecorder } from 'cap-voice-rec';
import { isBiometricAvailable, enableBiometric, disableBiometric, unlockWithBiometric, unlockWithBiometricEx, biometricPromptBusy, singleFlight } from './biometric.js';
import { setPrivacyScreen } from './privacy-screen.js';
import { initPasswordEyes, hidePasswords, setPasswordField } from './passeye.js';
import { openExplorer, isUnknownType } from './explorer.js';
import { openSheet } from './sheet.js';
import { initPickers, pickerOpen, closePicker, pickValue } from './styledpicker.js';
import { arklyKind, mountTextFile, mountAudioFile, mountOfficeFile, mountBytesFile, FILE_LIMIT } from './filesview.js';
import { makePeekCopy, sweepPeek, PEEK_MAX } from './archivepeek.js';
import { trackSave, startOpen, setDockToast } from './floatdock.js';
import '../css/floatdock.css';
import '../css/sheet.css';
import '../css/noselect.css';
import { nextBatchStart } from './batch-number.js';
import { periods, browse, typeCounts, toolbarHtml, bindToolbar } from './browse.js';
import { attachPageSwipe } from './pageswipe.js';
import { attachNoteSwipe } from './noteswipe.js';
import '../css/rowsize.css';
import '../css/trashpreview.css';
import '../css/statementview.css';
import '../css/panelmotion.css';
import '../css/textchrome.css';
import '../css/reminderset.css';
import '../css/bigopen.css';
import '../css/notesplit.css';
import { speechPresent } from './speech.js';
import { createDictationPanel } from './dictpanel.js';
import { storedHomeLevel, homePassPending, chooseHomeLevel, runHomeLevelPass, storedVaultLevel, levelPassPending, chooseVaultLevel, forgetVaultLevel, runLevelPass, levelPassRunning } from './vaultlevel.js';
import { VAULT_TYPES, saveVaultEntry, loadVaultEntryContent, base64ToBlobUrl, buildVaultIndex, refreshVaultIndexEntries, getVaultIndex, clearVaultIndex, searchVaultIndex, searchVaultBodies, vaultTrashSize, vaultTrashLabel, getVaultThumb, putVaultThumb, sweepVaultThumbs, vaultLabelSuggestions } from './vault.js';
import * as lf from './fmt.js';

// A big stored file that the opening card loaded ahead is handed to the next read of it, once (Decision 449).
const preloaded = new Map();
const stashLoaded = (id, parts) => { takeLoaded(id); preloaded.set(id, { parts, t: setTimeout(() => preloaded.delete(id), 60000) }); };
function takeLoaded(id) { const h = preloaded.get(id); if (!h) return null; clearTimeout(h.t); preloaded.delete(id); return h.parts; }
const readEntryParts = async (row, onProgress) => { const p = row && takeLoaded(row.id); if (p) { onProgress?.(1); return p; } return rawReadParts(row, onProgress); };
const readEntryBytes = async (row) => { const p = row && takeLoaded(row.id); if (p) return new Uint8Array(await new Blob(p).arrayBuffer()); return rawReadBytes(row); };
setDockToast((m) => toast(m));


const CATEGORY_LABELS = { // read at use, so a language change shows
  get notes() { return tap('js.app.type_notes'); }, get private_vault() { return tap('js.app.cat_private_vault'); }, get voice() { return tap('js.app.type_voice'); }, get images() { return tap('js.app.type_gallery'); }, get pdfs() { return tap('js.app.cat_pdfs'); },
  get reminders() { return tap('js.app.cat_reminders'); }, get locations() { return tap('js.app.cat_locations'); }, get money() { return tap('js.app.type_money'); }, get files() { return tap('js.app.type_files'); }, get expenses() { return tap('js.app.cat_expenses'); }, get tags() { return tap('js.app.tp_tags'); }, get app_settings() { return tap('js.app.cat_app_settings'); }
};
const VAULT_TYPE_LABELS = { get note() { return tap('js.app.type_notes'); }, get voice() { return tap('js.app.type_voice'); }, get image() { return tap('js.app.type_gallery'); }, get pdf() { return tap('js.app.type_pdf'); }, get reminder() { return tap('js.app.type_reminder'); }, get location() { return tap('js.app.type_location'); }, get money() { return tap('js.app.type_money'); }, get file() { return tap('js.app.type_files'); } }; // read at use, so a language change shows

initPasswordEyes(); // eye control on every password field (Decision 200)

let db;
let privateSessionKey = null; // set only after vault PIN unlock, cleared on vault lock/background
let vaultBioAutoPrompted = false; // avoids re-triggering the OS biometric prompt on every re-render while still locked — reset whenever the vault (re)locks, so the next fresh "locked" state prompts again
let vaultAutoLockTimer = null;
let appAutoLockTimer = null;
// Set immediately before launching a system picker (file chooser, share sheet, etc.) that we
// expect a result back from. Launching one pauses our Activity exactly the same way backgrounding
// does — appStateChange can't tell "user opened a picker we ourselves triggered" apart from "user
// switched away" (Decision 73) — so this is the one narrow signal that lets registerBackgroundLock
// skip its immediate lock for that specific pause/resume pair, and only that one.
let expectingPickerReturn = false;

// ---- Universal back button (Decisions 65, 82) — hierarchical, not a history or a toggle. Back goes
// up one level inside the section you are in (Home or Vault) and stops at that section's landing
// page; it never jumps between Home and Vault. "Location" is one of 'home' | 'settings' | 'vault';
// recordLocation() is called from inside showScreen()/switchMainTab() themselves, so every caller
// keeps it current. backAction() is the single place that says what Back would do right now (or
// null at a landing page, where the button is dimmed and does nothing).
let currentLocation = 'home';
// ---- Notes split view (Decision 458): in a window 600 px wide or more, the open Notes folder (Home or Vault) is a fixed left pane and the
// note editor fills the rest (`#editor-screen.np-pane`). Narrower, the editor is a full-screen layer as before. ----
const SPLIT_MQ = window.matchMedia('(min-width: 600px)');
let notesSplitKey = null; // 'home', 'vault' or null: which Notes folder is split now
let activeNoteId = null;  // the note on view in the pane, for the list highlight
const npOn = () => document.body.classList.contains('np-split');
function notesSplitFolder() { // the Notes folder on view, whatever the width
  const shown = (id) => { const e = document.getElementById(id); return !!e && !e.closest('.hidden'); };
  if (openFolderType === 'note' && shown('folder-view')) return 'home';
  if (openVaultFolderType === 'note' && shown('vault-folder-view')) return 'vault';
  return null;
}
function syncNotesSplit() {
  const folder = notesSplitFolder();
  const which = SPLIT_MQ.matches ? folder : null;
  if (which === notesSplitKey) return;
  notesSplitKey = which;
  const b = document.body;
  b.classList.toggle('np-split', !!which);
  if (which) b.dataset.np = which; else delete b.dataset.np;
  const ed = document.getElementById('editor-screen');
  if (ed && !ed.classList.contains('hidden') && ed.classList.contains('np-pane') && !folder && activeEditor) activeEditor.requestBack(); // the folder is gone: the note is saved and closes
  else if (ed && !ed.classList.contains('hidden')) ed.classList.toggle('np-pane', !!which); // an editor already open joins the pane, or goes full screen
  if (!which && !activeEditor) activeNoteId = null;
  window.dispatchEvent(new Event('arkly-notes-split'));
}
SPLIT_MQ.addEventListener('change', syncNotesSplit);
function markActiveNote() { // the note on view in the pane is lit in the list
  for (const id of ['folder-list', 'vault-folder-list']) {
    const box = document.getElementById(id);
    if (!box) continue;
    box.querySelectorAll('.np-active').forEach((n) => n.classList.remove('np-active'));
    if (npOn() && activeNoteId) { const row = box.querySelector(`[data-id="${CSS.escape(activeNoteId)}"]`); if (row) row.classList.add('np-active'); }
  }
}
function recordLocation(loc) {
  currentLocation = loc;
  updateBackButtonState();
}

// ---- Screen visibility — nothing wired this before now; every screen built across every
// session has been unreachable until this existed. One helper, hides all .screen elements,
// shows the one requested. ----
const NAV_SCREENS = { 'main-screen': 'home', 'vault-screen': 'vault' }; // which screens the bottom nav covers, and which tab that maps to by default

// Typed credentials never outlive the screen that took them (Decision 94). Called when either lock engages and
// right after a successful unlock.
function clearSecretInputs(ids = null) {
  const els = ids ? ids.map((id) => document.getElementById(id)) : document.querySelectorAll('input[type="password"], input[data-pw]');
  els.forEach((el) => { if (el) el.value = ''; });
  hidePasswords(ids ? els : null); // a revealed field goes back to hidden with its text
}
// When the app last came to the foreground (module load counts: a cold start from a notification button). Used to tell
// a launch caused by a notification button from the person already using the app (Decision 100).
let lastResumeAt = Date.now();
const NOTIFICATION_LAUNCH_WINDOW_MS = 6000;
const VAULT_SECRET_INPUT_IDS = ['vault-pin-input', 'vault-setup-pin-input', 'vault-setup-pin-again', 'vault-biometric-confirm-pin'];

// An app lock that came while the Vault was on view returns to the Vault gate after the unlock, not to Home (Decision 216).
// The Vault stays locked: the gate asks for its own PIN or fingerprint.
let returnToVaultAfterUnlock = false;
function showScreen(id, { tab } = {}) {
  if (id === 'lock-screen' && !appLockShowing()) {
    clearVideoCache();
    returnToVaultAfterUnlock = !document.getElementById('vault-screen')?.classList.contains('hidden');
    if (privateSessionKey) lockVault(); // an app lock by any route also locks the Vault; it asks for its own PIN after the unlock (Decision 217)
  }
  exitSelection();
  if (id === 'main-screen' && tab !== 'settings') refreshHome();
  if (id === 'lock-screen') { closeWidgetCapture(); currentLocation = 'home'; dismissOverlays(false); closeStaticModals(); clearSecretInputs(); document.getElementById('password-hint').textContent = ''; } // an open editor/dialog must never sit above the lock screen; no typed password may remain
  if (id !== 'main-screen' || searchMode === 'vault') closeSearchScreen({ instant: true }); // the layer must not sit over the Vault, the lock screen or Settings
  if (id === 'lock-screen') closeTrash();
  document.querySelectorAll('.screen').forEach((el) => el.classList.add('hidden'));
  const target = document.getElementById(id);
  if (target) target.classList.remove('hidden');

  // Power button (Decision 61) is present on every screen except the app-open lock screen
  // (Decision 62) — removed there on request; every other screen, including first-run and the
  // Vault's own PIN gate, still shows it.
  if (id === 'lock-screen') closePicker(); // a picker never stays open over the lock screen
  document.getElementById('power-close-btn')?.classList.toggle('hidden', id === 'lock-screen');

  // Lock/unlock toggle (Decision 65; disabled-state + first-run exclusion added in Decision 66) —
  // hidden on the app-open lock screen (same as the power button) and on first-run setup — there's
  // no password to lock yet at that point, so showing it there would be actively misleading, not
  // just redundant. The Vault's own locked-gate substate is a third, separate exclusion handled
  // inside refreshVaultGateView() below, since vault-screen doesn't change id when its internal
  // gate/content view toggles.
  document.getElementById('lock-toggle-btn')?.classList.toggle('hidden', id === 'lock-screen' || id === 'first-run-setup');

  if (id === 'vault-screen') recordLocation('vault');

  // Bottom nav only makes sense once the app is unlocked (main-screen/vault-screen) — hidden for
  // first-run and the lock screen, which have nothing to navigate between yet.
  const nav = document.getElementById('bottom-nav');
  if (!nav) return;
  const navKey = NAV_SCREENS[id];
  // Back stays visible on every screen (Decision 104); Home/Vault tabs only where they navigate.
  nav.classList.remove('hidden');
  nav.classList.toggle('back-only', !navKey);
  // Defaults to Home (e.g. every unlock-success call site just says showScreen('main-screen'), and
  // expects Home) — an explicit tab (from the bottom nav) overrides that default.
  if (id === 'main-screen') switchMainTab(tab || 'home');
  else if (navKey) setActiveNavTab(navKey);
  updateBackButtonState();
}

// Lock/unlock toggle's "disabled" appearance (Decision 66) — only meaningful in the main-app
// context; the Vault always has its own PIN by the time this button is ever shown for it (it's
// hidden on the Vault's own locked/setup gate — see refreshVaultGateView()), so there vaultContext
// just clears any stale disabled state unconditionally rather than re-checking anything. Fired
// without awaiting at each call site (switchMainTab()/refreshVaultGateView()) — this only updates
// a visual/interactive class, nothing downstream depends on it having finished.
async function updateLockButtonDisabledState(vaultContext) {
  const btn = document.getElementById('lock-toggle-btn');
  if (!btn) return;
  if (vaultContext) { btn.classList.remove('disabled'); return; }
  const cred = (await db.query(`SELECT app_password_hash FROM credentials WHERE id=1`)).values[0];
  // Quick access (no app-open password) has nothing for this button to lock — same reasoning
  // app-lock-settings' own description already states ("quick access has nothing to lock back
  // to"), just made visible on the button itself now instead of only in Settings' copy.
  btn.classList.toggle('disabled', !cred?.app_password_hash);
}

// Home/Settings are two panels inside #main-screen (not separate .screen elements — switching
// between them shouldn't re-run bootstrap-style setup) — see Decision 53, replacing the previous
// single long scrolling page of stacked <details> settings sections. Settings stopped being a
// third bottom-nav tab itself (Decision 61) — it's reached via the "App Settings" tile inside Home
// instead, so the nav only ever needs to distinguish Home vs Vault.
function switchMainTab(tab) {
  document.getElementById('home-tab')?.classList.toggle('hidden', tab !== 'home');
  document.getElementById('settings-tab')?.classList.toggle('hidden', tab !== 'settings');
  // Settings is conceptually part of Home now (reached via its tile, not its own nav destination),
  // so the Home nav icon stays highlighted while viewing it rather than nothing being highlighted.
  setActiveNavTab(tab === 'settings' ? 'home' : tab);
  recordLocation(tab === 'settings' ? 'settings' : 'home');
  updateLockButtonDisabledState(false);
}

let moneyMonth = null; // { y, m } month shown in the Money folder header; null means the current month
let vaultMoneyMonth = null; // same for the Vault Money folder (Decision 135)
let moneyChartMode = 'month'; // chart under the month header: 'month' (6 months) or 'week' (weeks of the shown month); per folder, in memory (Decision 263)
let vaultMoneyChartMode = 'month';
const swipeItems = { home: { reminder: [], location: [], note: [] }, vault: { reminder: [], location: [], note: [] } }; // the reminders, locations and notes shown in an open folder, in order: what their viewers and the note editor swipe through (Decisions 405, 419)
const voiceFolderItems = { home: [], vault: [] }; // the recordings shown in an open Voice folder, in order: what the viewer swipes through (Decision 313)
let openFolderType = null; // which Home folder (card type) is open, or null for the card grid (Decision 81)
function closeFolder() {
  exitSelection();
  stopRowPlay();
  voiceFolderItems.home = [];
  swipeItems.home = { reminder: [], location: [], note: [] };
  openFolderType = null;
  document.getElementById('folder-view')?.classList.add('hidden');
  document.getElementById('home-main')?.classList.remove('hidden');
  updateBackButtonState();
}

// ---- Home overlays (Decision 146): Trash is a folder-like view; Search is a full-screen layer that grows out of its tile. ----
let refreshHome = () => {}; // set once Home exists: counts, totals and the open folder, redrawn on every arrival at Home (Decision 218)
let trashOpen = false;
function closeTrash() {
  if (!trashOpen) return;
  trashOpen = false;
  document.getElementById('trash-view')?.classList.add('hidden');
  document.getElementById('home-main')?.classList.remove('hidden');
  updateBackButtonState();
}
let searchOpen = false;
let searchMode = 'home'; // 'home' or 'vault': one layer, two sources (Decision 147)
let searchRows = []; // module-level so a close or a Vault lock empties it
let searchOriginId = 'open-search-btn';
let searchCloseTimer = null;
const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
function morphTo(bar, rect) { // the bar's own box, squeezed over `rect`; its content is hidden while it travels
  const to = bar.getBoundingClientRect();
  bar.style.transform = `translate(${rect.left - to.left}px, ${rect.top - to.top}px) scale(${rect.width / to.width}, ${rect.height / to.height})`;
}
function openSearchScreen(fromEl, mode = 'home') {
  const scr = document.getElementById('search-screen'), bar = document.getElementById('search-bar'), input = document.getElementById('search-input');
  if (!scr || !bar || !input || searchOpen) return;
  searchOpen = true;
  searchMode = mode;
  searchOriginId = mode === 'vault' ? 'vault-open-search-btn' : 'open-search-btn';
  input.placeholder = mode === 'vault' ? tap('js.app.search_vault_ph') : tap('js.app.search_all_ph');
  clearTimeout(searchCloseTimer);
  document.body.classList.add('overlay-open');
  bar.style.transition = 'none';
  bar.style.transform = 'none';
  scr.classList.remove('hidden');
  input.focus({ preventScroll: true }); // inside the tap, so the keyboard rises with the bar
  updateBackButtonState();
  if (!fromEl || reducedMotion()) { scr.classList.add('open'); return; }
  morphTo(bar, fromEl.getBoundingClientRect());
  void bar.offsetWidth; // commits the start frame before the transition is set
  bar.style.transition = 'transform 0.42s cubic-bezier(0.2, 0.85, 0.25, 1)';
  bar.style.transform = 'none';
  scr.classList.add('open');
}
function closeSearchScreen({ instant = false } = {}) {
  if (!searchOpen) return;
  searchOpen = false;
  document.body.classList.remove('overlay-open');
  const scr = document.getElementById('search-screen'), bar = document.getElementById('search-bar'), input = document.getElementById('search-input');
  input?.blur();
  updateBackButtonState();
  const finish = () => {
    scr.classList.add('hidden'); scr.classList.remove('open');
    input.value = '';
    searchRows = [];
    searchMode = 'home';
    document.getElementById('timeline').innerHTML = '';
    document.getElementById('search-toolbar').innerHTML = '';
    bar.style.transition = ''; bar.style.transform = '';
  };
  const tile = document.getElementById(searchOriginId);
  if (instant || reducedMotion() || !tile || !tile.offsetParent) { finish(); return; }
  bar.style.transition = 'transform 0.3s cubic-bezier(0.4, 0, 0.6, 1)';
  morphTo(bar, tile.getBoundingClientRect());
  scr.classList.remove('open');
  clearTimeout(searchCloseTimer);
  searchCloseTimer = setTimeout(finish, 320);
}

// Delete permanently with Undo: the row leaves the list at once, the real delete waits for the Undo window (Decision 148).
let pendingPurge = null; // { id, timer }
async function flushPurge() {
  if (!pendingPurge) return;
  const { id, timer } = pendingPurge;
  pendingPurge = null;
  clearTimeout(timer);
  try { await permanentlyDelete(id); } catch { /* already gone */ }
}
let vaultTrashOpen = false;
let vaultTrashRows = []; // decrypted labels live here only while the Vault Trash is open
function closeVaultTrash() {
  vaultTrashRows = [];
  const list = document.getElementById('vault-trash-list'), bar = document.getElementById('vault-trash-toolbar');
  if (list) list.innerHTML = '';
  if (bar) bar.innerHTML = '';
  if (!vaultTrashOpen) return;
  vaultTrashOpen = false;
  document.getElementById('vault-trash-view')?.classList.add('hidden');
  document.getElementById('vault-main')?.classList.remove('hidden');
  updateBackButtonState();
}
let vaultSettingsOpen = false;
function closeVaultSettings() {
  closeSetPages(true); // a Vault Settings page goes with the view
  if (!vaultSettingsOpen) return;
  vaultSettingsOpen = false;
  document.getElementById('vault-settings-view')?.classList.add('hidden');
  document.getElementById('vault-main')?.classList.remove('hidden');
  updateBackButtonState();
}
let openVaultFolderType = null; // which Vault folder (card type) is open, or null for the card grid (Decision 85)
const reminderTab = { home: 'upcoming', vault: 'upcoming' }; // the Reminder tab shown in each store; opening the folder resets it (Decision 357)
let vaultReminderLog = []; // closed occurrences, read for the Vault's Completed tab; emptied when the Vault locks
function closeVaultFolder() {
  exitSelection();
  stopRowPlay();
  voiceFolderItems.vault = [];
  swipeItems.vault = { reminder: [], location: [], note: [] };
  openVaultFolderType = null;
  vaultMoneyMonth = null;
  const vms = document.getElementById('vault-money-summary'); // amounts must not stay in the page once the folder closes or the Vault locks
  if (vms) { vms.classList.add('hidden'); vms.innerHTML = ''; }
  document.getElementById('vault-folder-view')?.classList.add('hidden');
  document.getElementById('vault-main')?.classList.remove('hidden');
  updateBackButtonState();
}

// One level up inside the current section, or null when already on its landing page (Decision 82).
//   Home:  Settings -> Home landing; open folder -> Home landing; Home landing -> nothing.
//   Vault: open folder or open Vault Settings card -> Vault landing; Vault landing (or locked gate) -> nothing.
// Static modals and the button that dismisses each one (Decision 104). Listed top-most first by the order Back checks them.
const BACK_MODALS = [
  ['big-open-dialog', 'bo-stop-btn'],
  ['coords-dialog', 'coords-cancel-btn'],
  ['loc-source-dialog', 'loc-source-cancel-btn'],
  ['overwrite-confirm-dialog', 'overwrite-cancel-btn'],
  ['new-chooser-modal', 'new-chooser-cancel-btn'],
  ['auto-backup-due-banner', 'auto-backup-skip-btn'],
  ['select-files-screen', 'select-files-close-btn'],
  ['trash-preview-dialog', 'tp-close-btn'],
  ['reminder-settings-dialog', 'rs2-close-btn']
];
// The dismissal of one static modal: its own Cancel button, after Discard when it holds typed input (Decision 133).
function modalDismiss(id, btn) {
  const typed = MODAL_PENDING[id] && document.getElementById(MODAL_PENDING[id]);
  return async () => {
    if (typed && typed.value && !(await askDiscard())) return;
    document.getElementById(btn)?.click();
  };
}
function openModalDismiss() {
  for (const [id, btn] of BACK_MODALS) {
    const el = document.getElementById(id);
    if (!el || el.classList.contains('hidden')) continue;
    return modalDismiss(id, btn);
  }
  return null;
}
// A tap on the dimmed area outside any dialog or sheet is Back for that dialog (Decision 299): the same action, so every rule
// Back follows (Discard when typed input would be lost, Discard? for a recording) still applies. The press must also have started
// on the dimmed area, so dragging out of a text field and letting go outside does not close anything.
function outsideAction(o) {
  switch (o.id) {
    case 'yesno-dialog': return activeYesNo && (() => activeYesNo.finish(false));
    case 'text-dialog': return activeText && (() => activeText.finish(null));
    case 'secret-dialog': return () => document.getElementById('secret-cancel-btn')?.click();
    case 'save-dialog': return activeSaveDialog && (() => activeSaveDialog.requestLeave());
    case 'money-dialog': case 'statement-dialog': case 'balance-dialog': case 'count-dialog': case 'mset-dialog': case 'mp-dialog': case 'acct-dialog': case 'adj-dialog': case 'addacct-dialog': case 'cur-dialog': case 'rem-dialog': return activeMoney && (() => activeMoney.leave());
    default: break;
  }
  if (o.classList.contains('pdf-compose') || o.classList.contains('bulk-rename')) return activeCompose && (() => activeCompose.finish(null));
  const m = BACK_MODALS.find(([id]) => id === o.id);
  return m ? modalDismiss(m[0], m[1]) : null;
}
let overlayPressTarget = null;
document.addEventListener('pointerdown', (e) => { overlayPressTarget = e.target; }, true);
document.addEventListener('click', (e) => {
  const o = e.target;
  if (!(o instanceof Element) || !o.classList.contains('modal-overlay') || o.classList.contains('hidden') || overlayPressTarget !== o) return;
  const run = outsideAction(o);
  if (run) { run(); updateBackButtonState(); }
});
// App lock: every static overlay (z-index above the lock screen) is dismissed with its own Cancel/Skip, and the Select files
// list, which can hold Vault item names, is emptied. Without this they stayed on top of the lock screen.
function closeStaticModals() {
  for (const [id, btn] of BACK_MODALS) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains('hidden')) document.getElementById(btn)?.click();
  }
  const groups = document.getElementById('select-files-groups');
  if (groups) groups.innerHTML = '';
}
// Fields that hold typed-but-unused input (Decision 133). A modal's field guards that modal; Settings fields guard leaving Settings.
const MODAL_PENDING = { 'auto-backup-due-banner': 'auto-backup-passphrase-input' };
const SETTINGS_PENDING = ['backup-passphrase', 'backup-passphrase-again', 'backup-hint', 'restore-passphrase', 'restore-file-input', 'currency-custom', 'app-biometric-confirm-password'];
const VAULT_SETTINGS_PENDING = ['vault-biometric-confirm-pin'];
async function leaveIfClean(ids) {
  const fields = ids.map((id) => document.getElementById(id)).filter((el) => el && el.value);
  if (fields.length && !(await askDiscard())) return false;
  fields.forEach((el) => { el.value = ''; });
  return true;
}

// ---- Multi-select inside a folder or a search list: long press a row to start (Decision 122). ----
let selection = null; // { isVault, ids: Set } while selecting, else null
const SELECTABLE_ROOTS = ['folder-list', 'timeline', 'vault-folder-list'];
const PDF_TYPES = ['image', 'pdf', 'file'];
const PDF_IMG_EXTS = new Set(['jpg', 'jpeg', 'jfif', 'png', 'gif', 'webp', 'bmp', 'avif']);
// 'img' (a picture, never a video), 'pdf', or null. A Files row counts by its extension.
function pdfKind(type, ext) {
  const e = String(ext || '').replace(/^\./, '').toLowerCase();
  if (type === 'pdf') return 'pdf';
  if (type === 'image') return isVideoExt(e) ? null : 'img';
  if (type === 'file') return e === 'pdf' ? 'pdf' : PDF_IMG_EXTS.has(e) ? 'img' : null;
  return null;
}
function paintSelection() {
  const ids = selection ? selection.ids : null;
  for (const rootId of SELECTABLE_ROOTS) {
    document.getElementById(rootId)?.querySelectorAll('.entry-row, .thumb-tile')
      .forEach((el) => el.classList.toggle('is-selected', !!ids && ids.has(el.dataset.id)));
  }
  const count = document.getElementById('sel-count');
  if (count) count.innerHTML = ids ? `${ids.size}<span class="sel-word"> selected</span>` : '';
  document.querySelectorAll('#select-bar .sel-act').forEach((b) => { b.disabled = !ids || ids.size === 0; });
  const pdfBtn = document.getElementById('sel-pdf'); // Make a PDF only in Gallery, PDF and Files, and only for two or more of one kind (Decision 351)
  if (pdfBtn) {
    const picked = ids ? SELECTABLE_ROOTS.flatMap((r) => [...document.querySelectorAll(`#${r} .entry-row.is-selected, #${r} .thumb-tile.is-selected`)]) : [];
    const kinds = picked.map((el) => pdfKind(el.dataset.type, el.dataset.ext));
    pdfBtn.classList.toggle('hidden', !!ids && picked.length > 0 && !picked.every((el) => PDF_TYPES.includes(el.dataset.type)));
    pdfBtn.disabled = !ids || ids.size < 2 || picked.length !== ids.size || !kinds[0] || kinds.some((k) => k !== kinds[0]);
  }
  const mv = document.getElementById('sel-move'); // the direction follows the screen the selection started on (Decision 185)
  if (mv && selection) { const t = selection.isVault ? tap('js.app.img_move_home') : tap('js.app.img_move_vault'); mv.title = t; mv.setAttribute('aria-label', t); }
}
function exitSelection() {
  if (!selection) return;
  selection = null;
  document.body.classList.remove('selecting');
  document.getElementById('select-bar')?.classList.add('hidden');
  paintSelection();
  updateBackButtonState();
}

// The app lock screen is on view. Nothing may navigate away from it except a successful unlock (Decision 215).
const appLockShowing = () => !document.getElementById('lock-screen')?.classList.contains('hidden');

function backAction() {
  if (appLockShowing()) return null; // Back never leaves the lock screen: its leftover location (Settings, Vault) must not run
  if (pickerOpen()) return () => closePicker(); // a picker sheet closes first: it sits over whatever opened it
  if (activeYesNo) return () => activeYesNo.finish(false); // Back answers No; checked before the dialog it sits over
  if (activeLocFix) return () => activeLocFix.finish(null); // Back cancels the live location sheet
  if (activeRemSound) return () => activeRemSound.finish(); // Back closes the Reminder sound dialog
  if (activeLocProv) return () => activeLocProv.finish(); // Back closes the map provider dialog
  if (activeText) return () => activeText.finish(null); // Back cancels the text sheet
  if (tagPickerOpen()) return () => closeTagPicker(); // Back closes the saved-tags dialog before the sheet under it (Decision 588)
  if (tagsPageOpen()) return () => closeTagsPage(); // Back leaves the Tags Management page (Decision 591)
  if (helpPageOpen()) return () => backFromHelp(); // Back closes the Help search, then the Help page (Decision 603)
  if (setPageOpen()) return () => backFromSetPage(); // Back leaves a Settings page for the one under it (Decision 607)
  if (activeCompose) return () => activeCompose.finish(null); // Back cancels the order sheet
  if (activeMoney) return () => activeMoney.leave(); // Back = Cancel on the Money form; asks Discard when changed (Decisions 132, 133)
  if (selection) return exitSelection; // Back leaves selection mode first (Decision 122)
  if (activeImgEdit) return () => activeImgEdit.leave();
  if (activeSaveDialog) return () => activeSaveDialog.requestLeave();
  const modal = openModalDismiss();
  if (modal) return modal;
  if (activeExplorer) return () => activeExplorer.back();
  if (activePhone) return () => activePhone.back();
  if (activeEditor) return () => activeEditor.requestBack();
  if (activeViewer) return () => (activeViewer.back || activeViewer.finish)();
  if (searchOpen) return () => closeSearchScreen();
  if (currentLocation === 'vault') {
    if (vaultTrashOpen) return closeVaultTrash;
    if (vaultSettingsOpen) return async () => { if (await leaveIfClean(VAULT_SETTINGS_PENDING)) closeVaultSettings(); };
    if (openVaultFolderType) return closeVaultFolder;
    return null;
  }
  if (currentLocation === 'settings') return async () => { if (await leaveIfClean(SETTINGS_PENDING) && !appLockShowing()) showScreen('main-screen', { tab: 'home' }); };
  if (trashOpen) return closeTrash;
  if (openFolderType) return closeFolder;
  return null;
}

function updateBackButtonState() {
  syncNotesSplit();
  const action = backAction();
  document.getElementById('nav-back-btn')?.classList.toggle('disabled', !action);
  if (exitNoticeUp && action) { lastLandingBackAt = 0; hideToast(); } // left the landing page: the "again to exit" notice goes at once (Decision 289)
}

function goBack() {
  const action = backAction();
  if (action) action();
  updateBackButtonState();
}

// Back on a landing page (Decision 287): the first Back shows a notice, a second within the window sends the app to the
// background. The wording follows how the phone gives Back (window.ArklyNav, scripts/patch-nav.js). The lock screen keeps the
// single Back (Decision 215).
const EXIT_BACK_WINDOW_MS = 3000;
let lastLandingBackAt = 0;
function exitNoticeText() {
  let mode = 'unknown';
  try { if (window.ArklyNav) mode = window.ArklyNav.mode(); } catch { /* wording only */ }
  return mode === 'gesture' ? tap('js.app.exit_swipe') : mode === 'buttons' ? tap('js.app.exit_press') : tap('js.app.exit_back');
}
function backFromLanding() {
  const now = Date.now();
  if (appLockShowing() || now - lastLandingBackAt <= EXIT_BACK_WINDOW_MS) {
    lastLandingBackAt = 0;
    hideToast();
    App.minimizeApp();
    return;
  }
  lastLandingBackAt = now;
  toast(exitNoticeText());
  exitNoticeUp = true; // after toast(), which clears it
}

function setActiveNavTab(tab) {
  document.querySelectorAll('#bottom-nav button').forEach((b) => b.classList.toggle('active', b.dataset.nav === tab));
}

async function bootstrap() {
  // Was reading a `window.sqlitePlugin` global that nothing anywhere ever set — a leftover from
  // the original pre-existing scaffold, never caught because nothing had actually run the app
  // until now. @capacitor-community/sqlite exports these directly; no global needed.
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  db = await initDb(sqlite, { kotlin: registerPlugin('ArklyDb') });
  initFiles(db); // per-file encryption for Home files (Decision 161); the master key lives in this database
  // One-time conversion of plain Home files (Decision 163). Runs before anything can read or restore a file; a no-op once done.
  try {
    let shown = false;
    const res = await migratePlainFiles({ onProgress: ({ done, total }) => { shown = true; toast(tap('js.app.securing_files', { done: done + 1, total }), true); } });
    if (shown) hideToast();
    if (res.failed || res.missing) toast(tap('js.app.files_not_secured', { n: res.failed + res.missing }));
  } catch { /* startup continues; the conversion retries at the next start */ }

  applyAppearance(await getAppearance()); // apply theme before rendering the lock screen

  // Privacy Screen (Decision 64) — applied this early, same as appearance above, so it also
  // covers the lock screen itself, not just the unlocked app. Off by default; persisted the same
  // way as every other on/off setting (metaGet/metaSet).
  setPrivacyScreen((await metaGet('privacy_screen_enabled', 'false')) === 'true');

  await requestPermissions();
  await registerActionTypes();
  await syncUpcoming(); // Upcoming money notifications follow the entries (Decision 759)
  // One-time move to the banner channel (Decision 96): drop the old channel, then schedule every live reminder again on the new one.
  if ((await metaGet('reminder_channel', '1')) !== '2') {
    try {
      await retireOldChannel();
      const live = (await db.query(`SELECT * FROM entries WHERE type = 'reminder' AND deleted_at IS NULL AND completed_at IS NULL`)).values || [];
      for (const r of live) if (r.repeat_rule || r.fire_at > Date.now()) await scheduleReminder(r);
      await metaSet('reminder_channel', '2');
    } catch { /* retried on next launch */ }
  }
  // One-time reschedule (Decision 102): notifications built before the native receiver carry the old launch-the-app buttons.
  if ((await metaGet('reminder_actions', '1')) !== '2') {
    try {
      const live = (await db.query(`SELECT * FROM entries WHERE type = 'reminder' AND deleted_at IS NULL AND completed_at IS NULL`)).values || [];
      for (const r of live) if (r.repeat_rule || r.fire_at > Date.now()) await scheduleReminder(r);
      await metaSet('reminder_actions', '2');
    } catch { /* retried on next launch */ }
  }
  // Repeating reminders are scheduled as a window of upcoming occurrences (Decision 106): top it up now and on resume.
  refillRepeating();
  const lastStep = await metaGet('imgedit_step', 'done');
  if (lastStep !== 'done') { await metaSet('imgedit_step', 'done'); toast(tap('js.imgedit.stopped', { step: lastStep })); }
  // Snooze / Done tapped while the app was closed or locked: applied before any screen shows, no unlock needed. The poll
  // covers a tap from the shade while the app is open (no resume event fires then).
  await drainQueuedReminderActions();
  setInterval(() => { if (document.visibilityState === 'visible') drainQueuedReminderActions(); }, 4000);
  // Snooze / Done buttons on a reminder notification (Decision 92). Fallback for notifications scheduled before Decision 102: those buttons still launch the app. Needs only the database, so it works while the app is locked.
  listenForReminderActions(async (actionId, entryId) => {
    try {
      const row = ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [entryId])).values || [])[0];
      if (!row) { /* entry gone: nothing to change */ }
      else if (actionId === 'done') await markReminderDone(entryId);
      else if (actionId === 'snooze') {
        await snoozeReminder(row, 10);
        // Persisted so the row shows "Snoozed until" rather than greyed-out "Fired" (Decision 99).
        await db.run(`UPDATE entries SET snoozed_until = ?, updated_at = ? WHERE id = ?`, [Date.now() + 10 * 60 * 1000, Date.now(), entryId]);
      }
      window.dispatchEvent(new Event('arkly-reminders-changed'));
    } catch { /* a failed action leaves the reminder as it was */ }
    // The button launched the app only to deliver the action; send it back where the person was (Decision 100).
    // Skipped when the app was already in use, so tapping a button from the shade over the open app stays put.
    if (Date.now() - lastResumeAt < NOTIFICATION_LAUNCH_WINDOW_MS) { try { await App.minimizeApp(); } catch { /* not supported: app stays open */ } }
  });
  await purgeOldTrash(db); // purges BOTH bins — same 30-day rule, filtered by is_private only when listing
  await registerBackgroundLock();

  await showLockScreen();
}

// Immediate lock on backgrounding, not just the idle timers above. privateSessionKey's own comment
// has said "cleared on vault lock/background" since the pivot, but nothing ever actually listened
// for backgrounding — the vault would stay unlocked indefinitely across app-switches, relying only
// on the idle timer. Fixes that gap; also locks the app-level screen the same way, if a password exists.
//
// expectingPickerReturn (Decision 73) skips this exactly once when the pause was caused by a
// system picker we launched ourselves (file chooser today; any future share-sheet/camera call
// should set the same flag before invoking) rather than the person actually leaving the app —
// Android's Activity lifecycle can't tell the two apart on its own, appStateChange fires isActive:
// false identically either way. Consumed immediately so it only ever covers the one pause it was
// set for, never a later, unrelated backgrounding.
//
// handleLockTrigger() (Decision 74) does the actual locking for both this and the screen-off
// listener below, each gated by its own pair of `*_lock_<trigger>_enabled` columns — independent
// per lock (app/vault) and per trigger (idle/background/screenoff). Note the two triggers overlap
// at the OS level: turning the screen off also pauses the Activity, so appStateChange fires here
// too, regardless of the screenoff-specific toggle's state. With "Lock when backgrounded" on,
// screen-off already locks via this listener; the screenoff toggle only matters when background is
// off but screen-off should still lock — not a bug, just how Android's lifecycle works.
async function registerBackgroundLock() {
  const { App } = await import('@capacitor/app');
  App.addListener('appStateChange', async ({ isActive }) => {
    if (isActive) {
      lastResumeAt = Date.now(); drainQueuedReminderActions(); refillRepeating(); purgeOpenCopies();
      window.dispatchEvent(new Event('arkly-camera-return')); // Gallery > Capture imports what the camera app just took (Decision 316)
      // Back in front on the Vault screen while it is locked: show the gate and offer biometric, as the Vault tab does.
      // The app lock screen hides the Vault screen, so this never races it (Decision 59).
      if (!privateSessionKey && !document.getElementById('vault-screen')?.classList.contains('hidden')) window.refreshVaultGateView?.({ prompt: vaultBioMayPrompt() });
      if (!document.getElementById('lock-screen')?.classList.contains('hidden')) offerLockBiometric(); // Decision 205
      return;
    } // only act on going TO background, not returning from it
    clearVideoCache();
    if (biometricPromptBusy()) return; // the fingerprint screen's own pause, never a real backgrounding (Decision 210)
    if (expectingPickerReturn) { expectingPickerReturn = false; return; }
    await handleLockTrigger('background');
  });

  // Fired by native code (android-notes/native-setup.md §14) on Intent.ACTION_SCREEN_OFF — a
  // signal appStateChange alone can't produce, since Android's Activity lifecycle treats "screen
  // turned off" and "switched to another app" identically. Not a Capacitor plugin: MainActivity
  // dispatches this as a plain DOM event via evaluateJavascript() directly into the WebView,
  // avoiding a full plugin-registration/cap-sync setup for one narrow signal.
  window.addEventListener('arkly-screen-off', () => handleLockTrigger('screenoff'));
}

// Shared by both triggers above — trigger is 'background' or 'screenoff', matching the
// `app_lock_<trigger>_enabled` / `vault_lock_<trigger>_enabled` column suffixes exactly (Decision
// 74). Not user input, so building the column name with a template literal is safe here.
async function handleLockTrigger(trigger) {
  const cred = (await db.query(
    `SELECT app_password_hash, app_lock_${trigger}_enabled, vault_lock_${trigger}_enabled FROM credentials WHERE id=1`
  )).values[0];
  if (privateSessionKey && (cred?.[`vault_lock_${trigger}_enabled`] ?? 1)) lockVault();
  if (cred?.app_password_hash && (cred[`app_lock_${trigger}_enabled`] ?? 1)) {
    disarmAppAutoLock();
    showScreen('lock-screen');
  }
}

// Call immediately before any input.click() that opens a system picker (Decision 73). Bounds the
// exception window: if the expected pause never arrives within a few seconds — some OEM file
// choosers don't actually leave the Activity — this stops trusting the flag on its own, rather
// than leaving it armed indefinitely and silently skipping the next unrelated backgrounding too.
function beginPickerLaunch() {
  expectingPickerReturn = true;
  setTimeout(() => { expectingPickerReturn = false; }, 3000);
}

// ---- Auth gate — app-open password is optional ("quick access"); Vault PIN is separate and unaffected ----
async function showLockScreen() {
  // Reads the stored credentials on every attempt (Decision 198): a lock after the password or its biometric changed in Settings
  // reuses this function without re-running showLockScreen(), and values captured at start-up would reject the new password.
  window.attemptUnlock = async (password) => {
    const c = (await db.query(`SELECT app_password_hash, app_password_salt, app_password_iter FROM credentials WHERE id=1`)).values?.[0];
    if (!c?.app_password_hash) { await onUnlocked(); return { success: true }; } // the password was removed while the lock screen was pending
    const ok = await verifyPassword(password, c.app_password_hash, c.app_password_salt, c.app_password_iter);
    if (ok) { await onUnlocked(); await upgradeCredentialHash('app', password, c.app_password_hash, c.app_password_salt, c.app_password_iter); return { success: true }; }
    return { success: false };
  };

  const row = await db.query(`SELECT app_password_hash, app_password_salt, app_password_iter FROM credentials WHERE id=1`);

  if (!row.values || row.values.length === 0) {
    window.needsFirstRunSetup = true; // informational only — showScreen() below is what actually does the work
    showScreen('first-run-setup');
    return { firstRun: true };
  }

  const { app_password_hash, app_password_salt, app_password_iter } = row.values[0];
  if (!app_password_hash) {
    await onUnlocked(); // "quick access" — no password was set, skip the lock screen UI entirely
    return { quickAccess: true };
  }

  showScreen('lock-screen');

  // Biometric alternative — only offered if enabled for this lock AND actually available right
  // now (checked fresh every time the lock screen shows, not cached: enrollment/hardware state
  // can change between sessions). window.tryBiometricUnlockApp() reuses attemptUnlock() above
  // rather than duplicating the verify step, so there's exactly one path that decides "correct
  // password" either way.
  //
  // The actual auto-trigger does NOT happen here — see the end of the DOMContentLoaded handler
  // below. Session 31 first tried a bare `setTimeout(..., 400)` right at this point, reasoning
  // about Android's window-focus timing; that fix was itself the cause of a worse bug reported
  // after shipping it (app freeze, biometric needing two attempts): the timeout fired
  // independently of — and could land in the middle of — the rest of DOMContentLoaded's own
  // async setup (populating settings from the database, etc.), racing two chains of SQLite calls
  // against each other. Firing only after that setup has fully finished removes the race
  // entirely, which matters more here than the exact delay length.
  await syncLockBiometric();
}
// The lock screen's fingerprint button follows the stored state (Decision 203): re-read whenever the password or its biometric
// changes, not once at start-up, so a disabled or removed copy never leaves a button that can only fail.
async function syncLockBiometric() {
  const r = (await db.query(`SELECT app_password_hash, biometric_app_enabled FROM credentials WHERE id=1`)).values?.[0];
  window.biometricUnlockAvailable = !!r?.app_password_hash && !!r?.biometric_app_enabled && await isBiometricAvailable();
  document.getElementById('biometric-unlock-btn')?.classList.toggle('hidden', !window.biometricUnlockAvailable);
}

// appPassword/vaultPin: either or both may be null/empty — the app-open password is optional from
// first run (pivot); the vault only exists once its PIN is set, but that can happen later too
// (Settings), not necessarily during first-run setup.
window.completeFirstRunSetup = async ({ appPassword = null, appPasswordHint = '', vaultPin = null, vaultPinHint = '' }) => {
  let passwordHash = null, passwordSalt = null, passwordIter = null;
  if (appPassword) ({ hash: passwordHash, salt: passwordSalt, iterations: passwordIter } = await hashPassword(appPassword));

  const vaultWrap = vaultPin ? (await createVaultWrap(vaultPin)).wrap : null; // Decision 195: the PIN wraps a random Vault key

  await db.run(
    `INSERT INTO credentials (id, app_password_hash, app_password_salt, app_password_hint,
      vault_wrap, private_pin_hint, app_password_iter) VALUES (1,?,?,?,?,?,?)`,
    [passwordHash, passwordSalt, appPasswordHint || null, vaultWrap, vaultPinHint || null, passwordIter]
  );
  await onUnlocked();
};

// Upgrade a hash made with an older PBKDF2 count, right after that same secret was verified (Decision 172). The salt is kept.
// Only the app-open password has a hash now; the Vault PIN wraps a key instead (Decision 195). The UPDATE only applies if the stored hash is still the one that
// was verified, so a change made in between is never overwritten. A failure leaves the old hash valid; it retries at the next unlock.
const CRED_COLS = {
  app: { hash: 'app_password_hash', iter: 'app_password_iter' },
};
async function upgradeCredentialHash(kind, secret, oldHash, salt, iterations) {
  if (!needsRehash(iterations)) return;
  try {
    const c = CRED_COLS[kind];
    const { hash } = await hashPassword(secret, salt, PASSWORD_HASH_ITERATIONS);
    await db.run(`UPDATE credentials SET ${c.hash}=?, ${c.iter}=? WHERE id=1 AND ${c.hash}=?`, [hash, PASSWORD_HASH_ITERATIONS, oldHash]);
  } catch { /* stays at the old count */ }
}

// Settings-time add/remove — independent of first-run, so "quick access" can be turned on or off later.
async function setAppPassword(newPassword, hint = '') {
  const { hash, salt, iterations } = await hashPassword(newPassword);
  await db.run(`UPDATE credentials SET app_password_hash=?, app_password_salt=?, app_password_hint=?, app_password_iter=? WHERE id=1`, [hash, salt, hint, iterations]);
  await disableAppBiometric(); // stored secret (if any) was the old password — stale now, must re-enable explicitly
}
async function removeAppPassword() {
  await db.run(`UPDATE credentials SET app_password_hash=NULL, app_password_salt=NULL, app_password_hint=NULL, app_password_iter=NULL WHERE id=1`);
  await disableAppBiometric(); // nothing left to unlock biometrically
}

// ---- Set, change and remove secrets from Settings, and the backup gate (Decisions 201, 202, 204). The three credentials stay
// independent: the app-open password and the Vault PIN are changed separately, and neither touches the backup passkey. Each flow
// is one window: the current secret, with fingerprint as a choice the person makes, then the new secret typed twice and an
// optional hint. Fingerprint never runs unless it is tapped. ----
async function readStoredSecret(kind) {
  try { return await unlockWithBiometric(kind); } catch { return null; } // cancelled or failed: the typed entry stays available
}
async function appCredRow() {
  return (await db.query(`SELECT app_password_hash, app_password_salt, app_password_iter, app_password_hint, biometric_app_enabled FROM credentials WHERE id=1`)).values?.[0] || {};
}
async function appPasswordMatches(typed, row) {
  return !!typed && !!row.app_password_hash && await verifyPassword(typed, row.app_password_hash, row.app_password_salt, row.app_password_iter);
}
async function vmkFromStored(stored, wrap) {
  if (!stored || !stored.startsWith(VMK_PREFIX)) return null;
  try {
    const k = new Uint8Array(fromBase64(stored.slice(VMK_PREFIX.length)));
    return (await vmkMatchesWrap(k, wrap)) ? k : null;
  } catch { return null; }
}
function newSecretFields(kind, hint = '') { // kind: 'password' or 'pin'
  return [
    { key: 'next', label: tap(kind === 'pin' ? 'js.app.new_pin' : 'js.app.new_password') },
    { key: 'again', label: tap(kind === 'pin' ? 'js.app.repeat_new_pin' : 'js.app.repeat_new_password') },
    { key: 'hint', label: tap('js.app.hint'), placeholder: tap('js.acct.optional_ph'), password: false, initial: hint || '', optional: true },
  ];
}
// A new secret is typed twice (Decision 1000). For check(): marks the second box when the two differ.
function repeated(firstId, againId) {
  const first = document.getElementById(firstId).value, el = document.getElementById(againId);
  return { el, ok: el.value === first, msg: tap(el.value ? 'js.app.entries_differ' : 'js.app.type_again') };
}
// null = fine; a string is shown in the window; false keeps the window open without a message (the weak-secret advisory was declined).
async function checkNewSecret(kind, v) {
  if (!v.next) return tap(kind === 'pin' ? 'js.app.enter_new_pin' : 'js.app.enter_new_password');
  if (v.next !== v.again) return tap('js.app.entries_differ');
  if (!(await confirmStrength(kind, v.next))) return false;
  return null;
}

async function refreshAppPasswordRows() {
  const status = document.getElementById('app-password-status');
  if (!status) return;
  const row = (await db.query(`SELECT app_password_hash FROM credentials WHERE id=1`)).values[0];
  const has = !!row?.app_password_hash;
  status.textContent = tap(has ? 'js.app.password_set_status' : 'js.app.password_none_status');
  document.getElementById('app-password-set-btn').classList.toggle('hidden', has);
  document.getElementById('app-password-change-btn').classList.toggle('hidden', !has);
  document.getElementById('app-password-remove-btn').classList.toggle('hidden', !has);
  const bio = document.getElementById('app-biometric-toggle');
  if (bio) bio.checked = (await getBiometricSettings()).appEnabled;
}
async function afterAppPasswordChange() {
  await armAppAutoLock(); // arms with a password, does nothing without one
  await updateLockButtonDisabledState(false);
  await refreshAppPasswordRows();
}


async function runSetAppPassword() {
  const done = await openSecretForm({
    title: tap('js.app.set_password_title'), text: tap('js.app.set_password_text'),
    fields: newSecretFields('password'),
    onSubmit: async (v) => {
      const bad = await checkNewSecret('password', v);
      if (bad !== null) return bad;
      await setAppPassword(v.next, v.hint.trim());
      return null;
    },
  });
  if (!done) return;
  await afterAppPasswordChange();
  toast(tap('js.app.password_set'));
}

// Current-password check shared by change and remove: typed, or the fingerprint when the person taps it.
async function appCurrentGate() {
  const row = await appCredRow();
  const bio = !!row.biometric_app_enabled && await isBiometricAvailable();
  const gate = {
    row, hadBiometric: !!row.biometric_app_enabled, verified: false,
    bioLabel: bio ? tap('js.app.use_fingerprint') : null,
    onBio: bio ? async () => {
      if (await appPasswordMatches(await readStoredSecret('app'), row)) { gate.verified = true; return null; }
      return tap('js.app.fp_not_confirmed_password');
    } : null,
    check: async (typed) => (gate.verified || await appPasswordMatches(typed, row)) ? null : tap('js.app.wrong_current_password'),
  };
  return gate;
}
async function runChangeAppPassword() {
  const g = await appCurrentGate();
  if (!g.row.app_password_hash) return;
  const done = await openSecretForm({
    title: tap('js.app.change_password_title'), text: tap('js.app.change_password_text'),
    fields: [{ key: 'current', label: tap('js.app.current_password'), group: 'current' }, ...newSecretFields('password', g.row.app_password_hint)],
    bioLabel: g.bioLabel, onBio: g.onBio,
    onSubmit: async (v) => {
      const wrong = await g.check(v.current);
      if (wrong) return wrong;
      const bad = await checkNewSecret('password', v);
      if (bad !== null) return bad;
      await setAppPassword(v.next, v.hint.trim()); // also turns fingerprint unlock off (Decision 50)
      return null;
    },
  });
  if (!done) return;
  await afterAppPasswordChange();
  toast(tap(g.hadBiometric ? 'js.app.password_changed_fp_off' : 'js.app.password_changed'));
}
async function runRemoveAppPassword() {
  const g = await appCurrentGate();
  if (!g.row.app_password_hash) return;
  const done = await openSecretForm({
    title: tap('js.app.remove_password_title'), text: tap('js.app.remove_password_text'),
    fields: [{ key: 'current', label: tap('js.app.current_password'), group: 'current' }],
    ok: tap('js.app.remove_password_title'), bioLabel: g.bioLabel, onBio: g.onBio,
    onSubmit: async (v) => {
      const wrong = await g.check(v.current);
      if (wrong) return wrong;
      await removeAppPassword();
      return null;
    },
  });
  if (!done) return;
  disarmAppAutoLock();
  await afterAppPasswordChange();
  toast(tap('js.app.password_removed'));
}

// The PIN only wraps the Vault key, so a change re-wraps that key and re-encrypts no item (Decision 195). The key comes from the
// current PIN or from the fingerprint copy, which holds it. The PIN cannot be removed.
async function runChangeVaultPin() {
  const row = (await db.query(`SELECT vault_wrap, private_pin_hint, biometric_vault_enabled FROM credentials WHERE id=1`)).values?.[0];
  if (!row?.vault_wrap) { toast(tap('js.app.set_up_vault_first')); return; }
  const hadBiometric = !!row.biometric_vault_enabled;
  const bio = hadBiometric && await isBiometricAvailable();
  let vmk = null;
  const done = await openSecretForm({
    title: tap('js.app.change_pin_title'), text: tap('js.app.change_pin_text'), isVault: true,
    fields: [{ key: 'current', label: tap('js.app.current_pin'), group: 'current' }, ...newSecretFields('pin', row.private_pin_hint)],
    bioLabel: bio ? tap('js.app.use_fingerprint') : null,
    onBio: bio ? async () => {
      vmk = await vmkFromStored(await readStoredSecret('vault'), row.vault_wrap);
      return vmk ? null : tap('js.app.fp_not_confirmed_pin');
    } : null,
    onSubmit: async (v) => {
      if (!vmk) {
        const u = v.current ? await unwrapVault(v.current, row.vault_wrap) : null;
        if (!u) return tap('js.app.wrong_current_pin');
        vmk = u.vmk;
      }
      const bad = await checkNewSecret('pin', v);
      if (bad !== null) return bad;
      const wrap = await wrapVmk(vmk, v.next);
      await db.run(`UPDATE credentials SET vault_wrap=?, private_pin_hint=? WHERE id=1 AND vault_wrap=?`, [wrap, v.hint.trim(), row.vault_wrap]);
      const saved = (await db.query(`SELECT vault_wrap FROM credentials WHERE id=1`)).values?.[0];
      if (saved?.vault_wrap !== wrap) return tap('js.app.pin_not_changed');
      await disableVaultBiometric(); // the stored copy is cleared on any change (Decision 50)
      return null;
    },
  });
  if (!done) return;
  if (window.refreshVaultGateView) await window.refreshVaultGateView();
  toast(tap(hadBiometric ? 'js.app.pin_changed_fp_off' : 'js.app.pin_changed'));
}

// Gate before a manual backup (Decision 202): one window with the app lock password if one is set and the Vault PIN if the Vault
// is included and set up, one Submit, and fingerprint as a choice that covers both. It stops use of the open app to export. It is
// not a key: the archive stays encrypted under the backup passkey, and nothing here changes or recovers any credential.
async function confirmBackupAccess(categories, purpose = tap('js.app.purpose_back_up')) { // purpose: the end of "Enter … to <purpose>" (Decisions 202, 271)
  const row = { ...(await appCredRow()), ...((await db.query(`SELECT vault_wrap, biometric_vault_enabled FROM credentials WHERE id=1`)).values?.[0] || {}) };
  const needApp = !!row.app_password_hash;
  const needVault = !!row.vault_wrap && categories.includes('private_vault');
  if (!needApp && !needVault) return true;
  const bioKind = needApp && row.biometric_app_enabled ? 'app' : (needVault && row.biometric_vault_enabled ? 'vault' : null);
  const bio = !!bioKind && await isBiometricAvailable();
  let passed = false;
  const fields = [];
  if (needApp) fields.push({ key: 'app', label: tap('js.app.app_lock_password'), group: 'current' });
  if (needVault) fields.push({ key: 'vault', label: tap('js.app.vault_pin'), group: 'current' });
  return openSecretForm({
    title: tap('js.app.confirm_title'), text: tap(needApp && needVault ? 'js.app.access_text_both' : needApp ? 'js.app.access_text_app' : 'js.app.access_text_vault', { purpose }),
    fields, ok: tap('js.app.submit'), bioLabel: bio ? tap('js.app.use_fingerprint') : null,
    onBio: bio ? async () => {
      const stored = await readStoredSecret(bioKind);
      const good = bioKind === 'app' ? await appPasswordMatches(stored, row) : !!(await vmkFromStored(stored, row.vault_wrap));
      if (!good) return tap('js.app.fp_not_confirmed_entries');
      passed = true;
      return true; // one fingerprint covers both: the window closes
    } : null,
    onSubmit: async (v) => {
      if (passed) return null;
      const errs = [];
      if (needApp && !(await appPasswordMatches(v.app, row))) errs.push(tap('js.app.wrong_app_password'));
      if (needVault && !(v.vault && await unwrapVault(v.vault, row.vault_wrap))) errs.push(tap('js.app.wrong_vault_pin'));
      return errs.length ? errs.join(' ') : null;
    },
  });
}
// ---- end of secret management ----

// ---- Biometric unlock (optional, alternative to typing the app-open password or Vault PIN —
// off by default, toggled independently per lock. See biometric.js for the plugin wrapper and
// its security notes, and ARCHITECTURE §3/§3b — this never becomes a fourth credential: it only
// ever stores/replays the same password or PIN the person already set, gated by a fresh
// biometric prompt each time. Decision 50. ----
async function getBiometricSettings() {
  const row = (await db.query(`SELECT biometric_app_enabled, biometric_vault_enabled FROM credentials WHERE id=1`)).values[0] || {};
  return {
    available: await isBiometricAvailable(),
    appEnabled: !!row.biometric_app_enabled,
    vaultEnabled: !!row.biometric_vault_enabled,
  };
}

async function enableAppBiometric(currentPassword) {
  const row = (await db.query(`SELECT app_password_hash, app_password_salt, app_password_iter FROM credentials WHERE id=1`)).values[0];
  if (!row?.app_password_hash) return { success: false, reason: 'no-password-set' };
  const ok = await verifyPassword(currentPassword, row.app_password_hash, row.app_password_salt, row.app_password_iter);
  if (!ok) return { success: false, reason: 'wrong-password' };
  await enableBiometric('app', currentPassword); // shows the biometric prompt itself, throws on cancel/failure
  await db.run(`UPDATE credentials SET biometric_app_enabled=1 WHERE id=1`);
  await syncLockBiometric();
  return { success: true };
}
async function disableAppBiometric() {
  await disableBiometric('app');
  await db.run(`UPDATE credentials SET biometric_app_enabled=0 WHERE id=1`);
  await syncLockBiometric();
}

async function enableVaultBiometric(currentPin) {
  const row = (await db.query(`SELECT vault_wrap FROM credentials WHERE id=1`)).values[0];
  if (!row?.vault_wrap) return { success: false, reason: 'no-pin-set' };
  const u = await unwrapVault(currentPin, row.vault_wrap);
  if (!u) return { success: false, reason: 'wrong-pin' };
  await enableBiometric('vault', VMK_PREFIX + toBase64(u.vmk)); // the Vault key, not the PIN (Decision 195): a biometric unlock then runs no PBKDF2
  await db.run(`UPDATE credentials SET biometric_vault_enabled=1 WHERE id=1`);
  return { success: true };
}
async function disableVaultBiometric() {
  await disableBiometric('vault');
  await db.run(`UPDATE credentials SET biometric_vault_enabled=0 WHERE id=1`);
}

// Reuse the exact same verify paths as manual entry (attemptUnlock / unlockVault) rather than a
// second copy of "what counts as correct" — biometric only ever supplies the same input a typed
// entry would have.
// The fingerprint screen is its own Activity, so opening and closing it pauses and resumes this one. lockBioBusy and the short
// cooldown keep that resume from offering the prompt again (Decision 205).
let lockBioBusy = false, lockBioCooldownUntil = 0;
async function tryBiometricUnlockApp() {
  lockBioBusy = true;
  try {
    const got = await unlockWithBiometricEx('app');
    if (!got.secret) {
      if (got.reason === 'unreadable') { await disableAppBiometric(); return { success: false, reason: 'reset' }; }
      return { success: false, reason: 'declined' };
    }
    const r = await window.attemptUnlock(got.secret);
    if (!r.success) { await disableAppBiometric(); return { success: false, reason: 'reset' }; } // the stored copy no longer matches the password
    return r;
  } catch { return { success: false, reason: 'error' }; } finally {
    lockBioBusy = false;
    lockBioCooldownUntil = Date.now() + 2000;
  }
}
// Back in front with the app lock screen showing (screen turned on, or returning from another app): offer the fingerprint again.
// At start-up the same offer is made once from the load handler.
async function offerLockBiometric() {
  if (window.arklyWidgetActive) return; // a widget capture is open over the lock screen (Decision 266)
  if (lockBioBusy || Date.now() < lockBioCooldownUntil) return;
  await syncLockBiometric(); // also fixes the button
  if (!window.biometricUnlockAvailable) return;
  setTimeout(() => { // a short delay for Android's window focus, as at start-up
    if (lockBioBusy || Date.now() < lockBioCooldownUntil) return;
    if (document.getElementById('lock-screen')?.classList.contains('hidden')) return;
    window.tryBiometricUnlockApp().catch(() => {});
  }, 300);
}
const VMK_PREFIX = 'vmk1:';
// One Vault fingerprint attempt at a time (Decision 215). The fingerprint screen pauses and resumes the page; the resume used to
// start a second prompt over the first, which failed the first one. A caller that arrives while one runs gets that attempt's
// result; a prompt is not started on its own for 2 s after one closed.
const vaultBioGate = singleFlight(() => runVaultBiometric(), () => ({ success: false, reason: 'error' }));
const vaultBioMayPrompt = () => vaultBioGate.idle() && !biometricPromptBusy();
function vaultBioFailMessage(r) {
  if (r?.reason === 'reset') return tap('js.app.vault_bio_reset');
  if (r?.reason === 'unreadable') return tap('js.app.vault_bio_unreadable');
  if (r?.reason === 'error') return tap('js.app.vault_bio_error');
  return tap('js.app.vault_bio_not_confirmed');
}
const tryBiometricUnlockVault = () => vaultBioGate.start();
async function runVaultBiometric() {
  const got = await unlockWithBiometricEx('vault');
  if (!got.secret) {
    if (got.reason === 'unreadable') { await disableVaultBiometric(); return { success: false, reason: 'reset' }; } // accepted fingerprint, nothing usable stored (after a retry)
    return { success: false, reason: 'declined' };
  }
  const row = (await db.query(`SELECT vault_wrap FROM credentials WHERE id=1`)).values[0];
  // A stored PIN (before Decision 195) or a key that no longer matches the wrapper is cleared; the PIN sheet follows.
  const vmk = got.secret.startsWith(VMK_PREFIX) ? new Uint8Array(fromBase64(got.secret.slice(VMK_PREFIX.length))) : null;
  if (!row?.vault_wrap || !vmk || !(await vmkMatchesWrap(vmk, row.vault_wrap))) { await disableVaultBiometric(); return { success: false, reason: 'reset' }; }
  try { return await finishVaultUnlock(vmk); }
  catch { lockVault(); return { success: false, reason: 'error' }; } // never leave a half-opened Vault: key set, index empty
}
window.getBiometricSettings = getBiometricSettings;
window.enableAppBiometric = enableAppBiometric;
window.disableAppBiometric = disableAppBiometric;
window.enableVaultBiometric = enableVaultBiometric;
window.disableVaultBiometric = disableVaultBiometric;
window.tryBiometricUnlockApp = tryBiometricUnlockApp;
window.tryBiometricUnlockVault = tryBiometricUnlockVault;

async function onUnlocked() {
  const widgetAdded = await transferInbox(db).catch(() => 0); // widget captures wait in their own table until now (Decision 266)
  if (returnToVaultAfterUnlock) {
    returnToVaultAfterUnlock = false;
    showScreen('vault-screen');
    window.refreshVaultGateView?.(); // not awaited: the unlock below must not wait for the Vault prompt
  } else showScreen('main-screen');
  const homeText = await commitNoteDrafts(), homeForms = await commitFormDrafts();
  if (homeForms.length) toast(formDraftToast(homeForms, false));
  else if (homeText) toast(tap('js.app.autosave_saved_note'));
  if (homeText || homeForms.length) window.dispatchEvent(new Event('arkly-drafts-committed'));
  if (widgetAdded) toast(tnap('js.app.widget_added', widgetAdded));
  if (bgRec && resumeRecordingHook) { const r = bgRec; bgRec = null; setTimeout(() => resumeRecordingHook(r), 0); } // back to the running take
  await armAppAutoLock(); // no-op if quick access (no password) — nothing to lock back to in that case
  await settleHomeLevel().catch((err) => console.warn('the Home level was not settled', err)); // before backup reads any file

  // Update check (Decision 71) is NOT run here, by design (Decision 72): it is a manual Settings button
  // (handleCheckForUpdateClick()), not a background check on every open.
  checkAutoBackupOnOpen().catch(() => {}); // not awaited: it waits for the person's passkey, and start-up must not (Decision 608)
  initBrowserAuth().catch(() => {}); // catches the browser sign-in redirect (Decision 601)
  startLibraryLoop(db); // continuous Drive backup: does nothing unless the person turned it on (Decision 594)
  // Actual rendering (digest, on-this-day, timeline) happens via DOMContentLoaded's render*()
  // functions, called once right after bootstrap() resolves — showDigest()/showMainTimeline()
  // themselves are pure data queries with no DOM side effect, so calling them here too would just
  // be discarded results.
}

// ---- Digest (home screen summary) ----
async function showDigest() {
  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
  const rows = await db.query(
    `SELECT type, extension, COUNT(*) as cnt, SUM(amount) as total FROM entries
     WHERE created_at >= ? AND deleted_at IS NULL AND is_private=0 GROUP BY type, extension`,
    [startOfDay.getTime()]
  );
  // A video is saved as an image entry: it counts as its own kind, so "2 images, 1 video" (Decision 355).
  const by = new Map();
  for (const r of rows.values || []) {
    const type = r.type === 'image' && isVideoExt(r.extension) ? 'video' : r.type;
    const cur = by.get(type) || { type, cnt: 0, total: 0 };
    cur.cnt += r.cnt; cur.total += r.total || 0;
    by.set(type, cur);
  }
  return [...by.values()];
}

// "1 month/year ago you saved..." — pure rule-based date-diff, no automated inference (ARCHITECTURE
// §6). Private entries excluded, same reasoning as showDigest() above — resurfacing a vault item's
// existence/label outside the vault would be exactly the leak Decision 40 already closed elsewhere.
async function onThisDay() {
  const now = new Date();
  const rows = await db.query(
    `SELECT * FROM entries WHERE deleted_at IS NULL AND is_private=0
     AND CAST(strftime('%m', created_at/1000, 'unixepoch') AS INTEGER) = ?
     AND CAST(strftime('%d', created_at/1000, 'unixepoch') AS INTEGER) = ?
     AND created_at < ? ORDER BY created_at DESC`,
    [now.getMonth() + 1, now.getDate(), new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()]
  );
  return rows.values || [];
}

// Recurring backup reminder (ARCHITECTURE §9/§13, Session 40) — a soft in-app nudge, not a push
// notification (kept simple; "soft" in the spec is satisfied by a dismissible banner that never
// blocks anything, same restraint already used for the auto-backup-due banner). Counts whichever
// backup path (local or Google Drive) is more recent — either one produces a usable .dzbackup for
// the "forgot app password" recovery flow this is meant to keep viable (ARCHITECTURE §3), so only
// the most recent of the two matters, not local specifically. Suppressed on an essentially-empty
// install (zero entries, vault included) — a never-backed-up fresh install would otherwise always
// read as "30+ days since last backup" (last = 0) despite having nothing worth losing yet.
const BACKUP_REMINDER_THRESHOLD_MS = 30 * 24 * 60 * 60 * 1000;
async function backupReminderDue() {
  const cred = (await db.query(`SELECT last_backup_at, last_drive_backup_at FROM credentials WHERE id=1`)).values[0] || {};
  const lastAny = Math.max(cred.last_backup_at || 0, cred.last_drive_backup_at || 0);
  const dueByAge = Date.now() - lastAny > BACKUP_REMINDER_THRESHOLD_MS;
  if (!dueByAge) return { due: false, lastAny };
  const countRow = (await db.query(`SELECT COUNT(*) as cnt FROM entries WHERE deleted_at IS NULL`)).values[0];
  return { due: (countRow?.cnt || 0) > 0, lastAny };
}

// Storage usage per category (ARCHITECTURE §6) — reuses fileactions.js's getSelectableEntries()
// rather than re-computing file sizes a second way; that function already does the one Filesystem.stat
// per file this needs.
async function storageBreakdown() {
  const groups = await getSelectableGroups();
  return Object.entries(groups).map(([cat, items]) => ({
    category: cat,
    count: items.length,
    totalBytes: items.reduce((sum, it) => sum + (it.sizeBytes || 0), 0),
    items
  }));
}

// "Your Data" transparency screen (ARCHITECTURE §7) — total entry count + on-device storage
// footprint, distinct from the per-category storage breakdown above (this is about making local-only
// ownership visible/concrete, not about managing space). Excludes Vault entries from the count for
// the same reason showDigest()/onThisDay() do (Decision 40) — the app-open password gates this
// screen, but not the Vault PIN, so a count that included vault items would leak the vault's size to
// anyone with app access but not the PIN. The size is the sum of the same per-entry sizes the Storage
// breakdown shows (Home entries only, same reason), not navigator.storage.estimate(): that reports
// the WebView's own storage and misses files and the database, so it read ~0 B.
async function yourDataSummary() {
  const rows = await db.query(`SELECT COUNT(*) as cnt FROM entries WHERE deleted_at IS NULL AND is_private=0`);
  const entryCount = (rows.values && rows.values[0] && rows.values[0].cnt) || 0;
  let storageBytes = null; // null = unknown (the lookup failed) — caller shows "unknown", not 0
  try {
    const groups = await getSelectableGroups('home');
    storageBytes = Object.values(groups).reduce((sum, items) => sum + items.reduce((n, it) => n + (it.sizeBytes || 0), 0), 0);
  } catch { /* leave unknown */ }
  return { entryCount, storageBytes };
}

// "Clear items older than X days" per category (ARCHITECTURE §6) — soft-deletes, same as any other
// Delete (30-day trash, not permanent), reusing the existing bulk-delete path rather than a new one.
async function clearOldInCategory(category, olderThanDays) {
  const groups = await getSelectableGroups();
  const items = groups[category] || [];
  if (items.length === 0) return { cleared: 0, ids: [] };
  const cutoff = Date.now() - olderThanDays * 24 * 60 * 60 * 1000;
  const rows = await db.query(
    `SELECT id FROM entries WHERE id IN (${items.map(() => '?').join(',')}) AND created_at < ?`,
    [...items.map((it) => it.id), cutoff]
  );
  const ids = (rows.values || []).map((r) => r.id);
  if (ids.length === 0) return { cleared: 0, ids: [] };
  await runBulkFileAction('delete', ids);
  return { cleared: ids.length, ids };
}

// ---- Capture pipeline: typed text. A reminder is made only when the person confirmed it (extra.reminderAt, Decision 175);
// text is never converted on its own. ----
async function captureText(rawText, sourceType = 'note', extra = {}) {
  if (extra.reminderAt) {
    const id = crypto.randomUUID();
    const saved = { label: extra.label || rawText.slice(0, 40), fire_at: extra.reminderAt, repeat_rule: null };
    await insertEntry(db, { id, type: 'reminder', ...saved, description: extra.description || null });
    await applyTags(id, extra.tags || []);
    await scheduleReminder({ id, ...saved });
    return id;
  }
  return saveNote(rawText, extra);
}

// ---- Notes (including private notes) ----
async function saveNote(text, { isPrivate = false, label, tags = [], description = '' } = {}) {
  if (isPrivate) {
    // Delegates to the vault's own save path rather than duplicating it — one way to create a
    // private text entry, not two that could quietly drift apart (this was the pre-vault-pivot
    // private-notes path; kept as a thin wrapper so existing callers of saveNote(..., {isPrivate}) don't break).
    return captureToVault({ type: 'note', label: label || text.slice(0, 40), tags, description, text });
  }
  const id = crypto.randomUUID();
  await insertEntry(db, { id, type: 'note', label: label || text.slice(0, 40), body_text: text, description: description || null });
  await applyTags(id, tags);
  return id;
}

async function applyTags(entryId, tagNames) {
  for (const name of tagNames.slice(0, MAX_TAGS)) { // Decision 90
    await db.run(`INSERT OR IGNORE INTO tags (name) VALUES (?)`, [name]);
    const row = await db.query(`SELECT id FROM tags WHERE name=?`, [name]);
    const tagId = row.values[0].id;
    await db.run(`INSERT OR IGNORE INTO entry_tags (entry_id, tag_id) VALUES (?,?)`, [entryId, tagId]);
  }
}

// ---- Non-text capture (voice/image/pdf/file) — didn't exist at all until now; captureText/saveNote
// only ever handled typed text. Mirrors vault.js's captureToVault() but unencrypted, matching the
// file-storage convention (Directory.Data/files/<32 hex>, encrypted, Decision 161) already established for backup/restore. ----
async function captureFile(type, { label, tags = [], description = '', fileData, extension, autoCategory = null, stored = null }) {
  const id = crypto.randomUUID();
  const { path: filePath, fileKey } = stored || await saveBase64(fileData); // stored: already streamed to disk (Decision 319) // files/<32 hex>, encrypted; the type stays in extension

  // OCR for image/pdf isn't implemented yet — Phase 5's native plugin wiring (ML Kit/Tesseract) is
  // still just documented, not coded (android-notes/native-setup.md §6). body_text stays null until
  // that lands rather than pretending OCR ran; searching by label/tags still works meanwhile.
  await insertEntry(db, {
    id, type, label: label || `${VAULT_TYPE_LABELS[type] || type} ${lf.date(new Date())}`,
    file_path: filePath, file_key: fileKey, extension, auto_category: autoCategory, description: description || null
  });
  await applyTags(id, tags);
  return id;
}

// ---- Batch add: one common label + auto-numbering for multi-select Image/PDF/Generic File captures
// (Decision 84). files: array of { fileData (base64), extension }, in selection order.
// Numbering continues from the baseLabel's counter row in label_history, so a later batch picks up
// where the last one stopped ("Invoice 4" after "Invoice 1..3"). Each file is an independent entry.
async function batchAddWithCommonLabel(type, baseLabel, files, tags = [], description = '', save = null) { // save(file, label, i): stores one file itself (Decision 319)
  const historyRow = await db.query(
    `SELECT use_count FROM label_history WHERE type=? AND label=?`,
    [type, baseLabel]
  );
  const start = (historyRow.values && historyRow.values[0]) ? historyRow.values[0].use_count : 0;
  const labels = files.map((_, i) => `${baseLabel} ${start + i + 1}`);

  // insertEntry() counts every saved label into label_history; numbered variants would crowd the
  // autocomplete hint, so only the ones that weren't already there are removed afterward.
  const placeholders = labels.map(() => '?').join(',');
  const existing = await db.query(
    `SELECT label FROM label_history WHERE type=? AND label IN (${placeholders})`,
    [type, ...labels]
  );
  const preexisting = new Set((existing.values || []).map((r) => r.label));

  const createdIds = [];
  for (let i = 0; i < files.length; i++) {
    createdIds.push(save ? await save(files[i], labels[i], i) : await captureFile(type, {
      label: labels[i], tags, description, fileData: files[i].fileData, extension: files[i].extension
    }));
  }

  for (const label of labels) {
    if (!preexisting.has(label)) await db.run(`DELETE FROM label_history WHERE type=? AND label=?`, [type, label]);
  }
  const n = start + files.length;
  await db.run(
    `INSERT INTO label_history (type, label, use_count) VALUES (?,?,?)
     ON CONFLICT(type, label) DO UPDATE SET use_count = ?`,
    [type, baseLabel, n, n]
  );
  return { ids: createdIds, first: labels[0], last: labels[labels.length - 1] };
}

// ---- Private notes unlock (independent PIN, own derived key) ----
// ---- Private Vault: its own PIN, its own unlock session, its own auto-lock timer — all
// independent of the app-open password (three credentials stay independent, ARCHITECTURE §3) ----
async function setupVaultPin(pin, hint = '', { eraseOld = false } = {}) {
  // A Vault entry from before Decision 195 is under a key this build cannot read. Without eraseOld: stop and change nothing.
  // With it (the person confirmed): remove those rows, their scheduled reminders and any Vault drafts, which the new key cannot open either.
  const old = (await db.query(`SELECT id, type FROM entries WHERE is_private=1`)).values || [];
  if (old.length && !eraseOld) return { success: false, reason: 'old-format', count: old.length };
  for (const r of old) {
    if (r.type === 'reminder') { try { await cancelReminder(r.id); } catch { /* nothing scheduled */ } }
    await permanentlyDeleteEntry(db, r.id);
  }
  if (old.length) await db.run(`DELETE FROM meta WHERE key LIKE 'vault\\_%draft%' ESCAPE '\\'`);
  const { wrap } = await createVaultWrap(pin);
  await db.run(`UPDATE credentials SET vault_wrap=?, private_pin_hint=?, private_pin_hash=NULL, private_pin_salt=NULL, private_pin_iter=NULL WHERE id=1`, [wrap, hint]);
  await forgetVaultLevel(db); // a new Vault starts at Good
  await disableVaultBiometric(); // stored secret (if any) belongs to the old key — stale now, must re-enable explicitly
  return { success: true };
}

// Full Vault index build with a sticky notice while file records are being built (first unlock after the update, or after a restore).
async function buildVaultIndexWithNotice() {
  let shown = false;
  try {
    return await buildVaultIndex(db, privateSessionKey, ({ done, total }) => { shown = true; toast(tap('js.app.preparing_vault', { done, total }), true); });
  } finally {
    if (shown) hideToast();
  }
}

async function unlockVault(pin) {
  // The PIN unwraps the random Vault key, and a wrong PIN fails the unwrap (Decision 195).
  const row = (await db.query(`SELECT vault_wrap FROM credentials WHERE id=1`)).values[0];
  if (!row?.vault_wrap) return { setupNeeded: true };
  let u;
  try { u = await unwrapVault(pin, row.vault_wrap); }
  catch (err) { console.warn('the PIN check did not run', err); toast(tap('js.app.vault_check_failed')); return { success: false, failed: true }; } // says nothing about the PIN
  if (!u) return { success: false };
  const res = await finishVaultUnlock(u.vmk);
  if (u.old) { // a PBKDF2 wrapper is re-made with Argon2id after a correct unlock (Decision 979)
    try { await db.run(`UPDATE credentials SET vault_wrap=? WHERE id=1 AND vault_wrap=?`, [await wrapVmk(u.vmk, pin), row.vault_wrap]); } catch { /* stays as it was */ }
  }
  return res;
}
// ---- Vault encryption level (Decision 984; vaultlevel.js) ----
const levelName = (level) => tap(['vault-level-select.off', 'vault-level-select.good', 'vault-level-select.super', 'vault-level-select.supreme'][level]);
function showVaultLevel(level) { const el = document.getElementById('vault-level-select'); if (el) el.value = String(level); }
// A dialog that takes every touch while files are rewritten, with a bar for the file in hand (Decisions 984, 985).
function progressSheet(title, text) {
  const el = document.getElementById('vault-level-overlay'), bar = el.querySelector('.fd-bar'), fill = el.querySelector('.fd-fill'), pct = el.querySelector('.fd-pct');
  let held = null; // the work goes on if the app is left (Decision 999)
  const set = (line, part) => {
    held?.tell(part);
    document.getElementById('vault-level-busy-text').textContent = line;
    fill.style.transform = `scaleX(${part})`;
    pct.textContent = `${Math.round(part * 100)}%`;
    bar.setAttribute('aria-valuenow', String(Math.round(part * 100)));
  };
  const open = () => { held = hold(title); document.getElementById('vault-level-busy-title').textContent = title; set(text, 0); el.classList.remove('hidden'); };
  return { open, set, close: () => { held?.release(); el.classList.add('hidden'); } };
}
// A Move that has to write the file again shows the sheet; one that only re-wraps its key shows nothing.
async function moveWithProgress(toVault, key, id) {
  const sheet = progressSheet(tap('js.vaultlevel.moving_title'), tap('js.vaultlevel.moving'));
  let shown = false;
  const onProgress = (part) => { if (!shown) { shown = true; sheet.open(); } sheet.set(tap('js.vaultlevel.moving'), part); };
  try { return await (toVault ? moveToVault : moveToHome)(db, key, id, { onProgress }); }
  finally { if (shown) sheet.close(); }
}
// The pass behind a sheet that takes every touch, so nothing else writes meanwhile. A Vault lock stops it between items.
// One pass at a time: Home's and the Vault's share the sheet and the file engine.
let levelQueue = Promise.resolve();
const oneLevelPass = (task) => (levelQueue = levelQueue.then(task, task));
// ---- Home file encryption level (Decision 990) ----
function showHomeLevel(level) { const el = document.getElementById('home-level-select'); if (el) el.value = String(level); }
async function passHomeFiles() {
  const sheet = progressSheet(tap('js.homelevel.changing'), tap('js.vaultlevel.busy_start'));
  sheet.open();
  try {
    const r = await withoutIdleLock(() => runHomeLevelPass(db, {
      alive: () => document.getElementById('lock-screen').classList.contains('hidden'),
      onProgress: ({ done, total, all }) => sheet.set(tap('js.vaultlevel.busy', { n: Math.min(done + 1, total), total }), all)
    }));
    if (r.unreadable) toast(tap('js.vaultlevel.unreadable', { n: r.unreadable }));
    return r.finished;
  } catch (err) {
    console.warn('the Home level pass stopped', err);
    toast(tap('js.homelevel.failed', { reason: String(err?.message || err).replace(/\.$/, '') }));
    return false;
  } finally { sheet.close(); window.dispatchEvent(new Event('arkly-data-restored')); } // lists name files the pass replaced
}
// A change cut short runs again at the next unlock.
async function settleHomeLevel() {
  showHomeLevel(await storedHomeLevel(db));
  if (await homePassPending(db)) await oneLevelPass(passHomeFiles);
}
async function changeHomeLevel(level) {
  const before = await storedHomeLevel(db);
  if (level === before) return;
  const ok = await askYesNo(level === 0
    ? { title: tap('js.homelevel.off_title'), text: tap('js.homelevel.off_text'), yes: tap('js.vaultlevel.off_yes'), no: tap('js.app.cancel') }
    : { title: tap('js.vaultlevel.change_title', { level: levelName(level) }), text: tap('js.homelevel.change_text'), yes: tap('js.vaultlevel.change'), no: tap('js.app.cancel') });
  if (!ok) { showHomeLevel(before); return; }
  await chooseHomeLevel(db, level);
  if (await oneLevelPass(passHomeFiles)) toast(tap('js.homelevel.done', { level: levelName(level) }));
}
async function runVaultLevelPass(key) { return oneLevelPass(() => passVaultFiles(key)); }
async function passVaultFiles(key) {
  const sheet = progressSheet(tap('vault-level-busy-title.changing'), tap('js.vaultlevel.busy_start'));
  sheet.open();
  try {
    const r = await withoutIdleLock(() => runLevelPass(db, key, {
      alive: () => privateSessionKey === key,
      onProgress: ({ done, total, all }) => sheet.set(tap('js.vaultlevel.busy', { n: Math.min(done + 1, total), total }), all)
    }));
    if (r.unreadable) toast(tap('js.vaultlevel.unreadable', { n: r.unreadable }));
    return r.finished;
  } catch (err) {
    console.warn('the level pass stopped', err);
    toast(tap('js.vaultlevel.failed', { reason: String(err?.message || err).replace(/\.$/, '') }));
    return false;
  } finally { sheet.close(); }
}
// After a restore: what came in may be at another level.
async function settleVaultLevel() {
  const key = privateSessionKey;
  if (!key || !(await levelPassPending(db))) return;
  clearVaultIndex(); // it names files the pass replaces
  await runVaultLevelPass(key);
  if (privateSessionKey === key) await buildVaultIndexWithNotice();
}
async function changeVaultLevel(level) {
  const before = await storedVaultLevel(db);
  if (level === before) return;
  const key = privateSessionKey;
  const ok = !!key && await askYesNo(level === 0
    ? { title: tap('js.vaultlevel.off_title'), text: tap('js.vaultlevel.off_text'), yes: tap('js.vaultlevel.off_yes'), no: tap('js.app.cancel') }
    : { title: tap('js.vaultlevel.change_title', { level: levelName(level) }), text: tap('js.vaultlevel.change_text'), yes: tap('js.vaultlevel.change'), no: tap('js.app.cancel') });
  if (!ok || privateSessionKey !== key) { showVaultLevel(before); return; }
  await chooseVaultLevel(db, key, level);
  clearVaultThumbs();
  clearVaultIndex();
  const finished = await runVaultLevelPass(key);
  if (privateSessionKey !== key) return;
  await buildVaultIndexWithNotice();
  if (finished) toast(tap('js.vaultlevel.done', { level: levelName(level) }));
  window.dispatchEvent(new Event('arkly-data-restored')); // the Vault lists name files the pass replaced
}

async function finishVaultUnlock(vmk) {
  const level = await storedVaultLevel(db);
  const key = await vmkToKey(vmk, level);
  privateSessionKey = key;
  showVaultLevel(level);
  const vaultText = await commitNoteDrafts(key), vaultForms = await commitFormDrafts(key); // before the index build, so they are listed
  if (vaultForms.length) toast(formDraftToast(vaultForms, true));
  else if (vaultText) toast(tap('js.app.autosave_saved_vault_note'));
  if (await levelPassPending(db)) await runVaultLevelPass(key); // a change cut short, or restored entries
  if (privateSessionKey !== key) return { success: false, failed: true }; // locked while it ran
  await buildVaultIndexWithNotice(); // in memory, stored encrypted — see vault.js
  sweepVaultThumbs(db).catch(() => {}); // after the index, off the unlock path
  if (vaultText || vaultForms.length) window.dispatchEvent(new Event('arkly-drafts-committed')); // after the index: the redraw reads it
  await loadCurrencySymbol(); // Vault Money rows and search results format with the app symbol (Decision 135)
  armVaultAutoLock();
  return { success: true };
}

function lockVault() {
  if (pendingPurge?.isVault) flushPurge(); // the person chose to delete; the Undo toast goes with the lock
  exitSelection();
  stopRowPlay();
  voiceFolderItems.vault = [];
  swipeItems.vault = { reminder: [], location: [], note: [] };
  dismissOverlays(true);
  clearSecretInputs(VAULT_SECRET_INPUT_IDS);
  privateSessionKey = null;
  vaultReminderLog = [];
  clearVaultThumbs();
  clearVaultIndex();
  if (vaultAutoLockTimer) clearTimeout(vaultAutoLockTimer);
  vaultAutoLockTimer = null;
  vaultBioAutoPrompted = false;
  // Previously only the in-memory key was cleared here — #vault-list/#vault-trash-list kept
  // whatever was last rendered into them, fully visible, since nothing hid or cleared that DOM
  // content on lock. Combined with vault-screen having no gate of its own (see Decision 54),
  // this was the actual bug: the vault could appear "already unlocked" indefinitely.
  const trash = document.getElementById('vault-trash-list');
  const folderList = document.getElementById('vault-folder-list');
  if (folderList) folderList.innerHTML = '';
  if (trash) trash.innerHTML = '';
  document.querySelectorAll('#vault-capture-bar .card-count').forEach((c) => { c.textContent = ''; }); // counts must not outlive the key
  if (searchOpen && searchMode === 'vault') closeSearchScreen({ instant: true }); // text, results and rows go with the key
  // The Select files screen is an overlay of its own; with Vault items listed it must not outlive the key.
  const sf = document.getElementById('select-files-screen');
  if (sf && sf.dataset.scope === 'vault') {
    sf.classList.add('hidden');
    document.getElementById('select-files-groups').innerHTML = '';
  }
  closeVaultTrash();
  closeVaultSettings();
  closeVaultFolder(); // next unlock lands on the card grid, not a previously open folder
  if (onVaultLocked) onVaultLocked(); // idle, background and screen-off locks all end here: the gate must show, not the emptied content
}
let onVaultLocked = null; // set once the Vault screen exists: shows the locked gate when the Vault is on view

// Called on unlock and on any vault activity (app.js's vault UI handlers should call this on
// capture/search/browse) — a separate timer from whatever the app-level lock uses, per-spec
// ("separate auto lock after certain time"), read from its own column, not auto_lock_minutes.
// A long backup or restore takes no taps, so the idle timers would fire in the middle of it. Held for the duration.
let idleLockHeld = false;
async function withoutIdleLock(task) {
  const vaultWasArmed = !!vaultAutoLockTimer;
  idleLockHeld = true;
  disarmAppAutoLock();
  if (vaultAutoLockTimer) { clearTimeout(vaultAutoLockTimer); vaultAutoLockTimer = null; }
  try { return await task(); }
  finally {
    idleLockHeld = false;
    await armAppAutoLock();
    if (vaultWasArmed && privateSessionKey) await armVaultAutoLock();
  }
}

async function armVaultAutoLock() {
  if (idleLockHeld) return;
  if (vaultAutoLockTimer) clearTimeout(vaultAutoLockTimer);
  const row = await db.query(`SELECT vault_auto_lock_minutes, vault_lock_idle_enabled FROM credentials WHERE id=1`);
  if (!(row.values[0]?.vault_lock_idle_enabled ?? 1)) return; // idle trigger switched off (Decision 74)
  const minutes = row.values[0]?.vault_auto_lock_minutes ?? 5;
  vaultAutoLockTimer = setTimeout(() => lockVault(), minutes * 60 * 1000);
}

async function setVaultAutoLockMinutes(minutes) {
  await db.run(`UPDATE credentials SET vault_auto_lock_minutes=? WHERE id=1`, [minutes]);
  if (privateSessionKey) armVaultAutoLock(); // re-arm immediately with the new duration if already unlocked
}

// One setter for all six toggles (Decision 74) — lock is 'app'|'vault', trigger is
// 'idle'|'background'|'screenoff', matching the column names exactly. Re-arms the idle timer
// immediately on a live toggle flip so turning "Lock after inactivity" off actually cancels a
// timer already ticking, not just future ones.
async function setLockTriggerEnabled(lock, trigger, enabled) {
  await db.run(`UPDATE credentials SET ${lock}_lock_${trigger}_enabled=? WHERE id=1`, [enabled ? 1 : 0]);
  if (trigger === 'idle') {
    if (lock === 'app') await armAppAutoLock();
    else if (privateSessionKey) await armVaultAutoLock();
  }
}

// ---- App-level idle auto-lock (Phase 9 — the `auto_lock_minutes` column has existed since Session
// 1 but was never actually enforced anywhere until now). No-op when quick access is enabled (no
// app-open password) — there's nothing to lock back to. Reset on generic activity via a single
// document-level listener (registered once in DOMContentLoaded) rather than manually calling this
// from every capture/search/browse function — the vault's equivalent needed several follow-up
// patches for exactly that reason; a delegated listener can't be missed the same way. ----
async function armAppAutoLock() {
  if (idleLockHeld) return;
  if (appAutoLockTimer) clearTimeout(appAutoLockTimer);
  const cred = (await db.query(`SELECT app_password_hash, auto_lock_minutes, app_lock_idle_enabled FROM credentials WHERE id=1`)).values[0];
  if (!cred?.app_password_hash) return; // quick access — nothing to arm
  if (!(cred.app_lock_idle_enabled ?? 1)) return; // idle trigger switched off (Decision 74)
  const minutes = cred.auto_lock_minutes ?? 5;
  appAutoLockTimer = setTimeout(() => { disarmAppAutoLock(); showScreen('lock-screen'); }, minutes * 60 * 1000);
}
function disarmAppAutoLock() {
  if (appAutoLockTimer) clearTimeout(appAutoLockTimer);
  appAutoLockTimer = null;
}
async function setAutoLockMinutes(minutes) {
  await db.run(`UPDATE credentials SET auto_lock_minutes=? WHERE id=1`, [minutes]);
  await armAppAutoLock(); // re-arm immediately with the new duration if currently unlocked with a password set
}

async function showMainTimeline(types = null, limit = 200) {
  const typeClause = types ? ` AND type IN (${types.map(() => '?').join(',')})` : '';
  const sql = `SELECT * FROM entries WHERE deleted_at IS NULL AND is_private=0${typeClause} ORDER BY COALESCE(updated_at, created_at) DESC LIMIT ${Number(limit) | 0}`;
  const rows = types ? await db.query(sql, types) : await db.query(sql);
  const entries = rows.values || [];
  // One extra query for all tags at once (GROUP_CONCAT) rather than one per row — same bulk
  // approach vault.js's buildVaultIndex already uses for its own index, just via SQL here instead
  // of a loop since these rows aren't already being iterated for decryption like vault's are.
  if (entries.length > 0) {
    const tagRows = await db.query(
      `SELECT et.entry_id, GROUP_CONCAT(t.name) AS tag_names FROM entry_tags et
       JOIN tags t ON t.id = et.tag_id WHERE et.entry_id IN (${entries.map(() => '?').join(',')})
       GROUP BY et.entry_id`,
      entries.map((e) => e.id)
    );
    const tagMap = new Map((tagRows.values || []).map((r) => [r.entry_id, r.tag_names.split(',')]));
    entries.forEach((e) => { e.tags = tagMap.get(e.id) || []; });
  }
  return entries;
}

// ---- Private Vault: capture + browse — deliberately mirrors captureText/showMainTimeline's shape,
// since spec asks for the vault to be "an exact replica of the home screen function" apart from what
// stays private-at-rest and the Share/Download restriction being lifted (both, same as non-vault). ----
async function captureToVault({ type, label, tags = [], description = '', text, fileData, storedFile, extension, ocrText, autoCategory, money, location, fireAt = null, repeatRule = null }) {
  if (!privateSessionKey) throw new Error(tap('js.app.locked_capture'));
  armVaultAutoLock(); // any activity resets the vault's own timer, independent of the app-level one
  const id = await saveVaultEntry(db, privateSessionKey, { type, label, tags, description, text, fileData, storedFile, extension, ocrText, autoCategory, money, location, fireAt, repeatRule });
  await refreshVaultIndexEntries(db, privateSessionKey, [id]); // only the new item, so it is immediately searchable/listed
  return id;
}

// type: one of VAULT_TYPES, or 'all' for the combined view — mirrors the vault's own tabs (Text/
// Voice/Image/PDF/Files/All). Reads the in-memory index, not the DB directly, since sizes/searchable
// text are already there and re-decrypting per browse would be wasteful.
function browseVault(type = 'all') {
  if (!privateSessionKey) throw new Error(tap('js.move.vault_locked'));
  armVaultAutoLock();
  const index = getVaultIndex() || [];
  return type === 'all' ? index : index.filter((e) => e.type === type);
}

function searchVault(term) {
  if (!privateSessionKey) throw new Error(tap('js.move.vault_locked'));
  armVaultAutoLock();
  return searchVaultIndex(term);
}

// Text of a Vault note, read from its row (the index holds no note text, Decision 253). Empty when it cannot be read.
async function vaultNoteText(entryId) {
  if (!privateSessionKey) return '';
  try { return (await loadVaultEntryContent(db, privateSessionKey, entryId)).content.text || ''; } catch { return ''; }
}

// A Vault file's bytes in chunks, never as one text string (a large one is longer than a string may be). onProgress(0..1).
async function vaultFileParts(id, onProgress) {
  if (!privateSessionKey) throw new Error(tap('js.move.vault_locked'));
  const { row, content } = await loadVaultEntryContent(db, privateSessionKey, id, { withFile: false });
  if (row.file_path && content.fileData == null) return { row, content, parts: await readVaultParts(privateSessionKey, row, onProgress) };
  return { row, content, parts: [base64ToBytes(content.fileData)] }; // a row from before files were kept on disk (Decision 212)
}
async function vaultFileBytes(id, onProgress) {
  const { parts } = await vaultFileParts(id, onProgress);
  const one = parts.length === 1 && parts[0];
  return one && one.byteLength === one.buffer.byteLength ? one : new Uint8Array(await new Blob(parts).arrayBuffer());
}
async function openVaultEntry(entryId, onProgress) {
  if (!privateSessionKey) throw new Error(tap('js.move.vault_locked'));
  armVaultAutoLock();
  const { row, content } = await loadVaultEntryContent(db, privateSessionKey, entryId, { withFile: false });
  if (row.type === 'note') return { row, text: content.text };
  const blobUrl = row.file_path && content.fileData == null
    ? URL.createObjectURL(new Blob(await readVaultParts(privateSessionKey, row, onProgress), { type: mimeTypeForVaultRow(row) }))
    : base64ToBlobUrl(content.fileData, mimeTypeForVaultRow(row));
  return { row, blobUrl, ocrText: content.ocrText }; // caller must URL.revokeObjectURL(blobUrl) when done
}
// Extensions extensionForMimeType() can produce for a recording, plus the picked-audio ones.
function audioMimeForExtension(ext) {
  return { aac: 'audio/aac', webm: 'audio/webm', m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav' }[ext] || 'audio/aac';
}
function mimeTypeForVaultRow(row) {
  if (row.type === 'image') { const m = mimeForExtension(row.extension); return m === '*/*' ? 'application/octet-stream' : m; } // Gallery: any image or video (Decision 306)
  const byExt = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
    pdf: 'application/pdf', aac: 'audio/aac', webm: 'audio/webm', m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav' };
  return byExt[row.extension] || 'application/octet-stream';
}

// ---- Trash — two independent bins (main + vault), same soft-delete/30-day rule, filtered by
// is_private only (db.js's listTrash/restoreFromTrash/permanentlyDeleteEntry are shared, generic
// functions; nothing vault-specific lives in them). Restore + permanent delete for both, per spec. ----
async function showTrash() { return listTrash(db, { isPrivate: false }); }
async function showVaultTrash() {
  if (!privateSessionKey) throw new Error(tap('js.move.vault_locked'));
  const rows = await listTrash(db, { isPrivate: true });
  return Promise.all(rows.map(async (r) => ({ ...r, label: await vaultTrashLabel(privateSessionKey, r) }))); // stored label is a placeholder (Decision 145); kept in the stored index, so no decryption per row (Decision 253)
}
async function restoreEntry(id) {
  await restoreFromTrash(db, id);
  if (privateSessionKey) await refreshVaultIndexEntries(db, privateSessionKey, [id]); // covers the vault-trash case; a Home id changes nothing
}
async function permanentlyDelete(id) {
  await permanentlyDeleteEntry(db, id);
  if (privateSessionKey) await refreshVaultIndexEntries(db, privateSessionKey, [id]);
}
// Vault items specifically need the in-memory index rebuilt after a soft-delete too, or the item
// keeps appearing in browseVault()/searchVault() until the next unlock rebuilds it — the index has
// no other way to learn a row it already cached is now gone. Only that entry is re-read (Phase 17 B).
async function deleteVaultEntry(id) {
  await softDelete(db, id);
  if (privateSessionKey) await refreshVaultIndexEntries(db, privateSessionKey, [id]);
}

// A moved reminder has a new id, so the old notifications (and a pending snooze) are cancelled and the new entry's are scheduled,
// with the text its side shows (name on Home, "Vault Reminder" in the Vault, Decision 140). Returns the first error, or null.
async function rescheduleMovedReminder(oldId, newId) {
  let problem = null;
  try { await cancelReminder(oldId); } catch (err) { problem = err; }
  try {
    const row = ((await db.query(`SELECT * FROM entries WHERE id=?`, [newId])).values || [])[0];
    const now = Date.now();
    if (row && !row.completed_at) {
      if (row.repeat_rule || row.fire_at > now) await scheduleReminder(row);
      if (row.snoozed_until && row.snoozed_until > now) await snoozeReminder(row, (row.snoozed_until - now) / 60000);
    }
  } catch (err) { problem = problem || err; }
  return problem;
}

// ---- Move between Home and Vault (Decision 181). Home to Vault needs the Vault unlocked: a locked Vault opens its PIN screen
// instead. The original is deleted permanently only after the copy was written and read back (move.js). ----
// Unlock the Vault without leaving the current page (Decision 186): the OS biometric prompt when it is enabled, then a PIN sheet
// over the page (the same PIN check as the Vault gate). Returns true when the Vault is unlocked. The page, its selection and any
// open folder are untouched; cancelling the sheet changes nothing.
let vaultUnlockBusy = false;
async function unlockVaultInPlace(reason = tap('js.app.enter_vault_pin')) {
  if (privateSessionKey) return true;
  if (vaultUnlockBusy) return false;
  vaultUnlockBusy = true;
  try {
    const cred = await db.query(`SELECT vault_wrap FROM credentials WHERE id=1`);
    if (!cred.values[0]?.vault_wrap) { toast(tap('js.app.set_up_vault_first_tab')); return false; }
    const bio = await getBiometricSettings();
    if (bio.vaultEnabled && bio.available) {
      const r = await tryBiometricUnlockVault().catch(() => ({ success: false }));
      if (r.success) return true; // cancelled or failed: the PIN sheet follows
    }
    let text = reason;
    for (;;) {
      const pin = await askText({ title: tap('js.app.unlock_vault_title'), text, password: true, ok: tap('js.app.unlock_button') });
      if (pin === null) return false;
      const r = await unlockVault(pin);
      if (r.success) return true;
      if (r.setupNeeded) { toast(tap('js.app.set_up_vault_first_tab')); return false; }
      if (r.failed) return false;
      text = tap('js.app.wrong_pin_again');
    }
  } finally { vaultUnlockBusy = false; }
}

// Moving into the Vault needs a Vault PIN to exist. A sheet (not a toast) says so and offers the Vault tab. Returns true when set-up is missing.
async function vaultNeedsSetup(onOpen = null) {
  const cred = await db.query(`SELECT vault_wrap FROM credentials WHERE id=1`);
  if (cred.values[0]?.vault_wrap) return false;
  const go = await askYesNo({ title: tap('js.app.vault_first_title'), text: tap('js.app.vault_first_text'), yes: tap('js.app.open_vault'), no: tap('js.app.close') });
  if (go) { if (onOpen) onOpen(); document.querySelector('button[data-nav="vault"]')?.click(); }
  return true;
}
let moveBusy = false; // a second tap during a long file move must not start another
async function moveEntryUI(id, toVault) { // true when the item moved
  if (moveBusy) return false;
  if (toVault && !privateSessionKey && await vaultNeedsSetup()) return false;
  const locked = toVault && !privateSessionKey; // asked after the sheet, so cancelling it leaves the Vault locked (Decision 186)
  const kind = ((await db.query(`SELECT type FROM entries WHERE id=?`, [id])).values || [])[0]?.type;
  const offNote = toVault && await storedVaultLevel(db) === 0 ? ` ${tap('js.vaultlevel.off_note')}` : '';
  const ok = await askYesNo(toVault
    ? { title: tap('js.move.ask_vault_title'), text: tap(kind === 'reminder' ? (locked ? 'js.move.ask_vault_text_reminder_locked' : 'js.move.ask_vault_text_reminder') : (locked ? 'js.move.ask_vault_text_locked' : 'js.move.ask_vault_text')) + offNote, yes: tap(locked ? 'js.move.unlock_and_move' : 'js.move.move'), no: tap('js.move.cancel') }
    : { title: tap('js.move.ask_home_title'), text: tap(kind === 'reminder' ? 'js.move.ask_home_text_reminder' : 'js.move.ask_home_text'), yes: tap('js.move.move'), no: tap('js.move.cancel') });
  if (!ok) return false;
  if (toVault && !privateSessionKey && !(await unlockVaultInPlace(tap('js.move.unlock_one')))) return false;
  const key = privateSessionKey; // read after the sheet and the unlock: a Vault lock meanwhile clears it
  if (!key) { toast(tap('js.move.locked_nothing_moved')); return false; }
  armVaultAutoLock();
  moveBusy = true;
  if (['voice', 'image', 'pdf', 'file'].includes(kind)) toast(tap('js.move.moving')); // a file is read and written whole, which can take a while
  try {
    const newId = await moveWithProgress(toVault, key, id);
    if (privateSessionKey) await refreshVaultIndexEntries(db, privateSessionKey, [toVault ? newId : id]);
    const problem = kind === 'reminder' ? await rescheduleMovedReminder(id, newId) : null;
    toast(problem ? tap(toVault ? 'js.move.moved_vault_notify' : 'js.move.moved_home_notify', { problem: problem.message || problem }) : tap(toVault ? 'js.move.moved_vault' : 'js.move.moved_home'));
    return true;
  } catch (err) {
    toast(tap('js.move.not_moved', { reason: String(err.message || err).replace(/\.$/, '') }));
    return false;
  } finally { moveBusy = false; }
}

// ---- "Select files" multi-select screen — one shared implementation for both main and vault
// (spec: "every single thing in non private will be exactly replicated in private vault") ----
async function getSelectableGroups(scope = 'home') {
  return getSelectableEntries(db, { scope, vaultIndex: scope === 'vault' && privateSessionKey ? getVaultIndex() : null });
}
async function runBulkFileAction(action, entryIds, extraOpts = {}) {
  if (vaultAutoLockTimer) armVaultAutoLock(); // bulk-acting on vault items counts as activity too
  const results = await runBulkAction(db, action, entryIds, { privateSessionKey, ...extraOpts });
  // Same reason as deleteVaultEntry() above: a bulk delete can include vault items, and the
  // in-memory index has no way to notice a row it cached got soft-deleted; the named entries are re-read.
  if (action === 'delete' && privateSessionKey) await refreshVaultIndexEntries(db, privateSessionKey, entryIds);
  return results;
}

// ---- Appearance: dark mode only (stored in the generic `meta` table, no schema change needed;
// falls under the App Settings backup category). Purely cosmetic — never gates any feature or
// data access. Gradient mode removed (Decision 53) — old `gradient_mode`/`gradient_color_1`/
// `gradient_color_2` meta rows from before this session are simply never read again; harmless to
// leave in place, including inside any backup file made before this change. ----
// ---- Text drafts and Autosave (Decisions 176, 177). Typed text is kept in meta while an editor is open and when it closes
// without a save or an explicit discard. The next unlock (Home) or Vault unlock (Vault) commits it: a new note becomes an entry
// named "Autosave <date time>", an edit is written onto its entry. Home rows sit in the encrypted database; Vault rows are
// encrypted under the Vault key. Neither is in a backup (not in APP_SETTINGS_KEYS). ----
// Home voice recording that keeps running behind a lock (Decision 180). Set when the recorder screen is closed by a lock
// while the switch is on; the recorder reopens on the running take at the next unlock. Home only.
let bgRec = null;            // { startedAt } while a take runs with no screen
let resumeRecordingHook = null; // set by the capture wiring
const draftAad = (metaKey) => `draft|${metaKey}`; // a Vault draft is bound to its meta key (Decision 980)
const DRAFT_KEYS = { homeNew: 'note_draft', homeEdit: 'note_edit_draft', vaultNew: 'vault_note_draft', vaultEdit: 'vault_edit_draft' };
function noteDraftHandlers({ isVault, entryId = null }) {
  const key = isVault ? (entryId ? DRAFT_KEYS.vaultEdit : DRAFT_KEYS.vaultNew) : (entryId ? DRAFT_KEYS.homeEdit : DRAFT_KEYS.homeNew);
  return {
    // The Vault key is read before the first await: a Vault lock calls this just before it clears the key.
    persist: async (text) => {
      const payload = entryId ? JSON.stringify({ id: entryId, text }) : text;
      if (!isVault) { await metaSet(key, payload); return; }
      const k = privateSessionKey;
      if (!k) return;
      await metaSet(key, await encryptPrivateNote(k, payload, draftAad(key)));
    },
    clear: () => metaSet(key, '')
  };
}
function autosaveName() {
  const d = new Date(), p = (n) => String(n).padStart(2, '0');
  return `Autosave ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
// Returns how many drafts were committed. A draft that cannot be committed stays for the next unlock.
async function commitNoteDrafts(vaultKey = null) {
  let done = 0;
  const scopes = [{ isVault: false, key: null }];
  if (vaultKey) scopes.push({ isVault: true, key: vaultKey });
  for (const { isVault, key } of scopes) {
    for (const edit of [false, true]) {
      const mkey = isVault ? (edit ? DRAFT_KEYS.vaultEdit : DRAFT_KEYS.vaultNew) : (edit ? DRAFT_KEYS.homeEdit : DRAFT_KEYS.homeNew);
      try {
        let raw = await metaGet(mkey, '');
        if (!raw) continue;
        if (isVault) {
          try { raw = await decryptPrivateNote(key, raw, draftAad(mkey)); } catch { await metaSet(mkey, ''); continue; } // made under another PIN: unreadable
        }
        let id = null, text = raw;
        if (edit) { try { ({ id, text } = JSON.parse(raw)); } catch { await metaSet(mkey, ''); continue; } }
        if (!text || !text.trim()) { await metaSet(mkey, ''); continue; }
        let applied = false;
        if (edit) {
          try { await editEntry(db, id, { text }, { privateSessionKey: key }); applied = true; } catch { applied = false; } // entry gone: keep the text as an Autosave
        }
        if (!applied) {
          if (isVault) await saveVaultEntry(db, key, { type: 'note', label: autosaveName(), tags: [], description: '', text });
          else await insertEntry(db, { id: crypto.randomUUID(), type: 'note', label: autosaveName(), body_text: text });
        }
        await metaSet(mkey, '');
        done++;
      } catch { /* left in place, retried at the next unlock */ }
    }
  }
  return done;
}
// ---- Autosave of Reminder, Location and Money forms (Decision 189). A flow keeps the raw fields of its dialogs in one meta row
// while it is open: half a second after the last change, when the app is hidden, and when a lock closes it. Not written
// until something differs from the first state. The next unlock (Home) or Vault unlock (Vault) commits the row through
// resolveFormDraft: a complete form becomes its entry, an incomplete one an Autosave note. A reminder is not scheduled.
// Rows: form_draft_<kind> (encrypted database) and vault_form_draft_<kind> (encrypted under the Vault key). Not in backups.
// Edits of an existing entry (Decision 190) use form_edit_draft_<kind> and vault_form_edit_draft_<kind>, and carry the entry's id and name. ----
const FORM_DRAFT_KEYS = { reminder: 'form_draft_reminder', location: 'form_draft_location', money: 'form_draft_money', voice: 'form_draft_voice', image: 'form_draft_image', pdf: 'form_draft_pdf', file: 'form_draft_file' }; // the last four are edits only (Decision 268)
const formDraftKey = (kind, isVault, edit) => (isVault ? 'vault_' : '') + (edit ? FORM_DRAFT_KEYS[kind].replace('form_draft_', 'form_edit_draft_') : FORM_DRAFT_KEYS[kind]);
const draftSources = new Set(); // flows with an open dialog; flushed on hide and on lock
document.addEventListener('visibilitychange', () => { if (document.hidden) for (const s of draftSources) s.flush().catch(() => {}); });
function formDraft(kind, isVault, entry = null) { // entry: { id, label } when the form edits an existing entry
  const mkey = formDraftKey(kind, isVault, !!entry);
  const parts = {}, base = {}, live = new Map();
  let timer = null, wrote = false, marked = false;
  const dirty = () => marked || Object.keys(parts).some((n) => JSON.stringify(parts[n]) !== base[n]);
  const api = {
    isVault, locked: false, // locked: a lock closed the dialogs, so the row is kept
    // get() returns the dialog's current fields; the returned function detaches and keeps the last values.
    attach(name, get) {
      if (!(name in base)) base[name] = JSON.stringify(get());
      parts[name] = get();
      live.set(name, get);
      draftSources.add(api);
      return () => { if (live.get(name) === get) { parts[name] = get(); live.delete(name); } };
    },
    set(name, value) { parts[name] = value; if (!(name in base)) base[name] = 'null'; }, // a part that is not a dialog
    mark() { marked = true; },
    touch() { clearTimeout(timer); timer = setTimeout(() => api.flush().catch(() => {}), 500); },
    // The Vault key is read before the first await: a Vault lock calls this just before it clears the key.
    async flush() {
      clearTimeout(timer);
      for (const [name, get] of live) parts[name] = get();
      const k = privateSessionKey;
      if (isVault && !k) return;
      if (!dirty()) { if (wrote) { wrote = false; await metaSet(mkey, ''); } return; }
      const payload = JSON.stringify({ v: 1, kind, parts, entry });
      wrote = true;
      await metaSet(mkey, isVault ? await encryptPrivateNote(k, payload, draftAad(mkey)) : payload);
    },
    end() { clearTimeout(timer); draftSources.delete(api); },
    async clear() { clearTimeout(timer); if (wrote) { wrote = false; await metaSet(mkey, ''); } }
  };
  return api;
}
// Home: the entry rows. Vault: the arguments of saveVaultEntry. No notification is scheduled for a reminder.
async function insertFormDraft(r) {
  const id = crypto.randomUUID();
  if (r.type === 'reminder') await insertEntry(db, { id, type: 'reminder', label: r.label, fire_at: r.fire_at, repeat_rule: r.repeat_rule, description: r.description || null });
  else if (r.type === 'location') await insertEntry(db, { id, type: 'location', label: r.label, latitude: r.latitude, longitude: r.longitude, description: r.description || null });
  else if (r.type === 'money') await insertEntry(db, { id, type: 'money', label: r.label, description: r.description || null, money_json: Money.toJson(r.details) });
  else await insertEntry(db, { id, type: 'note', label: r.label, body_text: r.text });
  if (r.type !== 'note') await applyTags(id, r.tags);
}
function vaultFormDraftArgs(r) {
  const a = { type: r.type, label: r.label, tags: r.tags || [], description: r.description || '' };
  if (r.type === 'reminder') return { ...a, fireAt: r.fire_at, repeatRule: r.repeat_rule };
  if (r.type === 'location') return { ...a, location: { latitude: r.latitude, longitude: r.longitude } };
  if (r.type === 'money') return { ...a, money: r.details };
  return { ...a, text: r.text };
}
// An edit draft written onto its entry, as a normal Save would. False when the entry is gone. A reminder is then rescheduled
// on its own, so a notification failure cannot leave the row stuck: 'unscheduled' is returned and the person is told.
// A time that has already passed is not scheduled (it would fire at once); the old notification is cancelled instead.
async function applyEditDraft(r, entryId, isVault, key) {
  const row = ((await db.query(`SELECT type, fire_at, repeat_rule, completed_at, snoozed_until FROM entries WHERE id = ? AND deleted_at IS NULL`, [entryId])).values || [])[0];
  if (!row || row.type !== r.type) return false;
  const fields = { description: r.description };
  if (r.label) fields.label = r.label; // a cleared name keeps the entry's own
  const opts = { privateSessionKey: key };
  if (r.type === 'reminder') {
    const sameMinute = Math.floor(r.fire_at / 60000) === Math.floor(row.fire_at / 60000); // the picker holds whole minutes
    const at = sameMinute ? row.fire_at : r.fire_at;
    const changed = at !== row.fire_at || (r.repeat_rule || null) !== (row.repeat_rule || null);
    if (changed || isReminderActive(row)) {
      fields.fire_at = at; fields.repeat_rule = r.repeat_rule;
      if (changed) { fields.completed_at = null; fields.snoozed_until = null; }
    }
  } else if (r.type === 'money') Object.assign(fields, isVault ? { money: r.details } : { money_json: Money.toJson(r.details) });
  await editEntry(db, entryId, fields, opts);
  await setEntryTags(entryId, r.tags);
  if (r.type !== 'reminder') return true;
  try {
    const fresh = ((await db.query(`SELECT * FROM entries WHERE id = ?`, [entryId])).values || [])[0];
    if (fresh && !fresh.completed_at && (fresh.repeat_rule || fresh.fire_at > Date.now())) await scheduleReminder(fresh);
    else await cancelReminder(entryId);
  } catch { return 'unscheduled'; }
  return true;
}
// Returns what was committed: 'reminder' | 'location' | 'money' (new entry), 'note' (Autosave text), 'edit' (written onto its entry), 'edit-unscheduled' (written, its reminder not rescheduled).
// A row that cannot be committed stays for the next unlock.
async function commitFormDrafts(vaultKey = null) {
  const done = [];
  const scopes = [{ isVault: false, key: null }];
  if (vaultKey) scopes.push({ isVault: true, key: vaultKey });
  for (const { isVault, key } of scopes) {
    for (const edit of [false, true]) {
      for (const kind of Object.keys(FORM_DRAFT_KEYS)) {
        const mkey = formDraftKey(kind, isVault, edit);
        try {
          let raw = await metaGet(mkey, '');
          if (!raw) continue;
          if (isVault) {
            try { raw = await decryptPrivateNote(key, raw, draftAad(mkey)); } catch { await metaSet(mkey, ''); continue; } // made under another PIN: unreadable
          }
          const draft = parseFormDraft(raw);
          const entry = draft && edit ? draft.entry : null;
          if (!draft || (edit && !(entry && entry.id))) { await metaSet(mkey, ''); continue; }
          const opts = edit ? { edit: true, fallbackName: '', noteName: autosaveName(), entryLabel: entry.label } : { fallbackName: autosaveName() };
          let r = resolveFormDraft(kind, draft.parts, opts);
          if (r && edit && r.type !== 'note') {
            const applied = await applyEditDraft(r, entry.id, isVault, key);
            if (applied) { await metaSet(mkey, ''); done.push(applied === 'unscheduled' ? 'edit-unscheduled' : 'edit'); continue; }
            r = resolveFormDraft(kind, draft.parts, { ...opts, forceNote: true }); // the entry is gone: keep the work as an Autosave note
          }
          if (!r) { await metaSet(mkey, ''); continue; }
          if (isVault) await saveVaultEntry(db, key, vaultFormDraftArgs(r));
          else await insertFormDraft(r);
          await metaSet(mkey, '');
          done.push(r.type);
        } catch { /* left in place, retried at the next unlock */ }
      }
    }
  }
  return done;
}
function formDraftToast(kinds, vault) {
  const pick = (v, p) => tap(vault ? v : p);
  if (kinds.includes('edit-unscheduled')) return pick('js.app.draft_unscheduled_vault', 'js.app.draft_unscheduled_plain');
  if (kinds.every((k) => k === 'edit')) return pick('js.app.draft_entry_vault', 'js.app.draft_entry_plain');
  return kinds.includes('reminder') ? pick('js.app.draft_reminder_vault', 'js.app.draft_reminder_plain') : pick('js.app.draft_autosave_vault', 'js.app.draft_autosave_plain');
}
async function metaGet(key, fallback = null) {
  const r = await db.query(`SELECT value FROM meta WHERE key=?`, [key]);
  return (r.values && r.values[0]) ? r.values[0].value : fallback;
}
async function metaSet(key, value) {
  await db.run(
    `INSERT INTO meta (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`,
    [key, value]
  );
}

async function getAppearance() {
  return {
    darkMode: (await metaGet('dark_mode', 'off')) === 'on',
  };
}

function applyAppearance({ darkMode }) {
  const root = document.documentElement;
  root.setAttribute('data-theme', darkMode ? 'dark' : 'light');
}

async function setDarkMode(on) {
  await metaSet('dark_mode', on ? 'on' : 'off');
  applyAppearance(await getAppearance());
}

// ---- Backup & Restore UI (local — Phase 6) ----
function renderCategoryCheckboxes(containerId, idPrefix) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = ALL_CATEGORIES.map((cat) => `
    <label>
      <input type="checkbox" class="${idPrefix}-cat" value="${cat}" checked />
      ${CATEGORY_LABELS[cat] || cat}
    </label>
  `).join('');
}

function getCheckedCategories(idPrefix) {
  return Array.from(document.querySelectorAll(`.${idPrefix}-cat:checked`)).map((el) => el.value);
}

async function handleBackupNow() {
  const statusEl = document.getElementById('backup-status');
  const passphrase = document.getElementById('backup-passphrase').value;
  const hint = document.getElementById('backup-hint').value;
  const categories = getCheckedCategories('backup');
  statusEl.textContent = '';
  if (!check([ // every missing box is marked, in screen order (Decision 781)
    { el: document.getElementById('backup-categories'), ok: categories.length > 0, msg: tap('js.app.need_category') },
    { el: document.getElementById('backup-passphrase'), ok: !!passphrase, msg: tap('js.app.backup_need_passkey') },
    ...(passphrase ? [repeated('backup-passphrase', 'backup-passphrase-again')] : []),
  ])) return;
  if (!(await confirmBackupAccess(categories))) { statusEl.textContent = tap('js.app.backup_not_started'); return; }
  if (!(await confirmStrength('passkey', passphrase))) return;

  statusEl.textContent = tap('js.app.checking_storage');
  await keepRunning(tap('js.app.work_backup'), (tell) => backupAndCheck(statusEl, { passphrase, hint, categories }, tell));
}

// The backup and Kotlin's reading of it run as one job, so the service is not left between them (Decision 998).
async function backupAndCheck(statusEl, { passphrase, hint, categories }, tell) {
  const result = await withoutIdleLock(() => createBackup(db, {
    passphrase, hint, categories,
    onProgress: ({ done, total, part }) => {
      statusEl.textContent = tap('js.app.backing_up', { index: done + 1, total, percent: Math.floor(part * 100) });
      tell(part, statusEl.textContent);
    }
  }));
  if (!result.ok && result.reason === 'insufficient_storage') {
    statusEl.textContent = tap('js.app.no_space', { needed: formatBytes(result.requiredBytes), available: formatBytes(result.availableBytes) });
    return;
  }
  statusEl.textContent = result.ok
    ? `${tap('js.app.backup_saved', { path: result.path })}${result.skippedFiles ? ` ${tap('js.app.backup_skipped', { n: result.skippedFiles })}` : ''}`
    : tap('js.app.backup_failed', { reason: result.reason || tap('js.app.unknown_error'), detail: result.detail ? ` (${result.detail})` : '' });
  if (!result.ok) return;
  document.getElementById('backup-passphrase').value = '';
  document.getElementById('backup-passphrase-again').value = '';
  document.getElementById('backup-hint').value = '';
  renderPhoneBackupList().catch(() => {});
  await showKotlinBackupCheck(statusEl, result, passphrase, tell);
}

// Kotlin reads the backup just written and says whether it finds the same (Decision 996). Nothing is written.
async function showKotlinBackupCheck(statusEl, result, passphrase, tell) {
  const saved = statusEl.textContent;
  const show = (line) => { statusEl.textContent = `${saved} ${line}`; };
  try {
    const seen = await withoutIdleLock(() => nativeBackupCheck(result.path, passphrase, (p) => {
      const line = tap('js.app.kotlin_backup_checking', { percent: Math.floor(p * 100) });
      show(line);
      tell(p, line);
    }));
    if (!seen) return;
    const same = seen.entries === result.entries && seen.files === result.files && seen.skipped === result.skippedFiles;
    show(same
      ? tap('js.app.kotlin_backup_same', { entries: seen.entries, files: seen.files })
      : tap('js.app.kotlin_backup_differs', { reason: `${seen.entries}/${result.entries}, ${seen.files}/${result.files}` }));
  } catch (err) {
    show(tap('js.app.kotlin_backup_differs', { reason: err.message || String(err) }));
  }
}

// Shared by both local restore and Drive restore — shows the overwrite warning dialog when needed,
// resolves to { proceed, takeSafetyBackup } once the person decides.
function confirmOverwriteIfNeeded(mode) {
  if (mode !== 'overwrite') return Promise.resolve({ proceed: true, takeSafetyBackup: false });
  return new Promise((resolve) => {
    const dialog = document.getElementById('overwrite-confirm-dialog');
    const safetyCheckbox = document.getElementById('safety-backup-checkbox');
    dialog.classList.remove('hidden');
    const cleanup = () => {
      dialog.classList.add('hidden');
      confirmBtn.removeEventListener('click', onConfirm);
      cancelBtn.removeEventListener('click', onCancel);
    };
    const confirmBtn = document.getElementById('overwrite-confirm-btn');
    const cancelBtn = document.getElementById('overwrite-cancel-btn');
    const onConfirm = () => { cleanup(); resolve({ proceed: true, takeSafetyBackup: safetyCheckbox.checked }); };
    const onCancel = () => { cleanup(); resolve({ proceed: false }); };
    confirmBtn.addEventListener('click', onConfirm);
    cancelBtn.addEventListener('click', onCancel);
  });
}

// Append of Vault items made under another Vault key (Decision 255): this device's Vault is unlocked, the PIN of the backup is
// checked against its wrapper in the window, and the restore then runs once with it. Cancel at either step changes nothing.
async function restoreWithSourcePin(wrap, attempt) {
  if (!privateSessionKey && !(await unlockVaultInPlace(tap('js.app.unlock_to_restore')))) return { ok: false, reason: 'vault_cancelled' };
  let pin = null;
  const done = await openSecretForm({
    title: tap('js.app.source_pin_title'),
    text: tap('js.app.source_pin_text'),
    fields: [{ key: 'pin', label: tap('js.app.source_pin_label') }], ok: tap('js.app.restore'), isVault: true,
    onSubmit: async (v) => {
      if (!v.pin) return tap('js.app.source_pin_enter');
      if (!(await unwrapVault(v.pin, wrap))) return tap('js.app.source_pin_wrong');
      pin = v.pin;
      return null;
    },
  });
  if (!done || !pin) return { ok: false, reason: 'vault_cancelled' };
  return attempt({ sourcePin: pin });
}

async function handleLocalRestore() {
  const statusEl = document.getElementById('restore-status');
  const fileInput = document.getElementById('restore-file-input');
  const passphrase = document.getElementById('restore-passphrase').value;
  const categories = getCheckedCategories('restore');
  const mode = document.querySelector('input[name="restore-mode"]:checked').value;

  statusEl.textContent = '';
  if (!check([
    { el: fileInput, ok: !!fileInput.files[0], msg: tap('js.app.restore_need_file') },
    { el: document.getElementById('restore-passphrase'), ok: !!passphrase, msg: tap('js.app.restore_need_passkey') },
    { el: document.getElementById('restore-categories'), ok: categories.length > 0, msg: tap('js.app.need_category') },
  ])) return;

  const { proceed, takeSafetyBackup } = await confirmOverwriteIfNeeded(mode);
  if (!proceed) { statusEl.textContent = tap('js.app.restore_cancelled'); return; }

  statusEl.textContent = tap('js.app.reading_file');
  // Read via the browser File API directly rather than @capacitor/filesystem — a picked file's content:// URI isn't a
  // plain Filesystem path. A format 2 file is read in slices as it is restored; only a format 1 file is read whole.
  const file = fileInput.files[0];
  let info;
  try { info = await readBackupHeader(file); } catch { statusEl.textContent = tap('js.app.not_backup_file'); return; }

  statusEl.textContent = tap('js.app.restoring');
  const common = { passphrase, mode, categories, takeSafetyBackup, confirmedDestructive: true };
  const base = info.version === 2
    ? {
      ...common, file, header: info.header,
      onPhase: (text) => { statusEl.textContent = text; },
      onProgress: ({ done, total }) => { statusEl.textContent = tap('js.app.restoring_progress', { done, total }); }
    }
    : { ...common, archiveObj: info.archiveObj };
  const attempt = (extra = {}) => keepRunning(tap('js.app.work_restore'), (tell) => withoutIdleLock(() => restoreBackup(db, {
    ...base, currentPrivateKey: privateSessionKey,
    onProgress: (p) => { base.onProgress?.(p); tell(p.total ? p.done / p.total : NaN); }, ...extra
  })));
  let result;
  try {
    result = await attempt();
    // Vault items under another Vault key (Decision 255): the engine stops before changing anything and asks for the PIN of the backup.
    if (!result.ok && (result.reason === 'vault_pin_needed' || result.reason === 'vault_pin_wrong' || result.reason === 'vault_locked')) {
      result = await restoreWithSourcePin(result.vaultWrap, attempt);
    }
  } catch {
    result = { ok: false, reason: 'wrong_passkey_or_damaged_file' }; // format 1: a wrong passkey throws on decrypt
  }
  if (result.reason === 'vault_cancelled') { statusEl.textContent = tap('js.app.restore_cancelled_clean'); return; }
  const REASONS = {
    vault_old_format: tap('js.app.reason_old_format'),
    vault_not_set_up: tap('js.app.reason_vault_not_set_up'),
    wrong_passkey_or_damaged_file: tap('js.app.reason_wrong_passkey'),
    backup_damaged: tap('js.app.reason_damaged'),
    backup_incomplete: tap('js.app.reason_incomplete'),
    insufficient_storage: tap('js.app.reason_no_space')
  };
  statusEl.textContent = result.ok
    ? tap('js.app.restore_done', { added: result.summary.added, skipped: result.summary.skippedExactDup, labeled: result.summary.restoredLabeled }) +
      (result.summary.vaultKeyReplaced ? ` ${tap('js.app.restore_pin_replaced')}` : '')
    : tap('js.app.restore_failed', { reason: REASONS[result.reason] || result.reason || tap('js.app.unknown_error') });
  if (result.summary?.vaultKeyReplaced) { // the key held in memory and the fingerprint copy belong to the replaced Vault
    lockVault();
    await disableVaultBiometric();
  }
  if (result.ok) {
    document.getElementById('restore-passphrase').value = '';
    fileInput.value = '';
    // The Vault list reads an in-memory index built at unlock (Decision 39); rebuild it so restored
    // Vault entries show without a relock (a full rebuild: many entries changed). Locked Vault: nothing to do, unlock builds it fresh.
    await settleVaultLevel();
    if (privateSessionKey) await buildVaultIndexWithNotice();
    window.dispatchEvent(new Event('arkly-data-restored'));
  } else if (result.summary?.added) { // stopped part-way: what was restored is real, show it
    await settleVaultLevel();
    if (privateSessionKey) await buildVaultIndexWithNotice();
    window.dispatchEvent(new Event('arkly-data-restored'));
  }
}

function formatBytes(n) {
  if (n === null || n === undefined) return tap('js.app.size_unknown');
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${lf.num(n / 1024, 1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${lf.num(n / (1024 * 1024), 1)} MB`;
  return `${lf.num(n / (1024 * 1024 * 1024), 2)} GB`;
}

// ---- Row/icon rendering shared by Home folders, Vault folders and both search lists (Decision 86).
// Icons come from the inline sprite in index.html. All user text is escaped before it reaches innerHTML.
const TYPE_ICON = { note: 'note', voice: 'voice', image: 'image', pdf: 'pdf', reminder: 'reminder', location: 'location', money: 'money', expense: 'money', file: 'file' };
function iconSvg(name, cls = 'ic') { return `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`; }
function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function typeLabelFor(type) { return VAULT_TYPE_LABELS[type] || (type ? type.charAt(0).toUpperCase() + type.slice(1) : ''); }
// The date a row shows, and the one its group, its order and the category search follow: the last change, else the saved time (Decision 352).
const savedAt = (r) => r.updated_at || r.created_at;
const vSavedAt = (e) => e.updatedAt || e.createdAt;
// The saved or changed time of a row: year and seconds included (Decision 351).
function formatSavedDate(ms) {
  if (!ms) return '';
  return lf.dateTime(new Date(ms), { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });
}
function formatEntryDate(ms) {
  if (!ms) return '';
  return lf.dateTime(new Date(ms), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}
// actionPrefix: 'main' | 'vault' renders Edit/Share/Download/Delete icon buttons (Decision 134) wired by their existing
// ${prefix}-*-btn classes; null renders a plain (search-result) row.
// Meta line and greyed-out flag for a full entry row (Home folders and search).
// Remembered "Count this toward" choices (Decision 713), Home only: the Vault keeps no such list outside its own lock.
async function countDefaults() { try { const v = JSON.parse(await metaGet('count_defaults', '{}')); return v && typeof v === 'object' ? v : {}; } catch { return {}; } }
async function rememberCount(key, rec) { const cur = await countDefaults(); cur[key] = rec; await metaSet('count_defaults', JSON.stringify(cur)); }
let currencySymbol = Money.DEFAULT_SYMBOL; // one symbol for the whole app (Decision 124); meta key currency_symbol
async function loadCurrencySymbol() {
  currencySymbol = Money.cleanSymbol(await metaGet('currency_symbol', Money.DEFAULT_SYMBOL));
  return currencySymbol;
}
// Row line for a Money details object (Home and Vault share it).
// savedMs: the last change, else the saved time, shown as in every other category (Decision 426).
function moneyRowMeta(d, savedMs) {
  const st = Money.status(d);
  const state = st ? Money.STATUS_LABELS[st] : '';
  const kind = d.via ? `${Money.KIND_LABELS[d.kind]} (${Money.VIA_LABELS[d.via]})` : Money.KIND_LABELS[d.kind];
  const due = Money.isUpcoming(d) && d.due && st !== 'done' ? tap('js.app.row_due', { when: formatEntryDate(d.due) }) : '';
  return { meta: [kind, Money.formatAmount(d.amount, d.cur || currencySymbol), state, due, savedMs ? formatSavedDate(savedMs) : formatEntryDate(d.at)].filter(Boolean).join(' · '), done: Money.isClosed(d) };
}
// Size on the right of the date line in a category's list view (Decision 427): Notes, Voice, Gallery, Pdf and Files. Notes are read
// from the text at once; a Home file is measured after the rows are drawn (fillRowSizes) and remembered per row and change time.
const SIZED_TYPES = new Set(['note', 'voice', 'image', 'pdf', 'file']);
const rowSizeCache = new Map();
const rowSizeKey = (r) => `${r.id}:${r.updated_at || r.created_at || 0}`;
function rowSizeProps(row) {
  if (!SIZED_TYPES.has(row.type)) return {};
  if (row.type === 'note') return { size: new Blob([plainNoteText(row.body_text || '')]).size };
  if (!row.file_path) return {};
  const hit = rowSizeCache.get(rowSizeKey(row));
  return hit !== undefined ? { size: hit } : { lazySize: true };
}
// Fills the size placeholders of Home rows just drawn in box; rows are the items they were drawn from.
function fillRowSizes(box, rows, measure = fileSize) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  box.querySelectorAll('.row-size[data-size-for]').forEach(async (el) => {
    const row = byId.get(el.dataset.sizeFor);
    if (!row) return;
    let n = 0;
    try { n = await measure(row); } catch { n = 0; }
    if (n) rowSizeCache.set(rowSizeKey(row), n); // 0 is a missing file: not remembered, nothing shown
    if (n && el.isConnected) el.textContent = formatBytes(n);
  });
}
// inFolder: the list sits inside its own category, so the category name is left out. The time is the last change (Decision 306).
function rowMeta(row, inFolder = false) {
  if (row.type === 'money' || row.type === 'expense') {
    const d = Money.fromRow(row);
    if (d) return moneyRowMeta(d, row.updated_at || row.created_at);
  }
  if (row.type !== 'reminder') return { meta: [inFolder ? '' : typeLabelFor(row.type), formatSavedDate(row.updated_at || row.created_at)].filter(Boolean).join(' · '), done: false, ...(inFolder && row.id ? rowSizeProps(row) : {}) };
  const st = reminderStatus(row);
  const when = formatEntryDate(reminderNextDue(row));
  const timing = st === 'snoozed' ? tap('js.app.rem_snoozed_until', { when: formatEntryDate(row.snoozed_until) }) : st === 'done' ? tap('js.app.rem_done_at', { when }) : st === 'fired' ? tap('js.app.rem_fired_at', { when }) : tap('js.app.rem_due_at', { when });
  return { meta: [inFolder ? '' : tap('js.app.type_reminder'), timing, row.repeat_rule ? repeatLabel(row.repeat_rule).toLowerCase() : ''].filter(Boolean).join(' · '), done: st === 'done' || st === 'fired' };
}
// A row in a Reminder tab (Decision 357): a closed occurrence names when it was closed and when it was due; a one-off marked done
// names both too; every other row reads as in any list.
// When an upcoming item is next due, for grouping: a snooze moves it to the snooze time (Decision 363).
const upcomingDue = (it) => (it.row.snoozed_until && it.row.snoozed_until > Date.now() ? it.row.snoozed_until : it.at);
// The speaker state of a reminder row: 'all', 'custom', 'silent', or null (finished reminders, and phones without the native side, show none).
const reminderAlertOf = (it) => (it.kind === 'entry' && !it.row.completed_at && isReminderActive(it.row) ? reminderAlertState(it.row.id) : null);
function reminderItemMeta(it) {
  const r = it.row;
  if (it.kind === 'occurrence') return { meta: [`Done ${formatEntryDate(it.closed_at)}`, `Was due ${formatEntryDate(it.due_at)}`, repeatLabel(r.repeat_rule).toLowerCase()].filter(Boolean).join(' · '), done: true };
  if (r.completed_at) return { meta: [`Done ${formatEntryDate(r.completed_at)}`, r.fire_at ? `Was due ${formatEntryDate(r.fire_at)}` : '', r.repeat_rule ? repeatLabel(r.repeat_rule).toLowerCase() : ''].filter(Boolean).join(' · '), done: true };
  return rowMeta(r, true);
}
// Files show their extension (PDF, DOCX, ZIP) in place of the folder icon; no extension keeps the icon.
function rowIconHtml(type, ext) {
  const e = type === 'file' ? String(ext || '').replace(/^\./, '').toUpperCase().slice(0, 4) : '';
  return e
    ? `<span class="row-icon ext-badge" data-len="${e.length}">${escapeHtml(e)}</span>`
    : `<span class="row-icon">${iconSvg(TYPE_ICON[type] || 'file')}</span>`;
}
// The five buttons under a row (edit, share, download, move, delete) are not drawn (Decision 303): Edit is a tap on the row, and
// the rest are in the selection bar and the viewers. actionPrefix is kept so the callers and the idle handlers need no change.
// thumb: a Gallery list row, the icon is replaced by the item's thumbnail (filled by loadThumbsInto).
function entryRowHtml({ id, type, label, meta = '', tags = [], done = false, ext = '', thumb = false, play = false, alert = null, size = null, lazySize = false }, actionPrefix = null) {
  const icon = play
    ? `<button type="button" class="row-icon row-play" data-id="${escapeHtml(id)}" aria-label="${escapeHtml(tap('js.app.play'))}">${PLAY_INNER(false)}</button>`
    : thumb
    ? `<span class="row-icon row-thumb${isVideoExt(ext) ? ' is-video' : ''}" data-id="${escapeHtml(id)}">${iconSvg('image')}</span>`
    : rowIconHtml(type, ext);
  return `
    <div class="entry-row${done ? ' is-done' : ''}" data-type="${escapeHtml(type)}" data-ext="${escapeHtml(ext)}" data-id="${escapeHtml(id)}">
      ${icon}
      <span class="row-main">
        <span class="row-title">${escapeHtml(label)}</span>
        ${size !== null || lazySize
          ? `<span class="row-meta row-meta-sz"><span class="row-when">${escapeHtml(meta)}</span><span class="row-size"${lazySize ? ` data-size-for="${escapeHtml(id)}"` : ''}>${lazySize ? '' : escapeHtml(formatBytes(size))}</span></span>`
          : `<span class="row-meta">${escapeHtml(meta)}</span>`}
        ${tags && tags.length ? `<span class="row-tags">${tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</span>` : ''}
      </span>
      ${alert ? `<button type="button" class="row-alert ${alert}" data-id="${escapeHtml(id)}" aria-label="${escapeHtml(tap('js.app.alert_aria'))}" title="${escapeHtml(tap('js.app.alert_title'))}">${iconSvg('speaker')}</button>` : ''}
    </div>`;
}
function emptyStateHtml(kind = 'folder') {
  return kind === 'search'
    ? `<div class="empty-state">${iconSvg('search')}<strong>${escapeHtml(tap('js.app.no_matches'))}</strong><span>${escapeHtml(tap('js.app.try_other_word'))}</span></div>`
    : `<div class="empty-state">${iconSvg('plus')}<strong>${escapeHtml(tap('js.app.nothing_here'))}</strong><span>${escapeHtml(tap('js.app.tap_new'))}</span></div>`;
}

// ---- Toast, Save dialog, text editor (Decision 91). Top-level so a lock can force-close them. ----
let toastTimer = null, toastHideT = 0;
let exitNoticeUp = false; // the Back-again notice (Decision 287) is on screen
// Save confirmation for a reminder: the chosen time plus how far away it is, so an AM/PM slip is visible at once (Decision 95).
function reminderSetText(ms) {
  const mins = Math.max(0, Math.round((ms - Date.now()) / 60000));
  const away = mins < 60 ? `${mins} min` : mins < 1440 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${Math.floor(mins / 1440)} d ${Math.floor((mins % 1440) / 60)} h`;
  const when = lf.dateTime(new Date(ms), { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return `Reminder set for ${when} · in ${away}`;
}

// sticky: stays until hideToast() or the next toast (used while a slow step runs, e.g. a GPS fix).
// action: { label, run, isVault } adds a button to the toast and keeps it up longer. Only one toast shows at a time, so a
// newer toast drops an Undo that is still showing.
let undoState = null; // { isVault } while a toast with an action is showing
const UNDO_MS = 6000;
function toast(message, sticky = false, action = null) {
  const el = document.getElementById('toast');
  if (!el) return;
  exitNoticeUp = false;
  clearTimeout(toastHideT);
  el.textContent = message;
  el.classList.toggle('with-action', !!action);
  undoState = action ? { isVault: !!action.isVault } : null;
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-action';
    b.textContent = action.label;
    b.onclick = async () => { hideToast(); await action.run(); };
    el.appendChild(b);
  }
  el.classList.remove('hidden');
  void el.offsetWidth; // a toast that was hidden starts its fade-in from the hidden state
  el.classList.add('show');
  clearTimeout(toastTimer);
  if (!sticky) toastTimer = setTimeout(hideToast, action ? UNDO_MS : 3200);
}
// Startup signature check (Decision 261): the build wrote in the fingerprint of its release certificate; the page only informs and
// blocks nothing. No bridge (a build without it, or a browser) or an unreadable answer shows nothing.
function checkSignature() {
  try {
    if (window.ArklySignature && window.ArklySignature.check() === 'mismatch') {
      toast(tap('js.app.not_signed'), true);
    }
  } catch { /* advisory only */ }
}
function hideToast() {
  clearTimeout(toastTimer);
  undoState = null;
  exitNoticeUp = false;
  const el = document.getElementById('toast');
  if (!el) return;
  el.classList.remove('show'); // fades out (Decision 289), then leaves the layout
  clearTimeout(toastHideT);
  toastHideT = setTimeout(() => el.classList.add('hidden'), 220);
}

// Deleting only moves entries to the 30-day trash, so Undo is a restore. Shown after every delete except "Delete permanently".
let refreshAfterUndo = null; // set once the screens exist: redraws Home, search and the Vault
function offerUndo(ids, { isVault = false, message = null, after = null } = {}) {
  if (!ids.length) return;
  toast(message || tnap('js.app.moved_to_trash', ids.length), false, {
    label: tap('js.app.undo'), isVault,
    run: async () => {
      try {
        for (const id of ids) await restoreFromTrash(db, id); // also puts a pending reminder back on the schedule
        if (privateSessionKey) await refreshVaultIndexEntries(db, privateSessionKey, ids);
        if (refreshAfterUndo) await refreshAfterUndo();
        if (after) await after();
        toast(ids.length === 1 ? tap('js.app.restored') : tap('js.app.restored_n', { n: ids.length }));
      } catch (err) { toast(tap('js.app.could_not_undo', { reason: err.message || err })); }
    }
  });
}

let activeSaveDialog = null; // { finish, isVault, requestLeave }
let activeImgEdit = null; // { leave, finish, isVault }
let activeTrashPreview = null; // { close, isVault } — a trashed item open read only (Decision 433)
let activeYesNo = null;      // { finish } — the in-app Yes/No dialog
let activeText = null;       // { finish, isVault } — the in-app single-field text sheet
let activeCompose = null;    // { finish, isVault } — the order sheet of Merge PDFs and Make a PDF (Decision 168)
let activeLocSource = null;  // { finish, isVault } — New location: current fix or coordinates
let activeCoords = null;     // { finish, isVault } — paste coordinates / map link dialog
let activeLocFix = null;     // { finish, isVault } — live location fix sheet (Decision 341)
let activeRemSound = null;   // { finish } — Reminder sound dialog (Decision 359)
let sdFsRefresh = null;      // re-checks the full-screen option of the open reminder form when the app comes back (Decision 444)
document.addEventListener('visibilitychange', () => { if (!document.hidden && sdFsRefresh) sdFsRefresh(); });
let activeLocProv = null;    // { finish } — map provider dialog (Decision 345)
let activeMoney = null;      // { finish, leave, isVault } — Money form or another Money dialog
// Unsaved-work rule (Decision 133): Back and every Cancel ask this before dropping changes. Resolves true to discard.
function askDiscard() {
  return askYesNo({ title: tap('js.app.discard_changes_title'), text: tap('js.app.discard_changes_text'), yes: tap('js.app.discard_yes'), no: tap('js.app.discard_keep_editing') });
}
// Everything typed or chosen inside a dialog, as one string. Taken when it opens and compared on leave.
function formState(el) {
  if (!el) return '';
  const vals = Array.from(el.querySelectorAll('input, select, textarea')).map((i) => (i.type === 'checkbox' || i.type === 'radio' ? String(i.checked) : i.value));
  const lists = Array.from(el.querySelectorAll('.rep-list')).map((l) => l.textContent);
  return JSON.stringify([vals, lists]);
}
// Both hooks refresh the Back button, which would otherwise stay dimmed or lit from before the dialog (Decision 132).
// leave() is Back and Cancel: closes at once when nothing changed, else asks Discard.
const moneyHooksFor = (isVault) => ({
  open: (finish) => {
    const dlg = ['count-dialog', 'money-dialog', 'statement-dialog', 'balance-dialog', 'mset-dialog', 'mp-dialog', 'acct-dialog', 'adj-dialog', 'addacct-dialog', 'cur-dialog', 'rem-dialog'].map((id) => document.getElementById(id)).find((d) => d && !d.classList.contains('hidden'));
    const snap = formState(dlg);
    activeMoney = { finish, isVault, leave: async () => { if (formState(dlg) === snap || await askDiscard()) finish(null); } };
    updateBackButtonState();
  },
  close: () => { activeMoney = null; updateBackButtonState(); },
  leave: () => (activeMoney ? activeMoney.leave() : undefined),
  locks: () => moneyLockCount // a lock closes the pop-up and the form under it; Back and Cancel close the pop-up only (Decision 713)
});
let moneyLockCount = 0;
const moneyHooks = moneyHooksFor(false);
const vaultMoneyHooks = moneyHooksFor(true); // a Vault lock closes this one; an app lock closes both

// Yes/No sheet. Resolves true on Yes, false on No, Back or a lock. One at a time; a second call returns false.
// explicitNo: the No button resolves 'no'; Back or a lock still resolves false, so a dismissal is never read as a choice.
// Advisory check when a secret is set (Decision 170): a weak one is shown with Use it or Change it. Resolves true to go on.
async function confirmStrength(kind, secret) {
  const w = weakness(kind, secret);
  return !w || askYesNo({ title: w.title, text: w.text, yes: tap('js.app.use_it'), no: tap('js.app.change_it') });
}

// extra: a third button, shown first, that resolves 'extra'.
function askYesNo({ title = tap('js.app.are_you_sure'), text = '', yes = tap('js.app.yes'), no = tap('js.app.no'), explicitNo = false, extra = '' } = {}) {
  if (activeYesNo) return Promise.resolve(false);
  return new Promise((resolve) => {
    const dlg = document.getElementById('yesno-dialog');
    document.getElementById('yesno-title').textContent = title;
    document.getElementById('yesno-text').textContent = text;
    document.getElementById('yesno-yes-btn').textContent = yes;
    document.getElementById('yesno-no-btn').textContent = no;
    const extraBtn = document.getElementById('yesno-extra-btn');
    extraBtn.textContent = extra;
    extraBtn.classList.toggle('hidden', !extra);
    document.getElementById('yesno-yes-btn').classList.toggle('secondary-btn', !!extra); // the first choice is the filled one
    const finish = (v) => {
      if (!activeYesNo) return;
      activeYesNo = null;
      dlg.classList.add('hidden');
      resolve(v);
    };
    document.getElementById('yesno-yes-btn').onclick = () => finish(true);
    extraBtn.onclick = () => finish('extra');
    document.getElementById('yesno-no-btn').onclick = () => finish(explicitNo ? 'no' : false);
    activeYesNo = { finish };
    dlg.classList.remove('hidden');
  });
}
// Single-field text sheet. Resolves the typed string, or null on Cancel, Back or a lock. The field is emptied on close.
function askText({ title = '', text = '', placeholder = '', initial = '', password = false, decimal = false, ok = tap('js.app.ok'), cancel = tap('js.app.cancel'), isVault = false, again = false, validate = null } = {}) {
  if (activeText) return Promise.resolve(null);
  return new Promise((resolve) => {
    const dlg = document.getElementById('text-dialog'), input = document.getElementById('text-input');
    document.getElementById('text-title').textContent = title;
    document.getElementById('text-text').textContent = text;
    document.getElementById('text-ok-btn').textContent = ok;
    document.getElementById('text-cancel-btn').textContent = cancel;
    setPasswordField(input, password);
    input.inputMode = decimal ? 'decimal' : 'text';
    input.placeholder = placeholder;
    input.value = initial;
    unflag(input); // no mark left over from the last time
    const second = document.getElementById('text-again'), secondRow = document.getElementById('text-again-row');
    unflag(second);
    second.value = '';
    second.placeholder = again ? tap('js.app.type_again') : '';
    if (again) setPasswordField(second, true);
    secondRow.classList.toggle('hidden', !again);
    // validate(value) returns a message to mark the box with and keep the dialog open, or null (Decision 780). A blank secret is marked too (788).
    const accept = () => { const msg = validate ? validate(input.value) : password && !input.value ? tap('js.field.secret_needed') : null; if (check([{ el: input, ok: !msg, msg }, ...(again && !msg ? [repeated('text-input', 'text-again')] : [])])) finish(input.value); };
    const finish = (v) => {
      if (!activeText) return;
      activeText = null;
      input.value = '';
      second.value = '';
      hidePasswords([input, second]);
      dlg.classList.add('hidden');
      updateBackButtonState();
      resolve(v);
    };
    document.getElementById('text-ok-btn').onclick = accept;
    document.getElementById('text-cancel-btn').onclick = () => finish(null);
    input.onkeydown = (e) => { if (e.key !== 'Enter') return; if (again) second.focus(); else accept(); };
    second.onkeydown = (e) => { if (e.key === 'Enter') accept(); };
    activeText = { finish, isVault };
    dlg.classList.remove('hidden');
    updateBackButtonState();
    setTimeout(() => input.focus(), 50);
  });
}
// One window for a secret change or a gate (Decision 204): labelled fields, an optional "use fingerprint instead" choice, one Submit.
// onSubmit(values) -> null done | string shown in the window | false stay open silently. onBio() -> null confirmed, continue |
// true confirmed, finish | string shown. After a confirmed fingerprint the fields in group "current" are hidden. Resolves true when
// finished, false on cancel, Back or a lock. Shares the text sheet's slot, so Back and every lock close it.
function openSecretForm({ title, text = '', fields, ok = tap('js.app.submit'), bioLabel = null, onBio = null, onSubmit, isVault = false }) {
  if (activeText) return Promise.resolve(false);
  return new Promise((resolve) => {
    const $ = (id) => document.getElementById(id);
    const dlg = $('secret-dialog'), fieldsEl = $('secret-fields'), status = $('secret-status');
    const okBtn = $('secret-ok-btn'), bioBtn = $('secret-bio-btn');
    $('secret-title').textContent = title;
    $('secret-text').textContent = text;
    okBtn.textContent = ok;
    okBtn.disabled = false; bioBtn.disabled = false; // the buttons are shared; a window never opens with the last one's busy state
    const say = (msg, isError) => { status.textContent = msg || ''; status.classList.toggle('warning-text', !!isError); };
    say('');
    fieldsEl.innerHTML = '';
    const inputs = [];
    for (const f of fields) {
      const row = document.createElement('div');
      row.className = 'secret-field';
      row.dataset.group = f.group || '';
      const cap = document.createElement('span');
      cap.textContent = f.label;
      const input = document.createElement('input');
      input.type = f.password === false ? 'text' : 'password';
      input.autocomplete = 'off';
      input.value = f.initial || '';
      input.setAttribute('aria-label', f.label);
      input.placeholder = f.placeholder || '';
      row.append(cap, input);
      fieldsEl.appendChild(row);
      inputs.push({ key: f.key, input, row, optional: !!f.optional });
    }
    bioBtn.textContent = bioLabel || tap('js.app.use_fingerprint');
    bioBtn.classList.toggle('hidden', !(bioLabel && onBio));
    let busy = false;
    const finish = (v) => {
      if (!activeText) return;
      activeText = null;
      fieldsEl.innerHTML = ''; // the typed values go with the inputs
      say('');
      dlg.classList.add('hidden');
      updateBackButtonState();
      resolve(v);
    };
    const run = async (fn) => {
      if (busy) return;
      busy = true; okBtn.disabled = true; bioBtn.disabled = true; say('');
      try { await fn(); } catch (e) { console.warn('secret form failed', e); say('That did not work. Nothing was changed.', true); }
      busy = false; okBtn.disabled = false; bioBtn.disabled = false;
    };
    const submit = () => run(async () => {
      // every blank box on screen is marked at once (Decision 789)
      if (!check(inputs.filter(({ row }) => !row.classList.contains('hidden')).map(({ input, optional }) => ({ el: input, ok: optional || !!input.value, msg: tap('js.field.secret_needed') })))) return;
      const values = {};
      for (const { key, input } of inputs) values[key] = input.value;
      const r = await onSubmit(values);
      if (r === null) finish(true);
      else if (typeof r === 'string') say(r, true);
    });
    okBtn.onclick = submit;
    bioBtn.onclick = () => run(async () => {
      const r = await onBio();
      if (r === true) { finish(true); return; }
      if (typeof r === 'string') { say(r, true); return; }
      for (const { row } of inputs) if (row.dataset.group === 'current') row.classList.add('hidden');
      bioBtn.classList.add('hidden');
      say(tap('js.app.bio_confirmed'));
    });
    $('secret-cancel-btn').onclick = () => finish(false);
    inputs.forEach(({ input }, i) => { input.onkeydown = (e) => { if (e.key === 'Enter') { if (i === inputs.length - 1) submit(); else inputs[i + 1].input.focus(); } }; });
    activeText = { finish: (v) => finish(v ? true : false), isVault };
    dlg.classList.remove('hidden');
    updateBackButtonState();
    setTimeout(() => { const first = inputs.find(({ row }) => !row.classList.contains('hidden')); if (first) first.input.focus(); }, 50);
  });
}
let activeEditor = null;     // { finish, requestBack, isVault }
let activeExplorer = null;   // { finish, back, isVault } — File explorer screen (Decisions 206, 207)
let activePhone = null;      // { finish, back, isVault } — Gallery > Phone browser (Decision 316)
let activeViewer = null;     // { finish, back, isVault } — entry viewer shell (Decision 92); back honours the viewer's guard
let overlayAbortCount = 0;   // bumped when a lock force-closes overlays, so capture loops stop instead of reopening the editor

// vaultOnly: Vault lock closes only Vault overlays; app lock closes everything. Both resolve null.
function dismissOverlays(vaultOnly = false) {
  for (const s of draftSources) if (!vaultOnly || s.isVault) { s.locked = true; s.flush().catch(() => {}); } // before the dialogs close (Decision 189)
  if (undoState && (!vaultOnly || undoState.isVault)) hideToast(); // no Undo button on the lock screen or after a Vault lock
  if (activeYesNo) activeYesNo.finish(false);
  if (activeTrashPreview && (!vaultOnly || activeTrashPreview.isVault)) activeTrashPreview.close(); // the opened content is dropped
  if (activeText && (!vaultOnly || activeText.isVault)) activeText.finish(null); // clears the typed value too
  if (activeCompose && (!vaultOnly || activeCompose.isVault)) activeCompose.finish(null);
  if (activeCoords && (!vaultOnly || activeCoords.isVault)) activeCoords.finish(null); // clears the pasted text too
  if (activeLocSource && (!vaultOnly || activeLocSource.isVault)) activeLocSource.finish(null);
  if (activeLocFix && (!vaultOnly || activeLocFix.isVault)) activeLocFix.finish(null); // a pending fix is dropped, nothing saved
  if (activeLocProv && !vaultOnly) activeLocProv.finish(); // nothing typed is saved
  if (activeRemSound && !vaultOnly) activeRemSound.finish();
  closeTagPicker(); // it may list Vault tags
  if (!vaultOnly) { closeTagsPage(); closeHelpPage(); closeSetPages(); }
  if (activeMoney && (!vaultOnly || activeMoney.isVault)) { moneyLockCount++; activeMoney.finish(null); } // a Vault lock leaves a Home form alone
  const hadAny = (activeSaveDialog && (!vaultOnly || activeSaveDialog.isVault)) || (activeEditor && (!vaultOnly || activeEditor.isVault)) || (activeViewer && (!vaultOnly || activeViewer.isVault));
  if (hadAny) overlayAbortCount++;
  if (activeImgEdit && (!vaultOnly || activeImgEdit.isVault)) activeImgEdit.finish();
  if (activeSaveDialog && (!vaultOnly || activeSaveDialog.isVault)) activeSaveDialog.finish(null);
  if (activeEditor && (!vaultOnly || activeEditor.isVault)) activeEditor.finish(null);
  if (activeExplorer && (!vaultOnly || activeExplorer.isVault)) activeExplorer.finish(); // the listing is dropped with the screen
  if (activePhone && (!vaultOnly || activePhone.isVault)) activePhone.finish(); // the thumbnails are dropped with it
  if (activeViewer && (!vaultOnly || activeViewer.isVault)) activeViewer.finish();
}

// Resolves { name, tags, description, mode } or null (cancelled). An untouched Save returns the default
// name, no tags, no description. count > 1 shows the naming switch: mode 'own' (each file keeps its own
// name; name is null) or 'number' (one common name, numbered).
function openSaveDialog({ heading = 'Save', defaultName = '', name, tags = [], description = '', isVault = false, count = 1, discardLabel = null, reminder = null, draft = null, notes = true, tagsShown = true } = {}) {
  return new Promise(async (resolve) => {
    const $ = (id) => document.getElementById(id);
    const dlg = $('save-dialog'), nameEl = $('sd-name'), descEl = $('sd-desc'), modeEl = $('sd-mode');
    let known = [];
    try { known = await listKnownTags(db, listTagsForScope, isVault); } catch { known = []; }
    // The one tag control (Decisions 587 to 589): chosen tags, input with + and the saved-tags button, suggestions.
    const tagCtl = createTagControl($('sd-tags'), { max: MAX_TAGS, selected: tags, getKnown: () => known, toast, onChange: () => { if (draft) draft.touch(); } });
    $('sd-notes').classList.toggle('hidden', !notes); // Money keeps its Tags and Notes on its own form (Decisions 589, 590)
    $('sd-tags').classList.toggle('hidden', !tagsShown);
    let mode = 'own';

    // Reminder block (Decision 92): when + repeat live in the same dialog, so a reminder is saved in one step too.
    const remEl = $('sd-reminder'), whenEl = $('sd-when'), repeatEl = $('sd-repeat');
    const pad = (n) => String(n).padStart(2, '0');
    const toLocalInput = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
    remEl.classList.toggle('hidden', !reminder);
    // This reminder's own sound and vibration (Decision 363). undefined: untouched; null: follows all reminders; object: its own.
    let alertStage;
    const alertRow = $('sd-alert'), alertBtn = $('sd-alert-btn');
    const alertNow = () => (alertStage !== undefined ? alertStage : (reminder && reminder.id ? getReminderAlert(reminder.id) : null));
    const paintAlert = () => { alertBtn.querySelector('.sd-alert-text').textContent = alertSummary(alertNow()); };
    alertRow.classList.toggle('hidden', !reminder || !window.ArklySound);
    // Full-screen reminders off: offered here, while the reminder is made; hidden once on (Decision 444).
    const fsRow = $('sd-fs'), fsOff = () => !!(window.ArklySound && typeof window.ArklySound.canFullScreen === 'function' && !window.ArklySound.canFullScreen());
    sdFsRefresh = () => fsRow.classList.toggle('hidden', !reminder || !fsOff());
    sdFsRefresh();
    $('sd-fs-btn').onclick = () => { try { beginPickerLaunch(); window.ArklySound.openFullScreenSettings(); } catch { /* nothing to open */ } };
    if (reminder) {
      paintAlert();
      alertBtn.onclick = async () => {
        if (activeRemSound) return;
        const r = await openSoundDialog({ toast, reminder: { initial: alertNow() }, register: (h) => { activeRemSound = h; updateBackButtonState(); } });
        if (r) { alertStage = r.cfg; paintAlert(); if (draft) draft.touch(); }
      };
    }
    if (reminder) {
      const start = reminder.fire_at || (() => { const d = new Date(Date.now() + 60 * 60 * 1000); d.setMinutes(0, 0, 0); return d.getTime(); })();
      whenEl.value = toLocalInput(start);
      repeatEl.value = reminder.repeat_rule || '';
      $('sd-presets').querySelectorAll('button').forEach((b) => { b.onclick = () => {
        const d = new Date();
        if (b.dataset.preset === 'hour') { d.setTime(Date.now() + 60 * 60 * 1000); d.setMinutes(0, 0, 0); }
        else if (b.dataset.preset === 'tonight') { d.setHours(20, 0, 0, 0); if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1); }
        else { d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); }
        whenEl.value = toLocalInput(d.getTime());
        if (draft) draft.touch();
      }; });
    }

    $('sd-heading').textContent = heading;
    descEl.value = description || '';
    $('sd-cancel-btn').textContent = discardLabel || tap('js.app.cancel');

    const applyMode = () => {
      modeEl.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
      const own = count > 1 && mode === 'own';
      nameEl.disabled = own;
      nameEl.value = own ? '' : (name ?? defaultName);
      nameEl.placeholder = own ? tap('js.app.each_file_own_name') : defaultName;
    };
    modeEl.classList.toggle('hidden', count <= 1);
    modeEl.querySelectorAll('button').forEach((b) => { b.onclick = () => { mode = b.dataset.mode; applyMode(); }; });
    applyMode();

    // Draft (Decision 189): the dialog's fields, kept while it is open. Typing, choosing and the date pickers raise input/change.
    dlg.oninput = dlg.onchange = draft ? () => draft.touch() : null;
    const detach = draft ? draft.attach('save', () => ({
      name: nameEl.value, description: descEl.value, tags: tagCtl.get(), newTag: tagCtl.typed(),
      when: reminder ? whenEl.value : '', repeat: reminder ? repeatEl.value : ''
    })) : null;
    const finish = (result) => {
      if (detach) detach();
      dlg.classList.add('hidden');
      document.activeElement?.blur?.();
      activeSaveDialog = null;
      updateBackButtonState();
      resolve(result);
    };
    unflag(whenEl); // no mark left over from the last time
    repeatEl.onchange = () => unflag(whenEl); // assigned, so one handler per opening; a repeating reminder may start in the past
    $('sd-save-btn').onclick = () => {
      tagCtl.commitTyped(); // a tag typed but not yet added still counts, when there is room
      const typed = nameEl.value.trim();
      const own = count > 1 && mode === 'own';
      const result = {
        name: own ? null : (typed || defaultName),
        tags: tagCtl.get().slice(0, MAX_TAGS),
        description: notes ? descEl.value.trim() : String(description || '').trim(),
        mode: count > 1 ? mode : 'single'
      };
      if (reminder) {
        let fireAt = new Date(whenEl.value).getTime();
        if (!check([{ el: whenEl, ok: !isNaN(fireAt), msg: tap('js.app.pick_date_time') }])) return; // Decision 779
        // The picker works in whole minutes. Unchanged to the minute means unchanged: keep the stored value exactly,
        // so a reminder created from typed text (which may carry seconds) is not treated as rescheduled.
        const unchanged = reminder.fire_at && Math.floor(fireAt / 60000) === Math.floor(reminder.fire_at / 60000);
        if (unchanged) fireAt = reminder.fire_at;
        // A past time is only refused when it is a new choice: re-saving an already-fired reminder unchanged is fine.
        if (!check([{ el: whenEl, ok: !!repeatEl.value || fireAt > Date.now() || !!unchanged, msg: tap('js.app.pick_future_time') }])) return;
        result.fire_at = fireAt;
        result.repeat_rule = repeatEl.value || null;
        if (alertStage !== undefined) result.alert = alertStage;
      }
      finish(result);
    };
    // Capture dialogs (Discard) ask Yes/No before dropping the take; Cancel and Back to editing leave at once.
    // Edit dialogs ask only when a field changed since opening (Decision 133).
    const snap = () => JSON.stringify([nameEl.value, descEl.value, tagCtl.get(), tagCtl.typed(), whenEl ? whenEl.value : '', repeatEl ? repeatEl.value : '']);
    const startSnap = snap();
    const requestLeave = async () => {
      if (discardLabel === tap('js.app.rec_discard')) {
        const yes = await askYesNo({ title: tap('js.app.discard_title'), text: tap('js.app.discard_nothing_saved'), yes: tap('js.app.discard_yes'), no: tap('js.app.discard_no') });
        if (yes) finish(null);
        return;
      }
      if (snap() === startSnap || await askDiscard()) finish(null);
    };
    $('sd-cancel-btn').onclick = requestLeave;
    activeSaveDialog = { finish, isVault, requestLeave };
    dlg.classList.remove('hidden');
    updateBackButtonState();
  });
}

// One import of the editor module, kept; a failed load is retried at the next open.
let codeEditorModule = null;
const loadCodeEditor = () => (codeEditorModule ||= import('./codeeditor.js').catch((e) => { codeEditorModule = null; throw e; }));
setTimeout(() => (window.requestIdleCallback || ((f) => f()))(() => loadCodeEditor().catch(() => {})), 3000); // loaded before the first open: the editor then opens with its body ready

// The note editor: the code editor in note mode (Decision 292). The screen opens at once; the editor attaches when its module loads.
// Resolves when the person leaves. Saving does not close it (Decision 302): Save is enabled only while there are changes, calls
// session.onSave(text) and, when that returns true, the text counts as saved and Save is disabled again until the next change.
// session (the caller's, and changed by it after the first save of a new note): { title, persist, clear, onSave, onRename }.
// persist(text) / clear() (Decision 177): while typing and when the editor closes with unsaved changes by any route except an
// explicit discard, the text goes to persist; a clean close or a discard calls clear. The next unlock commits what persist stored.
// onRename(text): the Save dialog with name, tags and description; returns true when the title changed.
// text: the note as stored: its words, then its styles when it has any (notestyle.js).
// A note already on view in the pane is saved and leaves, then this one arrives (Decision 458); otherwise as before.
let editorSwapBusy = false;
async function openTextEditor(opts = {}) {
  if (!('swapDir' in opts)) { activeNoteId = null; markActiveNote(); } // a new note is not in the list yet
  const prior = activeEditor;
  if (prior && prior.release && npOn()) {
    if (editorSwapBusy) return null;
    editorSwapBusy = true;
    try { await prior.release(opts.swapDir || 'r'); } finally { editorSwapBusy = false; }
  }
  return openTextEditorCore(opts);
}
function openTextEditorCore({ text: stored = '', isVault = false, session, nav = null, swapDir = 'r' } = {}) {
  return new Promise((resolve) => {
    let { text, spans } = splitNoteStyle(stored);
    let swipeCtl = null;
    const $ = (id) => document.getElementById(id);
    const screen = $('editor-screen'), host = $('editor-host'), bar = $('editor-tools'), nameEl = $('editor-name'), micBtn = $('editor-mic-btn');
    const raw = () => joinNoteStyle(ed.getValue(), ed.getFormat(), { title: nameEl.value, named: !!session.named }); // what is stored and drafted
    let ed = null, closed = false, dirty = false, saving = false, pending = false, saveTimer = null, draftTimer = null, countTimer = null, findBtn = null, floatCleanup = () => {};
    const saveDraft = () => { clearTimeout(draftTimer); draftTimer = null; if (session.persist && ed) Promise.resolve(session.persist(raw())).catch(() => {}); };
    const onHide = () => { if (document.hidden) stopDictation(); if (document.hidden && dirty) { flush(); saveDraft(); } }; // backgrounded: store now, the app may be closed next
    document.addEventListener('visibilitychange', onHide);
    $('editor-title').textContent = session.title;
    host.replaceChildren(); bar.replaceChildren();
    const renameBtn = $('editor-rename-btn');
    renameBtn.onclick = async () => {
      if (!session.onRename) return;
      let changed = false;
      try { changed = await session.onRename(ed ? raw() : stored); } catch (err) { toast(tap('js.app.could_not_rename', { reason: err.message || err })); }
      if (changed && !closed) { $('editor-title').textContent = session.title; nameEl.value = session.titleText; touch(); }
    };
    const countLine = (v, rows) => { // rows: the lines as numbered beside the text
      const words = v.trim() ? v.trim().split(/\s+/).length : 0;
      return `${words} word${words === 1 ? '' : 's'} · ${v.length} characters · ${rows} line${rows === 1 ? '' : 's'}`;
    };
    const updateCount = () => {
      const v = ed ? ed.getValue() : text;
      $('editor-count').textContent = countLine(v, ed ? ed.rowCount() : v.split('\n').length);
    };
    updateCount();
    const finish = (discarded = false, keep = false) => { // keep: the pane stays on view for the next note
      stopDictation(); if (panel) panel.destroy();
      if (swipeCtl) { swipeCtl.detach(); swipeCtl = null; }
      window.removeEventListener('resize', caretSoon); if (window.visualViewport) window.visualViewport.removeEventListener('resize', caretSoon);
      if (closed) return;
      closed = true;
      document.removeEventListener('visibilitychange', onHide);
      clearTimeout(draftTimer); clearTimeout(countTimer); clearTimeout(saveTimer);
      if (!discarded) { if (dirty) saveDraft(); else if (session.clear) Promise.resolve(session.clear()).catch(() => {}); } // lock, screen-off: keep the text
      if (ed) { ed.destroy(); ed = null; } // the text leaves the page with the editor
      bar.replaceChildren(); floatCleanup();
      if (!keep) { screen.classList.add('hidden'); clearPaneFx(); clearTimeout(screen._npT); screen._npT = setTimeout(() => screen.classList.remove('np-pane'), 450); } // np-pane stays while the exit plays
      activeEditor = null;
      updateBackButtonState();
      resolve(null);
    };
    // Every change is saved at once (Decision 407): a change is written 0.3 s after the last one, on Back, and when the app is hidden.
    const touch = () => { pending = true; dirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(flush, 300); };
    const flush = async () => {
      clearTimeout(saveTimer); saveTimer = null;
      if (!pending || !ed) return true;
      if (saving) { saveTimer = setTimeout(flush, 120); return false; }
      saving = true; pending = false;
      const doc = ed.view.state.doc, fmt = ed.getFormat();
      const rawNow = joinNoteStyle(doc.toString(), fmt, { title: nameEl.value, named: !!session.named });
      let ok = false;
      try { ok = await session.autoSave(rawNow, doc.toString(), nameEl.value); } catch (err) { toast(tap('js.app.could_not_save', { reason: err.message || err })); }
      saving = false;
      if (!ok) pending = true; // kept: the next change retries, and leaving stores a draft
      if (closed || !ed) return ok;
      if (ok) { ed.markClean(doc, fmt); $('editor-title').textContent = session.title; }
      dirty = pending;
      return ok;
    };
    const settle = async () => { // Back: the last change is written before the editor leaves
      clearTimeout(saveTimer); saveTimer = null;
      for (let i = 0; saving && i < 100; i++) await new Promise((r) => setTimeout(r, 50));
      return flush();
    };
    // The parts of the page that make up the note on view: they leave and arrive as one when the pane switches notes (Decision 458).
    const paneEls = () => [$('editor-title'), bar, nameEl, host, $('editor-count')];
    const PANE_FX = ['np-out-l', 'np-out-r', 'np-in-l', 'np-in-r'];
    const clearPaneFx = () => paneEls().forEach((n) => n && n.classList.remove(...PANE_FX));
    const requestBack = async () => { // Back closes the dictation panel first; in the pane, Back leaves the Notes folder
      if (panel && panel.isOpen()) { panel.close(); return; }
      const inPane = screen.classList.contains('np-pane'), vaultPane = screen.dataset.np === 'vault';
      await settle();
      if (closed) return;
      finish();
      if (inPane) { if (vaultPane) closeVaultFolder(); else closeFolder(); }
    };
    const release = async (dir) => { // another note is opening in the pane: save this one, let it leave, then give way
      if (closed) return;
      stopDictation();
      await settle();
      if (closed) return;
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        paneEls().forEach((n) => n.classList.add(dir === 'l' ? 'np-out-r' : 'np-out-l'));
        await new Promise((r) => setTimeout(r, 110)); // the old note has faded; the new one arrives after this gap
      }
      if (!closed) finish(false, true);
    };
    $('editor-back-btn').onclick = requestBack;
    // Mic (Decisions 408, 411, 412): opens the dictation panel at the bottom. Dictated text goes in at the cursor like typing, so the note
    // saves it like typing. The voice goes to Google's speech service while it runs (told once); not in the Vault, where a private
    // note's voice would leave the phone.
    let panel = null;
    const stopDictation = () => { if (panel) panel.close(); };
    const insertDictated = (t, { newline = false } = {}) => {
      if (!ed || closed || !t) return;
      const v = ed.view, sel = v.state.selection.main;
      const before = sel.from > 0 ? v.state.sliceDoc(sel.from - 1, sel.from) : '';
      const lead = before && !/\s/.test(before) ? ' ' : '';
      const add = lead + t + (newline ? '\n' : '');
      v.dispatch({ changes: { from: sel.from, to: sel.to, insert: add }, selection: { anchor: sel.from + add.length }, scrollIntoView: true, userEvent: 'input.type' });
      caretSoon();
    };
    // The line being dictated stays above the panel (Decision 413): the note keeps the focus (no keyboard unless the person taps the
    // text), its cursor stays visible, it has room to scroll above the panel, and it scrolls up when the cursor would sit under it.
    const caretClear = () => {
      if (!panel || !panel.isOpen() || !ed || closed) return;
      const v = ed.view, c = v.coordsAtPos(v.state.selection.main.head);
      if (!c) return;
      const limit = panel.element.getBoundingClientRect().top - 14;
      if (c.bottom > limit) v.scrollDOM.scrollTop += c.bottom - limit;
    };
    const caretSoon = () => { requestAnimationFrame(() => requestAnimationFrame(caretClear)); };
    const room = () => { if (ed && panel) ed.view.contentDOM.style.paddingBottom = panel.isOpen() ? `${Math.ceil(panel.element.getBoundingClientRect().height) + 16}px` : ''; };
    const unlockKeyboard = () => { if (ed && panel && panel.isOpen()) ed.view.contentDOM.removeAttribute('inputmode'); }; // tapping the text means typing
    let tapBound = false;
    const setDictating = (on) => {
      if (!ed) return;
      const dom = ed.view.contentDOM;
      if (on) {
        if (!tapBound) { ed.view.dom.addEventListener('pointerdown', unlockKeyboard, true); tapBound = true; }
        dom.setAttribute('inputmode', 'none'); dom.blur(); dom.focus({ preventScroll: true }); // focus (cursor) without the keyboard
        room(); caretSoon(); setTimeout(caretClear, 280);
      } else { dom.removeAttribute('inputmode'); room(); }
    };
    window.addEventListener('resize', caretSoon);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', caretSoon);
    if (speechPresent() && !isVault) {
      panel = createDictationPanel({
        host: screen, store: { get: metaGet, set: metaSet }, toast, onInsert: insertDictated,
        phoneTags: Array.from(navigator.languages || []),
        confirmFirstUse: async () => {
          if (await metaGet('dictation_notice', '') === '1') return true; // once: say plainly where the voice goes
          const yes = await askYesNo({ title: tap('js.app.dictation_title'), text: tap('js.app.dictation_text'), yes: tap('js.app.continue_btn'), no: tap('js.app.cancel') });
          if (yes !== true) return false;
          await metaSet('dictation_notice', '1');
          return true;
        },
        keepFocus: () => { if (ed && !closed && panel && panel.isOpen() && document.activeElement !== ed.view.contentDOM) ed.view.contentDOM.focus({ preventScroll: true }); },
        onResize: () => { room(); caretSoon(); },
        onOpenChange: (o) => { micBtn.classList.toggle('on', o); setDictating(o); }
      });
      micBtn.onclick = () => { if (ed) panel.toggle(); };
    }
    micBtn.classList.toggle('hidden', !panel);
    nameEl.value = session.titleText || '';
    nameEl.oninput = () => touch();
    nameEl.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); if (ed) ed.view.focus(); } };
    activeEditor = { finish: (r) => finish(r === true), requestBack, release, isVault };
    (async () => {
      let mod;
      try { mod = await loadCodeEditor(); }
      catch (e) { if (!closed) { toast(tap('js.app.editor_not_loaded')); finish(true); } return; }
      if (closed) return;
      // Shown only now: the body below is built in the same task, before the slide's first frame (Decision 400).
      const swapping = !screen.classList.contains('hidden'); // a note already on view in the pane has just left
      clearTimeout(screen._npT);
      screen.classList.toggle('np-pane', npOn());
      if (npOn()) screen.dataset.np = document.body.dataset.np || 'home'; else delete screen.dataset.np;
      if (swapping) { clearPaneFx(); paneEls().forEach((n) => n.classList.add(swapDir === 'l' ? 'np-in-l' : 'np-in-r')); setTimeout(clearPaneFx, 450); }
      screen.classList.remove('hidden');
      updateBackButtonState();
      let undoBtn, redoBtn;
      const sync = () => { undoBtn.disabled = !ed.canUndo(); redoBtn.disabled = !ed.canRedo(); };
      const mk = (host2, cls, html, label, fn) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = cls; b.innerHTML = html; b.title = label; b.setAttribute('aria-label', label);
        b.onmousedown = (e) => e.preventDefault(); // the tap keeps the keyboard up and the selection
        b.onclick = fn; host2.appendChild(b); return b;
      };
      let paintStyle = () => {};
      let findIsOpen = false, lastPopClose = 0; // one of Find and the panels is open at a time (Decision 438)
      const edOpts = (t, sp) => ({
        parent: host, text: t, spans: sp, name: '', kind: 'note', editable: true, ui: { askText: (o) => askText({ ...o, isVault }) },
        onFind: (open) => { findIsOpen = open; if (findBtn) findBtn.classList.toggle('on', open); },
        onRows: () => { clearTimeout(countTimer); countTimer = setTimeout(updateCount, 150); },
        onSelect: (inf) => paintStyle(inf),
        onChange: () => {
          touch(); sync();
          clearTimeout(countTimer); countTimer = setTimeout(updateCount, 150);
        }
      });
      ed = mod.createCodeEditor(edOpts(text, spans));
      // The list panel (Decision 414) opens under the tool row; a second tap, or a tap on the text, closes it.
      const pops = {};
      // While a panel is open over a selection, the phone's own Cut / Copy toolbar and handles and our colour bar are hidden (Decision 428):
      // the editor is blurred (the selection stays in the editor's state) and focused again when the last panel closes; the keyboard
      // comes back only if it was up.
      let selUi = null;
      const hideSelectionUi = () => {
        if (selUi || !ed || !ed.view.hasFocus) return; // a plain caret has its own handle, hidden the same way
        selUi = { kb: document.body.classList.contains('kb-open') };
        ed.view.contentDOM.blur();
        // A blurred editor keeps its text selected in the page, which the phone then treats as a plain text selection (its Copy / Share
        // toolbar and the handles). The page selection is cleared; the editor ignores that while unfocused and puts it back on focus (Decision 431).
        try { window.getSelection().removeAllRanges(); } catch { /* nothing to clear */ }
        floatBar.classList.add('hidden');
      };
      const restoreSelectionUi = () => {
        if (!selUi) return;
        const { kb } = selUi; selUi = null;
        if (!ed || closed) return;
        const cd = ed.view.contentDOM, prev = cd.getAttribute('inputmode');
        if (!kb) cd.setAttribute('inputmode', 'none'); // focus without raising the keyboard
        ed.view.focus();
        if (!kb) setTimeout(() => { if (prev === null) cd.removeAttribute('inputmode'); else cd.setAttribute('inputmode', prev); }, 400);
        placeFloat(ed.styleInfo());
      };
      const anyPopOpen = () => Object.values(pops).some((q) => !q.el.classList.contains('hidden'));
      // A panel fades out while it is still painted (class mx-out for 0.2 s); the next one arrives after the gap (panelmotion.css).
      const fadePop = (el) => { if (el.classList.contains('hidden')) return; el.classList.add('hidden', 'mx-out'); setTimeout(() => el.classList.remove('mx-out'), 200); };
      const closePops = (keepSelUi = false) => {
        for (const q of Object.values(pops)) { if (!q.el.classList.contains('hidden')) lastPopClose = Date.now(); fadePop(q.el); q.btn.classList.remove('on'); }
        if (keepSelUi !== true) restoreSelectionUi();
      };
      const makePop = (key, btn, html) => {
        const el = document.createElement('div');
        el.className = 'ev-pop hidden'; el.innerHTML = html;
        el.addEventListener('mousedown', (e) => { if (!e.target.closest('input')) e.preventDefault(); }); // the selection stays
        screen.appendChild(el); pops[key] = { el, btn }; return el;
      };
      const togglePop = (key) => {
        const was = !pops[key].el.classList.contains('hidden');
        const swap = anyPopOpen() || findIsOpen; // something is leaving: the new one arrives after it, never over it
        closePops(true);
        if (was) { restoreSelectionUi(); return; }
        if (findIsOpen && ed) ed.closeFind();
        const r = bar.getBoundingClientRect(), s = screen.getBoundingClientRect();
        pops[key].el.style.top = `${Math.round(r.bottom - s.top + 6)}px`;
        pops[key].el.classList.toggle('mx-after', swap);
        pops[key].el.classList.remove('hidden', 'mx-out'); pops[key].btn.classList.add('on');
        hideSelectionUi();
      };
      // First tool (Decision 422): three lines; opens a panel with the two switches that were separate buttons, Text Wrap and Ruled Lines
      // (ruled lines kept in meta, note_ruled). The text size is by pinch.
      const RULED = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3.5" width="16" height="17" rx="3"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>';
      const LINES = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
      const TABIC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h11M11 7.5l4.5 4.5-4.5 4.5M20 6v12"/></svg>';
      const viewBtn = mk(bar, 'ev-tool ev-ico', LINES, tap('js.app.ed_wrap_ruled'), () => togglePop('view'));
      const viewPop = makePop('view', viewBtn, `<div class="ev-grid ev-grid2"><button type="button" class="ev-opt" data-v="wrap"><b>${iconSvg('wrap')}</b><span>${escapeHtml(tap('js.app.ed_text_wrap'))}</span></button><button type="button" class="ev-opt" data-v="ruled"><b>${RULED}</b><span>${escapeHtml(tap('js.app.ed_ruled_lines'))}</span></button></div>`);
      const wrapOpt = viewPop.querySelector('[data-v="wrap"]'), ruledOpt = viewPop.querySelector('[data-v="ruled"]');
      wrapOpt.classList.toggle('on', ed.isWrapped());
      viewPop.addEventListener('click', (e) => {
        const o = e.target.closest('[data-v]');
        if (!o || !ed) return;
        if (o.dataset.v === 'wrap') o.classList.toggle('on', ed.toggleWrap());
        else { const on = ed.setRuled(!ed.isRuled()); o.classList.toggle('on', on); metaSet('note_ruled', String(on)); }
      });
      metaGet('note_ruled', 'false').then((v) => { if (v === 'true' && ed && !closed) { ed.setRuled(true); ruledOpt.classList.add('on'); } });
      // Second tool (Decision 422): Tab, four spaces at the cursor, one more step on each tap.
      mk(bar, 'ev-tool ev-ico', TABIC, tap('js.app.ed_tab'), () => { if (ed) ed.insertTab(); });
      mk(bar, 'ev-tool ev-ico', iconSvg('goto'), tap('js.app.ed_goto'), () => ed.goTo());
      undoBtn = mk(bar, 'ev-tool ev-ico', iconSvg('undo'), tap('js.app.ed_undo'), () => { ed.undo(); sync(); });
      redoBtn = mk(bar, 'ev-tool ev-ico', iconSvg('redo'), tap('js.app.ed_redo'), () => { ed.redo(); sync(); });
      findBtn = mk(bar, 'ev-tool ev-ico', iconSvg('search'), tap('js.app.ed_find_replace'), () => { // a second tap closes it; a panel that is open leaves first
        const since = Date.now() - lastPopClose, wait = anyPopOpen() ? 110 : since < 200 ? Math.max(0, 110 - since) : 0;
        if (anyPopOpen()) closePops();
        if (wait) setTimeout(() => { if (ed && !closed) ed.find(); }, wait); else ed.find();
      });
      const listBtn = mk(bar, 'ev-tool ev-ico', iconSvg('list'), tap('js.app.ed_list'), () => togglePop('list'));
      const LISTS = [
        [tap('js.app.ed_bullets'), [['dot', '\u2022', tap('js.app.ed_dots')], ['circle', '\u25CB', tap('js.app.ed_circles')], ['square', '\u25AA', tap('js.app.ed_squares')], ['arrow', '\u2192', tap('js.app.ed_arrows')], ['dash', '\u2013', tap('js.app.ed_dashes')], ['check', '\u2713', tap('js.app.ed_checks')]]],
        [tap('js.app.ed_numbered'), [['num', '1.', tap('js.app.ed_numbers')], ['romanS', 'i.', tap('js.app.ed_roman_small')], ['romanB', 'I.', tap('js.app.ed_roman_big')], ['alphaS', 'a.', tap('js.app.ed_letters_small')], ['alphaB', 'A.', tap('js.app.ed_letters_big')]]]
      ];
      // Indentation (Decision 421): chosen once, kept (list_indent) and used by the next list that is applied; choosing it also re-indents the
      // list points already in the selection. Default None.
      const IND_ICON = { origin: 'M9 4h12M3 8h18M3 12h12', full: 'M9 4h12M9 8h12M9 12h8', none: 'M3 4h18M3 8h18M3 12h12' };
      const INDENTS = [['origin', tap('js.app.ed_ind_origin')], ['full', tap('js.app.ed_ind_full')], ['none', tap('js.app.ed_ind_none')]];
      let listIndent = 'none';
      const indentHtml = `<div class="ev-pop-h">${escapeHtml(tap('js.app.ed_indentation'))}</div><div class="ev-grid">${INDENTS.map(([k, n]) => `<button type="button" class="ev-opt" data-ind="${k}"><b><svg viewBox="0 0 24 16" aria-hidden="true"><path d="${IND_ICON[k]}"/></svg></b><span>${n}</span></button>`).join('')}</div>`;
      const listPop = makePop('list', listBtn, LISTS.map(([h, items]) => `<div class="ev-pop-h">${h}</div><div class="ev-grid">${items.map(([k, m, n]) => `<button type="button" class="ev-opt" data-k="${k}"><b>${m}</b><span>${n}</span></button>`).join('')}</div>`).join('') + indentHtml + `<button type="button" class="ev-opt ev-opt-wide" data-k="none"><span>${escapeHtml(tap('js.app.ed_no_list'))}</span></button>`);
      const paintIndent = () => listPop.querySelectorAll('[data-ind]').forEach((o) => o.classList.toggle('on', o.dataset.ind === listIndent));
      paintIndent();
      metaGet('list_indent', 'none').then((v) => { if (INDENTS.some(([k]) => k === v)) { listIndent = v; paintIndent(); } });
      listPop.addEventListener('click', (e) => {
        if (!ed) return;
        const ind = e.target.closest('[data-ind]');
        if (ind) { listIndent = ind.dataset.ind; metaSet('list_indent', listIndent); paintIndent(); ed.applyIndent(listIndent); return; } // the panel stays: a list style is picked next
        const b = e.target.closest('[data-k]');
        if (!b) return;
        ed.applyList(b.dataset.k, listIndent); closePops();
      });
      // Two fingers on the text change its size (Decisions 416 and 417): together smaller, apart larger, 10 to 42.
      let pz = null;
      const fdist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
      host.addEventListener('touchstart', (ev) => {
        if (ev.touches.length === 2 && ed) { const d = fdist(ev.touches); pz = d > 10 ? { d, s: ed.getSize().size } : null; if (pz) { closePops(); ev.preventDefault(); } } else if (ev.touches.length !== 2) pz = null;
      }, { passive: false });
      host.addEventListener('touchmove', (ev) => {
        if (!pz || ev.touches.length !== 2 || !ed) return;
        ev.preventDefault();
        const n = Math.round(pz.s * (fdist(ev.touches) / pz.d));
        if (n !== ed.getSize().size) ed.setSize(n);
      }, { passive: false });
      const pzEnd = (ev) => { if (ev.touches.length < 2) pz = null; };
      host.addEventListener('touchend', pzEnd); host.addEventListener('touchcancel', pzEnd);
      host.addEventListener('pointerdown', closePops, true);
      bar.addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (b && b !== listBtn && b !== viewBtn) closePops(); }, true);
      // Styles (Decision 309), in the same row: one colour of red, green, blue, and bold, italic, underline. Usable with text
      // selected only; a second tap on the one that is on removes it. With only a cursor they stay dimmed but show the style of the
      // character beside it. A copy floats under a selection near the top, where the system's menu would cover the tool row.
      const styleSets = [];
      const addStyleButtons = (into) => {
        const sw = {}, fm = {};
        for (const [k, name] of [['r', tap('js.app.ed_red_text')], ['g', tap('js.app.ed_green_text')], ['b', tap('js.app.ed_blue_text')]]) sw[k] = mk(into, 'ev-tool ns-dotbtn', `<span class="ns-dot ns-dot-${k}"></span>`, name, () => ed.toggleStyle('c', k));
        into.appendChild(Object.assign(document.createElement('span'), { className: 'ns-gap' }));
        for (const [k, h, name] of [['b', '<b>B</b>', tap('js.app.ed_bold')], ['i', '<i>I</i>', tap('js.app.ed_italic')], ['u', '<u>U</u>', tap('js.app.ed_underline')]]) fm[k] = mk(into, 'ev-tool ev-fmt', h, name, () => ed.toggleStyle(k));
        styleSets.push({ sw, fm });
      };
      bar.appendChild(Object.assign(document.createElement('span'), { className: 'ns-gap' }));
      addStyleButtons(bar);
      const floatBar = document.createElement('div');
      floatBar.className = 'ns-float hidden';
      screen.appendChild(floatBar);
      addStyleButtons(floatBar);
      floatCleanup = () => { floatBar.remove(); for (const q of Object.values(pops)) q.el.remove(); };
      const placeFloat = (inf) => {
        const v = ed && ed.view, { from, to } = v ? v.state.selection.main : { from: 0, to: 0 };
        const a = v && from !== to ? v.coordsAtPos(from) : null, b = a ? v.coordsAtPos(to) : null;
        if (anyPopOpen() || !a || !b || Math.min(a.top, b.top) - host.getBoundingClientRect().top > 120) { floatBar.classList.add('hidden'); return; }
        floatBar.classList.remove('hidden');
        floatBar.style.top = `${Math.max(a.bottom, b.bottom) + 44}px`; // under the selection handles
        floatBar.style.left = `${Math.max(8, (window.innerWidth - floatBar.offsetWidth) / 2)}px`;
      };
      paintStyle = (inf) => {
        for (const { sw, fm } of styleSets) {
          for (const k of Object.keys(sw)) { sw[k].disabled = !inf.has; sw[k].classList.toggle('on', inf.c === k); }
          for (const k of Object.keys(fm)) { fm[k].disabled = !inf.has; fm[k].classList.toggle('on', !!inf[k]); }
        }
        placeFloat(inf);
      };
      ed.view.scrollDOM.addEventListener('scroll', () => placeFloat(ed.styleInfo()), { passive: true });
      paintStyle(ed.styleInfo());
      ed.setEditing(true, !text); // keyboard up at once for a new note only
      sync();
      // Swipe to the next or previous note of the open folder (Decision 419): keyboard closed, dictation panel closed, no selection.
      // The note on screen is saved first (a failed save cancels the swipe). The neighbour is a ghost page with a read-only editor
      // built the same way as the live one; on release the live editor is swapped to the neighbour under the ghost.
      if (nav) {
        const countEl = $('editor-count');
        const bgOf = () => { for (let n = screen; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (c && c !== 'transparent' && !/,\s*0\)$/.test(c)) return c; } return '#fff'; };
        swipeCtl = attachNoteSwipe({
          screen,
          movers: () => [nameEl, host, countEl],
          canStart: () => !!ed && !closed && !(panel && panel.isOpen()) && !document.body.classList.contains('kb-open') && ed.view.state.selection.main.empty,
          has: (step) => nav.has(step),
          onStart: () => { closePops(); floatBar.classList.add('hidden'); },
          prepare: async (step) => {
            const id = nav.peek(step);
            if (id === null) return null;
            const [n, saved] = await Promise.all([nav.load(id), settle()]);
            if (!n || saved === false || closed || !ed) return null;
            const sr = screen.getBoundingClientRect(), nr = nameEl.getBoundingClientRect(), cr = countEl.getBoundingClientRect();
            const g = document.createElement('div');
            g.className = 'ev-ghostpage'; g.setAttribute('aria-hidden', 'true');
            g.style.cssText = `position:absolute;left:0;right:0;top:${nr.top - sr.top}px;height:${cr.bottom - nr.top}px;display:flex;flex-direction:column;background:${bgOf()};pointer-events:none;will-change:transform;transform:translateX(${step * screen.clientWidth}px)`;
            const gn = nameEl.cloneNode(false);
            gn.removeAttribute('id'); gn.removeAttribute('style'); gn.value = n.session.titleText || ''; gn.readOnly = true; gn.tabIndex = -1;
            const gh = document.createElement('div');
            gh.className = host.className;
            const gc = countEl.cloneNode(false);
            gc.removeAttribute('id'); gc.removeAttribute('style'); // a clone carries the live element's drag transform in its style attribute (Decision 420)
            g.append(gn, gh, gc);
            screen.appendChild(g);
            const m = splitNoteStyle(n.text);
            const ge = mod.createCodeEditor({ parent: gh, text: m.text, spans: m.spans, name: '', kind: 'note', editable: false, ui: { askText: async () => null } });
            if (ed.isRuled()) ge.setRuled(true);
            gc.textContent = countLine(m.text, ge.rowCount());
            return { el: g, data: n, dispose: () => ge.destroy() };
          },
          onCommit: (step, n) => {
            if (closed || !ed) return;
            try {
              const ruled = ed.isRuled(), old = session;
              clearTimeout(saveTimer); saveTimer = null; clearTimeout(draftTimer); draftTimer = null; clearTimeout(countTimer);
              if (old.clear) Promise.resolve(old.clear()).catch(() => {}); // saved already: no draft stays behind
              ed.destroy();
              session = n.session; stored = n.text; ({ text, spans } = splitNoteStyle(n.text));
              dirty = false; pending = false;
              nav.commit(n.id);
              $('editor-title').textContent = session.title;
              nameEl.value = session.titleText || '';
              ed = mod.createCodeEditor(edOpts(text, spans));
              if (ruled) ed.setRuled(true);
              ed.view.scrollDOM.addEventListener('scroll', () => placeFloat(ed.styleInfo()), { passive: true });
              ed.setEditing(true, false);
              updateCount(); sync(); paintStyle(ed.styleInfo());
            } catch (err) { toast(tap('js.app.could_not_open_note', { reason: err.message || err })); finish(true); }
          }
        });
      }
    })();
  });
}

// ---- Image thumbnails and zoom/pan (Phase 16 D, Decision 105) ----
// Thumbnails: longest side THUMB_PX, JPEG. Kept in this map for the session and as small files encrypted under the master key (Home,
// Decision 311; never a plain copy, Decision 162) or the Vault key (Decision 254), so a restart does not decode every image again.
// lockVault() empties the Vault ones from this map.
const THUMB_PX = 320;
const thumbMem = new Map(); // 'h:<id>' | 'v:<id>' -> data URL
function clearVaultThumbs() { for (const k of [...thumbMem.keys()]) if (k[0] === 'v') thumbMem.delete(k); }
let thumbActive = 0;
const thumbQueue = [];
function runThumbJob(job) { // two decodes at a time: full-size photos are large
  return new Promise((resolve, reject) => {
    thumbQueue.push(() => job().then(resolve, reject));
    pumpThumbs();
  });
}
function pumpThumbs() {
  while (thumbActive < 2 && thumbQueue.length) {
    const next = thumbQueue.shift();
    thumbActive++;
    next().finally(() => { thumbActive--; pumpThumbs(); });
  }
}
async function downscaleToDataUrl(blobUrl, maxSide) {
  const img = new Image();
  img.src = blobUrl;
  await img.decode();
  const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}
// A video's thumbnail is one frame near the start, drawn after a seek.
async function videoFrameToDataUrl(blobUrl, maxSide) {
  const v = document.createElement('video');
  v.muted = true; v.preload = 'auto'; v.playsInline = true;
  try {
    await new Promise((res, rej) => { // a codec the WebView cannot decode may fire neither event: give up, never block the queue
      const to = setTimeout(() => rej(new Error('Video not readable')), 8000);
      v.onloadeddata = () => { clearTimeout(to); res(); };
      v.onerror = () => { clearTimeout(to); rej(new Error('Video not readable')); };
      v.src = blobUrl;
    });
    if (v.duration > 0.5) {
      await new Promise((res) => { v.onseeked = res; setTimeout(res, 2000); v.currentTime = Math.min(1, v.duration / 4); });
    }
    const w = v.videoWidth, h = v.videoHeight;
    if (!w || !h) throw new Error('No picture in this video');
    const k = Math.min(1, maxSide / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d');
    g.drawImage(v, 0, 0, c.width, c.height);
    const px = g.getImageData(0, 0, c.width, c.height).data;
    let lit = 0;
    for (let i = 0; i < px.length; i += 4 * 61) lit += px[i] + px[i + 1] + px[i + 2];
    if (!lit) throw new Error('Blank frame'); // undecoded: the phone's own decoder is asked instead
    return c.toDataURL('image/jpeg', 0.72);
  } finally { v.removeAttribute('src'); v.load(); }
}
// The WebView cannot decode every video (long 4K clips, some codecs). The phone's own decoder can: the decrypted file goes to a
// short-lived cache file, the native side takes one frame, the file is deleted at once (Decision 320). One at a time.
let nativeThumbChain = Promise.resolve();
function nativeVideoThumb(blobUrl, item, px) {
  const run = async () => {
    const m = typeof window !== 'undefined' ? window.ArklyMedia : null;
    if (!m || !m.thumbFile) throw new Error('No video frame');
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const ext = String(item.extension || 'mp4').replace(/^\./, '');
    const rel = `thumbtmp/${item.id}.${ext}`;
    try {
      await Filesystem.rmdir({ path: 'thumbtmp', directory: Directory.Cache, recursive: true }).catch(() => {});
      const blob = await (await fetch(blobUrl)).blob();
      const STEP = 3 * 1024 * 1024;
      for (let off = 0; off < blob.size; off += STEP) {
        const data = await new Promise((ok, bad) => { const r = new FileReader(); r.onloadend = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => bad(r.error); r.readAsDataURL(blob.slice(off, off + STEP)); });
        if (off === 0) await Filesystem.writeFile({ path: rel, directory: Directory.Cache, data, recursive: true });
        else await Filesystem.appendFile({ path: rel, directory: Directory.Cache, data });
      }
      const uri = (await Filesystem.getUri({ path: rel, directory: Directory.Cache })).uri;
      const url = m.thumbFile(uri.replace(/^file:\/\//, ''), true, px);
      if (!url) throw new Error(m.thumbError() || 'No video frame');
      return url;
    } finally { await Filesystem.rmdir({ path: 'thumbtmp', directory: Directory.Cache, recursive: true }).catch(() => {}); }
  };
  const next = nativeThumbChain.then(run, run);
  nativeThumbChain = next.catch(() => {});
  return next;
}
// Home videos opened in the viewer stay decrypted in memory for a short while, so opening one again is instant (Decision 329).
// Home only: a Vault video is never kept. Cleared when the app goes to the background, when the app lock shows, and when the
// entry is moved or deleted from the viewer. Bounded by size and count; the oldest goes first.
const VIDEO_CACHE_BYTES = 256 * 1024 * 1024, VIDEO_CACHE_ITEMS = 3;
const videoCache = new Map(), videoKept = new Set(), videoPending = new Map();
const releaseUrl = (u) => { if (!videoKept.has(u)) URL.revokeObjectURL(u); }; // a kept URL belongs to the cache
function clearVideoCache(id) {
  for (const [k, v] of [...videoCache]) if (id === undefined || k === id) { videoKept.delete(v.url); URL.revokeObjectURL(v.url); videoCache.delete(k); }
}
async function homeVideoUrl(item, onProgress) {
  const hit = videoCache.get(item.id);
  if (hit) { videoCache.delete(item.id); videoCache.set(item.id, hit); return hit.url; }
  if (videoPending.has(item.id)) return videoPending.get(item.id);
  const p = (async () => {
    const row = item.file_path ? item : ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [item.id])).values || [])[0];
    if (!row) throw new Error('Video not found');
    const parts = await readEntryParts(row, onProgress);
    const bytes = parts.reduce((n, x) => n + x.length, 0);
    const url = URL.createObjectURL(new Blob(parts, { type: mimeTypeForVaultRow({ type: 'image', extension: row.extension }) }));
    if (bytes <= VIDEO_CACHE_BYTES) {
      videoCache.set(item.id, { url, bytes });
      videoKept.add(url);
      let total = 0;
      for (const v of videoCache.values()) total += v.bytes;
      for (const [k, v] of [...videoCache]) {
        if (k === item.id || (videoCache.size <= VIDEO_CACHE_ITEMS && total <= VIDEO_CACHE_BYTES)) continue;
        total -= v.bytes; videoKept.delete(v.url); URL.revokeObjectURL(v.url); videoCache.delete(k);
      }
    }
    return url;
  })().finally(() => videoPending.delete(item.id));
  videoPending.set(item.id, p);
  return p;
}
// Full-size blob URL for an image entry; the caller revokes it.
async function imageBlobUrl(item, isVault, onProgress) {
  if (isVault) return (await openVaultEntry(item.id, onProgress)).blobUrl;
  const row = item.file_path ? item : ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [item.id])).values || [])[0];
  if (!row) throw new Error('Image not found');
  return URL.createObjectURL(new Blob([await readEntryBytes(row)], { type: mimeTypeForVaultRow({ type: 'image', extension: row.extension }) }));
}
async function thumbFor(item, isVault) {
  const key = `${isVault ? 'v' : 'h'}:${item.id}`;
  const px = THUMB_PX;
  if (thumbMem.has(key)) return thumbMem.get(key);
  let dataUrl;
  const ref = isVault ? { id: item.id, filePath: ((getVaultIndex() || []).find((e) => e.id === item.id) || item).filePath || null } : null;
  if (isVault && privateSessionKey) { // stored thumbnail: no decode of the full image
    dataUrl = await getVaultThumb(db, privateSessionKey, ref);
    if (dataUrl && privateSessionKey) { thumbMem.set(key, dataUrl); return dataUrl; }
  }
  if (!isVault) { // stored thumbnail (Decision 311): no decode of the full file after a restart
    dataUrl = await getHomeThumb(item.id, item.file_path || null);
    if (dataUrl) { thumbMem.set(key, dataUrl); return dataUrl; }
  }
  const url = await imageBlobUrl(item, isVault);
  try {
    if (isVideoExt(item.extension)) {
      try { dataUrl = await videoFrameToDataUrl(url, px); } catch { dataUrl = await nativeVideoThumb(url, item, px); }
    } else dataUrl = await downscaleToDataUrl(url, px);
  } finally { URL.revokeObjectURL(url); }
  if (isVault && !privateSessionKey) throw new Error(tap('js.move.vault_locked')); // locked while decoding: keep nothing
  thumbMem.set(key, dataUrl);
  if (isVault) putVaultThumb(db, privateSessionKey, ref, dataUrl).catch(() => {});
  else putHomeThumb(item.id, item.file_path || null, dataUrl).catch(() => {});
  return dataUrl;
}
// A thumbnail only when it is already made (memory or the stored one); never decodes the file.
async function cachedThumb(item, isVault) {
  const key = `${isVault ? 'v' : 'h'}:${item.id}`;
  if (thumbMem.has(key)) return thumbMem.get(key);
  try {
    if (isVault) {
      if (!privateSessionKey) return '';
      const ref = { id: item.id, filePath: ((getVaultIndex() || []).find((e) => e.id === item.id) || item).filePath || null };
      return (await getVaultThumb(db, privateSessionKey, ref)) || '';
    }
    return (await getHomeThumb(item.id, item.file_path || null)) || '';
  } catch { return ''; }
}
let thumbObserver = null;
// Fills a grid of .thumb-tile[data-id] as tiles scroll into view.
function loadThumbsInto(container, items, isVault) {
  if (thumbObserver) thumbObserver.disconnect();
  const byId = new Map(items.map((i) => [i.id, i]));
  const load = async (tile) => {
    const item = byId.get(tile.dataset.id);
    if (!item) return;
    try {
      const src = await runThumbJob(async () => (tile.isConnected ? thumbFor(item, isVault) : null));
      if (src && tile.isConnected) tile.innerHTML = `<img src="${src}" alt="" draggable="false">`;
    } catch { /* tile keeps its placeholder */ }
  };
  thumbObserver = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { thumbObserver.unobserve(e.target); load(e.target); }
  }, { rootMargin: '200px' });
  container.querySelectorAll('.thumb-tile, .row-thumb').forEach((t) => thumbObserver.observe(t));
}
function thumbGridHtml(items, cols = DEFAULT_COLS, dateOf = null) {
  const dense = cols >= 7 ? 2 : cols >= 5 ? 1 : 0;
  return `<div class="thumb-grid" style="--cols:${cols}" data-cols="${cols}" data-dense="${dense}">${groupedHtml(items, dateOf, (i) => `<button type="button" class="thumb-tile${isVideoExt(i.extension) ? ' is-video' : ''}" data-id="${escapeHtml(i.id)}" data-type="${escapeHtml(i.type || 'image')}" data-ext="${escapeHtml(i.extension || '')}" aria-label="${escapeHtml(i.label)}">${iconSvg(isVideoExt(i.extension) ? 'play' : 'image')}</button>`)}</div>`;
}

// Pinch, drag and double-tap on one image inside a stage. At scale 1 a horizontal drag is a swipe (onSwipe(+1|-1)).
const ZOOM_MAX = 6, ZOOM_DOUBLE = 2.5, SLIDE_MS = 240; // SLIDE_MS: a swipe slides the picture off and the next one in
const SWIPE_EASE = 'cubic-bezier(0.3, 0.4, 0.35, 1)'; // starts at about the finger's speed (slope 4/3), stops softly (Decision 404)
function clampPan(tx, ty, scale, stage, img) {
  const mx = Math.max(0, (img.clientWidth * scale - stage.clientWidth) / 2);
  const my = Math.max(0, (img.clientHeight * scale - stage.clientHeight) / 2);
  return [Math.min(mx, Math.max(-mx, tx)), Math.min(my, Math.max(-my, ty))];
}
// carousel (optional, Decision 361): { gap, has(step), drag(dx), commit(step, ms, ease), cancel() }. While a swipe is dragged the
// neighbouring picture sits beside this one and follows the finger; on release both slide together, so there is no empty frame.
function attachZoomPan(stage, img, { onSwipe = null, canSwipe = null, onActivity = null, carousel = null } = {}) {
  let scale = 1, tx = 0, ty = 0, swipeDx = 0, leaving = false, vx = 0, lastT = 0, lastX = 0; // vx: finger speed in px/ms
  const pts = new Map();
  let pinch = null, lastTap = null, moved = false;
  const apply = (animate = false) => {
    img.style.transition = animate ? 'transform 0.18s ease-out' : 'none';
    img.style.transform = `translate(${tx + swipeDx}px, ${ty}px) scale(${scale})`;
  };
  const rect = () => stage.getBoundingClientRect();
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const mid = () => { const [a, b] = [...pts.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const down = (e) => {
    if (leaving) return;
    stage.setPointerCapture?.(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
    moved = false;
    vx = 0; lastT = performance.now(); lastX = e.clientX;
    if (pts.size === 2) pinch = { d: dist(), scale, m: mid(), tx, ty };
    if (onActivity) onActivity();
  };
  const move = (e) => {
    const p = pts.get(e.pointerId);
    if (!p || leaving) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (Math.abs(e.clientX - p.sx) + Math.abs(e.clientY - p.sy) > 8) moved = true;
    if (pts.size === 2 && pinch) {
      scale = Math.min(ZOOM_MAX, Math.max(1, pinch.scale * (dist() / pinch.d)));
      const m = mid();
      [tx, ty] = clampPan(pinch.tx + (m.x - pinch.m.x), pinch.ty + (m.y - pinch.m.y), scale, stage, img);
      apply();
    } else if (pts.size === 1) {
      if (scale > 1) { [tx, ty] = clampPan(tx + dx, ty + dy, scale, stage, img); apply(); }
      else if (Math.abs(e.clientX - p.sx) > Math.abs(e.clientY - p.sy)) {
        swipeDx = e.clientX - p.sx; apply();
        const now = performance.now();
        vx = vx * 0.6 + ((e.clientX - lastX) / Math.max(1, now - lastT)) * 0.4;
        lastT = now; lastX = e.clientX;
        if (carousel) carousel.drag(swipeDx);
      }
    }
    if (onActivity) onActivity();
  };
  const up = (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (pts.size === 1 && scale > 1) { const [q] = pts.values(); q.sx = q.x; q.sy = q.y; } // finger left after a pinch: keep panning
    if (pts.size > 0) return;
    if (scale < 1.02) { scale = 1; tx = ty = 0; }
    const dx = swipeDx;
    swipeDx = 0;
    const step = dx < 0 ? 1 : -1;
    const fling = !!carousel && Math.abs(dx) > 36 && Math.abs(vx) > 0.5 && Math.sign(vx) === Math.sign(dx); // a quick flick counts, however short
    if (scale === 1 && (Math.abs(dx) > stage.clientWidth * 0.2 || fling) && onSwipe && (!canSwipe || canSwipe(step))) {
      leaving = true; // the picture carries on off the screen from where the finger left it; the next one slides in
      if (carousel && carousel.has(step)) {
        const span = stage.clientWidth + carousel.gap;
        // The ease starts at 4/3 of the average speed, so the time that keeps the first frame near the finger's speed is 4/3 x distance / speed (Decision 404).
        const ms = Math.round(Math.min(420, Math.max(300, (4 / 3) * (span - Math.abs(dx)) / Math.max(Math.abs(vx), 0.8))));
        const ease = SWIPE_EASE;
        img.style.transition = `transform ${ms}ms ${ease}`;
        img.style.transform = `translate(${-step * span}px, 0px) scale(1)`;
        carousel.commit(step, ms, ease);
        setTimeout(() => onSwipe(step), ms + 16);
        return;
      }
      img.style.transition = `transform ${SLIDE_MS}ms ${SWIPE_EASE}`;
      img.style.transform = `translate(${dx < 0 ? -stage.clientWidth : stage.clientWidth}px, 0px) scale(1)`;
      setTimeout(() => onSwipe(step), SLIDE_MS);
      return;
    }
    if (carousel) carousel.cancel(); // not committed: the neighbour slides back out
    if (!moved) { // a tap: a second one close by is a double tap
      const now = Date.now();
      if (lastTap && now - lastTap.t < 300 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
        lastTap = null;
        if (scale > 1) { scale = 1; tx = ty = 0; }
        else {
          const r = rect();
          scale = ZOOM_DOUBLE;
          [tx, ty] = clampPan((r.left + r.width / 2 - e.clientX) * (scale - 1), (r.top + r.height / 2 - e.clientY) * (scale - 1), scale, stage, img);
        }
      } else lastTap = { t: now, x: e.clientX, y: e.clientY };
    }
    apply(true);
  };
  const cancel = (e) => { pts.delete(e.pointerId); pinch = null; swipeDx = 0; if (carousel) carousel.cancel(); if (!pts.size) apply(true); };
  stage.addEventListener('pointerdown', down);
  stage.addEventListener('pointermove', move);
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', cancel);
  return {
    reset() { scale = 1; tx = ty = 0; swipeDx = 0; pts.clear(); pinch = null; apply(false); },
    scale: () => scale,
    destroy() {
      stage.removeEventListener('pointerdown', down); stage.removeEventListener('pointermove', move);
      stage.removeEventListener('pointerup', up); stage.removeEventListener('pointercancel', cancel);
    }
  };
}

// ---- Audio player (Phase 16 C, Decision 103). Shared by the voice viewer and the recorder's review step.
// Plain <audio> on an in-memory blob URL: play/pause, scrub, speed. The caller owns the URL and revokes it.
const PLAYER_SPEEDS = [1, 1.25, 1.5, 2, 0.75];
// Playback output (Decision 283): speaker (default) or earpiece, one saved default for Home and Vault, and a choice per player.
// Earpiece goes through window.ArklyAudioRoute (scripts/patch-audioroute.js); the speaker needs no native call.
let voiceOutDefault = 'speaker';
function setAudioRoute(earpiece) {
  try { return !!(window.ArklyAudioRoute && window.ArklyAudioRoute.set(!!earpiece)); } catch { return false; }
}
function paintOutSeg(seg, value) {
  seg.querySelectorAll('button[data-out]').forEach((b) => b.classList.toggle('active', b.dataset.out === value));
}
const ICON_PLAY = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>';
const ICON_PAUSE = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>';
function formatClock(sec) {
  const s = Math.floor(isFinite(sec) && sec > 0 ? sec : 0);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
// fallbackMs: known length for containers that report none. onActivity: called while playing (keeps idle locks armed).
function createAudioPlayer(container, url, { fallbackMs = 0, onActivity = null, output = 'speaker' } = {}) {
  container.innerHTML = `<div class="audio-player">
    <button type="button" class="play-btn" aria-label="${tap('js.app.play')}">${ICON_PLAY}</button>
    <div class="player-track">
      <input type="range" class="scrub ark-range" min="0" max="1000" value="0" step="1" aria-label="${tap('js.app.seek')}">
      <div class="player-times"><span class="p-cur">0:00</span><span class="p-dur">0:00</span></div>
    </div>
    <button type="button" class="speed-btn secondary-btn" aria-label="${tap('js.app.playback_speed')}">1×</button>
  </div>
  <div class="seg out-seg" role="group" aria-label="${tap('js.app.play_through')}"><button type="button" data-out="speaker" class="active">${tap('js.app.speaker')}</button><button type="button" data-out="earpiece">${tap('js.app.earpiece')}</button></div>`;
  const q = (sel) => container.querySelector(sel);
  const playBtn = q('.play-btn'), scrub = q('.scrub'), cur = q('.p-cur'), dur = q('.p-dur'), speedBtn = q('.speed-btn');
  const audio = new Audio();
  audio.preload = 'metadata';
  let scrubbing = false, speedIdx = 0, dead = false;
  let out = output === 'earpiece' ? 'earpiece' : 'speaker', routed = false;
  const outSeg = q('.out-seg');
  paintOutSeg(outSeg, out);
  const useEarpiece = () => {
    if (setAudioRoute(true)) { routed = true; return; }
    toast(tap('js.app.earpiece_unavailable'));
    out = 'speaker'; paintOutSeg(outSeg, out);
  };
  const leaveEarpiece = () => { if (routed) { setAudioRoute(false); routed = false; } };
  const applyOutput = () => { if (out === 'earpiece') useEarpiece(); else leaveEarpiece(); };
  const length = () => (isFinite(audio.duration) && audio.duration > 0 ? audio.duration : fallbackMs / 1000);
  const paint = () => {
    const d = length();
    if (!scrubbing) {
      scrub.value = d ? String(Math.min(1000, Math.round((audio.currentTime / d) * 1000))) : '0';
      scrub.style.setProperty('--v', String(Number(scrub.value) / 1000));
      cur.textContent = formatClock(audio.currentTime);
    }
    dur.textContent = formatClock(d);
  };
  const showPlay = () => { playBtn.innerHTML = ICON_PLAY; playBtn.setAttribute('aria-label', tap('js.app.play')); };
  audio.addEventListener('loadedmetadata', () => {
    if (audio.duration === Infinity) { // no length in the container: a far seek makes the browser find it
      const settle = () => { audio.removeEventListener('timeupdate', settle); audio.currentTime = 0; paint(); };
      audio.addEventListener('timeupdate', settle);
      audio.currentTime = 1e101;
    }
    paint();
  });
  audio.addEventListener('durationchange', paint);
  audio.addEventListener('timeupdate', () => { paint(); if (!audio.paused && onActivity) onActivity(); });
  audio.addEventListener('play', () => { playBtn.innerHTML = ICON_PAUSE; playBtn.setAttribute('aria-label', tap('js.app.pause')); });
  audio.addEventListener('pause', () => { showPlay(); leaveEarpiece(); });
  audio.addEventListener('ended', () => { showPlay(); paint(); leaveEarpiece(); });
  audio.addEventListener('error', () => { if (!dead) toast(tap('js.app.play_failed')); });
  audio.src = url;
  paint();

  playBtn.onclick = () => {
    if (!audio.paused) { audio.pause(); return; }
    const d = length();
    if (d && audio.currentTime >= d - 0.05) audio.currentTime = 0; // finished: play from the start
    applyOutput();
    audio.play().catch(() => toast(tap('js.app.play_failed')));
  };
  scrub.addEventListener('pointerdown', () => { scrubbing = true; });
  scrub.addEventListener('pointercancel', () => { scrubbing = false; paint(); });
  scrub.addEventListener('input', () => { scrub.style.setProperty('--v', String(Number(scrub.value) / 1000)); cur.textContent = formatClock((Number(scrub.value) / 1000) * length()); });
  scrub.addEventListener('change', () => {
    const d = length();
    if (d) audio.currentTime = (Number(scrub.value) / 1000) * d;
    scrubbing = false;
    paint();
  });
  outSeg.onclick = (e) => {
    const b = e.target.closest('button[data-out]');
    if (!b) return;
    out = b.dataset.out === 'earpiece' ? 'earpiece' : 'speaker';
    paintOutSeg(outSeg, out);
    if (!audio.paused) applyOutput(); // switching during playback moves it at once
  };
  speedBtn.onclick = () => {
    speedIdx = (speedIdx + 1) % PLAYER_SPEEDS.length;
    audio.defaultPlaybackRate = audio.playbackRate = PLAYER_SPEEDS[speedIdx];
    speedBtn.textContent = `${PLAYER_SPEEDS[speedIdx]}×`;
  };
  return {
    destroy() {
      dead = true;
      try { audio.pause(); } catch { /* already stopped */ }
      leaveEarpiece();
      audio.removeAttribute('src');
      audio.load();
    }
  };
}

// ---- Play from the Voice list (Decisions 313, 314): the tile on a recording plays it without opening it; a tap again pauses. The round badge shows play or pause.
// One recording at a time; it stops when the folder closes, the Vault locks or a recording is opened.
const PLAY_INNER = (on) => `${iconSvg('voice')}<span class="play-badge">${on ? ICON_PAUSE : ICON_PLAY}</span>`;
let rowPlay = null, rowPlayLoading = false; // rowPlay: { id, isVault, audio, url, routed }
function paintRowPlay() {
  document.querySelectorAll('.row-play').forEach((b) => {
    const on = !!rowPlay && rowPlay.id === b.dataset.id && !rowPlay.audio.paused;
    b.classList.toggle('playing', on);
    b.setAttribute('aria-label', on ? tap('js.app.pause') : tap('js.app.play'));
    b.innerHTML = PLAY_INNER(on);
  });
}
function stopRowPlay() {
  const r = rowPlay;
  if (!r) return;
  rowPlay = null;
  try { r.audio.pause(); } catch { /* already stopped */ }
  if (r.routed) setAudioRoute(false);
  r.audio.removeAttribute('src');
  r.audio.load();
  URL.revokeObjectURL(r.url);
  paintRowPlay();
}
// The saved output changed while a recording plays: move it at once.
function reroutRowPlay() {
  const r = rowPlay;
  if (!r || r.audio.paused) return;
  if (voiceOutDefault === 'earpiece') { if (!r.routed) r.routed = setAudioRoute(true); } else if (r.routed) { setAudioRoute(false); r.routed = false; }
}
async function toggleRowPlay(id, isVault) {
  if (rowPlayLoading) return;
  if (rowPlay && rowPlay.id === id) {
    const a = rowPlay.audio;
    if (!a.paused) { a.pause(); return; }
    if (a.ended) a.currentTime = 0;
    if (voiceOutDefault === 'earpiece' && !rowPlay.routed) rowPlay.routed = setAudioRoute(true);
    a.play().catch(() => toast(tap('js.app.play_failed')));
    return;
  }
  stopRowPlay();
  rowPlayLoading = true;
  let url;
  try {
    if (isVault) url = (await openVaultEntry(id)).blobUrl;
    else {
      const row = ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [id])).values || [])[0];
      if (!row) return;
      url = URL.createObjectURL(new Blob([await readEntryBytes(row)], { type: audioMimeForExtension(row.extension) }));
    }
  } catch (err) { toast(tap('js.app.play_failed_reason', { reason: err.message || err })); return; } finally { rowPlayLoading = false; }
  const audio = new Audio(url), r = { id, isVault, audio, url, routed: false };
  rowPlay = r;
  const leave = () => { if (r.routed) { setAudioRoute(false); r.routed = false; } };
  audio.addEventListener('play', paintRowPlay);
  audio.addEventListener('pause', () => { leave(); paintRowPlay(); });
  audio.addEventListener('ended', () => { leave(); paintRowPlay(); });
  audio.addEventListener('timeupdate', () => { if (!audio.paused) (isVault ? armVaultAutoLock : armAppAutoLock)(); });
  audio.addEventListener('error', () => { toast(tap('js.app.play_failed')); if (rowPlay === r) stopRowPlay(); });
  if (voiceOutDefault === 'earpiece') { if (setAudioRoute(true)) r.routed = true; else toast(tap('js.app.earpiece_unavailable')); }
  audio.play().catch(() => { toast(tap('js.app.play_failed')); if (rowPlay === r) stopRowPlay(); });
}

// Reminder completion (Decision 92). Top-level: notification actions call these before the UI exists.
// Done: a one-off is finished and cancelled. A repeating reminder is only done for this time (Decision 108): its
// snooze is cleared and the later occurrences stay scheduled.
async function markReminderDone(id) {
  stopSound(); // a reminder sound still playing ends with Done (Decision 359)
  const row = ((await db.query(`SELECT id, fire_at, repeat_rule FROM entries WHERE id = ?`, [id])).values || [])[0];
  if (row && row.repeat_rule) {
    await logClosedOccurrence(db, row, Date.now()); // the occurrence closed goes in the Completed tab (Decision 357)
    await db.run(`UPDATE entries SET snoozed_until = NULL, updated_at = ? WHERE id = ?`, [Date.now(), id]);
    try { await cancelSnooze(id); } catch { /* no snooze pending */ }
    return;
  }
  await db.run(`UPDATE entries SET completed_at = ?, snoozed_until = NULL, updated_at = ? WHERE id = ?`, [Date.now(), Date.now(), id]);
  try { await cancelReminder(id); } catch { /* nothing scheduled */ }
}
const syncUpcoming = () => (db ? syncUpcomingIn(db) : Promise.resolve());
// Re-arms the window for repeating reminders, at most every 6 hours; never blocks the UI.
let lastRefillAt = 0;
async function refillRepeating() {
  if (!db || Date.now() - lastRefillAt < 6 * 60 * 60 * 1000) return;
  lastRefillAt = Date.now();
  try {
    const live = (await db.query(`SELECT * FROM entries WHERE type = 'reminder' AND deleted_at IS NULL AND completed_at IS NULL AND repeat_rule IS NOT NULL`)).values || [];
    await refillRepeatingReminders(live);
    await syncUpcoming(); // a past due day drops out; a restored or restored-from-backup entry comes back
  } catch { lastRefillAt = 0; /* retried on the next resume */ }
}
// Snooze / Done taps handled natively with the app closed or locked (Decision 102). The receiver only queues
// {a: action, e: entryId, t: time} under dz_ra:* keys in the Preferences store; the database changes here, in tap order.
const QUEUED_ACTION_PREFIX = 'dz_ra:';
const SNOOZE_MS = 10 * 60 * 1000;
let drainingQueuedActions = false;
async function drainQueuedReminderActions() {
  if (drainingQueuedActions || !db) return;
  drainingQueuedActions = true;
  try {
    const { keys } = await Preferences.keys();
    const mine = keys.filter((k) => k.startsWith(QUEUED_ACTION_PREFIX));
    if (!mine.length) return;
    const items = [];
    for (const key of mine) {
      const { value } = await Preferences.get({ key });
      try { items.push(JSON.parse(value)); } catch { /* unreadable: dropped with the rest below */ }
    }
    items.sort((x, y) => x.t - y.t);
    for (const it of items) {
      if (it.a === 'done') {
        const r = ((await db.query(`SELECT id, fire_at, repeat_rule FROM entries WHERE id = ? AND deleted_at IS NULL`, [it.e])).values || [])[0];
        if (r && r.repeat_rule) await logClosedOccurrence(db, r, it.t); // tap time, not drain time (Decision 357)
      }
      if (it.a === 'done') await db.run(`UPDATE entries SET completed_at = CASE WHEN repeat_rule IS NULL THEN ? ELSE NULL END, snoozed_until = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NULL`, [it.t, it.t, it.e]);
      else if (it.a === 'snooze') await db.run(`UPDATE entries SET snoozed_until = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL`, [it.t + SNOOZE_MS, it.t, it.e]);
    }
    for (const key of mine) await Preferences.remove({ key }); // after the writes: a failure above is retried, same result
    window.dispatchEvent(new Event('arkly-reminders-changed'));
    if (items.some((it) => it.a === 'done')) { lastRefillAt = 0; refillRepeating(); } // re-arm a series a pre-Decision-108 notification cut short
  } catch { /* retried on the next tick */ }
  finally { drainingQueuedActions = false; }
}

async function reopenReminder(id) {
  await db.run(`UPDATE entries SET completed_at = NULL, updated_at = ? WHERE id = ?`, [Date.now(), id]);
  const row = ((await db.query(`SELECT * FROM entries WHERE id = ?`, [id])).values || [])[0];
  if (row && isReminderActive(row)) {
    try { await scheduleReminder(row); } catch { /* scheduling failed — entry still reopened */ }
  }
}

async function getEntryTags(entryId) {
  const r = await db.query(
    `SELECT t.name FROM tags t JOIN entry_tags et ON et.tag_id = t.id WHERE et.entry_id = ? ORDER BY t.name`, [entryId]
  );
  return (r.values || []).map((x) => x.name);
}

// Replaces an entry's tags (max two). Tag rows no entry uses any more stay in `tags` but are never listed.
async function setEntryTags(entryId, names) {
  await db.run(`DELETE FROM entry_tags WHERE entry_id = ?`, [entryId]);
  await applyTags(entryId, names);
}

function defaultNoteName(text) {
  const firstLine = (text || '').split('\n').map((l) => l.trim()).find(Boolean) || '';
  return firstLine.slice(0, 40) || `Note ${lf.date(new Date())}`;
}

// ---- Google Drive backup UI (optional, opt-in — Phase 13) ----
async function refreshDriveConnectionView({ list = true } = {}) { // list: false reads the connection only, with no Drive listing (start-up, Decision 608)
  const disconnectedView = document.getElementById('drive-disconnected-view');
  const connectedView = document.getElementById('drive-connected-view');
  const auth = await ensureSignedIn({ silent: true }); // never prompts here — just checks cached consent
  disconnectedView.classList.toggle('hidden', auth.ok);
  connectedView.classList.toggle('hidden', !auth.ok);
  if (!auth.ok) return;

  document.getElementById('drive-account-email').textContent = auth.email || tap('js.app.drive_account_fallback');
  document.getElementById('auto-backup-toggle').checked = (await metaGet('auto_backup_enabled', 'false')) === 'true';
  document.getElementById('auto-backup-frequency').value = await metaGet('auto_backup_frequency', 'weekly');
  document.getElementById('auto-backup-time').value = await metaGet('auto_backup_time', DEFAULT_TIME);
  document.getElementById('lib-toggle').checked = await libraryIsEnabled(db);
  if (list) await renderDriveBackupList(auth.accessToken);
}

async function renderDriveBackupList(accessToken) {
  const listEl = document.getElementById('drive-backup-list');
  const backups = await listDriveBackups(accessToken);
  if (backups.length === 0) { listEl.textContent = tap('js.app.no_drive_backups'); return; }
  listEl.innerHTML = backups.map((b) => `
    <div class="drive-backup-row">
      <span>${b.name} — ${lf.date(new Date(b.createdTime))}</span>
      <button class="drive-restore-btn" data-file-id="${b.id}">${tap('js.app.restore')}</button>
    </div>
  `).join('');
  listEl.querySelectorAll('.drive-restore-btn').forEach((btn) => {
    btn.addEventListener('click', () => handleDriveRestore(btn.dataset.fileId, accessToken));
  });
}

async function handleDriveRestore(fileId, accessToken) {
  const statusEl = document.getElementById('drive-backup-status');
  const passphrase = await askText({ title: tap('js.app.passkey_title'), text: tap('js.app.drive_passkey_text'), password: true, ok: tap('js.app.continue') }); // one-off, not stored anywhere
  if (!passphrase) return;

  let preview;
  try { preview = await previewDriveBackup(accessToken, fileId, passphrase); }
  catch { statusEl.textContent = tap('js.app.drive_wrong_passkey'); return; }

  const categories = preview.categories; // restore everything the backup contains, same as opening a local file with all boxes checked
  const choice = await askYesNo({
    title: tap('js.app.restore_mode_title'),
    text: tap('js.app.restore_mode_text', { categories: categories.map((c) => CATEGORY_LABELS[c] || c).join(', ') }),
    yes: tap('js.app.append_safe'), no: tap('js.app.overwrite'), explicitNo: true
  });
  if (!choice) { statusEl.textContent = tap('js.app.restore_cancelled'); return; } // Back or a lock never selects Overwrite
  const mode = choice === true ? 'append' : 'overwrite';

  const { proceed, takeSafetyBackup } = await confirmOverwriteIfNeeded(mode);
  if (!proceed) { statusEl.textContent = tap('js.app.restore_cancelled'); return; }

  statusEl.textContent = tap('js.app.restoring_drive');
  const result = await keepRunning(tap('js.app.work_restore'), () => restoreFromDrive(db, {
    accessToken, fileId, passphrase, mode, categories, takeSafetyBackup, confirmedDestructive: true
  }));
  statusEl.textContent = result.ok
    ? tap('js.app.drive_done', { added: result.summary.added, skipped: result.summary.skippedExactDup })
    : tap('js.app.restore_failed', { reason: result.reason || tap('js.app.unknown_error') });
}

async function handleDriveBackupNow() {
  const statusEl = document.getElementById('drive-backup-status');
  if (!(await confirmBackupAccess(ALL_CATEGORIES))) { statusEl.textContent = tap('js.app.upload_not_started'); return; }
  const passphrase = await askText({ title: tap('js.app.passkey_title'), text: tap('js.app.upload_passkey_text'), password: true, again: true, ok: tap('js.app.back_up') });
  if (!passphrase || !(await confirmStrength('passkey', passphrase))) return;
  statusEl.textContent = tap('js.app.checking_drive');
  try {
    const result = await keepRunning(tap('js.app.work_drive'), () => backupToDrive(db, { passphrase, categories: ALL_CATEGORIES }));
    if (!result.ok && result.reason === 'insufficient_drive_storage') {
      statusEl.textContent = tap('js.app.drive_no_space', { needed: formatBytes(result.requiredBytes), available: formatBytes(result.availableBytes) });
      return;
    }
    statusEl.textContent = result.ok ? tap('js.app.uploaded', { name: result.name }) : tap('js.app.upload_failed', { reason: result.reason });
    if (result.ok) await refreshDriveConnectionView();
  } catch (err) {
    statusEl.textContent = err.message; // e.g. "Google Drive isn't set up yet..." — same guard as connect
  }
}

// Disconnect is easy to hit by accident and costs a full sign-in to undo, so it shows what stops, then asks for the same
// confirmation as connecting (Decisions 202, 271, 602). The safe choice is the filled one; Back keeps the connection.
async function handleDriveDisconnect() {
  const email = document.getElementById('drive-account-email').textContent || tap('js.app.drive_this_account');
  const libOn = await libraryIsEnabled(db);
  const autoOn = (await metaGet('auto_backup_enabled', 'false')) === 'true';
  const effects = [
    libOn ? tap('js.app.effect_lib_stops') : '',
    autoOn ? tap('js.app.effect_auto_stops') : '',
    tap('js.app.effect_backups_stay'),
    tap('js.app.effect_sign_in_again')
  ].filter(Boolean).join(' ');
  const choice = await askYesNo({ title: tap('js.app.disconnect_title', { email }), text: effects, yes: tap('js.app.keep_connected'), no: tap('js.app.disconnect'), explicitNo: true });
  if (choice !== 'no') return;
  if (!(await confirmBackupAccess(ALL_CATEGORIES, tap('js.app.purpose_disconnect_drive')))) { toast(tap('js.app.not_disconnected')); return; }
  await disableLibrary(db, { deleteFromDrive: false }).catch(() => {}); // the library stays on Drive; the key leaves this phone
  await signOut();
  await metaSet('auto_backup_enabled', 'false'); // disconnecting implies no more unattended uploads
  await refreshDriveConnectionView();
}

// ---- Continuous Drive backup (Decisions 594 to 600) ----
async function handleLibToggle(toggle) {
  const statusEl = document.getElementById('lib-status');
  if (toggle.checked) {
    if (!(await confirmBackupAccess(ALL_CATEGORIES, tap('js.app.purpose_continuous_on')))) { toggle.checked = false; return; } // Decisions 202, 271
    // A new library's passkey is created here, so it is typed twice; an existing one is checked against the library.
    statusEl.textContent = tap('js.app.checking_drive');
    const existing = await libraryExists().catch(() => false);
    statusEl.textContent = '';
    const passphrase = await askText({ title: tap('js.app.passkey_title'), text: tap('js.app.lib_passkey_text'), password: true, again: !existing, ok: tap('js.app.turn_on') });
    if (!passphrase) { toggle.checked = false; return; }
    try {
      if (!existing && !(await confirmStrength('passkey', passphrase))) { toggle.checked = false; return; } // a new library gets the strength check
      statusEl.textContent = tap('js.app.turning_on');
      const r = await enableLibrary(db, { passphrase });
      toast(r.adopted ? tap('js.app.lib_adopted') : tap('js.app.lib_on'));
    } catch (err) {
      toggle.checked = false;
      statusEl.textContent = err.message === 'wrong_passkey' ? tap('js.app.lib_wrong_passkey') : err.message === 'needs_access' ? tap('js.app.drive_needs_access') : (err.message || tap('js.app.lib_turn_on_failed'));
    }
    return;
  }
  const choice = await askYesNo({
    title: tap('js.app.lib_off_title'),
    text: tap('js.app.lib_off_text'),
    yes: tap('js.app.lib_off_keep'), no: tap('js.app.lib_off_delete'), explicitNo: true
  });
  if (!choice) { toggle.checked = true; return; } // Back or a lock never turns it off
  try { await disableLibrary(db, { deleteFromDrive: choice === 'no' }); statusEl.textContent = choice === 'no' ? tap('js.app.lib_off_deleted') : tap('js.app.lib_off_kept'); }
  catch (err) { statusEl.textContent = err.message || tap('js.app.lib_turn_off_failed'); }
}

async function handleLibResume() {
  const passphrase = await askText({ title: tap('js.app.passkey_title'), text: tap('js.app.lib_resume_text'), password: true, ok: tap('js.app.resume') });
  if (!passphrase) return;
  try { await unlockLibrary(db, passphrase); }
  catch (err) { document.getElementById('lib-status').textContent = err.message === 'wrong_passkey' ? tap('js.app.wrong_passkey') : err.message === 'no_library' ? tap('js.app.no_library') : err.message === 'needs_access' ? tap('js.app.drive_needs_access') : (err.message || tap('js.app.lib_resume_failed')); }
}

async function handleLibRestore() {
  const statusEl = document.getElementById('lib-status');
  const passphrase = await askText({ title: tap('js.app.passkey_title'), text: tap('js.app.lib_restore_passkey_text'), password: true, ok: tap('js.app.continue') });
  if (!passphrase) return;
  const go = await askYesNo({ title: tap('js.app.lib_restore_title'), text: tap('js.app.lib_restore_text'), yes: tap('js.app.restore'), no: tap('js.app.cancel') });
  if (go !== true) return;
  const attempt = (extra = {}) => keepRunning(tap('js.app.work_restore'), (tell) => withoutIdleLock(() => restoreLibrary(db, {
    passphrase, currentPrivateKey: privateSessionKey,
    onProgress: ({ done, total }) => { statusEl.textContent = tap('js.app.restoring_progress', { done, total }); tell(total ? done / total : NaN); }, ...extra
  })));
  statusEl.textContent = tap('js.app.restoring');
  let r;
  try {
    r = await attempt();
    if (!r.ok && (r.reason === 'vault_pin_needed' || r.reason === 'vault_pin_wrong' || r.reason === 'vault_locked')) r = await restoreWithSourcePin(r.vaultWrap, attempt);
  } catch (err) { r = { ok: false, reason: err.message || tap('js.app.unknown_error') }; }
  await settleVaultLevel();
  const REASONS = {
    wrong_passkey: tap('js.app.lib_reason_wrong_passkey'), no_library: tap('js.app.lib_reason_no_library'), needs_access: tap('js.app.lib_reason_needs_access'), drive_error: tap('js.app.lib_reason_drive_error'), vault_cancelled: tap('js.app.lib_reason_cancelled'),
    vault_old_format: tap('js.app.lib_reason_old_format'), vault_not_set_up: tap('js.app.reason_vault_not_set_up'),
    insufficient_storage: tap('js.app.reason_no_space')
  };
  statusEl.textContent = r.ok
    ? r.summary.failed ? tap('js.app.lib_done_unread', { added: r.summary.added, skipped: r.summary.skippedExactDup, n: r.summary.failed }) : tap('js.app.lib_done', { added: r.summary.added, skipped: r.summary.skippedExactDup })
    : tap('js.app.restore_failed', { reason: REASONS[r.reason] || r.reason });
}

// Earlier builds kept a GitHub token here (Decision 164). The repo is public (Decision 214); any saved copy is deleted at start-up.
async function removeLegacyUpdateToken() {
  try { await db.run(`DELETE FROM meta WHERE key = ?`, ['update_token']); } catch { /* nothing to remove */ }
}

// Manual only (Decision 72) — runs when "Check for updates" is tapped in Settings, never on app
// open. Sideloaded APKs can't update themselves, so a match offers a direct download of the new
// APK (Decision 75) rather than the release page — one tap fewer, straight into the OS download
// manager. Same-version and error outcomes are reported inline too, since a button with no
// feedback path reads as broken.
async function handleCheckForUpdateClick() {
  const statusEl = document.getElementById('update-check-status');
  const downloadBtn = document.getElementById('update-download-btn');
  downloadBtn.disabled = true; // enabled only once a newer release is found
  delete downloadBtn.dataset.url;
  delete downloadBtn.dataset.patchUrl;
  statusEl.textContent = tap('js.app.checking');

  let currentVersion;
  try {
    currentVersion = (await App.getInfo()).version;
  } catch (e) {
    statusEl.textContent = tap('js.app.upd_no_version');
    return;
  }

  const result = await checkForUpdate({ currentVersion });
  if (result.status === 'up_to_date') {
    statusEl.textContent = tap('js.app.upd_up_to_date', { version: result.version });
  } else if (result.status === 'update_available') {
    statusEl.textContent = result.patchUrl ? tap('js.app.upd_available_patch', { version: result.version, current: currentVersion }) : tap('js.app.upd_available', { version: result.version, current: currentVersion });
    downloadBtn.dataset.url = result.downloadUrl;
    if (result.patchUrl) downloadBtn.dataset.patchUrl = result.patchUrl;
    downloadBtn.disabled = false;
  } else {
    const messages = {
      rate_limited: tap('js.app.upd_rate_limited'),
      no_apk: tap('js.app.upd_no_apk'),
      offline: tap('js.app.upd_offline'),
      network_error: tap('js.app.upd_network_error'),
      unparseable_version: tap('js.app.upd_unparseable')
    };
    statusEl.textContent = messages[result.reason] || tap('js.app.upd_failed', { reason: result.reason });
  }
}

// Runs once per app open/resume, after unlock. Never silent about needing the passkey (Decision 32) —
// the passkey is never stored, so a due auto-backup shows a one-tap banner instead of failing quietly
// or trying to cache the passkey across sessions.
// Automatic backups (Decision 278): two independent schedules, phone and Drive, each with a frequency and a time of day. They
// run on app open, never in the background, because the backup passkey is never stored. One passkey entry runs every target due.
async function dueAutoBackups() {
  const due = [];
  const cred = (await db.query(`SELECT last_backup_at, last_drive_backup_at FROM credentials WHERE id=1`)).values?.[0] || {};
  if ((await metaGet('auto_phone_enabled', 'false')) === 'true'
    && isDue(cred.last_backup_at || 0, await metaGet('auto_phone_frequency', 'weekly'), await metaGet('auto_phone_time', DEFAULT_TIME))) due.push('phone');
  if ((await metaGet('auto_backup_enabled', 'false')) === 'true'
    && isDue(cred.last_drive_backup_at || 0, await metaGet('auto_backup_frequency', 'weekly'), await metaGet('auto_backup_time', DEFAULT_TIME))) due.push('drive');
  return due;
}

function askAutoBackupPasskey(due) {
  const banner = document.getElementById('auto-backup-due-banner');
  document.getElementById('auto-backup-due-targets').textContent =
    due.length > 1 ? (due[0] === 'phone' ? tap('js.app.auto_due_both') : tap('js.app.auto_due_both_rev')) : (due[0] === 'phone' ? tap('js.app.auto_due_phone') : tap('js.app.auto_due_drive'));
  return new Promise((resolve) => {
    banner.classList.remove('hidden');
    const input = document.getElementById('auto-backup-passphrase-input');
    const runBtn = document.getElementById('auto-backup-run-btn');
    const skipBtn = document.getElementById('auto-backup-skip-btn');
    const cleanup = () => {
      banner.classList.add('hidden');
      runBtn.removeEventListener('click', onRun);
      skipBtn.removeEventListener('click', onSkip);
    };
    const onRun = async () => { // a declined weak passkey, or an access check not passed, keeps the banner open
      const v = input.value;
      if (!v) return;
      if (!check([repeated('auto-backup-passphrase-input', 'auto-backup-passphrase-again')])) return;
      if (!(await confirmStrength('passkey', v))) return;
      if (!(await confirmBackupAccess(ALL_CATEGORIES, tap('js.app.purpose_auto_run')))) return; // Decision 271
      cleanup(); input.value = ''; document.getElementById('auto-backup-passphrase-again').value = ''; resolve(v);
    };
    const onSkip = () => { cleanup(); input.value = ''; document.getElementById('auto-backup-passphrase-again').value = ''; resolve(null); };
    runBtn.addEventListener('click', onRun);
    skipBtn.addEventListener('click', onSkip);
  });
}

async function checkAutoBackupOnOpen() {
  const due = await dueAutoBackups();
  if (due.length === 0) return;
  const passphrase = await askAutoBackupPasskey(due);
  if (!passphrase) return;
  const phoneStatus = document.getElementById('backup-status');
  const driveStatus = document.getElementById('drive-backup-status');
  if (due.includes('phone')) {
    const r = await keepRunning(tap('js.app.work_backup'), (tell) => withoutIdleLock(() => createBackup(db, {
      passphrase, categories: ALL_CATEGORIES, hint: 'auto-backup',
      onProgress: ({ done, total, part }) => tell(part, tap('js.app.backing_up', { index: done + 1, total, percent: Math.floor(part * 100) }))
    }))).catch((err) => ({ ok: false, reason: err.message || String(err) }));
    phoneStatus.textContent = r.ok ? tap('js.app.auto_phone_saved', { path: r.path }) : tap('js.app.auto_phone_failed', { reason: r.reason || tap('js.app.unknown_error') });
    if (r.ok) renderPhoneBackupList().catch(() => {});
  }
  if (due.includes('drive')) {
    // Drive backs up only through an account this app already signed in; with none, it says so and nothing opens.
    const r = await keepRunning(tap('js.app.work_drive'), () => backupToDrive(db, { passphrase, categories: ALL_CATEGORIES, hint: 'auto-backup', silent: true })).catch((err) => ({ ok: false, reason: err.message || String(err) }));
    driveStatus.textContent = r.ok ? tap('js.app.auto_drive_done', { name: r.name }) : tap('js.app.auto_drive_failed', { reason: r.reason || tap('js.app.unknown_error') });
  }
}

// ---- Backups on this phone, and the automatic backup controls (Decision 278) ----
async function refreshPhoneBackupView() {
  document.getElementById('auto-phone-toggle').checked = (await metaGet('auto_phone_enabled', 'false')) === 'true';
  document.getElementById('auto-phone-frequency').value = await metaGet('auto_phone_frequency', 'weekly');
  document.getElementById('auto-phone-time').value = await metaGet('auto_phone_time', DEFAULT_TIME);
  await renderPhoneBackupList();
}

async function renderPhoneBackupList() {
  const el = document.getElementById('phone-backup-list');
  const list = await listBackupsForView(db);
  if (list.length === 0) { el.innerHTML = `<p class="mode-description">${escapeHtml(tap('js.app.no_backups_here'))}</p>`; return; }
  el.innerHTML = list.map((b) => `
    <div class="drive-backup-row">
      <span>${escapeHtml(b.name)} · ${escapeHtml(formatBytes(b.size))}${b.unfinished ? ` · ${escapeHtml(tap('js.app.backup_unfinished'))}` : ''}</span>
      ${b.unfinished ? '' : `<button class="link-btn" data-act="use" data-name="${escapeHtml(b.name)}">${escapeHtml(tap('js.app.restore_from_this'))}</button>`}
      <button class="link-btn" data-act="delete" data-name="${escapeHtml(b.name)}">${escapeHtml(tap('js.app.delete'))}</button>
    </div>`).join('');
}

async function handlePhoneBackupAction(e) {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const { act, name } = btn.dataset;
  const statusEl = document.getElementById('backup-status');
  try {
    if (act === 'delete') {
      if (!(await askYesNo({ title: tap('js.app.delete_backup_title'), text: tap('js.app.delete_backup_text', { name }), yes: tap('js.app.delete'), no: tap('js.app.keep') }))) return;
      await deletePhoneBackup(name);
      await renderPhoneBackupList();
    } else if (act === 'use') {
      const probe = (await listPhoneBackups()).find((b) => b.name === name);
      if (probe && probe.size > RESTORE_FROM_LIST_MAX) { statusEl.textContent = tap('js.app.backup_too_large'); return; }
      statusEl.textContent = tap('js.app.opening');
      const file = await getPhoneBackupFile(name);
      const dt = new DataTransfer();
      dt.items.add(file);
      document.getElementById('restore-file-input').files = dt.files;
      statusEl.textContent = '';
      document.getElementById('restore-status').textContent = tap('js.app.backup_selected', { name });
      document.getElementById('restore-passphrase').focus();
    }
  } catch (err) { statusEl.textContent = tap('js.app.could_not_do_that', { reason: err.message || err }); }
}

// Toggle, frequency and time of one automatic backup. Turning it on or changing the schedule needs the same access check as a
// manual backup (Decision 271); turning it off needs none. A refused change is put back.
function bindAutoBackup({ toggle, frequency, time, keys, purpose }) {
  const box = document.getElementById(toggle);
  box.addEventListener('change', async () => {
    if (box.checked && !(await confirmBackupAccess(ALL_CATEGORIES, purpose))) { box.checked = false; toast(tap('js.app.not_turned_on')); return; }
    await metaSet(keys.enabled, box.checked ? 'true' : 'false');
  });
  for (const [id, key, fallback] of [[frequency, keys.frequency, 'weekly'], [time, keys.time, DEFAULT_TIME]]) {
    const el = document.getElementById(id);
    el.addEventListener('change', async () => {
      const before = await metaGet(key, fallback);
      if (!el.value) { el.value = before; return; }
      if (el.value !== before && !(await confirmBackupAccess(ALL_CATEGORIES, tap('js.app.purpose_schedule')))) { el.value = before; toast(tap('js.app.not_changed')); return; }
      await metaSet(key, el.value);
    });
  }
}

window.Arkly = {
  bootstrap, captureText, saveNote, batchAddWithCommonLabel,
  search: (q) => searchEntries(db, q),
  softDelete: (id) => softDelete(db, id), restoreEntry, permanentlyDelete, showTrash,
  listAllTags: () => listAllTags(db),
  listLabelHistory: (type) => listLabelHistory(db, type),
  getAppearance, setDarkMode,
  setAppPassword, removeAppPassword, setAutoLockMinutes, setLockTriggerEnabled,
  getBiometricSettings, enableAppBiometric, disableAppBiometric,
  enableVaultBiometric, disableVaultBiometric, tryBiometricUnlockApp, tryBiometricUnlockVault,
  // Private Vault — unlockVault/lockVault replace the old unlockPrivateNotes/lockPrivateNotes names
  // (this pivot generalized "private notes" into the full vault; nothing shipped yet to keep the old
  // names for, so a clean rename rather than an alias).
  setupVaultPin, unlockVault, lockVault, setVaultAutoLockMinutes,
  captureToVault, browseVault, searchVault, openVaultEntry, showVaultTrash,
  vaultLabelSuggestions: (type, partial) => vaultLabelSuggestions(type, partial),
  // Per-file actions — identical set for vault and non-vault (pivot); caller passes privateSessionKey
  // only when acting on a vault item, these functions no-op that param otherwise.
  shareEntry: (id) => shareEntry(db, id, { privateSessionKey }),
  downloadPlain: async (id) => {
    try {
      const path = await downloadPlain(db, id, { privateSessionKey });
      toast(tap('js.app.downloaded_to', { path }));
    } catch (err) { toast(tap('js.app.could_not_download', { reason: err.message || err })); }
  },
  editEntry: (id, fields, opts) => editEntry(db, id, fields, { ...opts, privateSessionKey }),
  getSelectableGroups, runBulkFileAction,
  onThisDay, storageBreakdown, clearOldInCategory, yourDataSummary,
  captureFile
};

document.addEventListener('DOMContentLoaded', async () => {
  initPickers(); // every date, time and selection control gets the app's own picker (Decision 760)
  await bootstrap();
  checkSignature();
  purgeOpenCopies(); // decrypted Vault copies from an earlier open (Decision 118)
  purgeUpdateDownload(); // the downloaded APK from an earlier update (Decision 164)
  initFiles(db); sweepHomeThumbs().catch(() => {}); // stored thumbnails of Home images that no longer exist (Decision 311)
  import('@capacitor/filesystem').then(({ Filesystem, Directory }) => Filesystem.rmdir({ path: 'thumbtmp', directory: Directory.Cache, recursive: true })).catch(() => {}); // a decrypted frame source left by an interrupted thumbnail (Decision 320)
  import('@capacitor/filesystem').then(({ Filesystem, Directory }) => Filesystem.rmdir({ path: 'thumbs', directory: Directory.Cache, recursive: true })).catch(() => {}); // plain thumbnails cache
  sweepPeek(); // a decrypted archive copy left by a crash or a kill (Decision 447)d by earlier versions (Decision 162)

  // Resets the app-level idle timer on any activity — a single delegated listener rather than
  // calling armAppAutoLock() from every capture/search/browse function individually. Harmless
  // no-op when quick access is enabled or the timer isn't currently armed (armAppAutoLock checks both).
  ['click', 'keydown', 'input'].forEach((evt) => document.addEventListener(evt, () => armAppAutoLock()));

  // Appearance settings UI wiring — populate controls from stored state, then wire changes back.
  const appearance = await getAppearance();
  const darkToggle = document.getElementById('dark-mode-toggle');
  if (darkToggle) {
    darkToggle.checked = appearance.darkMode;
    darkToggle.addEventListener('change', (e) => setDarkMode(e.target.checked));
  }

  // Launcher icon choice (Decision 584): white or dark, switched by the native bridge (window.ArklyIcon); the row shows only where the bridge exists.
  (function wireLauncherIcon() {
    const box = document.getElementById('launcher-icon-settings');
    const chips = document.getElementById('launcher-icon-chips');
    if (!box || !chips || !window.ArklyIcon) return;
    const paint = () => {
      let cur = 'white';
      try { cur = window.ArklyIcon.get(); } catch { /* shows white */ }
      chips.querySelectorAll('button[data-icon]').forEach((btn) => btn.classList.toggle('selected', btn.dataset.icon === cur));
    };
    chips.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-icon]');
      if (!btn) return;
      try { window.ArklyIcon.set(btn.dataset.icon); } catch { /* the choice stays as it was */ }
      paint();
    });
    box.classList.remove('hidden');
    paint();
  })();

  // Tags (Decisions 587 to 592): the saved-tags dialog, the Tags Management page and the suggestion switch share this module.
  await initTags({ getDb: () => db, metaGet, metaSet, toast, askText, askYesNo, onState: updateBackButtonState, refresh: async () => { await renderMainTimeline(); } });
  document.getElementById('tags-manage-open-btn')?.addEventListener('click', () => openTagsPage());
  document.getElementById('help-open-btn')?.addEventListener('click', () => openHelpPage({ onState: updateBackButtonState }));

  // Privacy Screen settings UI wiring (Decision 64) — same populate-then-wire shape as dark mode
  // above. bootstrap() already applied whatever was stored before the lock screen even rendered;
  // this only needs to reflect that in the switch and react to future changes.
  const privacyScreenToggle = document.getElementById('privacy-screen-toggle');
  if (privacyScreenToggle) {
    privacyScreenToggle.checked = (await metaGet('privacy_screen_enabled', 'false')) === 'true';
    privacyScreenToggle.addEventListener('change', async (e) => {
      await metaSet('privacy_screen_enabled', e.target.checked ? 'true' : 'false');
      setPrivacyScreen(e.target.checked);
    });
  }

  // Update-check settings UI wiring (Decision 72; download-direct in Decision 75, fixed in
  // Decision 77) — manual button, no stored setting: a check happens only when tapped, so
  // there's nothing to populate on load, unlike the toggles above.
  //
  // window.location.assign(), not @capacitor/browser's Browser.open() (Decision 77) — Browser.open()
  // opens a Chrome Custom Tab, which stayed stuck mid-download for a binary this size instead of
  // ever finishing (reported: downloads never completed). Capacitor's WebView doesn't know how to
  // render a .apk response itself, so assigning the URL directly hands it off to the OS's actual
  // default-browser app — the real DownloadManager, not a Custom Tab's — which is what completes
  // the download properly. @capacitor/browser is no longer used anywhere else in this codebase;
  // dropped from package.json.
  document.getElementById('check-update-btn').addEventListener('click', handleCheckForUpdateClick);
  // The download is native (Decisions 164, 214): straight into the installer, no browser hand-off.
  document.getElementById('update-download-btn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const assetUrl = btn.dataset.url;
    if (!assetUrl) return;
    const statusEl = document.getElementById('update-check-status');
    btn.disabled = true;
    statusEl.textContent = tap('js.app.downloading');
    try {
      await downloadAndInstallUpdate({ assetUrl, patchUrl: btn.dataset.patchUrl || null, onStatus: (t) => { statusEl.textContent = t; } });
      statusEl.textContent = tap('js.app.downloaded');
    } catch (err) {
      statusEl.textContent = err.message;
    }
    btn.disabled = false;
  });
  removeLegacyUpdateToken();

  // Backup & Restore wiring
  renderCategoryCheckboxes('backup-categories', 'backup');
  renderCategoryCheckboxes('restore-categories', 'restore');
  document.getElementById('backup-now-btn').addEventListener('click', handleBackupNow);
  document.getElementById('restore-btn').addEventListener('click', handleLocalRestore);

  // Google Drive backup wiring — off by default, nothing here runs until the person opts in
  document.getElementById('drive-connect-btn').addEventListener('click', async () => {
    try {
      if (!(await confirmBackupAccess(ALL_CATEGORIES, tap('js.app.purpose_connect_drive')))) { toast(tap('js.app.not_connected')); return; } // Decision 271
      await ensureSignedIn({ silent: false }); // shows Google's own sign-in UI on first connect
      await refreshDriveConnectionView();
    } catch (err) {
      toast(err.message); // e.g. "Google Drive isn't set up yet..." — the guard in gdrive.js throws
      // a clean JS error now instead of ever reaching the native call that used to crash the app.
    }
  });
  document.getElementById('drive-browser-connect-block').classList.toggle('hidden', !browserAuthAvailable());
  document.getElementById('drive-browser-connect-btn').addEventListener('click', async () => {
    if (!(await confirmBackupAccess(ALL_CATEGORIES, tap('js.app.purpose_connect_drive')))) { toast(tap('js.app.not_connected')); return; } // Decision 271
    toast(tap('js.app.opening_browser'));
    const r = await browserSignIn();
    if (!r.ok) toast(r.reason === 'access_denied' ? tap('js.app.signin_cancelled') : tap('js.app.signin_unfinished', { reason: r.reason }));
  });
  window.addEventListener('arkly-gauth-done', (e) => { if (e.detail && e.detail.ok) refreshDriveConnectionView().catch(() => {}); });
  document.getElementById('drive-disconnect-btn').addEventListener('click', handleDriveDisconnect);
  document.getElementById('drive-backup-now-btn').addEventListener('click', handleDriveBackupNow);
  document.getElementById('lib-toggle').addEventListener('change', (e) => handleLibToggle(e.target));
  document.getElementById('lib-resume-btn').addEventListener('click', handleLibResume);
  document.getElementById('lib-restore-btn').addEventListener('click', handleLibRestore);
  onLibraryStatus((s) => {
    document.getElementById('lib-status').textContent = libraryStatusText(s);
    document.getElementById('lib-resume-btn').classList.toggle('hidden', s.state !== 'key_missing');
  });
  bindAutoBackup({ toggle: 'auto-backup-toggle', frequency: 'auto-backup-frequency', time: 'auto-backup-time', purpose: tap('js.app.purpose_auto_drive_on'),
    keys: { enabled: 'auto_backup_enabled', frequency: 'auto_backup_frequency', time: 'auto_backup_time' } });
  bindAutoBackup({ toggle: 'auto-phone-toggle', frequency: 'auto-phone-frequency', time: 'auto-phone-time', purpose: tap('js.app.purpose_auto_phone_on'),
    keys: { enabled: 'auto_phone_enabled', frequency: 'auto_phone_frequency', time: 'auto_phone_time' } });
  document.getElementById('phone-backup-list').addEventListener('click', handlePhoneBackupAction);
  document.getElementById('backup-settings').addEventListener('toggle', (e) => { if (e.target.open) refreshPhoneBackupView().catch(() => {}); });
  refreshPhoneBackupView().catch(() => {});
  refreshDriveConnectionView({ list: false }).catch(() => {}); // silent, not awaited: start-up never waits on the network (Decision 608); the list is read when the Drive page opens
  document.getElementById('drive-settings').addEventListener('toggle', (e) => { if (e.target.open) refreshDriveConnectionView().catch(() => {}); });


  // ---- First-run setup / lock screen ----
  document.getElementById('first-run-continue-btn').addEventListener('click', async () => {
    if (!check([repeated('setup-app-password', 'setup-app-password-again'), repeated('setup-vault-pin', 'setup-vault-pin-again')])) return;
    if (!(await confirmStrength('password', document.getElementById('setup-app-password').value))) return;
    if (!(await confirmStrength('pin', document.getElementById('setup-vault-pin').value))) return;
    await window.completeFirstRunSetup({
      appPassword: document.getElementById('setup-app-password').value || null,
      appPasswordHint: document.getElementById('setup-app-password-hint').value,
      vaultPin: document.getElementById('setup-vault-pin').value || null,
      vaultPinHint: document.getElementById('setup-vault-pin-hint').value
    });
  });
  // The status line shows only the latest result: it clears when the lock screen appears (showScreen), when typing
  // starts, and when a new attempt begins, so an old "Wrong password." never sits under a fresh lock.
  const lockStatus = document.getElementById('password-hint');
  document.getElementById('password-input').addEventListener('input', () => { lockStatus.textContent = ''; });
  document.getElementById('unlock-btn').addEventListener('click', async () => {
    lockStatus.textContent = '';
    const result = await window.attemptUnlock(document.getElementById('password-input').value);
    if (result.success) clearSecretInputs(['password-input']);
    else lockStatus.textContent = tap('js.app.wrong_password');
  });
  const bioUnlockBtn = document.getElementById('biometric-unlock-btn');
  if (bioUnlockBtn) {
    bioUnlockBtn.classList.toggle('hidden', !window.biometricUnlockAvailable);
    bioUnlockBtn.addEventListener('click', async () => {
      lockStatus.textContent = '';
      const result = await window.tryBiometricUnlockApp();
      if (!result.success) lockStatus.textContent = result.reason === 'reset' ? tap('js.app.lock_bio_reset')
        : result.reason === 'unreadable' ? tap('js.app.lock_bio_unreadable')
        : tap('js.app.lock_bio_not_confirmed');
    });
  }

  // ---- Biometric settings toggles (App lock + Vault sections) — off by default, each requires
  // confirming the real password/PIN once before the plugin will store it (see enableAppBiometric/
  // enableVaultBiometric — this module never trusts a checkbox alone to prove the person knows
  // the credential). ----
  const appBioRow = document.getElementById('app-biometric-row');
  const appBioToggle = document.getElementById('app-biometric-toggle');
  const appBioConfirm = document.getElementById('app-biometric-confirm');
  if (appBioRow) {
    const settings = await getBiometricSettings();
    appBioRow.classList.toggle('hidden', !settings.available);
    appBioToggle.checked = settings.appEnabled;
    appBioToggle.addEventListener('change', async (e) => {
      if (e.target.checked) {
        e.target.checked = false; // only actually flips true once the password below is confirmed
        appBioConfirm.classList.remove('hidden');
      } else {
        await window.disableAppBiometric();
      }
    });
    document.getElementById('app-biometric-confirm-btn').addEventListener('click', async () => {
      const pwInput = document.getElementById('app-biometric-confirm-password');
      const result = await window.enableAppBiometric(pwInput.value);
      pwInput.value = '';
      if (result.success) { appBioToggle.checked = true; appBioConfirm.classList.add('hidden'); }
      else toast(tap('js.app.wrong_password'));
    });
  }
  const guarded = (fn) => async () => { try { await fn(); } catch (e) { console.warn('secret change failed', e); toast(tap('js.app.secret_change_failed')); } };
  document.getElementById('app-password-set-btn')?.addEventListener('click', guarded(runSetAppPassword));
  document.getElementById('app-password-change-btn')?.addEventListener('click', guarded(runChangeAppPassword));
  document.getElementById('app-password-remove-btn')?.addEventListener('click', guarded(runRemoveAppPassword));
  document.getElementById('vault-pin-change-btn')?.addEventListener('click', guarded(runChangeVaultPin));
  document.getElementById('app-vault-pin-change-btn')?.addEventListener('click', guarded(runChangeVaultPin)); // the same action, reachable from Settings (Decision 604)
  refreshAppPasswordRows();
  const vaultBioConfirm = document.getElementById('vault-biometric-confirm');
  const vaultBioToggleEl = document.getElementById('vault-biometric-toggle');
  if (vaultBioToggleEl) {
    vaultBioToggleEl.addEventListener('change', async (e) => {
      if (e.target.checked) {
        e.target.checked = false; // only actually flips true once the PIN below is confirmed
        vaultBioConfirm.classList.remove('hidden');
      } else {
        await window.disableVaultBiometric();
        await refreshVaultGateView();
      }
    });
    document.getElementById('vault-biometric-confirm-btn').addEventListener('click', async () => {
      const pinInput = document.getElementById('vault-biometric-confirm-pin');
      const result = await window.enableVaultBiometric(pinInput.value);
      pinInput.value = '';
      if (result.success) { vaultBioConfirm.classList.add('hidden'); await refreshVaultGateView(); }
      else toast(tap('js.app.wrong_pin'));
    });
  }

  // ---- Trash (main): a folder with type filter, period and sort (Decision 146) ----
  const trashState = { type: 'all', sort: 'new', period: 'any' };
  const TRASH_SORTS = () => [['new', tap('js.app.sort_recent_deleted')], ['old', tap('js.app.sort_soonest')], ['az', tap('js.app.sort_az')], ['za', tap('js.app.sort_za')], ['type', tap('js.app.sort_type')]];
  const browseType = (r) => (r.type === 'expense' ? 'money' : r.type); // legacy expense rows read as Money
  const TRASH_KEEP_MS = 30 * 86400000; // same 30-day rule as db.js purgeOldTrash
  let trashRows = [];
  // The Trash line: category, deleted date, days left, and the size at the right for Notes, Voice, Gallery, Pdf and Files (Decision 430).
  function trashMetaHtml(row, when, left, isVault) {
    const base = `${escapeHtml(typeLabelFor(browseType(row)))} · ${escapeHtml(tap('js.app.trash_deleted', { when }))} · <span class="left">${escapeHtml(tnap('js.app.trash_days_left', left))}</span>`;
    let p = {};
    if (isVault) {
      if (SIZED_TYPES.has(row.type)) { const hit = rowSizeCache.get(rowSizeKey(row)); p = hit !== undefined ? { size: hit } : { lazySize: true }; }
    } else p = rowSizeProps(row);
    if (p.size === undefined && !p.lazySize) return `<span class="row-meta">${base}</span>`;
    return `<span class="row-meta row-meta-sz"><span class="row-when">${base}</span><span class="row-size"${p.lazySize ? ` data-size-for="${escapeHtml(row.id)}"` : ''}>${p.lazySize ? '' : escapeHtml(formatBytes(p.size))}</span></span>`;
  }
  function drawTrash() {
    const types = typeCounts(trashRows, browseType, VAULT_TYPES);
    if (trashState.type !== 'all' && !types.some((t) => t.type === trashState.type)) trashState.type = 'all';
    const rows = applyTrashFind(browse(trashRows, { ...trashState, dateOf: (r) => r.deleted_at, nameOf: (r) => r.label, typeOf: browseType, typeOrder: VAULT_TYPES }), 'trash');
    document.getElementById('trash-toolbar').innerHTML = trashRows.length
      ? toolbarHtml({ types, total: trashRows.length, type: trashState.type, labelOf: typeLabelFor, sorts: TRASH_SORTS(), sort: trashState.sort, periods: periods(), period: trashState.period }) : '';
    const tDated = trashState.sort === 'new' || trashState.sort === 'old'; // separators only while the list runs by date (Decision 350)
    document.getElementById('trash-list').innerHTML = groupedHtml(rows, tDated ? (r) => r.deleted_at : null, (row) => {
      const left = Math.max(0, Math.ceil((row.deleted_at + TRASH_KEEP_MS - Date.now()) / 86400000));
      const when = lf.date(new Date(row.deleted_at), { day: 'numeric', month: 'short' });
      return `
      <div class="entry-row trash-row${left <= 3 ? ' expiring' : ''}" data-type="${escapeHtml(row.type)}" data-id="${escapeHtml(row.id)}">
        ${rowIconHtml(row.type, row.extension || '')}
        <span class="row-main">
          <span class="row-title">${escapeHtml(row.label)}</span>
          ${trashMetaHtml(row, when, left, false)}
        </span>
        <span class="row-actions">
          <button class="icon-btn trash-restore-btn" data-id="${escapeHtml(row.id)}" aria-label="${tap('js.app.restore')}" title="${tap('js.app.restore')}">${iconSvg('restore')}</button>
          <button class="icon-btn trash-purge-btn warning-text" data-id="${escapeHtml(row.id)}" aria-label="${tap('js.app.delete_permanently')}" title="${tap('js.app.delete_permanently')}">${iconSvg('trash')}</button>
        </span>
      </div>`;
    }) || (trashRows.length
      ? emptyStateHtml('search')
      : `<div class="empty-state">${iconSvg('trash')}<strong>${tap('js.app.trash_empty')}</strong><span>${tap('js.app.trash_empty_hint')}</span></div>`);
    fillRowSizes(document.getElementById('trash-list'), rows);
  }
  async function loadTrash() { trashRows = await showTrash(); drawTrash(); }
  async function openTrash() {
    await flushPurge();
    trashOpen = true;
    Object.assign(trashState, { type: 'all', sort: 'new', period: 'any' });
    closeFolderFind('trash');
    const tt = document.getElementById('trash-title');
    if (!tt.querySelector('.title-search')) tt.insertAdjacentHTML('beforeend', findBtnHtml());
    document.getElementById('home-main').classList.add('hidden');
    document.getElementById('trash-view').classList.remove('hidden');
    updateBackButtonState();
    await loadTrash();
  }
  bindToolbar(document.getElementById('trash-toolbar'), trashState, drawTrash);
  document.getElementById('open-trash-btn').addEventListener('click', openTrash);
  document.getElementById('trash-title').addEventListener('click', (e) => { if (e.target.closest('.title-search')) toggleFolderFind('trash'); });
  document.getElementById('vault-trash-title').addEventListener('click', (e) => { if (e.target.closest('.title-search')) { armVaultAutoLock(); toggleFolderFind('vtrash'); } });
  document.getElementById('trash-list').addEventListener('click', async (e) => {
    const restore = e.target.closest('.trash-restore-btn'), purge = e.target.closest('.trash-purge-btn');
    const rowEl = e.target.closest('.trash-row');
    if (!restore && !purge && rowEl && !e.target.closest('.row-actions')) { openTrashPreview(rowEl.dataset.id, false); return; }
    if (restore) {
      const id = restore.dataset.id, was = trashRows.find((r) => r.id === id)?.deleted_at ?? Date.now();
      await window.Arkly.restoreEntry(id);
      await loadTrash();
      renderMainTimeline().catch(() => {});
      toast(tap('js.app.restored'), false, { label: tap('js.app.undo'), isVault: false, run: async () => { // back into the trash with its original deleted date
        try { await softDelete(db, id); await db.run(`UPDATE entries SET deleted_at = ? WHERE id = ?`, [was, id]); await loadTrash(); await renderMainTimeline(); toast(tap('js.app.moved_back_to_trash')); }
        catch (err) { toast(tap('js.app.could_not_undo', { reason: err.message || err })); }
      } });
    } else if (purge && await askYesNo({ title: tap('js.app.delete_permanently_title'), text: tap('js.app.cannot_be_undone'), yes: tap('js.app.delete'), no: tap('js.app.keep') })) {
      await flushPurge();
      const id = purge.dataset.id, row = trashRows.find((r) => r.id === id);
      trashRows = trashRows.filter((r) => r.id !== id);
      drawTrash();
      pendingPurge = { id, isVault: false, timer: setTimeout(flushPurge, UNDO_MS + 300) };
      toast(tap('js.app.deleted_permanently'), false, { label: tap('js.app.undo'), isVault: false, run: () => {
        if (pendingPurge?.id !== id) return;
        clearTimeout(pendingPurge.timer); pendingPurge = null;
        if (row) trashRows.push(row);
        drawTrash();
        toast(tap('js.app.kept_in_trash'));
      } });
    }
  });

  // ---- Trash preview (Decision 433): a trashed item opens read only, to check it is the right one before it is restored or deleted for
  // good. Notes show their text; photos, videos and recordings play from memory (dropped on close); Pdf and Files open in Arkly's own
  // viewers, read only and full screen (text and code, Word, Excel, PowerPoint, PDF, audio), with an "Open as" choice of every viewer for a
  // type that has none or a file with no extension (Decision 440); no phone app is ever offered for a trashed file. Reminder, Money and
  // Location show their details line. Restore asks first; Delete permanently is the Trash's own question.
  async function openTrashPreview(id, isVault) {
    if (activeTrashPreview) return;
    const listRow = (isVault ? vaultTrashRows : trashRows).find((r) => r.id === id);
    const listEl = document.getElementById(isVault ? 'vault-trash-list' : 'trash-list');
    const rowEl = listEl.querySelector(`.trash-row[data-id="${CSS.escape(id)}"]`);
    if (!listRow || !rowEl || (isVault && !privateSessionKey)) return;
    const dlg = document.getElementById('trash-preview-dialog'), body = document.getElementById('tp-body');
    const urls = [], editors = [];
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true; activeTrashPreview = null;
      editors.forEach((e) => { try { e.destroy(); } catch { /* gone */ } });
      body.querySelectorAll('audio, video').forEach((m) => { try { m.pause(); } catch { /* not playing */ } });
      body.replaceChildren();
      urls.forEach((u) => URL.revokeObjectURL(u));
      dlg.classList.add('hidden');
      updateBackButtonState();
    };
    activeTrashPreview = { close, isVault };
    document.getElementById('tp-title').textContent = listRow.label;
    document.getElementById('tp-sub').textContent = (rowEl.querySelector('.row-when') || rowEl.querySelector('.row-meta')).textContent;
    body.replaceChildren();
    const add = (el) => { if (!closed) body.appendChild(el); return el; };
    const text = (t, cls = 'tp-note') => { const el = document.createElement('div'); el.className = cls; el.textContent = t; return add(el); };
    // A labelled list of facts (Decision 442); empty values are left out.
    const kv = (pairs, cls = 'tp-dl') => {
      const ok = pairs.filter(([, v]) => v !== undefined && v !== null && v !== '');
      if (!ok.length) return null;
      const dl = document.createElement('dl'); dl.className = cls;
      for (const [k, v] of ok) { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = v; dl.append(dt, dd); }
      return add(dl);
    };
    const act = (id2) => listEl.querySelector(`.${isVault ? 'vtrash' : 'trash'}-${id2}-btn[data-id="${CSS.escape(id)}"]`);
    document.getElementById('tp-close-btn').onclick = close;
    document.getElementById('tp-restore-btn').onclick = async () => {
      if (!(await askYesNo({ title: tap('js.app.tp_restore_title'), text: tap('js.app.tp_restore_text'), yes: tap('js.app.restore'), no: tap('js.app.tp_not_now') }))) return;
      const b = act('restore');
      close();
      if (b) b.click();
    };
    document.getElementById('tp-purge-btn').onclick = () => { const b = act('purge'); if (!b) return; close(); b.click(); }; // asks "Delete permanently?" and keeps its Undo
    dlg.classList.remove('hidden');
    updateBackButtonState();
    try {
      const full = ((await db.query(`SELECT * FROM entries WHERE id = ?`, [id])).values || [])[0];
      if (!full || closed) return;
      const type = full.type;
      if (type === 'note') {
        // the note as it was written: colours, bold, italic, underline, lists and their indent, in a read-only editor (Decision 442)
        const raw = isVault ? await vaultNoteText(id) : full.body_text || '';
        const { text: t, spans } = splitNoteStyle(raw || '');
        if (!t.trim()) text(tap('js.app.tp_empty_note'));
        else {
          const holder = document.createElement('div'); holder.className = 'tp-editor ev-code'; add(holder);
          const mod = await loadCodeEditor();
          if (closed) return;
          editors.push(mod.createCodeEditor({ parent: holder, text: t, spans, name: '', kind: 'note', editable: false, ui: { askText: async () => null } }));
        }
      } else if (type === 'image' || type === 'voice') {
        let url;
        const mime = mimeTypeForVaultRow(full);
        if (isVault) url = (await openVaultEntry(id)).blobUrl;
        else url = URL.createObjectURL(new Blob([await readEntryBytes(full)], { type: mime }));
        urls.push(url);
        if (closed) return;
        const el = document.createElement(type === 'voice' ? 'audio' : mime.startsWith('video/') ? 'video' : 'img');
        el.className = 'tp-media'; el.src = url;
        if (el.tagName !== 'IMG') el.controls = true;
        add(el);
      } else if (type === 'pdf' || type === 'file') {
        const own = type === 'pdf' ? 'pdf' : arklyKind(full.extension);
        text(tap(type === 'pdf' ? (full.extension ? 'js.app.tp_pdf_ext' : 'js.app.tp_pdf_noext') : (full.extension ? 'js.app.tp_file_ext' : 'js.app.tp_file_noext'), { ext: full.extension }));
        const item = isVault ? { id, type, label: listRow.label, extension: full.extension || '' } : full;
        const media = document.createElement('div'); media.className = 'tp-view';
        const FORCED_EXT = { image: 'jpg', video: 'mp4', audio: 'mp3' };
        const showMedia = async (kind) => { // photo, video or sound shown here from memory
          media.replaceChildren();
          const note2 = document.createElement('div'); note2.className = 'tp-note'; note2.textContent = tap('js.app.tp_loading'); media.appendChild(note2);
          try {
            const bytes = isVault ? await vaultFileBytes(id) : await readEntryBytes(full);
            if (closed) return;
            const ext = arklyKind(full.extension) === kind ? full.extension : FORCED_EXT[kind];
            const url = URL.createObjectURL(new Blob([bytes], { type: mimeTypeForVaultRow({ type: 'image', extension: ext }) }));
            urls.push(url);
            const el = document.createElement(kind === 'audio' ? 'audio' : kind === 'video' ? 'video' : 'img');
            el.className = 'tp-media'; el.src = url;
            if (el.tagName !== 'IMG') el.controls = true;
            media.replaceChildren(el);
          } catch (err) { if (!closed) note2.textContent = tap(kind === 'audio' ? 'js.app.tp_show_failed_audio' : kind === 'video' ? 'js.app.tp_show_failed_video' : 'js.app.tp_show_failed_image', { reason: err.message || err }); }
        };
        // Everything else opens in the full-screen viewer, read only; the preview waits behind it and is back when the viewer closes.
        const run = async (kind) => {
          if (kind === 'image' || kind === 'video' || kind === 'audio') { await showMedia(kind); return; }
          media.replaceChildren();
          dlg.classList.add('hidden');
          try { await openFileInArkly(item, isVault, { viewOnly: true, forceKind: kind }); }
          catch (err) { toast(tap('js.app.tp_could_not_open', { reason: err.message || err })); }
          finally { if (!closed) { dlg.classList.remove('hidden'); updateBackButtonState(); } }
        };
        const mkBtn = (label, kind, cls) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label; b.onclick = () => run(kind); return b; };
        if (own) add(mkBtn(tap('js.app.tp_open'), own, 'tp-open'));
        else text(tap('js.app.tp_no_viewer'));
        const chips = add(document.createElement('div'));
        chips.className = 'tp-chips';
        const lab = document.createElement('span'); lab.textContent = tap('js.app.tp_open_as'); chips.appendChild(lab);
        for (const [label, kind] of [[tap('js.app.tp_as_text'), 'text'], [tap('js.app.tp_as_image'), 'image'], [tap('js.app.tp_as_audio'), 'audio'], [tap('js.app.tp_as_video'), 'video'], [tap('js.app.tp_as_pdf'), 'pdf'], [tap('js.app.tp_as_document'), 'docx'], [tap('js.app.tp_as_spreadsheet'), 'xlsx'], [tap('js.app.tp_as_presentation'), 'pptx'], [tap('js.app.tp_as_bytes'), 'bytes']]) chips.appendChild(mkBtn(label, kind, 'tp-chip'));
        add(media);
      } else if (type === 'money' || type === 'expense') {
        const d = isVault ? (await loadVaultEntryContent(db, privateSessionKey, id)).content.money : Money.fromRow(full);
        if (!d) text(tap('js.app.tp_details_unreadable'));
        else {
          const fmt = (n) => Money.formatAmount(n, d.cur || currencySymbol), st = Money.status(d);
          kv([[tap('js.app.tp_kind'), Money.KIND_LABELS[d.kind]], [tap('js.app.tp_amount'), fmt(d.amount)], ...(d.person && !Money.isUpcoming(d) ? [[tap('js.app.tp_name'), d.person]] : []), [tap('js.app.tp_tags'), d.category], [tap('js.app.tp_method'), Money.methodLine(d, fmt)], [tap('js.app.tp_date'), formatSavedDate(d.at)],
            ...(d.via ? [[tap('js.app.tp_via'), Money.VIA_LABELS[d.via]]] : []),
            ...(Money.isUpcoming(d) ? [[tap('js.app.tp_name'), d.person], [tap('js.app.tp_due'), formatSavedDate(d.due)], ...(d.repeat ? [[tap('js.app.tp_repeats'), Money.REPEAT_LABELS[d.repeat]]] : []), ...(d.until ? [[tap('js.app.tp_ends'), formatSavedDate(d.until)]] : []), [tap('js.app.tp_status'), Money.STATUS_LABELS[st]]] : []),]);
        }
        if (!isVault && full.description) kv([[tap('js.app.tp_notes'), full.description]]);
      } else if (type === 'reminder') {
        kv([[tap('js.app.tp_when'), full.fire_at ? formatSavedDate(full.fire_at) : ''], [tap('js.app.tp_repeats'), { daily: tap('js.app.tp_daily'), weekly: tap('js.app.tp_weekly'), monthly: tap('js.app.tp_monthly') }[full.repeat_rule] || (full.fire_at ? tap('js.app.tp_once') : '')],
          [tap('js.app.tp_done'), full.completed_at ? formatSavedDate(full.completed_at) : full.fire_at ? tap('js.app.tp_not_done') : ''], [tap('js.app.tp_snoozed_until'), full.snoozed_until ? formatSavedDate(full.snoozed_until) : '']]);
        if (!isVault && full.description) kv([[tap('js.app.tp_notes'), full.description]]);
      } else if (type === 'location') {
        // the coordinates and the grid plot the entry was saved with (no map tiles are ever stored)
        let la = null, lo = null;
        if (isVault) { const loc = (await loadVaultEntryContent(db, privateSessionKey, id)).content.location; if (loc) { la = loc.latitude; lo = loc.longitude; } }
        else { la = full.latitude; lo = full.longitude; }
        if (la == null || lo == null) text(tap('js.app.tp_no_coordinates'));
        else {
          const plot = document.createElement('div'); plot.className = 'tp-plot'; plot.innerHTML = locationPlotSvg(la, lo); add(plot);
          kv([[tap('js.app.tp_coordinates'), formatCoords(la, lo)], [tap('js.app.tp_decimal'), `${la.toFixed(6)}, ${lo.toFixed(6)}`]]);
        }
        kv([[tap('js.app.tp_name'), listRow.label]]);
        if (!isVault && full.description) kv([[tap('js.app.tp_notes'), full.description]]);
      } else text(tap('js.app.tp_nothing_to_show'));
      if (closed) return;
      // what every kind shows last: the size of a file and when it was made and last changed (Decision 442)
      let size = 0;
      if (type === 'image' || type === 'voice' || type === 'pdf' || type === 'file') { try { size = isVault ? await vaultTrashSize(db, privateSessionKey, full) : await fileSize(full); } catch { size = 0; } }
      if (closed) return;
      kv([[tap('js.app.tp_size'), size ? formatBytes(size) : ''], [tap('js.app.tp_created'), full.created_at ? formatSavedDate(full.created_at) : ''], [tap('js.app.tp_last_changed'), full.updated_at && full.updated_at !== full.created_at ? formatSavedDate(full.updated_at) : '']]);
    } catch (err) { if (!closed) { body.replaceChildren(); text(tap('js.app.tp_could_not_open', { reason: err.message || err })); } }
  }

  // ---- Private Vault ----
  async function refreshVaultGateView({ prompt = true } = {}) {
    const cred = await db.query(`SELECT vault_wrap FROM credentials WHERE id=1`);
    const needsSetup = !cred.values[0]?.vault_wrap;
    const unlocked = !needsSetup && !!privateSessionKey;
    const locked = !needsSetup && !unlocked;

    document.getElementById('vault-pin-setup-view').classList.toggle('hidden', !needsSetup);
    document.getElementById('vault-locked-view').classList.toggle('hidden', !locked);
    // The actual content — capture bar, search, tabs, list, trash, auto-lock settings — only
    // shows once genuinely unlocked (privateSessionKey set). This is the fix for the reported
    // bug: previously nothing gated this on lock state at all (see Decision 54).
    document.getElementById('vault-content').classList.toggle('hidden', !unlocked);
    // Lock/unlock toggle (Decision 65) — replaces the old #vault-lock-btn entirely (removed from
    // the vault banner as redundant). Same visibility rule that button had: only makes sense once
    // there's something to lock, hidden on the setup/locked gate. This is the second of the two
    // exclusions the universal button needs — the first (the app-open lock screen) is handled once
    // in showScreen(), but vault-screen doesn't change screen id when its internal gate/content
    // substate toggles, so that exclusion has to live here instead.
    // Only while the Vault is on view: this runs after an await, so a lock from the Vault button has already moved to Home by now,
    // and hiding the shared button there removed Home's lock button (Session 94).
    const vaultOnView = !document.getElementById('vault-screen')?.classList.contains('hidden');
    if (vaultOnView) document.getElementById('lock-toggle-btn')?.classList.toggle('hidden', !unlocked);
    if (unlocked) renderVault(); // counts and any open folder (biometric unlock reaches here too)
    if (vaultOnView) updateLockButtonDisabledState(true); // vault context never shows "disabled" — always has a PIN by the time it's shown

    const settings = await getBiometricSettings();
    // The unlock button belongs on the locked gate (it's how you get in); the enable/disable
    // toggle belongs only once you're actually inside — it configures the vault, it isn't part of
    // getting into it (Session 31 bug: both were shown together on the locked page before this).
    const vaultBioUnlockBtn = document.getElementById('vault-biometric-unlock-btn');
    if (vaultBioUnlockBtn) vaultBioUnlockBtn.classList.toggle('hidden', !locked || !settings.vaultEnabled || !settings.available);
    const vaultBioRow = document.getElementById('vault-biometric-row');
    const vaultBioToggle = document.getElementById('vault-biometric-toggle');
    if (vaultBioRow && vaultBioToggle) {
      vaultBioRow.classList.toggle('hidden', !unlocked || !settings.available);
      vaultBioToggle.checked = settings.vaultEnabled;
    }

    // Default to biometric when it's enabled — same as the app-open lock screen. Guarded so it
    // only fires once per fresh "locked" state, not on every re-render while still locked (e.g.
    // re-visiting the Vault tab after cancelling once shouldn't re-prompt every single time).
    if (prompt && locked && settings.vaultEnabled && settings.available && !vaultBioAutoPrompted && vaultBioMayPrompt()) {
      vaultBioAutoPrompted = true;
      const result = await window.tryBiometricUnlockVault();
      if (result.success) await refreshVaultGateView();
      else if (result.reason === 'reset') { toast(vaultBioFailMessage(result)); await refreshVaultGateView({ prompt: false }); }
    }
  }
  // Exposed the same way window.attemptUnlock/tryBiometricUnlockVault already are — goBack()
  // (top-level, outside this DOMContentLoaded closure) needs to call this when returning to Vault.
  window.refreshVaultGateView = refreshVaultGateView;
  // A lock that fires while the Vault is on view (idle timer, app to background, screen off) used to clear the key and the
  // lists but leave the content showing, with the unlocked icon and no PIN prompt. No biometric prompt here: the app may be
  // in the background; the prompt comes when the app is back in front (appStateChange).
  onVaultLocked = () => {
    if (!document.getElementById('vault-screen')?.classList.contains('hidden')) refreshVaultGateView({ prompt: false });
  };

  document.getElementById('vault-setup-pin-btn').addEventListener('click', async () => {
    if (!check([repeated('vault-setup-pin-input', 'vault-setup-pin-again')])) return;
    if (!(await confirmStrength('pin', document.getElementById('vault-setup-pin-input').value))) return;
    const pinValue = document.getElementById('vault-setup-pin-input').value, hintValue = document.getElementById('vault-setup-pin-hint-input').value;
    let r = await setupVaultPin(pinValue, hintValue);
    if (r.reason === 'old-format') {
      const go = await askYesNo({ title: tap('js.app.erase_old_title'), text: tnap('js.app.erase_old_text', r.count), yes: tap('js.app.erase_continue'), no: tap('js.app.cancel') });
      if (!go) return;
      r = await setupVaultPin(pinValue, hintValue, { eraseOld: true });
    }
    if (!r.success) { toast(tap('js.app.vault_setup_failed')); return; }
    await refreshVaultGateView();
  });
  document.getElementById('vault-unlock-btn').addEventListener('click', async () => {
    const result = await unlockVault(document.getElementById('vault-pin-input').value);
    if (result.success) { clearSecretInputs(VAULT_SECRET_INPUT_IDS); await refreshVaultGateView(); renderVault(); }
    else if (result.setupNeeded) await refreshVaultGateView();
    else if (!result.failed) toast(tap('js.app.wrong_pin'));
  });
  document.getElementById('vault-biometric-unlock-btn')?.addEventListener('click', async () => {
    const result = await window.tryBiometricUnlockVault();
    if (result.success) { await refreshVaultGateView(); renderVault(); }
    else {
      toast(vaultBioFailMessage(result));
      if (result.reason === 'reset') await refreshVaultGateView({ prompt: false }); // the button goes away with the setting
    }
  });
  // vault-lock-btn removed (Decision 65) — replaced by the universal #lock-toggle-btn, wired
  // further down near the power button, which does exactly what this used to: lockVault() then
  // an immediate synchronous showScreen('main-screen') (Session 31 bug fix preserved — no
  // awaiting an async gate refresh first, which used to delay the actual screen switch).
  // NOTE: no unconditional refreshVaultGateView() call here at initial setup — that used to be a
  // line right here, and it was a real bug (Decision 59): refreshVaultGateView() auto-triggers a
  // biometric attempt for the Vault when enabled (Decision 56), so calling it during cold-start
  // setup — before the user has even reached, let alone tapped, the Vault tab — fired a SECOND
  // biometric prompt racing against the app-lock screen's own one, and could silently unlock the
  // Vault in the background while the person was still looking at the app's lock screen. The nav
  // handler below already calls this fresh every time the Vault tab is actually tapped; nothing
  // needs it to run any earlier than that, since vault-screen itself starts hidden regardless.

  // ---- Bottom nav: Home / Vault — Decision 61 dropped Settings as a third tab; it's reached via
  // the "App Settings" tile inside Home instead (below), same screens/gates otherwise unchanged.
  // Home and Settings are tabs within main-screen; Vault is its own
  // screen with its own gate (Decision 54 — that gate previously lived in Settings, disconnected
  // from vault-screen entirely, so this button skipped it and opened straight into the content). ----
  // Only buttons with a data-nav attribute (Home/Vault) — the universal Back button living in the
  // middle nav slot (Decision 65) is also a <button> inside #bottom-nav but has no data-nav, and
  // is wired separately below with its own, different behavior (goBack(), not "jump to this tab").
  document.querySelectorAll('#bottom-nav button[data-nav]').forEach((btn) => btn.addEventListener('click', async () => {
    const tab = btn.dataset.nav;
    if (tab === 'vault') {
      // The Vault tab lands on the card grid (Decision 194): Trash and Settings close too, or closeVaultFolder() would show the grid above them.
      closeVaultTrash();
      if (vaultSettingsOpen) { if (!(await leaveIfClean(VAULT_SETTINGS_PENDING))) return; closeVaultSettings(); }
      closeVaultFolder(); showScreen('vault-screen'); await refreshVaultGateView();
    }
    else {
      if (tab === 'home') { closeTrash(); closeFolder(); } // tapping Home always lands on the card grid, not an open folder or the Trash (Decisions 81, 218)
      showScreen('main-screen', { tab });
    }
  }));

  // "App Settings" tile (Decision 61) — the settings-tab panel itself is unchanged, only its entry
  // point moved from a bottom-nav button to this tile. Getting back out again is the universal
  // Back button (Decision 65) — the old dedicated "← Back to Home" link is gone, replaced by it.
  document.getElementById('open-settings-tile').addEventListener('click', () => switchMainTab('settings'));

  // Universal Back button (Decision 65) — middle slot of the bottom nav, present wherever the nav
  // itself is (main-screen/vault-screen; hidden together with it elsewhere, for free, since it's
  // physically inside #bottom-nav rather than a separate always-present element like the power
  // button). Replaces every dedicated "back"/"back to home" element that existed before this.
  // Soft glow on tap (Decision 66): re-added and forced to reflow before re-adding so a rapid
  // second tap restarts the animation rather than the class-already-present no-op it would
  // otherwise be; removed again on animationend so the class doesn't linger as dead state.
  const navBackBtn = document.getElementById('nav-back-btn');
  navBackBtn.addEventListener('click', () => {
    navBackBtn.classList.remove('glow');
    void navBackBtn.offsetWidth; // forces a reflow, so the animation restarts on back-to-back taps
    navBackBtn.classList.add('glow');
    goBack();
  });
  navBackBtn.addEventListener('animationend', () => navBackBtn.classList.remove('glow'));

  // Redraw after an Undo: Home (folder list, counts, totals), Home search and, when unlocked, the Vault.
  refreshAfterUndo = async () => {
    await renderMainTimeline();
    document.getElementById('search-input')?.dispatchEvent(new Event('input'));
    if (privateSessionKey) renderVault();
  };

  // Android Back button and back gesture: the same action as the on-screen Back button, with the same glow. Where that
  // button is disabled (a section's landing page) the second Back in a row sends the app to the background, which locks it (Decision 45); the lock gate does so at once (Decision 287).
  const systemBack = () => {
    if (handleWidgetBack()) return; // an open widget capture closes first (Decision 266)
    if (levelPassRunning() || !document.getElementById('vault-level-overlay').classList.contains('hidden')) return; // files are being rewritten
    if (!backAction()) { backFromLanding(); return; }
    lastLandingBackAt = 0; // a Back that went somewhere starts the exit count again
    navBackBtn.classList.remove('glow');
    void navBackBtn.offsetWidth;
    navBackBtn.classList.add('glow');
    goBack();
  };
  App.addListener('backButton', systemBack);
  window.ArklyBack = systemBack; // the edge swipe on layers (motion.js) takes the same path as the system Back

  // Same glow on the row action buttons (Edit, Share, Download, Delete): one delegated listener covers every list,
  // including rows drawn later. Only the tapped button glows; the row itself stays still (see style.css).
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.row-actions .icon-btn');
    if (!b) return;
    b.classList.remove('glow');
    void b.offsetWidth; // restarts the animation on back-to-back taps
    b.classList.add('glow');
  });
  document.addEventListener('animationend', (e) => { if (e.target.classList?.contains('icon-btn')) e.target.classList.remove('glow'); });

  // Overlays (editor, viewer, Save dialog, modals) cover the page, so while one is open the nav shrinks to just Back
  // above it (CSS: body.overlay-open) and Back dismisses it (Decision 104). Class changes cover every open/close path,
  // including a lock's forced close.
  const syncOverlayChrome = () => {
    const open = !!document.querySelector('#editor-screen:not(.hidden):not(.np-pane), #viewer-screen:not(.hidden), #explorer-screen:not(.hidden), #phone-screen, .modal-overlay:not(.hidden)');
    document.body.classList.toggle('overlay-open', open);
    updateBackButtonState();
  };
  new MutationObserver(syncOverlayChrome).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  syncOverlayChrome();

  // Power button (Decision 61, confirmation removed in Decision 62) — small, fixed, present on
  // every screen except the app-open lock screen (handled in showScreen() above) since it lives
  // outside any .screen element rather than being duplicated into each one. @capacitor/app's own
  // exitApp(), native-Android-only (no equivalent close action exists for a plain web view, so
  // it's a no-op there with a clear message rather than a silent failure). Locking on
  // backgrounding (Decision 45) already covers what happens on next open; this button doesn't
  // need to duplicate that. No confirmation dialog — removed on request; a mistaken tap just
  // re-opens the app same as a mistaken tap of the OS back button would.
  document.getElementById('power-close-btn').addEventListener('click', async () => {
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) { toast(tap('js.app.close_preview_only')); return; }
    const { App } = await import('@capacitor/app');
    App.exitApp();
  });

  // Lock/unlock toggle (Decision 65) — same fixed-position pattern as the power button, but
  // context-aware rather than doing one fixed thing: it locks whichever of the app or the Vault is
  // currently what's on screen, decided at click time by checking which is actually visible rather
  // than tracking a separate "which context" flag that could drift out of sync with the DOM.
  // Always shown in its "unlocked" appearance because both places it's visible (Decision 65's two
  // exclusions, in showScreen() and refreshVaultGateView() above) are themselves already-unlocked
  // states — there's no case where this button needs to show a "locked" appearance.
  document.getElementById('lock-toggle-btn').addEventListener('click', async () => {
    // Decided by the screen on view, not by #vault-content's class: that class is only reset when the Vault gate
    // is next shown, so it stayed visible after leaving the Vault and made this button act on the Vault from Home
    // and Settings (Decision 94).
    if (currentLocation === 'vault') {
      lockVault();
      // Immediate, synchronous navigation, same fix Session 31 made for the old vault-lock-btn —
      // no awaiting an async gate refresh first, which would delay the actual screen switch.
      showScreen('main-screen');
      return;
    }
    // Main app: showLockScreen() already contains all the right logic for this (checks whether a
    // password is even set, shows the real lock screen if so, or is a harmless no-op re-entry to
    // Home if it's quick access with nothing to lock) — reusing it here instead of duplicating
    // that branching. First-run setup (no credentials row yet) safely no-ops via the same guard.
    if (document.getElementById('first-run-setup').classList.contains('hidden')) {
      disarmAppAutoLock();
      await showLockScreen();
    }
  });

  // ---- Vault mirrors Home (Decision 85): cards are folders with count badges, each folder has a New
  // button, a universal New asks for a type, and the list under the search box is search results only.
  // Counts and lists read the in-memory index (Decision 39), never the DB. ----
  // Vault Money rows show kind, amount, status and date from the unlocked index; the label is the readable summary, as on Home (Decision 143).
  function vaultRowProps(e, inFolder = false) {
    const m = e.type === 'money' && e.money ? moneyRowMeta(e.money, vSavedAt(e)) : e.type === 'reminder' ? rowMeta(e, inFolder) : rowMeta({ type: e.type, created_at: e.createdAt, updated_at: e.updatedAt }, inFolder);
    return { id: e.id, type: e.type, label: e.label, tags: e.tags, ext: e.extension, ...m, ...(inFolder && SIZED_TYPES.has(e.type) ? { size: e.sizeBytes || 0 } : {}) }; // the size comes from the unlocked index (Decision 427)
  }
  function vaultRowsHtml(items, finding = false) {
    return groupedHtml(items, vSavedAt, (e) => entryRowHtml({ ...vaultRowProps(e, true), play: e.type === 'voice' }, 'vault')) || emptyStateHtml(finding ? 'search' : 'folder');
  }

  function renderVaultCounts() {
    const byType = {};
    for (const e of browseVault('all')) byType[e.type] = (byType[e.type] || 0) + 1;
    document.querySelectorAll('#vault-capture-bar button[data-vault-type]').forEach((btn) => {
      const n = byType[btn.dataset.vaultType] || 0;
      btn.querySelector('.card-count').textContent = n ? String(n) : '';
    });
  }

  function renderVaultFolderList() {
    const container = document.getElementById('vault-folder-list');
    const items = applyVaultFind(browseVault(openVaultFolderType)).slice().sort((a, b) => vSavedAt(a) - vSavedAt(b)); // oldest first (Decisions 350, 352)
    if (openVaultFolderType === 'image') { // Gallery, decoded in memory only (Decisions 105, 306)
      renderGallery(container, items, true, async () => renderVault());
      return;
    }
    const tabItems = openVaultFolderType === 'reminder' ? reminderTabItems(items, vaultReminderLog, reminderTab.vault, { savedAt: vSavedAt, newestFirst: false }) : null; // Decision 357
    if (tabItems) swipeItems.vault.reminder = tabItems.map((it) => it.row);
    if (openVaultFolderType === 'location') swipeItems.vault.location = items;
    if (openVaultFolderType === 'note') swipeItems.vault.note = items;
    container.innerHTML = tabItems
      ? (groupedHtml(tabItems, reminderTab.vault === 'upcoming' ? upcomingDue : (it) => it.at, (it) => entryRowHtml({ ...vaultRowProps(it.row, true), ...reminderItemMeta(it), alert: reminderAlertOf(it) }, 'vault'), Date.now(), reminderTab.vault === 'upcoming' ? upcomingLabel : undefined) || emptyStateHtml(folderFind.vault ? 'search' : 'folder'))
      : (openVaultFolderType === 'note' && noteView === 'grid' && items.length ? noteGridHtml(items, vSavedAt, true) : vaultRowsHtml(items, !!folderFind.vault));
    if (openVaultFolderType === 'note' && noteView === 'grid') fillVaultNotePreviews(container);
    if (tabItems) { // the log is read from the database; the list redraws once if it differs from the copy drawn
      loadReminderLog(db).then((l) => {
        if (!privateSessionKey || openVaultFolderType !== 'reminder' || JSON.stringify(l) === JSON.stringify(vaultReminderLog)) return;
        vaultReminderLog = l; renderVaultFolderList();
      }).catch(() => {});
    }
    if (openVaultFolderType === 'voice') { voiceFolderItems.vault = items; paintRowPlay(); }
    container.querySelectorAll('.entry-row').forEach((r) => r.addEventListener('click', async (e) => {
      if (e.target.closest('.row-actions')) return;
      await openEntry(r.dataset.id, true, items.find((i) => i.id === r.dataset.id));
      renderVault();
    }));
    container.querySelectorAll('.vault-share-btn').forEach((b) => b.addEventListener('click', () => window.Arkly.shareEntry(b.dataset.id)));
    container.querySelectorAll('.vault-download-btn').forEach((b) => b.addEventListener('click', () => window.Arkly.downloadPlain(b.dataset.id)));
    container.querySelectorAll('.vault-edit-btn').forEach((b) => b.addEventListener('click', async () => {
      await editEntryUI(items.find((i) => i.id === b.dataset.id), true);
      renderVault();
    }));
    container.querySelectorAll('.vault-move-btn').forEach((b) => b.addEventListener('click', async () => {
      await moveEntryUI(b.dataset.id, false);
      if (privateSessionKey) renderVault();
    }));
    container.querySelectorAll('.vault-delete-btn').forEach((b) => b.addEventListener('click', async () => {
      await deleteVaultEntry(b.dataset.id);
      renderVault();
      offerUndo([b.dataset.id], { isVault: true });
    }));
    paintSelection();
  }

  // Call only while unlocked (browseVault/searchVault throw otherwise).
  function renderVault() {
    renderVaultCounts();
    if (openVaultFolderType) renderVaultFolderList();
    if (searchOpen && searchMode === 'vault') runVaultSearch();
    renderVaultMoneySummary();
  }

  async function startVaultCapture(type) {
    try {
      if (type === 'note') {
        // Every change is saved at once (Decision 407): the note is created with the first character.
        const session = makeNoteSession({ isVault: true });
        await openTextEditor({ text: '', isVault: true, session });
        renderVault();
      } else if (type === 'voice') {
        await startVoiceRecordingUI(async ({ recordDataBase64, mimeType }) => {
          try {
            const mark = overlayAbortCount, key = privateSessionKey; // key read now: a Vault lock clears it
            const d = await openSaveDialog({ heading: tap('js.app.save_recording'), defaultName: `Voice ${lf.time(new Date())}`, isVault: true, discardLabel: tap('js.app.rec_discard') });
            if (!d) {
              if (overlayAbortCount !== mark) await autosaveVoice({ isVault: true, key, base64: recordDataBase64, mimeType }); // locked meanwhile: keep the take
              else toast(tap('js.app.recording_discarded'));
              return;
            }
            await captureToVault({ type: 'voice', label: d.name, tags: d.tags, description: d.description, fileData: recordDataBase64, extension: extensionForMimeType(mimeType) });
            renderVault();
            toast(tap('js.app.saved_vault'));
          } catch (err) { toast(tap('js.app.could_not_save', { reason: err.message || err })); }
        }, { isVault: true });
      } else if (type === 'money') {
        // Form, then the Save dialog. The name defaults to a generic one: the label is the only plaintext a Vault row carries (Decision 135).
        await loadCurrencySymbol();
        const items = vaultMoneyItems();
        let details = null, d = null, held = { tags: [], notes: '' };
        const knownTags = await listKnownTags(db, listTagsForScope, true).catch(() => []);
        const mark = overlayAbortCount;
        const draft = formDraft('money', true); // Decision 189
        try {
          while (!d) {
            details = await openMoneyForm({ details, items, symbol: currencySymbol, hooks: vaultMoneyHooks, draft, tags: held.tags, notes: held.notes, known: knownTags, toast, addAccount: () => addAccountFlow(true), notifyOk: false });
            if (!details) break;
            held = moneyFormExtras();
            d = await openSaveDialog({ heading: tap('js.app.save_vault_money'), defaultName: Money.summary(details), isVault: true, discardLabel: tap('js.app.back_to_amount'), draft, tags: held.tags, description: held.notes, notes: false, tagsShown: false });
            if (!d && overlayAbortCount !== mark) break; // locked meanwhile
          }
        } finally { draft.end(); }
        if (!d) { if (!draft.locked) await draft.clear(); return; }
        await captureToVault({ type: 'money', label: d.name, tags: d.tags, description: d.description, money: details });
        await draft.clear();
        renderVault();
        toast(tap('js.app.saved_vault'));
      } else if (type === 'reminder') {
        // Name, note, when and repeat in one Save dialog, as for Home. The notification says only "Vault Reminder" (Decision 140).
        const draft = formDraft('reminder', true); // Decision 189
        let d;
        try { d = await openSaveDialog({ heading: tap('js.app.new_vault_reminder'), defaultName: `Reminder ${lf.time(new Date())}`, isVault: true, discardLabel: tap('js.app.rec_discard'), reminder: {}, draft }); } finally { draft.end(); }
        if (!d) { if (!draft.locked) await draft.clear(); return; }
        const id = await captureToVault({ type: 'reminder', label: d.name, tags: d.tags, description: d.description, fireAt: d.fire_at, repeatRule: d.repeat_rule });
        if (d.alert !== undefined) setReminderAlert(id, d.alert); // Decision 363
        await draft.clear();
        renderVault();
        try {
          await scheduleReminder({ id, label: d.name, fire_at: d.fire_at, repeat_rule: d.repeat_rule, is_private: 1 });
          toast(d.repeat_rule ? tap('js.app.vault_reminder_saved') : reminderSetText(d.fire_at));
        } catch (err) {
          toast(tap('js.app.vault_reminder_notification_failed', { reason: err.message || err }));
        }
      } else if (type === 'location') {
        // Same chooser, paste dialog and Save dialog as Home. The coordinates go inside the encrypted body (Decision 142).
        const picked = await pickLocation(true);
        if (!picked) return;
        await captureToVault({ type: 'location', label: picked.d.name, tags: picked.d.tags, description: picked.d.description, location: { latitude: picked.lat, longitude: picked.lng } });
        await picked.draft.clear();
        renderVault();
        toast(tap('js.app.saved_vault'));
      } else {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = acceptForType(type);
        input.multiple = true; // same as Home (Decision 84): several files offer keep-each-name or one numbered name
        input.onchange = async () => {
          const picked = Array.from(input.files || []);
          if (!picked.length) return;
          try {
            const files = readPicked(picked);
            const single = files.length === 1;
            const d = await openSaveDialog({
              heading: single ? (type === 'image' ? tap('js.app.save_to_gallery') : type === 'pdf' ? tap('js.app.save_pdf') : tap('js.app.save_files_heading')) : tnap('js.app.save_n_files', files.length),
              defaultName: single ? files[0].name : (VAULT_TYPE_LABELS[type] || type),
              count: files.length, isVault: true, discardLabel: tap('js.app.rec_discard')
            });
            if (!d) return;
            const numbered = !single && d.mode === 'number';
            const start = numbered ? nextBatchStart(getVaultIndex(), type, d.name) : 0; // continues after the highest "<name> N" (Decision 174)
            const prog = beginSaveCard(files);
            try {
              for (let i = 0; i < files.length; i++) {
                const f = files[i];
                await savePicked(type, f, true, { label: single ? d.name : numbered ? `${d.name} ${start + i + 1}` : f.name, tags: d.tags, description: d.description, prog });
              }
            } finally { prog.end(); }
            renderVault();
            toast(single ? tap('js.app.saved_vault') : tap('js.app.files_added_vault', { n: files.length }));
          } catch (err) { toast(saveFail(err)); renderVault(); }
        };
        beginPickerLaunch(); // Decision 73 — this file chooser must not be mistaken for backgrounding
        input.click();
      }
    } catch (err) { toast(tap('js.app.could_not_save', { reason: err.message || err })); }
  }

  async function openVaultFolder(type, btn) {
    openVaultFolderType = type;
    if (type === 'money') { vaultMoneyMonth = null; await loadCurrencySymbol(); } // header starts on the current month
    updateBackButtonState();
    const vTitle = document.getElementById('vault-folder-title');
    vTitle.dataset.vaultType = type;
    if (type === 'reminder') { reminderTab.vault = 'upcoming'; vaultReminderLog = []; }
    document.getElementById('vault-reminder-tabs').classList.toggle('hidden', type !== 'reminder');
    paintReminderTabs(true);
    closeFolderFind(true);
    if (type === 'voice') await loadVoiceOut();
    if (type === 'note') await loadNotePrefs();
    vTitle.innerHTML = `<span class="title-ico">${iconSvg(TYPE_ICON[type])}</span><span>${escapeHtml(VAULT_TYPE_LABELS[type])}</span>${type === 'image' ? galleryViewBtnHtml() : ''}${type === 'voice' ? voiceOutHtml() : ''}${type === 'money' ? `<button type=\"button\" class=\"title-act money-set-btn\" aria-label=\"Money settings\" title=\"Money settings\">${iconSvg('gear')}</button>` : ''}${type === 'reminder' ? `<button type="button" class="title-act rem-sound-btn" aria-label="Reminder sound and vibration" title="Reminder sound and vibration">${iconSvg('speaker')}</button><button type="button" class="title-act rem-set-btn" aria-label="Reminder settings" title="Reminder settings">${iconSvg('gear')}</button>` : ''}${findBtnHtml()}${type === 'note' ? noteViewBtnHtml() : ''}`;
    document.getElementById('vault-main').classList.add('hidden');
    document.getElementById('vault-folder-view').classList.remove('hidden');
    await showPdfSwitch('vault-pdf-inapp-wrap', 'vault-pdf-inapp-toggle', type);
    await showFilesSwitch('vault-files-inapp-wrap', 'vault-files-inapp-toggle', type);
    if (type === 'image') { await loadGalleryPrefs(); paintGalleryBtn(true); }
    document.getElementById('vault-folder-new-btn')?.classList.toggle('hidden', type === 'image' && !!document.getElementById('vault-gallery-actions'));
    document.getElementById('vault-gallery-actions')?.classList.toggle('hidden', type !== 'image');
    renderVault();
  }
  document.querySelectorAll('#vault-capture-bar button[data-vault-type]').forEach((btn) => btn.addEventListener('click', () => openVaultFolder(btn.dataset.vaultType, btn)));
  document.getElementById('vault-folder-new-btn').addEventListener('click', () => startVaultCapture(openVaultFolderType));

  // ---- Vault Trash: a folder with the same toolbar as Home's (Decision 147). Labels are decrypted for display only. ----
  const vaultTrashState = { type: 'all', sort: 'new', period: 'any' };
  function drawVaultTrash() {
    const types = typeCounts(vaultTrashRows, browseType, VAULT_TYPES);
    if (vaultTrashState.type !== 'all' && !types.some((t) => t.type === vaultTrashState.type)) vaultTrashState.type = 'all';
    const rows = applyTrashFind(browse(vaultTrashRows, { ...vaultTrashState, dateOf: (r) => r.deleted_at, nameOf: (r) => r.label, typeOf: browseType, typeOrder: VAULT_TYPES }), 'vtrash');
    document.getElementById('vault-trash-toolbar').innerHTML = vaultTrashRows.length
      ? toolbarHtml({ types, total: vaultTrashRows.length, type: vaultTrashState.type, labelOf: typeLabelFor, sorts: TRASH_SORTS(), sort: vaultTrashState.sort, periods: periods(), period: vaultTrashState.period }) : '';
    const vtDated = vaultTrashState.sort === 'new' || vaultTrashState.sort === 'old';
    document.getElementById('vault-trash-list').innerHTML = groupedHtml(rows, vtDated ? (r) => r.deleted_at : null, (row) => {
      const left = Math.max(0, Math.ceil((row.deleted_at + TRASH_KEEP_MS - Date.now()) / 86400000));
      const when = lf.date(new Date(row.deleted_at), { day: 'numeric', month: 'short' });
      return `
      <div class="entry-row trash-row${left <= 3 ? ' expiring' : ''}" data-type="${escapeHtml(row.type)}" data-id="${escapeHtml(row.id)}">
        ${rowIconHtml(row.type, row.extension || '')}
        <span class="row-main">
          <span class="row-title">${escapeHtml(row.label)}</span>
          ${trashMetaHtml(row, when, left, true)}
        </span>
        <span class="row-actions">
          <button class="icon-btn vtrash-restore-btn" data-id="${escapeHtml(row.id)}" aria-label="${tap('js.app.restore')}" title="${tap('js.app.restore')}">${iconSvg('restore')}</button>
          <button class="icon-btn vtrash-purge-btn warning-text" data-id="${escapeHtml(row.id)}" aria-label="${tap('js.app.delete_permanently')}" title="${tap('js.app.delete_permanently')}">${iconSvg('trash')}</button>
        </span>
      </div>`;
    }) || (vaultTrashRows.length
      ? emptyStateHtml('search')
      : `<div class="empty-state">${iconSvg('trash')}<strong>${tap('js.app.vault_trash_empty')}</strong><span>${tap('js.app.vault_trash_empty_hint')}</span></div>`);
    fillRowSizes(document.getElementById('vault-trash-list'), rows, (r) => vaultTrashSize(db, privateSessionKey, r));
  }
  async function loadVaultTrash() {
    if (!privateSessionKey) return;
    vaultTrashRows = await showVaultTrash();
    drawVaultTrash();
  }
  async function openVaultTrash() {
    await flushPurge();
    vaultTrashOpen = true;
    Object.assign(vaultTrashState, { type: 'all', sort: 'new', period: 'any' });
    closeFolderFind('vtrash');
    const vtt = document.getElementById('vault-trash-title');
    if (!vtt.querySelector('.title-search')) vtt.insertAdjacentHTML('beforeend', findBtnHtml());
    document.getElementById('vault-main').classList.add('hidden');
    document.getElementById('vault-trash-view').classList.remove('hidden');
    updateBackButtonState();
    await loadVaultTrash();
  }
  bindToolbar(document.getElementById('vault-trash-toolbar'), vaultTrashState, drawVaultTrash);
  document.getElementById('vault-open-trash-btn').addEventListener('click', openVaultTrash);
  document.getElementById('vault-trash-list').addEventListener('click', async (e) => {
    const restore = e.target.closest('.vtrash-restore-btn'), purge = e.target.closest('.vtrash-purge-btn');
    const rowEl = e.target.closest('.trash-row');
    if (!restore && !purge && rowEl && !e.target.closest('.row-actions')) { armVaultAutoLock(); openTrashPreview(rowEl.dataset.id, true); return; }
    if (restore) {
      const id = restore.dataset.id, was = vaultTrashRows.find((r) => r.id === id)?.deleted_at ?? Date.now();
      await restoreEntry(id);
      await loadVaultTrash();
      renderVault();
      toast(tap('js.app.restored'), false, { label: tap('js.app.undo'), isVault: true, run: async () => {
        try {
          if (!privateSessionKey) return;
          await softDelete(db, id); await db.run(`UPDATE entries SET deleted_at = ? WHERE id = ?`, [was, id]);
          await refreshVaultIndexEntries(db, privateSessionKey, [id]); await loadVaultTrash(); renderVault(); toast(tap('js.app.moved_back_to_trash'));
        } catch (err) { toast(tap('js.app.could_not_undo', { reason: err.message || err })); }
      } });
    } else if (purge && await askYesNo({ title: tap('js.app.delete_permanently_title'), text: tap('js.app.cannot_be_undone'), yes: tap('js.app.delete'), no: tap('js.app.keep') })) {
      await flushPurge();
      const id = purge.dataset.id, row = vaultTrashRows.find((r) => r.id === id);
      vaultTrashRows = vaultTrashRows.filter((r) => r.id !== id);
      drawVaultTrash();
      pendingPurge = { id, isVault: true, timer: setTimeout(async () => { await flushPurge(); if (privateSessionKey) renderVault(); }, UNDO_MS + 300) };
      toast(tap('js.app.deleted_permanently'), false, { label: tap('js.app.undo'), isVault: true, run: () => {
        if (pendingPurge?.id !== id) return;
        clearTimeout(pendingPurge.timer); pendingPurge = null;
        if (row) vaultTrashRows.push(row);
        drawVaultTrash();
        toast(tap('js.app.kept_in_trash'));
      } });
    }
  });

  // ---- Vault Settings tile: opens the settings card as its own view; Back returns to the landing page ----
  document.getElementById('vault-open-settings-tile').addEventListener('click', () => {
    vaultSettingsOpen = true;
    document.getElementById('vault-main').classList.add('hidden');
    document.getElementById('vault-settings-view').classList.remove('hidden');
    updateBackButtonState();
  });

  // ---- Vault Search: the shared search layer reading the in-memory index (Decision 147) ----
  // Name matches draw at once; note text and OCR matches follow once their text is loaded (Decision 253).
  let vaultSearchSeq = 0;
  async function runVaultSearch() {
    const term = document.getElementById('search-input').value, seq = ++vaultSearchSeq;
    searchRows = term && privateSessionKey ? searchVault(term) : [];
    drawSearch();
    if (!term || !privateSessionKey) return;
    try {
      const more = await searchVaultBodies(db, privateSessionKey, term, new Set(searchRows.map((r) => r.id)));
      if (seq !== vaultSearchSeq || !privateSessionKey || !searchOpen || searchMode !== 'vault' || !more.length) return; // a newer search, a lock or a close came first
      searchRows = [...searchRows, ...more];
      drawSearch();
    } catch { /* body matches are skipped; name matches stay */ }
  }
  document.getElementById('vault-open-search-btn').addEventListener('click', (e) => {
    if (!privateSessionKey) return;
    searchRows = [];
    Object.assign(searchState, { type: 'all', sort: 'default', period: 'any' });
    document.getElementById('search-input').value = '';
    openSearchScreen(e.currentTarget, 'vault');
    drawSearch();
  });

  document.getElementById('home-level-select').addEventListener('change', (e) => changeHomeLevel(Number(e.target.value)));
  document.getElementById('vault-level-select').addEventListener('change', (e) => changeVaultLevel(Number(e.target.value)));
  document.getElementById('vault-auto-lock-select').addEventListener('change', (e) => setVaultAutoLockMinutes(Number(e.target.value)));
  document.getElementById('app-auto-lock-select').addEventListener('change', (e) => setAutoLockMinutes(Number(e.target.value)));

  // Three independent lock-trigger toggles, per lock (Decision 74) — six checkboxes total, same
  // populate-then-wire shape as the biometric toggles above. Screen-off defaults unchecked (column
  // default 0) since it needs the native listener in android-notes §14, not yet confirmed on device.
  {
    const row = (await db.query(
      `SELECT app_lock_idle_enabled, app_lock_background_enabled, app_lock_screenoff_enabled,
              vault_lock_idle_enabled, vault_lock_background_enabled, vault_lock_screenoff_enabled
       FROM credentials WHERE id=1`
    )).values[0] || {};
    const wire = (id, lock, trigger, defaultOn) => {
      const el = document.getElementById(id);
      if (!el) return;
      const col = `${lock}_lock_${trigger}_enabled`;
      el.checked = !!(row[col] ?? (defaultOn ? 1 : 0));
      el.addEventListener('change', (e) => setLockTriggerEnabled(lock, trigger, e.target.checked));
    };
    wire('app-lock-idle-toggle', 'app', 'idle', true);
    wire('app-lock-background-toggle', 'app', 'background', true);
    wire('app-lock-screenoff-toggle', 'app', 'screenoff', false);
    wire('vault-lock-idle-toggle', 'vault', 'idle', true);
    wire('vault-lock-background-toggle', 'vault', 'background', true);
    wire('vault-lock-screenoff-toggle', 'vault', 'screenoff', false);
  }

  // ---- Select files (multi-select, shared by main + vault) ----
  let selectedIds = new Set();
  let selectGroups = {};
  const selectState = { type: 'all', sort: 'default' };
  const SELECT_SORTS = () => [['default', tap('js.app.sort_default')], ['az', tap('js.app.sort_az')], ['za', tap('js.app.sort_za')], ['big', tap('js.app.sort_largest')], ['small', tap('js.app.sort_smallest')]];
  const selectScope = () => document.getElementById('select-files-screen').dataset.scope || 'home';
  const selectLabel = (c) => (selectScope() === 'vault' ? typeLabelFor(c) : (CATEGORY_LABELS[c] || c));
  function drawSelectFiles() {
    const container = document.getElementById('select-files-groups');
    const total = Object.values(selectGroups).reduce((n, items) => n + items.length, 0);
    if (selectState.type !== 'all' && !selectGroups[selectState.type]) selectState.type = 'all';
    document.getElementById('select-files-toolbar').innerHTML = total
      ? toolbarHtml({ types: Object.entries(selectGroups).map(([cat, items]) => ({ type: cat, count: items.length })), total, type: selectState.type, labelOf: selectLabel, sorts: SELECT_SORTS(), sort: selectState.sort }) : '';
    const shown = Object.entries(selectGroups).filter(([cat]) => selectState.type === 'all' || cat === selectState.type)
      .map(([cat, items]) => [cat, browse(items, { sort: selectState.sort, nameOf: (i) => i.label, typeOf: () => cat, sizeOf: (i) => i.sizeBytes || 0 })]);
    container.innerHTML = shown.map(([cat, items]) => `
      <div class="select-files-category" data-cat="${cat}">
        <div class="select-files-category-header">
          <input type="checkbox" class="cat-select-all" data-cat="${cat}"${items.length && items.every((it) => selectedIds.has(it.id)) ? ' checked' : ''} />
          <span>${escapeHtml(selectLabel(cat))} (${items.length})</span>
        </div>
        ${items.map((it) => `
          <div class="select-files-item">
            <label><input type="checkbox" class="item-select" data-id="${escapeHtml(it.id)}"${selectedIds.has(it.id) ? ' checked' : ''} /> ${escapeHtml(it.label)}</label>
            <span class="file-size">${formatBytes(it.sizeBytes)}</span>
          </div>
        `).join('')}
      </div>
    `).join('') || tap('js.app.sel_nothing_to_select');

    container.querySelectorAll('.cat-select-all').forEach((catBox) => catBox.addEventListener('change', () => {
      const group = container.querySelector(`.select-files-category[data-cat="${catBox.dataset.cat}"]`);
      group.querySelectorAll('.item-select').forEach((cb) => { cb.checked = catBox.checked; toggleId(cb.dataset.id, catBox.checked); });
    }));
    container.querySelectorAll('.item-select').forEach((cb) => cb.addEventListener('change', () => toggleId(cb.dataset.id, cb.checked)));
  }
  bindToolbar(document.getElementById('select-files-toolbar'), selectState, drawSelectFiles);
  async function openSelectFiles(scope = 'home') {
    if (scope === 'vault' && !privateSessionKey) return;
    selectedIds = new Set();
    document.getElementById('select-files-screen').dataset.scope = scope;
    const groups = await getSelectableGroups(scope);
    selectGroups = groups;
    if (scope === 'vault') { // one chip per Vault type, in the usual order
      selectGroups = {};
      const all = groups.private_vault || [];
      for (const t of VAULT_TYPES) { const items = all.filter((i) => i.type === t); if (items.length) selectGroups[t] = items; }
    }
    Object.assign(selectState, { type: 'all', sort: 'default' });
    drawSelectFiles();
    document.getElementById('select-files-screen').classList.remove('hidden');
    updateBackButtonState(); // Back is lit while the dialog is open
  }
  function toggleId(id, on) { if (on) selectedIds.add(id); else selectedIds.delete(id); }

  document.getElementById('select-files-btn').addEventListener('click', () => openSelectFiles('home'));
  document.getElementById('vault-select-files-btn').addEventListener('click', () => openSelectFiles('vault'));
  document.getElementById('select-files-close-btn').addEventListener('click', () => { document.getElementById('select-files-screen').classList.add('hidden'); updateBackButtonState(); });

  async function runSelectedBulk(action) {
    const statusEl = document.getElementById('select-files-status');
    if (selectedIds.size === 0) { statusEl.textContent = tap('js.app.sel_nothing_selected'); return; }
    if (action === 'delete' && !(await askYesNo({ title: tap('js.app.delete_n_items', { n: selectedIds.size }), text: tap('js.app.to_trash_not_permanent'), yes: tap('js.app.delete'), no: tap('js.app.cancel') }))) return;
    statusEl.textContent = tap('js.app.sel_working');
    const results = await runBulkFileAction(action, [...selectedIds]);
    const failed = results.filter((r) => !r.ok);
    if (action === 'delete' && results.length > failed.length) { const scope = selectScope(); offerUndo(results.filter((r) => r.ok).map((r) => r.id), { isVault: scope === 'vault', after: () => openSelectFiles(scope) }); }
    statusEl.textContent = tap('js.app.select_done', { ok: results.length - failed.length, failed: failed.length }) +
      (failed.length ? ` (${failed.map((f) => f.error).join('; ')})` : '');
  }
  document.getElementById('select-files-share-btn').addEventListener('click', () => runSelectedBulk('share'));
  document.getElementById('select-files-download-btn').addEventListener('click', () => runSelectedBulk('download'));
  document.getElementById('select-files-delete-btn').addEventListener('click', () => runSelectedBulk('delete'));

  // ---- Reminder capture (Phase 4). Modal: a date/time needs a real picker, not typed text.
  // Resolves { label, fire_at, repeat_rule } or null on cancel. One-time reminders must be future. ----

  // ---- Voice recording (cap-voice-rec) — was previously just a generic file picker for ALL
  // non-text types including voice, meaning "record a voice memo" actually asked you to upload an
  // existing audio file instead of recording one (confirmed real-device bug, Session 24). Now
  // records live via the microphone; file/image/pdf still use a file picker, now with correct
  // accept filters too (also missing before — pdf/image accepted literally any file type).
  function acceptForType(type) {
    if (type === 'image') return 'image/*,video/*'; // Gallery: any image or video (Decision 306)
    if (type === 'pdf') return 'application/pdf,.pdf';
    return ''; // 'file' (generic) is intentionally unrestricted
  }
  function extensionForMimeType(mimeType) {
    const map = { 'audio/aac': 'aac', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' };
    return map[mimeType] || map[mimeType?.split(';')[0]] || 'aac';
  }
  // Voice take that was neither saved nor discarded by the person (a lock, background or close): saved at once as an
  // Autosave entry (Decision 179). The Vault key is passed in, read before the Vault lock cleared it; no index refresh
  // here (it would rebuild a cache after the lock); the next Vault unlock builds it in full.
  async function autosaveVoice({ isVault, key, base64, mimeType }) {
    if (!base64) return;
    try {
      const extension = extensionForMimeType(mimeType);
      if (isVault) {
        if (!key) return;
        await saveVaultEntry(db, key, { type: 'voice', label: autosaveName(), tags: [], description: '', fileData: base64, extension });
      } else {
        await captureFile('voice', { label: autosaveName(), fileData: base64, extension });
      }
    } catch { /* nothing more can be done; the take is dropped as before */ }
  }
  // Home take handed over by the recorder: Save dialog, then the entry. Also used when the recorder reopens on a take that
  // kept running behind a lock (Decision 180).
  async function homeVoiceSaved({ recordDataBase64, mimeType }) {
    const mark = overlayAbortCount;
    const d = await openSaveDialog({ heading: tap('js.app.save_recording'), defaultName: `Voice ${lf.time(new Date())}`, discardLabel: tap('js.app.rec_discard') });
    if (!d) {
      if (overlayAbortCount !== mark) await autosaveVoice({ isVault: false, key: null, base64: recordDataBase64, mimeType }); // locked meanwhile: keep the take
      else toast(tap('js.app.recording_discarded'));
      return;
    }
    await captureFile('voice', { label: d.name, tags: d.tags, description: d.description, fileData: recordDataBase64, extension: extensionForMimeType(mimeType) });
    await renderMainTimeline();
    toast(tap('js.app.recording_saved'));
  }
  resumeRecordingHook = (r) => startVoiceRecordingUI(homeVoiceSaved, { resume: r });
  // Recorder screen: ready -> recording -> review (player) -> Save hands the take to onStopped (the Save dialog).
  // Backing out of a take asks Yes/No; a lock, background or forced close keeps it as an Autosave entry (Decision 179).
  async function startVoiceRecordingUI(onStopped, { isVault = false, resume = null } = {}) {
    // Asked before the screen opens: the system prompt pauses the app, which a lock would treat as backgrounding.
    if (!resume) {
      try {
        const has = await VoiceRecorder.hasAudioRecordingPermission();
        if (!has.value && !(await VoiceRecorder.requestAudioRecordingPermission()).value) { toast(tap('js.app.mic_denied')); return; }
      } catch (err) { toast(tap('js.app.mic_unavailable', { reason: err.message || err })); return; }
    }
    // Home only (Decision 180): keep recording behind a lock. Off by default; can be changed before and during a take.
    let bgOn = false;
    if (!isVault) bgOn = (await metaGet('rec_background', '0')) === '1';
    // Noise reduction (Decision 281): chosen before a take, applied by the patched plugin at start.
    let noiseOn = (await metaGet('rec_noise', '0')) === '1';
    voiceOutDefault = (await metaGet('voice_output', 'speaker')) === 'earpiece' ? 'earpiece' : 'speaker';

    let state = 'ready', timer = null, startedAt = 0, taken = null, saved = null, player = null, url = null;
    if (resume) { state = 'recording'; startedAt = resume.startedAt; }
    let bodyEl = null, closeFn = null, discarded = false, autoKey = null;
    const dropReview = () => {
      if (player) { player.destroy(); player = null; }
      if (url) { URL.revokeObjectURL(url); url = null; }
    };
    const cleanup = () => {
      const was = state, held = taken;
      state = 'closed';
      clearInterval(timer);
      autoKey = privateSessionKey; // before a Vault lock clears it
      dropReview();
      const keep = !discarded && !saved; // a lock, background or forced close keeps the take (Decision 179)
      if (was === 'recording' && keep && bgOn && !isVault) { bgRec = { startedAt }; return; } // the take keeps running (Decision 180)
      if (was === 'recording') {
        VoiceRecorder.stopRecording().then((r) => { if (keep && r && r.value) return autosaveVoice({ isVault, key: autoKey, base64: r.value.recordDataBase64, mimeType: r.value.mimeType }); }).catch(() => {});
      } else if (keep && was === 'review' && held) {
        autosaveVoice({ isVault, key: autoKey, base64: held.base64, mimeType: held.mimeType });
      }
    };
    // Back with a take in memory asks Yes/No (replaces the earlier tap-twice rule). Resolves true to leave.
    const guard = async () => {
      if (state === 'ready' || state === 'closed') return true;
      const yes = await askYesNo({
        title: tap('js.app.discard_recording_title'),
        text: state === 'recording' ? tap('js.app.discard_recording_text_live') : tap('js.app.discard_recording_text_unsaved'),
        yes: tap('js.app.discard_yes'), no: tap('js.app.discard_no')
      });
      if (yes) discarded = true;
      return yes;
    };
    const tick = () => {
      const el = bodyEl && bodyEl.querySelector('#rec-timer');
      if (el) el.textContent = formatClock((Date.now() - startedAt) / 1000);
    };
    const start = async () => {
      try {
        const r = await VoiceRecorder.startRecording({ noiseReduction: noiseOn });
        if (!r.value) { toast(tap('js.app.start_recording_failed')); return; }
      } catch (err) { toast(tap('js.app.start_recording_failed_reason', { reason: err.message || err })); return; } // e.g. MICROPHONE_BEING_USED
      if (state === 'closed') { VoiceRecorder.stopRecording().catch(() => {}); return; }
      state = 'recording'; startedAt = Date.now();
      timer = setInterval(tick, 250);
      draw();
    };
    const stop = async () => {
      clearInterval(timer);
      state = 'stopping';
      try {
        const res = (await VoiceRecorder.stopRecording()).value; // { recordDataBase64, msDuration, mimeType }
        if (state === 'closed') { // closed while the take was being finalised
          if (!discarded && !saved) autosaveVoice({ isVault, key: autoKey, base64: res.recordDataBase64, mimeType: res.mimeType });
          return;
        }
        taken = { base64: res.recordDataBase64, mimeType: res.mimeType, ms: res.msDuration || (Date.now() - startedAt) };
        url = base64ToBlobUrl(taken.base64, taken.mimeType || 'audio/aac');
        state = 'review';
      } catch (err) {
        if (state === 'closed') return;
        toast(tap('js.app.recording_failed_reason', { reason: err.message || err })); // e.g. EMPTY_RECORDING if stopped instantly
        state = 'ready';
      }
      draw();
    };
    function draw() {
      const body = bodyEl;
      if (!body || state === 'closed') return;
      if (state === 'review') {
        body.innerHTML = `
          <div class="detail-hero" data-type="voice">
            <span class="row-icon">${iconSvg('voice')}</span>
            <div class="hero-when">${formatClock(taken.ms / 1000)}</div>
            <div class="hero-sub">${escapeHtml(tap('js.app.rec_review'))}</div>
          </div>
          <div id="rec-player"></div>
          <div class="detail-actions">
            <button id="rec-save-btn">${escapeHtml(tap('js.app.rec_save'))}</button>
            <button id="rec-discard-btn" class="danger-btn">${escapeHtml(tap('js.app.rec_discard'))}</button>
          </div>`;
        player = createAudioPlayer(body.querySelector('#rec-player'), url, { fallbackMs: taken.ms, output: voiceOutDefault });
        body.querySelector('#rec-save-btn').onclick = () => { saved = taken; closeFn(); };
        body.querySelector('#rec-discard-btn').onclick = async () => { if (await guard()) { toast(tap('js.app.recording_discarded')); closeFn(); } }; // asks first; guard() marks the take discarded
        return;
      }
      const recording = state === 'recording' || state === 'stopping';
      body.innerHTML = `
        <div class="detail-hero rec-hero${recording ? ' live' : ''}" data-type="voice">
          <span class="row-icon">${iconSvg('voice')}</span>
          <div class="hero-when" id="rec-timer">0:00</div>
          <div class="hero-sub">${recording ? tap('js.app.rec_recording') : tap('js.app.rec_tap_record')}</div>
        </div>
        <div class="detail-actions">
          <button id="rec-main-btn" class="${recording ? 'rec-stop' : ''}"${state === 'stopping' ? ' disabled' : ''}>${recording ? tap('js.app.rec_stop') : tap('js.app.rec_record')}</button>
        </div>
        ${recording ? '' : `<label class="switch-row"><input type="checkbox" id="rec-noise-switch"${noiseOn ? ' checked' : ''} /> ${escapeHtml(tap('js.app.rec_noise'))}</label>
        <p class="mode-description">${escapeHtml(tap('js.app.rec_noise_note'))}</p>`}
        ${isVault ? '' : `<label class="switch-row"><input type="checkbox" id="rec-bg-switch"${bgOn ? ' checked' : ''} /> ${escapeHtml(tap('js.app.rec_bg'))}</label>
        <p class="mode-description">${escapeHtml(tap('js.app.rec_bg_note'))}</p>`}`;
      body.querySelector('#rec-main-btn').onclick = recording ? stop : start;
      const noiseSw = body.querySelector('#rec-noise-switch');
      if (noiseSw) noiseSw.onchange = () => { noiseOn = noiseSw.checked; metaSet('rec_noise', noiseOn ? '1' : '0').catch(() => {}); };
      const bgSw = body.querySelector('#rec-bg-switch');
      if (bgSw) bgSw.onchange = () => { bgOn = bgSw.checked; metaSet('rec_background', bgOn ? '1' : '0').catch(() => {}); };
    }

    await openViewer({
      title: tap('js.app.record_voice'), isVault, guard, onClose: cleanup,
      render: async (body, { close }) => { bodyEl = body; closeFn = close; if (resume && !timer) timer = setInterval(tick, 250); draw(); }
    });
    if (saved) await onStopped({ recordDataBase64: saved.base64, mimeType: saved.mimeType, msDuration: saved.ms });
  }

  // ---- Main capture bar — mirrors vault-capture-bar's already-working pattern, unencrypted ----
  // Reads picked files to base64 (shared by the Home and Vault pickers).
  // The picked files, not read yet (Decision 332). savePicked streams each File into the encrypted store in slices, so a large video
  // or PDF is never held whole in memory (reading it as one data URL failed silently for big files).
  const readPicked = (picked) => picked.map((file) => {
    // A picture or video with no extension in its name takes one from its type.
    const media = /^(image|video)\//.test(file.type) && !/\.[A-Za-z0-9]+$/.test(file.name);
    return { name: file.name, file, extension: media ? file.type.split('/')[1].split(';')[0].replace('quicktime', 'mov') : file.name.split('.').pop() };
  });
  const PICK_SLICE = 1024 * 1024;
  // The Save card (Decision 449): bytes saved of the total, a bar and Cancel; a cancelled save removes the half-written file.
  const saveCancelled = () => Object.assign(new Error('Save cancelled'), { cancelled: true });
  const saveFail = (err) => (err && err.cancelled ? tap('js.app.save_cancelled') : tap('js.app.could_not_save', { reason: err.message || err }));
  const beginSaveCard = (list) => trackSave({ total: list.reduce((n, f) => n + (Number(f.file ? f.file.size : f.size) || 0), 0) });
  async function savePicked(type, f, isVault, { label, tags = [], description = '', prog = null }) {
    const w = isVault ? await beginVaultFile(privateSessionKey) : await beginFile();
    let stored;
    try {
      for (let off = 0; off < f.file.size; off += PICK_SLICE) {
        if (prog?.cancelled) throw saveCancelled();
        const piece = new Uint8Array(await f.file.slice(off, off + PICK_SLICE).arrayBuffer());
        await w.append(piece); prog?.add(piece.length);
      }
      stored = await w.finish();
    } catch (err) { await w.abort(); throw err; }
    try {
      if (isVault) return await captureToVault({ type, label, tags, description, storedFile: stored, extension: f.extension });
      return await captureFile(type, { label, tags, description, stored, extension: f.extension });
    } catch (err) { await removeFile({ file_path: stored.path }).catch(() => {}); throw err; }
  }

  let locationFetching = false; // true while a GPS fix is pending; blocks a second Location capture

  // New location (Decisions 116, 117): choose current fix or pasted coordinates.
  function askLocationSource(isVault = false) {
    const $ = (id) => document.getElementById(id);
    return new Promise((resolve) => {
      const dlg = $('loc-source-dialog');
      const finish = (v) => {
        if (!activeLocSource) return;
        activeLocSource = null;
        dlg.classList.add('hidden');
        resolve(v);
      };
      $('loc-source-current-btn').onclick = () => finish('current');
      $('loc-source-coords-btn').onclick = () => finish('coords');
      $('loc-source-cancel-btn').onclick = () => finish(null);
      activeLocSource = { finish, isVault };
      dlg.classList.remove('hidden');
    });
  }

  // Paste dialog. Parsing is offline and live. A short link needs the person's tap on Verify link, the one network step.
  // Resolves { lat, lng, name, text } on Continue, null on Cancel or lock.
  function openCoordsDialog(text = '', isVault = false, draft = null) {
    const $ = (id) => document.getElementById(id);
    return new Promise((resolve) => {
      const dlg = $('coords-dialog'), input = $('coords-input'), status = $('coords-status');
      const preview = $('coords-preview'), verify = $('coords-verify'), verifyBtn = $('coords-verify-btn'), cont = $('coords-continue-btn');
      let parsed = null;
      let detach = null;
      const finish = (v) => {
        if (!activeCoords) return;
        if (detach) detach();
        activeCoords = null;
        dlg.classList.add('hidden');
        input.value = '';
        preview.innerHTML = '';
        resolve(v);
      };
      const render = (r, note = '') => {
        parsed = r && r.ok ? r : null;
        verify.classList.toggle('hidden', !(r && r.short));
        preview.classList.toggle('hidden', !parsed);
        cont.disabled = !parsed;
        if (parsed) {
          preview.innerHTML = `<div class="hero-coords">${escapeHtml(formatCoords(parsed.lat, parsed.lng))}</div>${locationPlotSvg(parsed.lat, parsed.lng)}<div class="hero-note">${parsed.name ? `${escapeHtml(parsed.name)}. ` : ''}${escapeHtml(tap('js.app.loc_grid_plot'))}</div>`;
          status.textContent = note || tap('js.app.loc_found');
        } else {
          preview.innerHTML = '';
          status.textContent = note || (!r || r.empty ? '' : r.short ? tap('js.app.loc_short_no_coords') : r.error);
        }
      };
      input.oninput = () => { render(parseCoordinates(input.value)); if (draft) draft.touch(); };
      verifyBtn.onclick = async () => {
        const r = parseCoordinates(input.value);
        if (!r.short) return;
        if (navigator.onLine === false) { status.textContent = tap('js.app.loc_offline'); return; }
        verifyBtn.disabled = true;
        status.textContent = tap('js.app.loc_contacting');
        const { CapacitorHttp } = await import('@capacitor/core');
        const res = await resolveShortLink(r.url, (u) => CapacitorHttp.get({ url: u, disableRedirects: true, connectTimeout: 8000, readTimeout: 8000 }));
        verifyBtn.disabled = false;
        if (!activeCoords) return; // locked or closed meanwhile
        if (res.ok) render(res, tap('js.app.loc_verified'));
        else render({ ok: false, short: true }, tap('js.app.loc_verify_failed', { error: res.error }));
      };
      cont.onclick = () => { if (parsed) finish({ lat: parsed.lat, lng: parsed.lng, name: parsed.name || '', text: input.value }); };
      const leave = async () => { if (!input.value.trim() || await askDiscard()) finish(null); }; // pasted text counts as unsaved (Decision 133)
      $('coords-cancel-btn').onclick = leave;
      input.value = text;
      if (draft) detach = draft.attach('coords', () => ({ text: input.value }));
      activeCoords = { finish, isVault };
      dlg.classList.remove('hidden');
      render(parseCoordinates(text));
      input.focus();
    });
  }

  async function saveLocation(d, latitude, longitude) {
    const id = crypto.randomUUID();
    await insertEntry(db, { id, type: 'location', label: d.name, latitude, longitude, description: d.description || null });
    await applyTags(id, d.tags);
    await renderMainTimeline();
    toast(tap('js.app.location_saved'));
  }

  // Source chooser, then a GPS fix or pasted coordinates, then the Save dialog. Home and Vault share it (Decision 142).
  // Resolves { d, lat, lng, draft } or null. The caller clears `draft` once the entry is saved (Decision 189); a lock keeps it.
  async function pickLocation(isVault) {
    const draft = formDraft('location', isVault);
    let res = null;
    try { res = await pickLocationDialogs(isVault, draft); } finally { draft.end(); }
    if (!res) { if (!draft.locked) await draft.clear(); return null; }
    return { ...res, draft };
  }
  async function pickLocationDialogs(isVault, draft) {
    const source = await askLocationSource(isVault);
    if (!source) return null;
    const heading = isVault ? tap('js.app.loc_save_vault') : tap('js.app.loc_save');
    const fallbackName = `Location ${lf.time(new Date())}`;
    if (source === 'current') {
      if (locationFetching) return null; // a fix is already in progress
      locationFetching = true;
      let fix;
      try {
        // Live sheet (Decision 341): accuracy improves until the person taps Use this location.
        fix = await openLiveFix({
          formatCoords,
          beforeLaunch: beginPickerLaunch,
          register: (h) => { activeLocFix = h ? { ...h, isVault } : null; },
        });
      } catch (err) {
        toast(err.message || tap('js.app.loc_fix_failed'));
        return null;
      } finally {
        locationFetching = false;
      }
      if (!fix) return null;
      if (isVault && !privateSessionKey) return null; // the Vault locked during the fix
      draft.set('fix', { lat: fix.lat, lng: fix.lng }); // the fix counts as work to keep
      draft.mark();
      // The accuracy at the tap goes in as the description (Decision 343); the person can edit or clear it.
      const d = await openSaveDialog({ heading, defaultName: fallbackName, description: tap('js.locfix.accurate_to', { value: accWords(fix.accuracy) }), isVault, discardLabel: tap('js.app.rec_discard'), draft });
      return d ? { d, lat: fix.lat, lng: fix.lng } : null;
    }
    // Paste dialog, then the Save dialog. Backing out of the Save dialog returns to the paste dialog with the text kept.
    let text = '', d = null, pick = null;
    const mark = overlayAbortCount;
    while (!d) {
      pick = await openCoordsDialog(text, isVault, draft);
      if (!pick) return null;
      text = pick.text;
      d = await openSaveDialog({ heading, defaultName: pick.name || fallbackName, isVault, discardLabel: tap('js.app.back_to_coords'), draft });
      if (!d && overlayAbortCount !== mark) return null; // locked meanwhile
    }
    return { d, lat: pick.lat, lng: pick.lng };
  }

  async function startCapture(type) {
    if (type === 'note') {
      // Every change is saved at once (Decision 407): the note is created with the first character.
      const session = makeNoteSession({ isVault: false });
      await openTextEditor({ text: '', isVault: false, session });
      await renderMainTimeline();
    } else if (type === 'voice') {
      await startVoiceRecordingUI(homeVoiceSaved);
    } else if (type === 'reminder') {
      const draft = formDraft('reminder', false); // Decision 189
      let d;
      try { d = await openSaveDialog({ heading: tap('js.app.new_reminder'), defaultName: `Reminder ${lf.time(new Date())}`, discardLabel: tap('js.app.rec_discard'), reminder: {}, draft }); } finally { draft.end(); }
      if (!d) { if (!draft.locked) await draft.clear(); return; }
      const id = crypto.randomUUID();
      const saved = { label: d.name, fire_at: d.fire_at, repeat_rule: d.repeat_rule };
      await insertEntry(db, { id, type: 'reminder', ...saved, description: d.description || null });
      if (d.alert !== undefined) setReminderAlert(id, d.alert); // before it is scheduled, so it goes out on its own channel (Decision 363)
      await applyTags(id, d.tags);
      await draft.clear(); // saved: the draft is no longer needed
      try {
        await scheduleReminder({ id, ...saved });
        toast(saved.repeat_rule ? tap('js.app.reminder_saved') : reminderSetText(saved.fire_at));
      } catch (err) {
        toast(tap('js.app.reminder_notification_failed', { reason: err.message || err }));
      }
      await renderMainTimeline();
    } else if (type === 'location') {
      // Current GPS fix (Decision 79) or pasted coordinates / map link (Decisions 116, 117). The saved entry stays
      // on-device; Share (row action) is the only step that sends anything out.
      const picked = await pickLocation(false);
      if (picked) { await saveLocation(picked.d, picked.lat, picked.lng); await picked.draft.clear(); }
    } else if (type === 'money') {
      // Form, then the Save dialog (name defaults to the readable summary; tags; the description is the note).
      await loadCurrencySymbol();
      const items = await moneyItems();
      let details = null, d = null, held = { tags: [], notes: '' };
      const knownTags = await listKnownTags(db, listTagsForScope, false).catch(() => []);
      const mark = overlayAbortCount;
      const draft = formDraft('money', false); // Decision 189
      try {
        while (!d) {
          details = await openMoneyForm({ details, items, symbol: currencySymbol, hooks: moneyHooks, draft, tags: held.tags, notes: held.notes, known: knownTags, toast, addAccount: () => addAccountFlow(false), defaults: await countDefaults(), onRemember: rememberCount });
          if (!details) break;
          held = moneyFormExtras();
          d = await openSaveDialog({ heading: tap('js.app.save_money'), defaultName: Money.summary(details), discardLabel: tap('js.app.back_to_amount'), draft, tags: held.tags, description: held.notes, notes: false, tagsShown: false });
          if (!d && overlayAbortCount !== mark) break; // locked meanwhile
        }
      } finally { draft.end(); }
      if (!d) { if (!draft.locked) await draft.clear(); return; }
      await saveMoneyEntry(details, d);
      await draft.clear();
    } else {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = acceptForType(type);
      input.multiple = true; // Decision 84 — more than one file offers batch add
      input.onchange = async () => {
        const picked = Array.from(input.files || []);
        if (!picked.length) return;
        const files = readPicked(picked);
        const single = files.length === 1;
        // Picked files keep the name they have on the phone (Decision 91). Several files: the dialog
        // offers keep-each-name or one common name, numbered (Decision 84).
        const d = await openSaveDialog({
          heading: single ? (type === 'image' ? tap('js.app.save_to_gallery') : type === 'pdf' ? tap('js.app.save_pdf') : tap('js.app.save_files_heading')) : tnap('js.app.save_n_files', files.length),
          defaultName: single ? files[0].name : (VAULT_TYPE_LABELS[type] || type),
          count: files.length, discardLabel: tap('js.app.rec_discard')
        });
        if (!d) return;
        let n = 0;
        const prog = beginSaveCard(files);
        const note = () => { n++; };
        try {
          if (!single && d.mode === 'number') {
            const { ids, first, last } = await batchAddWithCommonLabel(type, d.name, files, d.tags, d.description,
              (f, label) => { note(); return savePicked(type, f, false, { label, tags: d.tags, description: d.description, prog }); });
            toast(tap('js.app.files_added_range', { n: ids.length, first, last }));
          } else {
            for (const f of files) { note(); await savePicked(type, f, false, { label: single ? d.name : f.name, tags: d.tags, description: d.description, prog }); }
            toast(single ? tap('js.app.saved') : tap('js.app.files_added', { n: files.length }));
          }
        } catch (err) { toast(saveFail(err)); } finally { prog.end(); }
        await renderMainTimeline();
      };
      beginPickerLaunch(); // Decision 73 — this file chooser must not be mistaken for backgrounding
      input.click();
    }
  }

  // ---- Gallery: Add / Capture / Phone (Decision 316). Add is the file chooser as before. Capture opens the phone's camera app
  // and, when the app is back in front, saves what it just took. Phone browses the phone's photos and videos. All three save
  // to the Gallery that is open (Home or Vault). Capture and Phone need All files access (the File explorer's permission). ----
  // A camera session lasts while that Gallery stays open (at most CAMERA_SESSION_MS after the last activity). Every return from the
  // camera app saves what is new since the session began and has not been saved yet, so several shots, a video written late, or a
  // return in the middle of shooting are all caught (Decision 320).
  const CAMERA_SESSION_MS = 15 * 60 * 1000;
  let cameraPending = null; // { isVault, since, seen: Set of phone media ids, busy, saved, last }

  async function ensureMediaAccess() {
    if (mediaAccess()) return true;
    const yes = await askYesNo({ title: tap('js.app.media_access_title'), text: tap('js.app.media_access_text'), yes: tap('js.app.media_access_allow'), no: tap('js.app.cancel') });
    if (yes === true) { beginPickerLaunch(); requestMediaAccess(); toast(tap('js.app.allow_then_return')); }
    return false;
  }

  async function startCameraCapture(isVault) {
    if (!mediaAvailable()) { toast(tap('js.app.capture_unavailable')); return; }
    if (isVault && !privateSessionKey) { toast(tap('js.app.unlock_vault_first')); return; }
    if (!(await ensureMediaAccess())) return;
    beginPickerLaunch(); // Decision 73: the camera app's pause is not a backgrounding
    if (!openCamera()) { toast(tap('js.app.no_camera_app')); return; }
    const now = Date.now();
    if (cameraPending && cameraPending.isVault === isVault && now - cameraPending.last < CAMERA_SESSION_MS) cameraPending.last = now; // same session: keeps what is still unsaved
    else cameraPending = { isVault, since: cameraSince(), seen: new Set(), busy: false, saved: 0, last: now };
  }

  async function finishCameraCapture() {
    const p = cameraPending;
    if (!p || p.busy) return;
    const galleryOpen = p.isVault ? openVaultFolderType === 'image' : openFolderType === 'image';
    if (!galleryOpen || Date.now() - p.last > CAMERA_SESSION_MS) { cameraPending = null; return; }
    if (p.isVault && !privateSessionKey) { cameraPending = null; toast(tap('js.app.vault_locked_use_phone')); return; }
    p.busy = true;
    let saved = 0, failed = 0, rounds = 0, noThumb = '';
    try {
      let quiet = 0;
      while (rounds < 12) { // keeps looking for up to ~12 s: the camera app can finish a shot after Arkly is back in front
        const fresh = newCameraMedia(p.since).filter((it) => !p.seen.has(it.id));
        if (!fresh.length) {
          quiet++;
          if (quiet >= (saved || p.saved ? 3 : 5)) break; // nothing new for a while
          rounds++;
          await new Promise((r) => setTimeout(r, 1000));
          continue;
        }
        quiet = 0;
        for (const it of fresh) {
          p.seen.add(it.id);
          toast(tap('js.app.saving_n', { n: saved + failed + 1 }), true);
          try { await keepRunning(tap('js.app.work_save'), () => savePhoneItem(it, p.isVault, { label: it.name })); saved++; p.saved++; if (lastThumbMiss) noThumb = lastThumbMiss; } catch (err) { failed++; console.error('Capture save failed:', err); }
        }
        rounds++;
        await new Promise((r) => setTimeout(r, 1000));
      }
      p.last = Date.now();
      if (saved || failed) { if (p.isVault) renderVault(); else await renderMainTimeline(); }
      if (failed) toast(tap('js.app.saved_and_failed', { saved, failed }));
      else if (saved) toast((saved === 1 ? tap('js.app.saved_gallery') : tap('js.app.files_saved_gallery', { n: saved })) + (noThumb ? tap('js.app.no_preview', { why: noThumb }) : ''));
      else if (!p.saved) toast(tap('js.app.no_new_media'));
      else hideToast();
    } finally { p.busy = false; }
  }
  window.addEventListener('arkly-camera-return', () => { finishCameraCapture().catch(() => {}); });

  // One phone file streamed into the encrypted store, then its entry (Decision 319). Nothing is held whole in memory.
  let lastThumbMiss = ''; // why the last saved file got no thumbnail (shown once in the notice)
  async function savePhoneItem(item, isVault, { label, tags = [], description = '', prog = null }) {
    lastThumbMiss = '';
    const w = isVault ? await beginVaultFile(privateSessionKey) : await beginFile();
    let stored;
    try {
      await streamPhoneFile(item, (bytes) => { if (prog?.cancelled) throw saveCancelled(); prog?.add(bytes.length); return w.append(bytes); });
      stored = await w.finish();
    } catch (err) { await w.abort(); throw err; }
    const extension = phoneExtension(item);
    let id;
    try {
      if (isVault) id = await captureToVault({ type: 'image', label, tags, description, storedFile: stored, extension });
      else id = await captureFile('image', { label, tags, description, stored, extension });
    } catch (err) { await removeFile({ file_path: stored.path }).catch(() => {}); throw err; }
    // The thumbnail comes from the phone's own, so a long 4K video is not decoded here to make one (Decision 320).
    const thumb = phoneThumb(item, THUMB_PX);
    if (!thumb) lastThumbMiss = phoneThumbError() || 'none made';
    if (thumb && id) {
      thumbMem.set(`${isVault ? 'v' : 'h'}:${id}`, thumb);
      if (isVault) putVaultThumb(db, privateSessionKey, { id, filePath: stored.path }, thumb).catch(() => {});
      else putHomeThumb(id, stored.path, thumb).catch(() => {});
    }
  }

  // Picked on the phone: the same Save dialog as the file chooser (names come from the phone, no file is read first), then each file
  // is streamed in. true = saved (the Phone screen closes).
  async function importPhoneItems(items, isVault) {
    const single = items.length === 1;
    const d = await openSaveDialog({
      heading: single ? tap('js.app.save_to_gallery') : tnap('js.app.save_n_files', items.length),
      defaultName: single ? items[0].name : VAULT_TYPE_LABELS.image,
      count: items.length, isVault, discardLabel: tap('js.app.back')
    });
    if (!d) return false;
    const prog = beginSaveCard(items);
    try {
      const one = (it, label) => savePhoneItem(it, isVault, { label, tags: d.tags, description: d.description, prog });
      if (!single && d.mode === 'number' && !isVault) {
        const { ids, first, last } = await batchAddWithCommonLabel('image', d.name, items, d.tags, d.description, one);
        await renderMainTimeline();
        toast(tap('js.app.files_added_range', { n: ids.length, first, last }));
        return true;
      }
      const numbered = !single && d.mode === 'number'; // Vault: continues after the highest "<n> N" (Decision 174)
      const start = numbered ? nextBatchStart(getVaultIndex(), 'image', d.name) : 0;
      for (let i = 0; i < items.length; i++) {
        await one(items[i], single ? d.name : numbered ? `${d.name} ${start + i + 1}` : items[i].name, i);
      }
      if (isVault) renderVault(); else await renderMainTimeline();
      toast(single ? tap(isVault ? 'js.app.saved_vault' : 'js.app.saved') : tap(isVault ? 'js.app.files_added_vault' : 'js.app.files_added', { n: items.length }));
      return true;
    } catch (err) { toast(saveFail(err)); return false; } finally { prog.end(); }
  }

  async function openPhone(isVault) {
    if (activePhone) return;
    if (!mediaAvailable()) { toast(tap('js.app.phone_unavailable')); return; }
    if (isVault && !privateSessionKey) { toast(tap('js.app.unlock_vault_first')); return; }
    const cols = clampCols(await metaGet('phone_cols', '4'));
    activePhone = openPhoneGallery({
      isVault, cols, leaving: beginPickerLaunch,
      onCols: (n) => metaSet('phone_cols', String(n)),
      onPick: (items) => importPhoneItems(items, isVault),
      onActivity: () => (isVault ? armVaultAutoLock() : armAppAutoLock()),
      onClose: () => { activePhone = null; updateBackButtonState(); }
    });
    updateBackButtonState();
  }

  // Wired in a try block and with null-safe lookups: a missing button must never stop the rest of the start-up wiring.
  try {
    for (const [prefix, isVault, add] of [['gallery', false, () => startCapture('image')], ['vault-gallery', true, () => startVaultCapture('image')]]) {
      const $ = (s) => document.getElementById(`${prefix}-${s}-btn`);
      $('add')?.addEventListener('click', add);
      $('capture')?.addEventListener('click', () => startCameraCapture(isVault));
      $('phone')?.addEventListener('click', () => openPhone(isVault));
      if (!mediaAvailable()) { // a build without the native bridge (browser preview): Add only
        $('capture')?.classList.add('hidden');
        $('phone')?.classList.add('hidden');
      }
    }
  } catch (err) { console.error('Gallery buttons not wired:', err); }

  // ---- Main timeline — showMainTimeline() (app.js) only ever returned rows; nothing rendered
  // them or attached the five per-file actions (built in Phase 7, two sessions ago) to anything.
  // This is that missing render step, mirroring renderVaultList's already-working shape. ----
  // Cards are folders (Decision 81): a card opens the list of that type; Money also lists expenses,
  // the only money-related records there are until Money capture is defined. Vault entries are never
  // counted or listed here (is_private=0), same boundary as the digest.
  const FOLDER_TYPES = {
    note: ['note'], voice: ['voice'], image: ['image'], pdf: ['pdf'], reminder: ['reminder'],
    location: ['location'], money: ['money', 'expense'], file: ['file']
  };

  async function renderFolderCounts() {
    renderDigest().catch(() => {}); // the Today chips follow every change in every category (Decision 322)
    renderOnThisDay().catch(() => {});
    renderComingUp().catch(() => {}); // reminders and Upcoming money follow every change too (Decision 763)
    const res = await db.query(`SELECT type, COUNT(*) AS c FROM entries WHERE deleted_at IS NULL AND is_private=0 GROUP BY type`);
    const byType = Object.fromEntries((res.values || []).map((r) => [r.type, r.c]));
    document.querySelectorAll('#capture-bar button[data-type]').forEach((btn) => {
      const n = FOLDER_TYPES[btn.dataset.type].reduce((sum, t) => sum + (byType[t] || 0), 0);
      btn.querySelector('.card-count').textContent = n ? String(n) : '';
    });
  }

  refreshHome = () => { renderMainTimeline().catch(() => {}); };
  // Search inside one category (Decision 351): name and tags, text content, and year or month as tags on the saved date.
  const folderFind = { home: '', vault: '', trash: '', vtrash: '' };
  const FIND_CFG = { home: { title: 'folder-title', bar: 'folder-find' }, vault: { title: 'vault-folder-title', bar: 'vault-folder-find' }, trash: { title: 'trash-title', bar: 'trash-find' }, vtrash: { title: 'vault-trash-title', bar: 'vault-trash-find' } };
  const findScope = (s) => (s === true ? 'vault' : s === false ? 'home' : s); // the callers of the two categories pass isVault
  // Trash and Vault Trash: name and type, and the day it was deleted (the date its row shows).
  function applyTrashFind(rows, scope) {
    const f = parseFind(folderFind[scope]);
    if (!hasFind(f)) return rows;
    return rows.filter((r) => dateMatches(r.deleted_at, f) && nameMatches(`${r.label} ${typeLabelFor(browseType(r))}`, [], f.words));
  }
  let vaultFindIds = new Set(), vaultFindSeq = 0;
  async function applyHomeFind(rows) {
    const f = parseFind(folderFind.home);
    if (!hasFind(f)) return rows;
    let hits = new Set();
    if (f.text) { try { hits = new Set((await searchEntries(db, f.text, { limit: 5000 })).map((r) => r.id)); } catch { /* name and tag matches stay */ } }
    return rows.filter((r) => dateMatches(savedAt(r), f) && (!f.words.length || nameMatches(r.label, r.tags, f.words) || hits.has(r.id)));
  }
  function applyVaultFind(items) {
    const f = parseFind(folderFind.vault);
    if (!hasFind(f)) return items;
    return items.filter((e) => dateMatches(vSavedAt(e), f) && (!f.words.length || nameMatches(e.label, e.tags, f.words) || vaultFindIds.has(e.id)));
  }
  // Folding (animate) lets the field shrink before it is removed; opening another category removes it at once.
  function closeFolderFind(scopeArg, redraw = false, animate = false) {
    const scope = findScope(scopeArg), isVault = scope === 'vault';
    const bar = document.getElementById(FIND_CFG[scope].bar);
    if (bar) {
      if (animate) {
        bar.dataset.closing = '1';
        bar.classList.remove('open');
        bar.querySelector('input')?.blur();
        const rm = () => bar.remove();
        bar.addEventListener('transitionend', (e) => { if (e.target === bar && e.propertyName === 'grid-template-rows') rm(); });
        setTimeout(rm, 450);
      } else bar.remove();
    }
    const had = !!folderFind[scope];
    folderFind[scope] = ''; if (isVault) vaultFindIds = new Set(); vaultFindSeq++;
    if (redraw && had) {
      if (scope === 'home') renderMainTimeline(); else if (scope === 'vault') { if (privateSessionKey) renderVault(); }
      else if (scope === 'trash') drawTrash(); else if (privateSessionKey) drawVaultTrash();
    }
  }
  function toggleFolderFind(scopeArg) {
    const scope = findScope(scopeArg), isVault = scope === 'vault', id = FIND_CFG[scope].bar;
    const cur = document.getElementById(id);
    if (cur && !cur.dataset.closing) { closeFolderFind(scope, true, true); return; }
    if (cur) cur.remove(); // still folding from a moment ago
    const bar = document.createElement('div');
    bar.id = id; bar.className = 'folder-find';
    bar.innerHTML = `<div class="folder-find-in"><input type="search" placeholder="${escapeHtml(tap('js.app.find_placeholder'))}" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="search" aria-label="${escapeHtml(tap('js.app.find_aria'))}"></div>`;
    document.getElementById(FIND_CFG[scope].title).insertAdjacentElement('afterend', bar);
    const input = bar.querySelector('input');
    let t = 0;
    input.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        if (!bar.isConnected || bar.dataset.closing) return;
        const term = input.value.trim(), seq = ++vaultFindSeq;
        if (scope === 'home') { folderFind.home = term; await renderMainTimeline(); return; }
        if (scope === 'trash') { folderFind.trash = term; drawTrash(); return; }
        if (!privateSessionKey) return;
        if (scope === 'vtrash') { armVaultAutoLock(); folderFind.vtrash = term; drawVaultTrash(); return; }
        armVaultAutoLock();
        folderFind.vault = term; vaultFindIds = new Set();
        renderVault();
        const f = parseFind(term);
        if (!f.text) return;
        try { // text inside Vault items, decrypted in memory
          const more = await searchVaultBodies(db, privateSessionKey, f.text, new Set());
          if (seq !== vaultFindSeq || !privateSessionKey || folderFind.vault !== term) return;
          vaultFindIds = new Set(more.map((e) => e.id)); renderVault();
        } catch { /* name matches stay */ }
      }, 200);
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
    void bar.offsetHeight; // the closed state is drawn once, so the drop animates
    requestAnimationFrame(() => bar.classList.add('open'));
    setTimeout(() => { if (bar.isConnected && !bar.dataset.closing) input.focus({ preventScroll: true }); }, 140); // the keyboard rises as the field settles
  }
  const findBtnHtml = () => `<button type="button" class="title-act title-search" aria-label="${escapeHtml(tap('js.app.find_aria'))}" title="${escapeHtml(tap('js.app.find_title'))}">${iconSvg('search')}</button>`;
  async function renderMainTimeline() {
    await renderFolderCounts();
    await loadCurrencySymbol();
    await renderMoneySummary();
    if (!openFolderType) return;
    const finding = hasFind(parseFind(folderFind.home));
    const rows = await applyHomeFind(await showMainTimeline(FOLDER_TYPES[openFolderType], finding ? 5000 : 200));
    if (openFolderType === 'image') { // Gallery: grid or list (Decisions 105, 306)
      renderGallery(document.getElementById('folder-list'), rows, false, renderMainTimeline);
      return;
    }
    const tabItems = openFolderType === 'reminder' ? reminderTabItems(rows, await loadReminderLog(db), reminderTab.home, { savedAt }) : null; // Upcoming, Completed or All (Decision 357)
    if (tabItems) swipeItems.home.reminder = tabItems.map((it) => it.row);
    if (openFolderType === 'location') swipeItems.home.location = rows;
    if (openFolderType === 'note') swipeItems.home.note = rows;
    document.getElementById('folder-list').innerHTML = (openFolderType === 'note' && noteView === 'grid' && rows.length ? noteGridHtml(rows, savedAt, false) : tabItems
      ? groupedHtml(tabItems, reminderTab.home === 'upcoming' ? upcomingDue : (it) => it.at, (it) => entryRowHtml({ id: it.row.id, type: 'reminder', label: it.row.label, tags: it.row.tags, ...reminderItemMeta(it), alert: reminderAlertOf(it) }, 'main'), Date.now(), reminderTab.home === 'upcoming' ? upcomingLabel : undefined)
      : groupedHtml(rows, savedAt, (row) => entryRowHtml({
        id: row.id, type: row.type, label: row.label, tags: row.tags, ext: row.extension, play: row.type === 'voice', ...rowMeta(row, true)
      }, 'main'))) || emptyStateHtml(finding ? 'search' : 'folder');
    fillRowSizes(document.getElementById('folder-list'), rows); // Decision 427
    if (openFolderType === 'voice') { voiceFolderItems.home = rows; paintRowPlay(); }

    document.querySelectorAll('#folder-list .entry-row').forEach((r) => r.addEventListener('click', async (e) => {
      if (e.target.closest('.row-actions')) return;
      await openEntry(r.dataset.id, false, rows.find((x) => x.id === r.dataset.id));
      await renderMainTimeline();
    }));
    document.querySelectorAll('.main-share-btn').forEach((b) => b.addEventListener('click', () => window.Arkly.shareEntry(b.dataset.id)));
    document.querySelectorAll('.main-download-btn').forEach((b) => b.addEventListener('click', () => window.Arkly.downloadPlain(b.dataset.id)));
    document.querySelectorAll('.main-edit-btn').forEach((b) => b.addEventListener('click', async () => {
      const row = rows.find((r) => r.id === b.dataset.id);
      await editEntryUI(row, false);
      await renderMainTimeline();
    }));
    document.querySelectorAll('.main-move-btn').forEach((b) => b.addEventListener('click', async () => {
      await moveEntryUI(b.dataset.id, true);
      await renderMainTimeline();
    }));
    document.querySelectorAll('.main-delete-btn').forEach((b) => b.addEventListener('click', async () => {
      await softDelete(db, b.dataset.id); await renderMainTimeline();
      offerUndo([b.dataset.id]);
    }));
    paintSelection();
  }
  // PDF folders carry one switch (shared by Home and the Vault): in-app viewer or the phone's PDF app (Decision 148).
  async function showPdfSwitch(wrapId, toggleId, type) {
    document.getElementById(wrapId).classList.toggle('hidden', type !== 'pdf');
    if (type === 'pdf') document.getElementById(toggleId).checked = (await metaGet('pdf_inapp_viewer', 'on')) === 'on';
  }
  // Files folders carry one switch (shared by Home and the Vault): Arkly's own viewers or the phone's apps (Decision 333).
  async function showFilesSwitch(wrapId, toggleId, type) {
    document.getElementById(wrapId).classList.toggle('hidden', type !== 'file');
    if (type === 'file') document.getElementById(toggleId).checked = (await metaGet('files_inapp_viewer', 'on')) === 'on';
  }
  for (const id of ['files-inapp-toggle', 'vault-files-inapp-toggle']) {
    document.getElementById(id).addEventListener('change', async (e) => {
      await metaSet('files_inapp_viewer', e.target.checked ? 'on' : 'off');
      if (id === 'vault-files-inapp-toggle') armVaultAutoLock();
    });
  }
  for (const id of ['pdf-inapp-toggle', 'vault-pdf-inapp-toggle']) {
    document.getElementById(id).addEventListener('change', async (e) => {
      await metaSet('pdf_inapp_viewer', e.target.checked ? 'on' : 'off');
      if (id === 'vault-pdf-inapp-toggle') armVaultAutoLock();
    });
  }
  // Playback output default (Decisions 283, 313): one choice for Home and Vault, a small two-icon switch in the Voice folder's title bar.
  async function loadVoiceOut() { voiceOutDefault = (await metaGet('voice_output', 'speaker')) === 'earpiece' ? 'earpiece' : 'speaker'; }
  function voiceOutHtml() {
    const b = (v, icon, label) => `<button type="button" data-out="${v}" class="${voiceOutDefault === v ? 'active' : ''}" aria-label="${label}" title="${label}">${iconSvg(icon)}</button>`;
    return `<div class="vo-seg" role="group" aria-label="${escapeHtml(tap('js.app.play_recordings_through'))}">${b('speaker', 'speaker', tap('js.app.speaker'))}${b('earpiece', 'earpiece', tap('js.app.earpiece'))}</div>`;
  }
  for (const isVault of [false, true]) {
    document.getElementById(isVault ? 'vault-folder-title' : 'folder-title').addEventListener('click', async (e) => {
      const b = e.target.closest('.vo-seg button[data-out]');
      if (!b) return;
      voiceOutDefault = b.dataset.out === 'earpiece' ? 'earpiece' : 'speaker';
      b.parentNode.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
      await metaSet('voice_output', voiceOutDefault);
      reroutRowPlay();
      if (isVault) armVaultAutoLock();
    });
    // The round button on a recording row plays or pauses it; the rest of the row still opens it.
    document.getElementById(isVault ? 'vault-folder-list' : 'folder-list').addEventListener('click', (e) => {
      const b = e.target.closest('.row-play');
      if (!b) return;
      e.stopPropagation(); e.preventDefault();
      if (isVault) armVaultAutoLock();
      b.classList.remove('tap-glow'); void b.offsetWidth; b.classList.add('tap-glow'); // a soft glow on the button that was tapped
      setTimeout(() => b.classList.remove('tap-glow'), 600);
      toggleRowPlay(b.dataset.id, isVault);
    }, true);
    // The speaker on a reminder row: that reminder's own sound and vibration (Decision 363). The rest of the row still opens it.
    document.getElementById(isVault ? 'vault-folder-list' : 'folder-list').addEventListener('click', (e) => {
      const b = e.target.closest('.row-alert');
      if (!b) return;
      e.stopPropagation(); e.preventDefault();
      editReminderAlert(b.dataset.id, isVault);
    }, true);
  }
  async function editReminderAlert(id, isVault) {
    if (activeRemSound) return;
    if (isVault) armVaultAutoLock();
    const r = await openSoundDialog({ toast, reminder: { initial: getReminderAlert(id) }, register: (h) => { activeRemSound = h; updateBackButtonState(); } });
    if (!r) return;
    if (!setReminderAlert(id, r.cfg)) { toast(tap('js.app.choice_not_saved')); return; }
    try { // on its new channel
      const row = ((await db.query(`SELECT * FROM entries WHERE id = ?`, [id])).values || [])[0];
      if (row && !row.completed_at && (row.repeat_rule || row.fire_at > Date.now())) await scheduleReminder(row);
    } catch (err) { toast(tap('js.app.saved_not_rescheduled', { reason: err.message || err })); return; }
    toast(r.cfg ? tap('js.app.sound_set_reminder') : tap('js.app.sound_follows_all'));
    if (isVault) renderVault(); else await renderMainTimeline();
  }
  // Reminder tabs (Decision 357): All, Upcoming (the default), Completed. Home and the Vault each keep their own.
  function paintReminderTabs(isVault) {
    const on = reminderTab[isVault ? 'vault' : 'home'];
    document.querySelectorAll(`#${isVault ? 'vault-reminder-tabs' : 'reminder-tabs'} button[data-tab]`).forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === on);
      b.setAttribute('aria-selected', b.dataset.tab === on ? 'true' : 'false');
    });
  }
  for (const isVault of [false, true]) {
    document.getElementById(isVault ? 'vault-reminder-tabs' : 'reminder-tabs').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-tab]');
      if (!b) return;
      setReminderTab(isVault, b.dataset.tab);
    });
  }
  const REMINDER_TAB_ORDER = ['all', 'upcoming', 'completed'];
  let tabAnimSeq = 0; // a newer tab change cancels the one still sliding
  // The old list slides and fades out toward the side it came from, the new one slides in from the other side (Decision 360).
  function setReminderTab(isVault, tab) {
    const key = isVault ? 'vault' : 'home';
    const dir = Math.sign(REMINDER_TAB_ORDER.indexOf(tab) - REMINDER_TAB_ORDER.indexOf(reminderTab[key]));
    if (!dir) return;
    reminderTab[key] = tab;
    exitSelection();
    paintReminderTabs(isVault);
    if (isVault) { armVaultAutoLock(); if (!privateSessionKey) return; }
    const redraw = () => (isVault ? Promise.resolve(renderVaultFolderList()) : renderMainTimeline().catch(() => {}));
    const list = document.getElementById(isVault ? 'vault-folder-list' : 'folder-list');
    const view = document.getElementById(isVault ? 'vault-folder-view' : 'folder-view');
    if (!list.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { redraw(); return; }
    const my = ++tabAnimSeq;
    list.getAnimations().forEach((a) => a.cancel());
    view.classList.add('rem-sliding');
    const out = list.animate([{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: `translateX(${-dir * 36}px)` }], { duration: 120, easing: 'ease-in', fill: 'forwards' });
    out.finished.catch(() => {})
      .then(() => (my === tabAnimSeq ? redraw() : null))
      .then(() => {
        if (my !== tabAnimSeq) return;
        list.getAnimations().forEach((a) => a.cancel());
        const end = () => { if (my === tabAnimSeq) view.classList.remove('rem-sliding'); };
        const inn = list.animate([{ opacity: 0, transform: `translateX(${dir * 36}px)` }, { opacity: 1, transform: 'translateX(0)' }], { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
        inn.onfinish = end; inn.oncancel = end;
      });
  }
  // Swipe left for the next tab, right for the previous (Decision 358). Ignored while selecting, near the screen edges (the
  // system Back gesture), inside a field, and for slow or mostly vertical drags, so scrolling the list is untouched.
  for (const isVault of [false, true]) {
    const view = document.getElementById(isVault ? 'vault-screen' : 'main-screen'); // the whole screen, so empty space below the list counts too
    let sx = 0, sy = 0, t0 = 0, live = false;
    view.addEventListener('touchstart', (e) => {
      live = false;
      if (e.touches.length !== 1 || selection || (isVault ? openVaultFolderType : openFolderType) !== 'reminder') return;
      const t = e.touches[0];
      if (t.clientX < 24 || t.clientX > window.innerWidth - 24 || e.target.closest('input, textarea, select, .folder-find, #bottom-nav, .modal-overlay')) return;
      sx = t.clientX; sy = t.clientY; t0 = Date.now(); live = true;
    }, { passive: true });
    view.addEventListener('touchend', (e) => {
      if (!live) return;
      live = false;
      const t = e.changedTouches[0];
      const dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.8 || Date.now() - t0 > 700) return;
      const next = REMINDER_TAB_ORDER.indexOf(reminderTab[isVault ? 'vault' : 'home']) + (dx < 0 ? 1 : -1);
      if (next >= 0 && next < REMINDER_TAB_ORDER.length) setReminderTab(isVault, REMINDER_TAB_ORDER[next]);
    }, { passive: true });
    view.addEventListener('touchcancel', () => { live = false; }, { passive: true });
  }
  // Reminder sound (Decision 359): every live reminder is scheduled again, so it goes out on the channel of the saved choice.
  async function applyReminderSound() {
    const live = (await db.query(`SELECT * FROM entries WHERE type = 'reminder' AND deleted_at IS NULL AND completed_at IS NULL`)).values || [];
    for (const r of live) if (r.repeat_rule || r.fire_at > Date.now()) await scheduleReminder(r);
  }
  for (const isVault of [false, true]) {
    document.getElementById(isVault ? 'vault-folder-title' : 'folder-title').addEventListener('click', async (e) => {
      if (e.target.closest('.money-set-btn')) { if (isVault) armVaultAutoLock(); openMoneySettingsFlow(isVault); return; }
      if (e.target.closest('.rem-set-btn')) { if (isVault) armVaultAutoLock(); openReminderSettings(); return; }
      if (!e.target.closest('.rem-sound-btn') || activeRemSound) return;
      if (isVault) armVaultAutoLock();
      await openSoundDialog({ toast, leaving: beginPickerLaunch, onApplied: applyReminderSound, register: (h) => { activeRemSound = h; updateBackButtonState(); } });
    });
  }
  // The Reminder settings gear (Decision 444): what the phone allows, each row opening the phone's own page for it, and refreshed when
  // the person comes back from that page. Android does not let an app switch these itself.
  function openReminderSettings() {
    const dlg = document.getElementById('reminder-settings-dialog'), list = document.getElementById('rs2-list');
    if (!dlg.classList.contains('hidden')) return;
    const b = window.ArklySound || null;
    const call = (name) => { try { return b && typeof b[name] === 'function' ? !!b[name]() : null; } catch { return null; } };
    const ROWS = [
      [tap('js.app.rs_notifications'), tap('js.app.rs_notifications_hint'), () => call('canNotify'), 'openNotificationSettings'],
      [tap('js.app.rs_overlay'), tap('js.app.rs_overlay_hint'), () => call('canOverlay'), 'openOverlaySettings'],
      [tap('js.app.rs_fullscreen'), tap('js.app.rs_fullscreen_hint'), () => call('canFullScreen'), 'openFullScreenSettings']
    ];
    const paint = () => {
      list.replaceChildren();
      for (const [title, hint, state, open] of ROWS) {
        const on = state();
        const row = document.createElement('button');
        row.type = 'button'; row.className = 'rs2-row'; row.dataset.on = String(on === true);
        row.innerHTML = `<span class="rs2-txt"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(on === null ? tap('js.app.rs_android_only') : hint)}</span></span><span class="rs2-pill">${on === null ? '—' : on ? tap('js.app.rs_on') : tap('js.app.rs_off')}</span><svg class="ic rs2-chev" aria-hidden="true"><use href="#i-chevron"/></svg>`;
        row.onclick = () => { if (on === null) return; try { beginPickerLaunch(); b[open](); } catch { /* nothing to open */ } };
        list.appendChild(row);
      }
    };
    const onBack = () => { if (!document.hidden && !dlg.classList.contains('hidden')) paint(); };
    document.addEventListener('visibilitychange', onBack);
    new MutationObserver((_, ob) => { if (dlg.classList.contains('hidden')) { document.removeEventListener('visibilitychange', onBack); ob.disconnect(); } }).observe(dlg, { attributes: true, attributeFilter: ['class'] });
    paint();
    document.getElementById('rs2-close-btn').onclick = () => { dlg.classList.add('hidden'); updateBackButtonState(); }; // the one dismissal: Close, Back and a tap outside all end here (Decisions 104, 299)
    dlg.classList.remove('hidden');
    updateBackButtonState();
  }
  async function openFolder(type, btn) {
    openFolderType = type;
    if (type === 'money') moneyMonth = null; // the month header starts on the current month
    updateBackButtonState();
    const hTitle = document.getElementById('folder-title');
    hTitle.dataset.type = type;
    if (type === 'reminder') reminderTab.home = 'upcoming';
    document.getElementById('reminder-tabs').classList.toggle('hidden', type !== 'reminder');
    paintReminderTabs(false);
    closeFolderFind(false);
    if (type === 'voice') await loadVoiceOut();
    if (type === 'note') await loadNotePrefs();
    hTitle.innerHTML = `<span class="title-ico">${iconSvg(TYPE_ICON[type])}</span><span>${escapeHtml(VAULT_TYPE_LABELS[type])}</span>${type === 'image' ? galleryViewBtnHtml() : ''}${type === 'voice' ? voiceOutHtml() : ''}${type === 'money' ? `<button type=\"button\" class=\"title-act money-set-btn\" aria-label=\"Money settings\" title=\"Money settings\">${iconSvg('gear')}</button>` : ''}${type === 'location' ? `<button type="button" class="title-act loc-prov-btn" aria-label="Map provider" title="Map provider">${iconSvg('gear')}</button>` : ''}${type === 'reminder' ? `<button type="button" class="title-act rem-sound-btn" aria-label="Reminder sound and vibration" title="Reminder sound and vibration">${iconSvg('speaker')}</button><button type="button" class="title-act rem-set-btn" aria-label="Reminder settings" title="Reminder settings">${iconSvg('gear')}</button>` : ''}${findBtnHtml()}${type === 'note' ? noteViewBtnHtml() : ''}`;
    document.getElementById('home-main').classList.add('hidden');
    document.getElementById('folder-view').classList.remove('hidden');
    await showPdfSwitch('pdf-inapp-wrap', 'pdf-inapp-toggle', type);
    await showFilesSwitch('files-inapp-wrap', 'files-inapp-toggle', type);
    if (type === 'image') { await loadGalleryPrefs(); paintGalleryBtn(false); }
    document.getElementById('folder-new-btn')?.classList.toggle('hidden', type === 'image' && !!document.getElementById('gallery-actions')); // Gallery: Add, Capture and Phone instead (Decision 316)
    document.getElementById('gallery-actions')?.classList.toggle('hidden', type !== 'image');
    await renderMainTimeline();
  }
  document.querySelectorAll('#capture-bar button[data-type]').forEach((btn) => btn.addEventListener('click', () => openFolder(btn.dataset.type, btn)));
  // File explorer card, Home and Vault (Decisions 206, 207): the same screen from both; the Vault one closes with a Vault lock.
  const openFileExplorer = (isVault) => {
    if (activeExplorer) return;
    activeExplorer = openExplorer({ isVault, toast, leaving: beginPickerLaunch, ui: { askYesNo, askText, attachZoomPan, onActivity: () => (isVault ? armVaultAutoLock() : armAppAutoLock()) }, onClose: () => { activeExplorer = null; updateBackButtonState(); } });
    updateBackButtonState();
  };
  document.querySelector('button[data-tool="explorer"]')?.addEventListener('click', () => openFileExplorer(false));
  document.querySelector('button[data-vault-tool="explorer"]')?.addEventListener('click', () => openFileExplorer(true));
  // A notification Snooze/Done changed a reminder while the app was already open: redraw the list (Decision 99).
  // Also after an unlock committed autosaved work (Decision 191): the lists drawn before the lock still show the old rows.
  for (const name of ['arkly-data-restored', 'arkly-drafts-committed']) {
    window.addEventListener(name, () => {
      renderMainTimeline().catch(() => {});
      if (privateSessionKey) renderVault();
    });
  }
    window.addEventListener('arkly-reminders-changed', () => {
      renderMainTimeline().catch(() => {}); renderFolderCounts().catch(() => {});
      if (privateSessionKey) buildVaultIndex(db, privateSessionKey).then(() => renderVault()).catch(() => {}); // Vault rows show the status
    });
  document.getElementById('folder-new-btn').addEventListener('click', () => startCapture(openFolderType));

  // ---- Long-press multi-select (Decision 122): Home folders, Vault folders and both search lists. ----
  (function wireSelection() {
    const LONG_MS = 450, SLOP = 10;
    const arm = () => { if (selection?.isVault) armVaultAutoLock(); };
    function toggleSelected(id) {
      if (!selection) return;
      if (selection.ids.has(id)) selection.ids.delete(id); else selection.ids.add(id);
      arm();
      if (selection.ids.size === 0) { exitSelection(); return; } // deselecting the last item leaves selection mode
      paintSelection();
    }
    for (const [rootId, staticVault] of [['folder-list', false], ['timeline', false], ['vault-folder-list', true]]) {
      const vaultNow = () => (rootId === 'timeline' ? searchMode === 'vault' : staticVault); // the search list serves Home or the Vault
      const root = document.getElementById(rootId);
      if (!root) continue;
      let timer = null, startX = 0, startY = 0, swallow = false;
      const rowOf = (t) => t.closest('.entry-row, .thumb-tile');
      // Decision 323: after the long press, dragging selects every row or tile between the pressed one and the finger.
      const drag = attachDragSelect(root, {
        tileSel: '.entry-row, .thumb-tile',
        getSel: () => (selection ? selection.ids : new Set()),
        idOf: (el) => el.dataset.id,
        apply: (next) => { if (!selection) return; selection.ids = next; paintSelection(); },
        onTouch: arm,
        onEnd: () => { if (selection && selection.ids.size === 0) exitSelection(); } // a reverse drag that cleared everything leaves selection mode
      });
      const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };
      root.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.row-actions') || (e.pointerType === 'mouse' && e.button !== 0)) return;
        const row = rowOf(e.target);
        if (!row) return;
        swallow = false; cancel();
        startX = e.clientX; startY = e.clientY;
        const id = row.dataset.id;
        timer = setTimeout(() => {
          timer = null;
          if (selection && selection.isVault !== vaultNow()) return;
          swallow = true; // the click that follows this press must not open the entry
          const was = !!selection && selection.ids.has(id); // a press on a selected row starts the reverse drag (Decision 325)
          if (!selection) {
            selection = { isVault: vaultNow(), ids: new Set() };
            document.body.classList.add('selecting');
            document.getElementById('select-bar')?.classList.remove('hidden');
            updateBackButtonState();
          }
          if (!was) selection.ids.add(id);
          arm();
          paintSelection();
          drag.begin(row, startX, startY, { remove: was });
        }, LONG_MS);
      });
      root.addEventListener('pointermove', (e) => { if (timer && Math.hypot(e.clientX - startX, e.clientY - startY) > SLOP) cancel(); });
      const end = () => { cancel(); if (swallow) setTimeout(() => { swallow = false; }, 350); }; // a press that raises no click must not eat the next tap
      root.addEventListener('pointerup', end);
      root.addEventListener('pointercancel', end);
      root.addEventListener('contextmenu', (e) => { if (rowOf(e.target)) e.preventDefault(); });
      root.addEventListener('click', (e) => {
        if (swallow || pinchBlocked() || dragBlocked()) { swallow = false; e.preventDefault(); e.stopPropagation(); return; }
        const row = rowOf(e.target);
        if (!selection || !row || e.target.closest('.row-actions')) return;
        e.preventDefault(); e.stopPropagation(); // capture phase: the normal open handler never runs while selecting
        toggleSelected(row.dataset.id);
      }, true);
    }

    document.getElementById('sel-cancel').addEventListener('click', exitSelection);
    document.getElementById('sel-all').addEventListener('click', () => {
      if (!selection) return;
      for (const rootId of SELECTABLE_ROOTS) {
        const root = document.getElementById(rootId);
        if (!root || root.closest('.hidden') || ((rootId === 'timeline' ? searchMode === 'vault' : rootId.startsWith('vault')) !== selection.isVault)) continue; // skip lists on hidden screens
        root.querySelectorAll('.entry-row, .thumb-tile').forEach((el) => selection.ids.add(el.dataset.id));
      }
      arm();
      paintSelection();
    });

    async function runSelection(action) {
      if (!selection || selection.ids.size === 0) return;
      const { isVault } = selection;
      const ids = [...selection.ids];
      arm();
      if (action === 'delete') {
        const ok = await askYesNo({ title: tnap('js.app.delete_items_title', ids.length), text: tap('js.app.to_trash_not_permanent'), yes: tap('js.app.delete'), no: tap('js.app.cancel') });
        if (!ok) return;
      }
      const results = await runBulkFileAction(action, ids);
      const failed = results.filter((r) => !r.ok);
      exitSelection();
      if (isVault) renderVault();
      else { await renderMainTimeline(); document.getElementById('search-input')?.dispatchEvent(new Event('input')); }
      const done = results.length - failed.length;
      const verb = action === 'delete' ? 'moved to trash' : action === 'share' ? 'shared' : 'downloaded';
      const what = `${done} item${done === 1 ? '' : 's'}`;
      const msg = failed.length ? `${what} ${verb}, ${failed.length} failed: ${failed[0].error}` : `${what} ${verb}`;
      if (action === 'delete' && done) offerUndo(results.filter((r) => r.ok).map((r) => r.id), { isVault, message: msg });
      else toast(msg);
    }
    // Move the selected items between Home and Vault, one at a time (Decision 185). Each item is its own move (move.js): a failure
    // leaves that item where it was and the rest go on. Items of a type Move does not cover (legacy expenses) are left alone.
    async function runSelectionMove() {
      if (!selection || selection.ids.size === 0 || moveBusy) return;
      const { isVault } = selection;
      const toVault = !isVault;
      const ids = [...selection.ids];
      if (toVault && !privateSessionKey && await vaultNeedsSetup(() => exitSelection())) return;
      const locked = toVault && !privateSessionKey; // asked after the sheet, so cancelling it leaves the Vault locked (Decision 186)
      arm();
      const n = ids.length;
      const offNote = toVault && await storedVaultLevel(db) === 0 ? ` ${tap('js.vaultlevel.off_note')}` : '';
      const ok = await askYesNo(toVault
        ? { title: tnap('js.move.ask_vault_many_title', n), text: tap(locked ? 'js.move.ask_vault_many_text_locked' : 'js.move.ask_vault_many_text') + offNote, yes: tap(locked ? 'js.move.unlock_and_move' : 'js.move.move'), no: tap('js.move.cancel') }
        : { title: tnap('js.move.ask_home_many_title', n), text: tap('js.move.ask_home_many_text'), yes: tap('js.move.move'), no: tap('js.move.cancel') });
      if (!ok) return;
      if (toVault && !privateSessionKey && !(await unlockVaultInPlace(tnap('js.move.unlock_many', n)))) return; // the selection stays as it is
      if (!selection) return; // a lock during the unlock ended it
      const key = privateSessionKey; // read after the sheet and the unlock: a Vault lock meanwhile clears it
      if (!key) { exitSelection(); toast(tap('js.move.locked_nothing_moved')); return; }
      armVaultAutoLock();
      moveBusy = true;
      let moved = 0, skipped = 0, failed = 0, firstError = '', notifyProblem = '';
      const refresh = [];
      try {
        for (let i = 0; i < ids.length; i++) {
          if (n > 1) toast(tap('js.move.moving_progress', { i: i + 1, n }), true);
          const id = ids[i];
          try {
            const kind = ((await db.query(`SELECT type FROM entries WHERE id=? AND deleted_at IS NULL`, [id])).values || [])[0]?.type;
            if (!kind || !canMove(kind)) { skipped++; continue; }
            const newId = await moveWithProgress(toVault, key, id);
            refresh.push(toVault ? newId : id);
            moved++;
            if (kind === 'reminder') { const problem = await rescheduleMovedReminder(id, newId); if (problem && !notifyProblem) notifyProblem = String(problem.message || problem); }
          } catch (err) {
            failed++;
            if (!firstError) firstError = String(err.message || err).replace(/\.$/, '');
          }
        }
      } finally { moveBusy = false; }
      if (privateSessionKey && refresh.length) await refreshVaultIndexEntries(db, privateSessionKey, refresh);
      exitSelection();
      if (isVault) { if (privateSessionKey) renderVault(); }
      else { await renderMainTimeline(); document.getElementById('search-input')?.dispatchEvent(new Event('input')); }
      const parts = [tap(toVault ? 'js.move.sum_moved_vault' : 'js.move.sum_moved_home', { moved })];
      if (failed) parts.push(tap('js.move.sum_failed', { failed, error: firstError }));
      if (skipped) parts.push(tap('js.move.sum_skipped', { skipped }));
      if (notifyProblem) parts.push(tap('js.move.sum_notify', { problem: notifyProblem }));
      toast(parts.join('; '));
    }
    // Merge PDFs, or Make a PDF from pictures (Decision 168): the selected items, in an order set on a sheet, become one new PDF.
    async function runMakePdf() {
      if (!selection || selection.ids.size === 0) return;
      const { isVault } = selection;
      const ids = [...selection.ids];
      arm();
      let rows;
      if (isVault) { if (!privateSessionKey) return; const idx = getVaultIndex() || []; rows = ids.map((id) => idx.find((e) => e.id === id)).filter(Boolean); }
      else rows = (await Promise.all(ids.map(async (id) => ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [id])).values || [])[0]))).filter(Boolean);
      const kinds = rows.map((r) => pdfKind(r.type, r.extension));
      const pdfs = rows.length > 1 && kinds.every((k) => k === 'pdf'), pics = rows.length > 1 && kinds.every((k) => k === 'img');
      if (!pdfs && !pics) { toast(tap('js.app.make_pdf_select')); return; }
      const compose = await import('./pdfcompose-ui.js');
      const first = rows[0].label || (pdfs ? tap('js.app.label_pdf') : tap('js.app.label_pictures'));
      const res = await compose.askCompose({
        title: pdfs ? tap('js.app.merge_pdfs') : tap('js.app.make_pdf'),
        text: tap('js.app.pdf_order_note'),
        items: rows.map((r) => ({ id: r.id, label: r.label || (pdfs ? tap('js.app.label_pdf') : tap('js.app.label_picture')) })),
        name: pdfs ? tap('js.app.pdf_merged_name', { first }) : (rows.length === 1 ? first : `${first} +${rows.length - 1}`),
        hooks: { open: (finish) => { activeCompose = { finish, isVault }; updateBackButtonState(); }, close: () => { activeCompose = null; updateBackButtonState(); } }
      });
      if (!res) return;
      const byId = new Map(rows.map((r) => [r.id, r]));
      const ordered = res.ids.map((id) => byId.get(id));
      toast(tap('js.app.making_pdf'), true);
      try {
        arm();
        const bytesOf = async (row) => (isVault ? vaultFileBytes(row.id) : readStoredBytes(row));
        const pages = await import('./pdfpages.js');
        const r = pdfs
          ? await pages.mergePdfs(ordered.map((row) => () => bytesOf(row)))
          : await pages.imagesToPdf(ordered.map((row) => async () => ({ bytes: await compose.toJpegBytes(await bytesOf(row)), kind: 'jpg' })));
        await saveComposedPdf(r.bytes, res.name, isVault);
        exitSelection();
        if (isVault) renderVault();
        else { await renderMainTimeline(); document.getElementById('search-input')?.dispatchEvent(new Event('input')); }
        toast(tnap('js.app.pdf_saved', r.pages, { name: res.name }));
      } catch (err) {
        const who = err && Number.isInteger(err.index) && ordered[err.index] ? `“${ordered[err.index].label || tap('js.app.an_item')}”` : tap('js.app.an_item');
        toast(err && err.code === 'encrypted' ? tap('js.app.pdf_protected', { who }) : err && Number.isInteger(err.index) ? tap('js.app.pdf_unreadable', { who }) : tap('js.app.pdf_failed', { reason: String((err && err.message) || err) }));
      }
    }
    // The selected ids in the order the rows are on screen (selection order for any not on screen).
    function orderedSelectionIds(ids) {
      const on = new Set(ids), out = [];
      for (const el of document.querySelectorAll('.entry-row.is-selected, .thumb-tile.is-selected')) { if (on.delete(el.dataset.id)) out.push(el.dataset.id); }
      return out.concat(ids.filter((id) => on.has(id)));
    }
    async function loadSelectedRows(ids, isVault) {
      if (isVault) { const idx = getVaultIndex() || []; return ids.map((id) => idx.find((e) => e.id === id)).filter(Boolean); }
      return (await Promise.all(ids.map(async (id) => ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [id])).values || [])[0]))).filter(Boolean);
    }
    const renameOpts = (row) => (row.type === 'reminder' && isReminderActive(row) ? { rescheduleReminder: scheduleReminder } : {}); // the notification text follows the name
    // A note's Title line takes the new name too, or its next edit would bring the old one back (Decisions 417, 971).
    const retitled = async (row, name, isVault) => {
      if (row.type !== 'note' || name === row.label) return {};
      const m = splitNoteStyle(isVault ? (await loadVaultEntryContent(db, privateSessionKey, row.id)).content.text : row.body_text);
      return m.title ? { text: joinNoteStyle(m.text, m.spans, { title: name, named: true }) } : {};
    };
    // Rename (Decision 303): one item goes through the Save dialog with its name, tags and description; several go through the
    // numbering sheet, once, with a warning that the old names are not kept.
    async function runSelectionRename() {
      if (!selection || selection.ids.size === 0) return;
      const { isVault } = selection;
      if (isVault && !privateSessionKey) return;
      const ids = orderedSelectionIds([...selection.ids]);
      arm();
      const rows = await loadSelectedRows(ids, isVault);
      if (!rows.length) return;
      const refresh = async () => {
        exitSelection();
        if (isVault) renderVault();
        else { await renderMainTimeline(); document.getElementById('search-input')?.dispatchEvent(new Event('input')); }
      };
      if (rows.length === 1) {
        const item = rows[0];
        const tags = item.tags || await getEntryTags(item.id);
        const d = await openSaveDialog({ heading: tap('js.app.rename'), name: item.label, defaultName: item.label, tags, description: item.description || '', isVault });
        if (!d) return;
        try {
          await window.Arkly.editEntry(item.id, { label: d.name, description: d.description, ...await retitled(item, d.name, isVault) }, renameOpts(item));
          await setEntryTags(item.id, d.tags);
          if (isVault) await refreshVaultIndexEntries(db, privateSessionKey, [item.id]);
        } catch (err) { toast(tap('js.app.could_not_rename', { reason: err.message || err })); return; }
        await refresh();
        toast(tap('js.app.renamed'));
        return;
      }
      const byId = new Map(rows.map((r) => [r.id, r]));
      const { askBulkRename } = await import('./bulkrename.js');
      const res = await askBulkRename({
        items: rows.map((r) => ({ id: r.id, label: r.label || '' })),
        hooks: { open: (finish) => { activeCompose = { finish, isVault }; updateBackButtonState(); }, close: () => { activeCompose = null; updateBackButtonState(); } }
      });
      if (!res) return;
      if (isVault && !privateSessionKey) { exitSelection(); toast(tap('js.app.vault_locked_nothing_renamed')); return; }
      let done = 0, failed = 0, firstError = '';
      for (let i = 0; i < res.length; i++) {
        if (res.length > 1) toast(tap('js.app.renaming_progress', { i: i + 1, total: res.length }), true);
        try { await window.Arkly.editEntry(res[i].id, { label: res[i].newName, ...await retitled(byId.get(res[i].id), res[i].newName, isVault) }, renameOpts(byId.get(res[i].id))); done++; }
        catch (err) { failed++; if (!firstError) firstError = String(err.message || err).replace(/\.$/, ''); }
      }
      if (isVault && privateSessionKey && done) await refreshVaultIndexEntries(db, privateSessionKey, res.map((r) => r.id));
      await refresh();
      toast(failed ? tap('js.app.renamed_failed', { done, failed, error: firstError }) : tap('js.app.renamed_n', { done }));
    }
    document.getElementById('sel-rename').addEventListener('click', runSelectionRename);
    document.getElementById('sel-pdf').addEventListener('click', runMakePdf);
    document.getElementById('sel-share').addEventListener('click', () => runSelection('share'));
    document.getElementById('sel-download').addEventListener('click', () => runSelection('download'));
    document.getElementById('sel-move').addEventListener('click', () => runSelectionMove());
    document.getElementById('sel-delete').addEventListener('click', () => runSelection('delete'));
  })();

  updateBackButtonState();

  const newChooser = document.getElementById('new-chooser-modal');
  let newChooserTarget = 'home'; // which section's capture the shared chooser feeds (Decision 85)
  document.getElementById('universal-new-btn').addEventListener('click', () => { newChooserTarget = 'home'; newChooser.classList.remove('hidden'); });
  document.getElementById('vault-universal-new-btn').addEventListener('click', () => { newChooserTarget = 'vault'; newChooser.classList.remove('hidden'); });
  document.getElementById('new-chooser-cancel-btn').addEventListener('click', () => newChooser.classList.add('hidden'));
  document.querySelectorAll('#new-chooser-grid button[data-type]').forEach((btn) => btn.addEventListener('click', () => {
    newChooser.classList.add('hidden');
    if (newChooserTarget === 'vault') startVaultCapture(btn.dataset.type);
    else startCapture(btn.dataset.type);
  }));

  await renderMainTimeline();

  // ---- Digest, on-this-day, storage breakdown (ARCHITECTURE §6) — backend logic (showDigest,
  // onThisDay, storageBreakdown) existed already; none of it was ever rendered until now. ----
  async function renderDigest() {
    document.getElementById('today-date').textContent = lf.date(new Date(), { weekday: 'long', day: 'numeric', month: 'long' });
    const rows = await showDigest();
    const el = document.getElementById('digest');
    if (rows.length === 0) { el.innerHTML = ''; return; } // the slot stays, blank (Decision 765)
    el.innerHTML = rows.map((r) => {
      const text = r.total ? `${r.cnt} ${r.type}${r.cnt > 1 ? 's' : ''} (${Money.formatAmount(Math.round(r.total * 100), currencySymbol)})` : `${r.cnt} ${r.type}${r.cnt > 1 ? 's' : ''}`;
      return `<span class="chip" data-type="${escapeHtml(r.type === 'video' ? 'image' : r.type)}">${escapeHtml(text)}</span>`; // a video chip takes the Gallery colour
    }).join('');
  }
  await renderDigest();

  // Coming up (Decision 763): Home reminders and Upcoming money, overdue first, then the next 30 days; the Vault never appears here.
  async function renderComingUp() {
    const reminders = (await db.query(`SELECT id, label, fire_at, repeat_rule, snoozed_until, completed_at FROM entries WHERE type = 'reminder' AND deleted_at IS NULL AND is_private = 0 AND completed_at IS NULL AND fire_at IS NOT NULL`)).values || [];
    const money = ((await db.query(`SELECT id, label, type, amount, expense_category, created_at, money_json FROM entries WHERE type = 'money' AND deleted_at IS NULL AND is_private = 0 AND money_json LIKE '%"due"%'`)).values || [])
      .map((r) => ({ id: r.id, label: r.label || '', details: Money.fromRow(r) })).filter((m) => m.details);
    paintComingUp({
      items: comingUpItems({ reminders, money }), symbol: currencySymbol,
      onOpen: async (it) => { if (it.kind === 'reminder') await openReminder({ id: it.id, type: 'reminder' }, false); else await openMoney({ id: it.id, type: 'money' }, false); await renderComingUp(); },
      onMenu: async (it) => {
        const act = await openItemMenu(it);
        if (act === 'done') await comingDone(it); else if (act === 'reschedule') await comingReschedule(it);
        await renderComingUp();
      }
    });
  }
  async function comingDone(it) {
    if (it.kind === 'reminder') {
      await markReminderDone(it.id);
      window.dispatchEvent(new Event('arkly-reminders-changed'));
      toast(tap('js.cu.marked_done'));
      return;
    }
    const row = ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [it.id])).values || [])[0];
    if (row) await markMoneyDone(row, false);
  }
  // Reschedule works like a snooze: it moves that time only; the series is changed in the entry itself (Decision 735).
  async function comingReschedule(it) {
    const pad2 = (n) => String(n).padStart(2, '0');
    const dayStr = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
    const row = ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [it.id])).values || [])[0];
    if (!row) return;
    if (it.kind === 'money') {
      const v = await pickValue({ type: 'date', value: dayStr(it.at), title: tap('js.cu.reschedule') });
      if (!v) return;
      const r = Money.reschedule(it.details, new Date(`${v}T00:00:00`).getTime());
      if (!r.ok) { toast(r.error); return; }
      await window.Arkly.editEntry(it.id, { money_json: Money.toJson(r.value) }, {});
      await syncUpcoming();
      toast(tap('js.cu.rescheduled', { when: formatSavedDate(r.value.due) }));
      return;
    }
    const base = it.at > Date.now() ? it.at : Date.now();
    const v = await pickValue({ type: 'datetime-local', value: `${dayStr(base)}T${pad2(new Date(base).getHours())}:${pad2(new Date(base).getMinutes())}`, title: tap('js.cu.reschedule') });
    if (!v) return;
    const at = new Date(v).getTime();
    if (!Number.isFinite(at) || at <= Date.now() + 1000) { toast(tap('js.cu.pick_future')); return; }
    if (!row.repeat_rule) { // a one-off moves itself
      await db.run(`UPDATE entries SET fire_at = ?, snoozed_until = NULL, updated_at = ? WHERE id = ?`, [at, Date.now(), it.id]);
      try { await cancelReminder(it.id); await scheduleReminder({ ...row, fire_at: at }); } catch { /* the reminder is saved; the schedule is retried on the next launch */ }
    } else { // a repeating one: this time only, like Snooze
      await snoozeReminder(row, (at - Date.now()) / 60000);
      await db.run(`UPDATE entries SET snoozed_until = ?, updated_at = ? WHERE id = ?`, [at, Date.now(), it.id]);
    }
    window.dispatchEvent(new Event('arkly-reminders-changed'));
    toast(tap('js.cu.rescheduled', { when: formatSavedDate(at) }));
  }
  await renderComingUp();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && db) renderComingUp().catch(() => {}); }); // the day or an hour may have passed

  async function renderOnThisDay() {
    const rows = await onThisDay();
    const el = document.getElementById('on-this-day');
    if (rows.length === 0) { el.textContent = ''; return; }
    const yearsAgo = (createdAt) => Math.floor((Date.now() - createdAt) / (365.25 * 24 * 60 * 60 * 1000));
    el.innerHTML = rows.map((r) => {
      const years = yearsAgo(r.created_at);
      return `<p class="mode-description">${escapeHtml(years === 0 ? tap('js.app.on_this_year', { label: r.label }) : tnap('js.app.on_this_day', years, { label: r.label }))}</p>`;
    }).join('');
  }
  await renderOnThisDay();

  // Recurring backup reminder (Session 40) — dismiss is in-memory only (a plain click handler
  // hiding the element), not persisted; reappears at the next cold launch same as before, which is
  // the intended "soft nudge" behavior rather than a permanent snooze that could go unnoticed for
  // months.
  async function renderBackupReminder() {
    const banner = document.getElementById('backup-reminder-banner');
    const { due } = await backupReminderDue();
    banner.classList.toggle('hidden', !due);
    document.getElementById('home-slot').classList.toggle('has-banner', due); // the banner takes the slot; the chips return when it is closed (Decision 765)
    if (!due) return;
    banner.innerHTML = `
      <span>${escapeHtml(tap('js.app.backup_reminder'))}</span>
      <button id="backup-reminder-btn" class="secondary-btn">${escapeHtml(tap('js.app.back_up_now'))}</button>
      <button id="backup-reminder-dismiss-btn" class="link-btn" aria-label="${escapeHtml(tap('js.app.dismiss'))}">✕</button>
    `;
    document.getElementById('backup-reminder-btn').addEventListener('click', () => {
      switchMainTab('settings');
      openSetTarget('backup-settings');
    });
    document.getElementById('backup-reminder-dismiss-btn').addEventListener('click', () => { banner.classList.add('hidden'); document.getElementById('home-slot').classList.remove('has-banner'); });
  }
  await renderBackupReminder();

  async function renderStorageBreakdown() {
    const breakdown = await storageBreakdown();
    const sized = breakdown.filter((b) => b.totalBytes > 0);
    const label = (b) => CATEGORY_LABELS[b.category] || b.category;
    const stack = sized.length ? `<div class="stor-stack" aria-hidden="true">${sized.map((b) => `<span class="s${breakdown.indexOf(b) % 8}" style="flex:${b.totalBytes}"></span>`).join('')}</div>` : '';
    document.getElementById('storage-breakdown-list').innerHTML = stack + (breakdown.map((b, i) => `
      <div class="stor-row">
        <span class="stor-dot s${i % 8}" aria-hidden="true"></span>
        <span class="stor-name">${label(b)}</span>
        <span class="stor-meta">${b.count} item${b.count !== 1 ? 's' : ''} · ${formatBytes(b.totalBytes)}</span>
        <button class="clear-old-btn" data-cat="${b.category}" aria-label="${tap('js.app.clear_old_aria', { what: label(b) })}">${tap('js.app.clear_old')}</button>
      </div>
    `).join('') || `<p class="mode-description">${escapeHtml(tap('js.app.nothing_captured'))}</p>`);
    document.querySelectorAll('.clear-old-btn').forEach((b) => b.addEventListener('click', async () => {
      if (!(await askYesNo({ title: tap('js.app.move_matching_title'), text: tap('js.app.move_matching_text'), yes: tap('js.app.move'), no: tap('js.app.cancel') }))) return;
      const result = await clearOldInCategory(b.dataset.cat, 30);
      await renderStorageBreakdown(); await renderMainTimeline();
      if (result.cleared) offerUndo(result.ids, { isVault: !!privateSessionKey, message: `${result.cleared} item${result.cleared > 1 ? 's' : ''} moved to trash`, after: renderStorageBreakdown });
      else toast(tap('js.app.nothing_older'));
    }));
  }

  // "Your Data" transparency screen (ARCHITECTURE §7) — recomputed on open, same lazy pattern as
  // storage breakdown above, not on every settings render.
  async function renderYourData() {
    const { entryCount, storageBytes } = await yourDataSummary();
    document.getElementById('your-data-summary').textContent =
      `${entryCount} entr${entryCount === 1 ? 'y' : 'ies'} · ` +
      (storageBytes === null ? 'on-device storage: unknown' : `~${formatBytes(storageBytes)} of data on this device`);
  }
  document.getElementById('your-data-settings').addEventListener('toggle', (e) => { if (e.target.open) { renderYourData(); renderStorageBreakdown(); } });
  initSettingsDash({ db, getEncryptionStatus, yourDataSummary, formatBytes, libraryIsEnabled: () => libraryIsEnabled(db), getVersion: async () => (await App.getInfo()).version, openTarget: openSetTarget });
  initSetPages({ leaveIfClean, pending: [...SETTINGS_PENDING, ...VAULT_SETTINGS_PENDING], afterClose: refreshSettingsDash });
  // Export Now jumps straight into the existing Backup & Restore flow (ARCHITECTURE §7) rather than
  // duplicating it — opens that page; nothing here builds a second export path.
  document.getElementById('your-data-export-btn').addEventListener('click', () => {
    openSetTarget('backup-settings');
  });

  // Database encryption (Decision 158): opt-in, one-way, key held on this device only.
  async function renderDbEnc() {
    const on = await getEncryptionStatus();
    const r = getEncryptionResult();
    const last = !r ? '' : r.state === 'done' ? ' ' + tap('js.app.db_last_done')
      : r.state === 'running' ? ' ' + tap('js.app.db_last_running')
      : r.state === 'unconfirmed' ? ' ' + tap('js.app.db_last_unconfirmed')
      : ' ' + tap('js.app.db_last_failed', { error: r.error || tap('js.app.unknown_error') });
    document.getElementById('db-enc-status').textContent = (on ? tap('js.app.db_enc_on') : tap('js.app.db_enc_off')) + last;
    document.getElementById('db-enc-btn').classList.toggle('hidden', on);
    renderKotlinDb();
  }
  // Decision 994: who runs the database; why not Kotlin, if not.
  function renderKotlinDb() {
    const o = databaseOwner();
    document.getElementById('db-kotlin-status').textContent = !window.ArklyCore ? '' : o.kotlin ? tap('js.app.db_kotlin_owner') : tap('js.app.db_kotlin_failed', { reason: o.reason });
  }
  document.getElementById('encryption-settings').addEventListener('toggle', (e) => { if (e.target.open) renderDbEnc(); });
  document.getElementById('db-enc-btn').addEventListener('click', async () => {
    const ok = await askYesNo({
      title: tap('js.app.encrypt_title'),
      text: tap('js.app.encrypt_text'),
      yes: tap('js.app.encrypt_yes'), no: tap('js.app.cancel')
    });
    if (!ok) return;
    document.getElementById('db-enc-btn').disabled = true;
    requestEncryption();
    toast(tap('js.app.restarting_encrypt'), true);
    setTimeout(() => location.reload(), 800);
  });

  // ---- Shared Edit prompt flow (Phase 7's Edit action — had no UI anywhere until now).
  // isVault: main-timeline rows carry real columns (amount, expense_category, fire_at, body_text);
  // vault items only ever carry {id,label,tags,description,...} from the in-memory index — but
  // vault scope is Text/Voice/Image/PDF/Files only, so the expense/reminder branches below simply
  // never apply to a vault item, not a data gap. Text content for a vault note is read from its row
  // when it is opened (Decision 253); the index does not hold it. ----
  // Edit button: details dialog (name, tags, description) for every type; text notes go through the editor.
  async function editEntryUI(item, isVault) {
    if (item.type === 'note') return openNote(item, isVault);
    if (item.type === 'money') return editMoney(item, isVault);
    if (item.type === 'reminder') { // schedule columns may have changed since the row was drawn (Snooze, Done)
      const r = ((await db.query(`SELECT fire_at, repeat_rule, completed_at, snoozed_until FROM entries WHERE id = ?`, [item.id])).values || [])[0];
      if (r) item = { ...item, ...r };
    }
    const tags = item.tags || await getEntryTags(item.id);
    const isReminder = item.type === 'reminder'; // Home and Vault
    const draft = FORM_DRAFT_KEYS[item.type] ? formDraft(item.type, isVault, { id: item.id, label: item.label }) : null; // Decisions 190, 268
    let d;
    try {
      d = await openSaveDialog({
        heading: isReminder ? tap('js.app.edit_reminder') : tap('js.app.edit_details'), name: item.label, defaultName: item.label, tags, description: item.description || '', isVault,
        reminder: isReminder ? { fire_at: item.fire_at, repeat_rule: item.repeat_rule, id: item.id } : null, draft
      });
    } finally { if (draft) draft.end(); }
    if (!d) { if (draft && !draft.locked) await draft.clear(); return; }
    const fields = { label: d.name, description: d.description };

    if (item.type === 'expense' && !isVault) {
      const newAmount = await askText({ title: tap('js.app.new_amount'), initial: String(item.amount ?? ''), decimal: true });
      if (newAmount !== null && newAmount.trim() !== '' && Number.isFinite(parseFloat(newAmount))) fields.amount = parseFloat(newAmount);
      const newCategory = await askText({ title: tap('js.app.new_category'), initial: item.expense_category || '' });
      if (newCategory !== null) fields.expense_category = newCategory;
    } else if (isReminder) {
      const timeChanged = d.fire_at !== item.fire_at || (d.repeat_rule || null) !== (item.repeat_rule || null);
      // A new time reopens a finished reminder and reschedules it. A label-only change reschedules an active one
      // so the notification text stays current; a finished one is left alone.
      if (timeChanged || isReminderActive(item)) {
        fields.fire_at = d.fire_at;
        fields.repeat_rule = d.repeat_rule;
        if (timeChanged) { fields.completed_at = null; fields.snoozed_until = null; }
      }
    }

    if (isReminder && d.alert !== undefined) setReminderAlert(item.id, d.alert); // before the reschedule below (Decision 363)
    try {
      const opts = item.type === 'reminder' ? { rescheduleReminder: scheduleReminder } : {};
      await window.Arkly.editEntry(item.id, fields, opts);
      await setEntryTags(item.id, d.tags);
      if (draft) await draft.clear(); // saved: the draft is no longer needed
      if (isVault) await refreshVaultIndexEntries(db, privateSessionKey, [item.id]); // list/search read this in-memory index
      toast(isReminder && fields.fire_at && !fields.repeat_rule && fields.fire_at > Date.now() ? reminderSetText(fields.fire_at) : 'Saved');
    } catch (err) { toast(tap('js.app.could_not_save', { reason: err.message || err })); }
  }

  // Rename from the editor's Rename button (Decisions 303, 304): the whole Save dialog, as for every other save or rename. A saved
  // note is changed at once. A note that is not saved yet (id null) keeps the answers in `pending` for its first Save sheet.
  // Returns true when the title changed.
  // Note name (Decisions 407 and 417): the Title line is the file name, both ways: typing a Title names the note, and renaming fills
  // the Title. With no Title the name is the first three words of the text, even a dot or a comma; with nothing at all, Untitled.
  const firstWords = (text) => (text || '').trim().split(/\s+/).filter(Boolean).slice(0, 3).join(' ');
  function noteName({ title, text }) {
    const t = (title || '').trim();
    if (t) return t.slice(0, 120);
    return firstWords(text).slice(0, 120) || 'Untitled';
  }
  // One session for every note editor: new or existing, Home or Vault. Every change is written by autoSave.
  function makeNoteSession({ isVault, item = null, raw = '' }) {
    const st = { id: item ? item.id : null, desc: item ? (item.description || '') : '' };
    const held = { tags: [], description: '' }; // chosen in Rename before the first character created the note
    const session = { title: item ? item.label : (isVault ? 'New vault note' : 'New note'), titleText: '', named: null, keep: null, ...noteDraftHandlers({ isVault, entryId: st.id }) };
    if (item) {
      const m = splitNoteStyle(raw);
      // The Title shows the file name when it is not just the first words of the text (a name set by hand, or from before the Title line).
      session.titleText = m.title || (m.named || item.label !== firstWords(m.text) ? item.label : '');
    }
    session.onRename = (t) => renameNoteFromEditor(session, st, isVault, held);
    session.autoSave = async (rawNow, text, titleText) => {
      session.titleText = titleText;
      const label = noteName({ title: titleText, text });
      if (!st.id) {
        if (!text.trim() && !titleText.trim()) return true; // nothing typed yet
        const id = isVault
          ? await captureToVault({ type: 'note', label, tags: held.tags, description: held.description, text: rawNow })
          : await captureText(rawNow, 'note', { label, tags: held.tags, description: held.description });
        await session.clear();
        st.id = id; st.desc = held.description || '';
        activeNoteId = id; markActiveNote();
        Object.assign(session, noteDraftHandlers({ isVault, entryId: id }));
      } else {
        await window.Arkly.editEntry(st.id, { text: rawNow, label }, {});
        await session.clear();
        if (isVault) await refreshVaultIndexEntries(db, privateSessionKey, [st.id]);
      }
      session.title = label;
      window.dispatchEvent(new Event('arkly-note-saved'));
      return true;
    };
    return session;
  }
  async function renameNoteFromEditor(session, st, isVault, held) {
    const tags = st.id ? await getEntryTags(st.id) : held.tags;
    const d = await openSaveDialog({ heading: tap('js.app.rename'), name: session.title, defaultName: session.title, tags, description: st.id ? st.desc : held.description, isVault });
    if (!d) return false;
    if (st.id) {
      await window.Arkly.editEntry(st.id, { label: d.name, description: d.description }, {});
      await setEntryTags(st.id, d.tags);
      if (isVault) await refreshVaultIndexEntries(db, privateSessionKey, [st.id]);
      st.desc = d.description || '';
    } else { held.tags = d.tags; held.description = d.description; }
    session.title = d.name; session.titleText = d.name; // the Title line shows the new name, and editing it renames the note again (Decision 417)
    return true;
  }

  // Text note: opens with its text and Title; every change is saved at once (Decision 407). Rename edits name, tags and description.
  async function openNote(item, isVault) {
    syncNotesSplit();
    if (npOn() && activeEditor && activeNoteId === item.id) return; // already on view in the pane
    const ids = swipeItems[isVault ? 'vault' : 'home'].note.map((r) => r.id);
    const swapDir = ids.indexOf(item.id) < ids.indexOf(activeNoteId) ? 'l' : 'r'; // a note higher in the list arrives from the left
    const text = isVault ? await vaultNoteText(item.id) : (item.body_text || '');
    const session = makeNoteSession({ isVault, item, raw: text });
    activeNoteId = item.id; markActiveNote();
    try { await openTextEditor({ text, isVault, session, nav: noteNav(item.id, isVault), swapDir }); }
    finally { if (activeNoteId === item.id && !activeEditor) { activeNoteId = null; markActiveNote(); } }
  }
  // The notes of the open folder, for the editor's swipe (Decision 419). Neighbours are found by id in the folder's current list, so a
  // redraw of the list while the editor is open does not move the place; a note outside the list (or a new one) has no neighbours.
  function noteNav(startId, isVault) {
    let cur = startId;
    const ids = () => swipeItems[isVault ? 'vault' : 'home'].note.map((r) => r.id);
    const at = (step) => { const a = ids(), i = a.indexOf(cur); return i < 0 || a[i + step] === undefined ? null : a[i + step]; };
    return {
      has: (step) => at(step) !== null,
      peek: at,
      commit: (id) => { cur = id; activeNoteId = id; markActiveNote(); },
      async load(id) { // the neighbour as stored now, with its own session
        const item = isVault
          ? (getVaultIndex() || []).find((e) => e.id === id)
          : ((await db.query(`SELECT * FROM entries WHERE id=? AND deleted_at IS NULL`, [id])).values || [])[0];
        if (!item || item.type !== 'note') return null;
        const text = isVault ? await vaultNoteText(item.id) : (item.body_text || '');
        return { id, text, session: makeNoteSession({ isVault, item, raw: text }) };
      }
    };
  }

  // Entry viewer shell (Decision 92). render(bodyEl, helpers) fills the body; call helpers.refresh() after a change.
  // onClose runs on every close, including a lock's forced close. guard() (optional) is asked on Back only and may refuse.
  function openViewer({ title, isVault = false, render, onEdit, onClose = null, guard = null, entry = null, viewOnly = false }) {
    return new Promise((resolve) => {
      const $ = (id) => document.getElementById(id);
      const screen = $('viewer-screen'), body = $('viewer-body');
      $('viewer-title').textContent = title;
      const finish = () => {
        if (onClose) { try { onClose(); } catch { /* closing anyway */ } }
        screen.querySelectorAll('.vwr-act').forEach((n) => n.remove());
        screen.classList.add('hidden');
        body.innerHTML = '';
        activeViewer = null;
        updateBackButtonState();
        resolve();
      };
      const back = async () => { if (!guard || await guard()) finish(); };
      const refresh = async () => { await render(body, { refresh, close: finish }); };
      $('viewer-back-btn').onclick = back;
      $('viewer-edit-btn').classList.toggle('hidden', !onEdit || viewOnly); // viewOnly: a trashed file, no edit, share, move or delete (Decision 440)
      $('viewer-edit-btn').onclick = async () => { if (onEdit) { await onEdit(); await refresh(); } };
      // Share, Download, Move and Delete after Edit, the same order as the rows and the image viewer (Decisions 134, 141, 284).
      screen.querySelectorAll('.vwr-act').forEach((n) => n.remove());
      if (entry && !viewOnly) {
        const add = (label, icon, extra, run) => {
          const b = document.createElement('button');
          b.type = 'button'; b.className = `vwr-act icon-btn${extra}`; b.title = label; b.setAttribute('aria-label', label);
          b.innerHTML = iconSvg(icon); b.onclick = run;
          $('viewer-edit-btn').parentNode.append(b);
        };
        add(tap('js.app.img_share'), 'share', '', () => window.Arkly.shareEntry(entry.id));
        add(tap('js.app.img_download'), 'download', '', () => window.Arkly.downloadPlain(entry.id));
        if (canMove(entry.type)) {
          add(isVault ? tap('js.app.img_move_home') : tap('js.app.img_move_vault'), 'move', '', async () => {
            if (!(await moveEntryUI(entry.id, !isVault))) return;
            finish();
            if (refreshAfterUndo) await refreshAfterUndo();
          });
        }
        add(tap('js.app.delete'), 'trash', ' warning-text', async () => {
          try { if (isVault) await deleteVaultEntry(entry.id); else await softDelete(db, entry.id); }
          catch (err) { toast(tap('js.app.could_not_delete', { reason: err.message || err })); return; }
          finish();
          if (refreshAfterUndo) await refreshAfterUndo();
          offerUndo([entry.id], { isVault });
        });
      }
      activeViewer = { finish, back, isVault };
      screen.classList.remove('hidden');
      updateBackButtonState();
      refresh();
    });
  }

  // ---- Money on Home (Decision 126). Details live in money_json; the label is the readable summary and the
  // description is the note, so search finds both. Legacy expense rows are read as Spent (money.js fromRow). ----
  async function moneyItems() {
    const rows = (await db.query(`SELECT type, amount, expense_category, created_at, money_json FROM entries WHERE deleted_at IS NULL AND is_private=0 AND type IN ('money','expense')`)).values || [];
    return rows.map((r) => Money.fromRow(r)).filter(Boolean);
  }

  // Month header (Decision 129). Home reads the database; the Vault reads only its unlocked in-memory
  // index and is never mixed with Home (Decision 135). Element ids carry a prefix so the two never collide.
  function paintMoneySummary({ box, items, month, setMonth, rerender, idp, chart, onStatement, onBalance, hooks }) {
    // One set of totals per currency, never added together; the chart shows the first (Decision 769).
    const groups = splitByCurrency(items, currencySymbol).map((g) => ({ ...g, fmt: (n) => Money.formatAmount(n, g.symbol) }));
    const chartId = (i) => (i ? `${idp}-c${i}` : idp);
    // Month and year pick separately, each in its own picker (Decision 716); the year list has no end.
    const monthName = lf.date(new Date(2000, month.m, 1), { month: 'long' });
    box.innerHTML = `
      <div class="ms-head">
        <button type="button" id="${idp}-prev" class="ms-step" aria-label="${escapeHtml(tap('js.app.ms_prev'))}">‹</button>
        <button type="button" id="${idp}-month" class="ms-pick" aria-haspopup="dialog" aria-label="${escapeHtml(tap('js.app.ms_month'))}: ${escapeHtml(monthName)}">${escapeHtml(monthName)}</button>
        <button type="button" id="${idp}-year" class="ms-pick" aria-haspopup="dialog" aria-label="${escapeHtml(tap('js.app.ms_year'))}: ${month.y}">${month.y}</button>
        <button type="button" id="${idp}-next" class="ms-step" aria-label="${escapeHtml(tap('js.app.ms_next'))}">›</button>
      </div>
      ${groups.map(({ items: list, fmt }, i) => { const t = Money.monthTotals(list, month.y, month.m); return `<div class="ms-grid">
        <div><span>${escapeHtml(tap('js.app.ms_spent'))}</span><b>${escapeHtml(fmt(t.spent))}</b></div>
        <div><span>${escapeHtml(tap('js.app.ms_received'))}</span><b>${escapeHtml(fmt(t.received))}</b></div>
        <div><span>${escapeHtml(tap('js.app.ms_net'))}</span><b class="${t.net < 0 ? 'neg' : ''}">${escapeHtml(fmt(t.net))}</b></div>
      </div><div class="ms-cur">${chartHtml(Money.trendBuckets(list, month.y, month.m, chart.mode), chart.mode, fmt, chartId(i))}</div>`; }).join('')}
      ${groups.map(({ items: list, fmt }) => { const u = Money.upcomingTotals(list); return u.open ? `<div class="ms-loans">
        <div><span>${escapeHtml(tap('js.app.ms_to_pay'))}</span><b>${escapeHtml(fmt(u.toPay))}</b>${u.overduePay ? `<small>${escapeHtml(tap('js.app.ms_overdue', { amount: fmt(u.overduePay) }))}</small>` : ''}</div>
        <div><span>${escapeHtml(tap('js.app.ms_to_receive'))}</span><b>${escapeHtml(fmt(u.toReceive))}</b>${u.overdueReceive ? `<small>${escapeHtml(tap('js.app.ms_overdue', { amount: fmt(u.overdueReceive) }))}</small>` : ''}</div>
      </div>` : ''; }).join('')}
      <div class="ms-actions">
        <button type="button" id="${idp}-statement" class="secondary-btn">${escapeHtml(tap('js.app.ms_statement'))}</button>
        <button type="button" id="${idp}-balance" class="secondary-btn">${escapeHtml(tap('js.app.ms_balance'))}</button>
      </div>`;
    box.classList.remove('hidden');
    const el = (n) => document.getElementById(`${idp}-${n}`);
    const nowD = new Date();
    el('month').onclick = async () => {
      const m = await pickMonth({ month: month.m, current: nowD.getFullYear() === month.y ? nowD.getMonth() : -1, hooks });
      if (m !== null && m !== month.m) { setMonth({ y: month.y, m }); await rerender(); }
    };
    el('year').onclick = async () => {
      const y = await pickYear({ year: month.y, current: nowD.getFullYear(), hooks });
      if (y !== null && y !== month.y) { setMonth({ y, m: month.m }); await rerender(); }
    };
    const step = (delta) => async () => {
      const d = new Date(month.y, month.m + delta, 1);
      setMonth({ y: d.getFullYear(), m: d.getMonth() });
      await rerender();
    };
    el('statement').onclick = onStatement;
    el('balance').onclick = onBalance;
    el('prev').onclick = step(-1);
    el('next').onclick = step(1);
    // Chart (Decision 263): the mode switch redraws; a bar pair writes its two amounts into the readout.
    groups.forEach(({ items: list, fmt }, i) => {
      const part = (n) => document.getElementById(`${chartId(i)}-${n}`);
      ['month', 'week'].forEach((m) => { part(`chart-${m}`).onclick = async () => { chart.setMode(m); await rerender(); }; });
      const buckets = Money.trendBuckets(list, month.y, month.m, chart.mode);
      const readout = part('chart-readout');
      readout.closest('.ms-cur').querySelectorAll('.mc-g').forEach((g) => {
        const show = () => { readout.textContent = bucketReadout(buckets[Number(g.dataset.i)], chart.mode, fmt); };
        g.onclick = show;
        g.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(); } };
      });
    });
  }

  // Statement (Decision 710): Home reads its rows with their notes; the Vault reads its unlocked index and has no notes. Never mixed.
  async function openStatement(isVault) {
    let items, notes = new Map();
    if (isVault) items = vaultMoneyItems();
    else {
      const rows = (await db.query(`SELECT type, amount, expense_category, created_at, money_json, description FROM entries WHERE deleted_at IS NULL AND is_private=0 AND type IN ('money','expense')`)).values || [];
      items = [];
      for (const r of rows) { const d = Money.fromRow(r); if (d) { items.push(d); if (r.description) notes.set(d, r.description); } }
    }
    const startMonth = Number(await metaGet('statement_start_month', '0')) || 0;
    await openStatementDialog({
      items, notes, symbol: currencySymbol, startMonth, hooks: isVault ? vaultMoneyHooks : moneyHooks, toast,
      onStartMonth: (n) => metaSet('statement_start_month', String(n)),
      actions: { save: saveStatementPdf, share: shareStatementPdf }
    });
  }

  // Balance (Decisions 711, 713): accounts and their balances, for Home or for the Vault, never mixed. An account is made in the Add form, under Balance.
  async function openBalance(isVault) {
    for (;;) {
      const r = await openBalanceDialog({
        load: async () => (isVault ? vaultMoneyItems() : await moneyItems()),
        symbol: currencySymbol, hooks: isVault ? vaultMoneyHooks : moneyHooks
      });
      if (r?.review) { await reviewUnassigned(isVault); continue; }
      if (!r || !r.open) break;
      await openHistoryDialog({ load: async () => (isVault ? vaultMoneyItems() : await moneyItems()), key: r.open, symbol: currencySymbol, hooks: isVault ? vaultMoneyHooks : moneyHooks }); // a plain history; the account page is under Money settings (Decision 762)
    }
    if (isVault) renderVaultMoneySummary(); else renderMoneySummary();
  }

  // Entries with no account (Decision 782): pick one, say what it counts toward; the pop-up is the confirmation. Nothing is remembered.
  async function reviewUnassigned(isVault) {
    const hooks = isVault ? vaultMoneyHooks : moneyHooks;
    for (;;) {
      const lock0 = hooks.locks ? hooks.locks() : 0;
      const locked = () => !!hooks.locks && hooks.locks() !== lock0;
      const rows = unassignedOf(await moneyEntriesOf(isVault));
      const id = await openReviewDialog({ rows, symbol: currencySymbol, hooks });
      const it = rows.find((r) => r.id === id);
      if (!it || locked()) return;
      const value = { ...it.details };
      if (value.kind === 'deposit' || value.kind === 'withdrawal') delete value.counter;
      const res = await askCount({ value, items: isVault ? vaultMoneyItems() : await moneyItems(), symbol: it.details.cur || currencySymbol, hooks, toast });
      if (locked()) return;
      if (!res || !unassignedChanged(it.details, res.value)) continue;
      const nd = res.value, label = it.label === Money.summary(it.details) ? Money.summary(nd) : it.label;
      try {
        await window.Arkly.editEntry(it.id, isVault ? { label, money: nd } : { label, money_json: Money.toJson(nd) }, {});
        if (isVault) await refreshVaultIndexEntries(db, privateSessionKey, [it.id]);
        toast(tap('js.app.saved'));
      } catch (err) { toast(tap('js.app.could_not_save', { reason: err.message || err })); }
    }
  }
  const unassignedChanged = (a, b) => JSON.stringify([a.account, a.splits]) !== JSON.stringify([b.account, b.splits]);

  // Money settings (Decisions 713, 715): a gear in the Money title, Home and Vault. The dialog resolves an action; this runs it and reopens the dialog.
  const MONEY_DEFAULT_LABEL = (key) => (key === '@none' ? tap('js.mset.default_none') : key === '@deposit' ? Money.KIND_LABELS.deposit : key === '@withdrawal' ? Money.KIND_LABELS.withdrawal : key);
  async function moneyEntriesOf(isVault) {
    if (isVault) return (getVaultIndex() || []).filter((e) => e.type === 'money' && e.money).map((e) => ({ id: e.id, label: e.label || '', details: e.money }));
    const rows = (await db.query(`SELECT id, label, type, amount, expense_category, created_at, money_json FROM entries WHERE deleted_at IS NULL AND is_private=0 AND type = 'money'`)).values || [];
    return rows.map((r) => ({ id: r.id, label: r.label || '', details: Money.fromRow(r) })).filter((x) => x.details);
  }
  // Rewrites every entry the change touches, one after another; a custom name is kept, an automatic one follows the new summary.
  async function rewriteMoney(isVault, change) {
    let done = 0, failed = 0, firstError = '';
    const ids = [];
    for (const it of await moneyEntriesOf(isVault)) {
      const nd = change(it.details);
      if (!nd) continue;
      const label = it.label === Money.summary(it.details) ? Money.summary(nd) : it.label;
      try {
        await window.Arkly.editEntry(it.id, isVault ? { label, money: nd } : { label, money_json: Money.toJson(nd) }, {});
        ids.push(it.id); done++;
      } catch (err) { failed++; if (!firstError) firstError = String(err.message || err).replace(/\.$/, ''); }
    }
    if (isVault && privateSessionKey && ids.length) await refreshVaultIndexEntries(db, privateSessionKey, ids);
    return { done, failed, firstError };
  }
  // An Opening balance or a Balance correction is saved straight away: the name is its summary, the note is its description (Decision 717).
  async function saveBookEntry(details, isVault) {
    if (isVault) { await captureToVault({ type: 'money', label: Money.summary(details), tags: [], description: details.note || '', money: details }); renderVault(); return; }
    await saveMoneyEntry(details, { name: Money.summary(details), tags: [], description: details.note || '' });
  }
  async function addAccountFlow(isVault) {
    const items = isVault ? vaultMoneyItems() : await moneyItems();
    const d = await openAddAccountDialog({ existing: new Set([...accountsOf(items).keys()]), symbol: currencySymbol, hooks: isVault ? vaultMoneyHooks : moneyHooks });
    if (!d) return null;
    const { firstLimit, firstDetails, ...opening } = d;
    await saveBookEntry(opening, isVault);
    if (firstLimit) await saveBookEntry(firstLimit, isVault);
    if (firstDetails) await saveBookEntry(firstDetails, isVault);
    return opening;
  }
  async function adjustFlow(key, isVault) {
    const items = isVault ? vaultMoneyItems() : await moneyItems();
    const book = bookOf(items, key, currencySymbol), L = ledgerOf(book.items, key);
    if (!L) return;
    const d = await openAdjustDialog({ name: L.account.name, type: L.account.type, balance: L.close, symbol: book.symbol, hooks: isVault ? vaultMoneyHooks : moneyHooks });
    if (d) await saveBookEntry(inCurrency(d, book.symbol), isVault);
  }
  // Decision 774: an entry made for an account carries that account's currency.
  async function changeAccountCurrency(isVault, name, cur, keep) {
    const items = isVault ? vaultMoneyItems() : await moneyItems(), key = acctKey(name);
    const from = accountCurrencies(items).get(key) || currencySymbol;
    if (cur === from) return;
    const r = await rewriteMoney(isVault, (x) => relabel(x, key, from, cur, keep, currencySymbol));
    if (r.failed) { toast(tap('js.mset.renamed_failed', { done: r.done, failed: r.failed, error: r.firstError })); return; }
    const n = Money.normalize({ ...(accountsOf(items).get(key)?.details || {}), kind: 'details', account: name, cur, at: Date.now() });
    if (n.ok) await saveBookEntry(n.value, isVault); else toast(n.error);
  }
  moneyHooks.accountCurrency = (name, cur, keep) => changeAccountCurrency(false, name, cur, keep);
  vaultMoneyHooks.accountCurrency = (name, cur, keep) => changeAccountCurrency(true, name, cur, keep);
  function inCurrency(d, sym) { return sym === currencySymbol ? d : { ...d, cur: sym }; }
  // The page of one account (Decision 717): it resolves an action, this runs it and reopens the page.
  async function accountPageFlow(key, isVault) {
    let state = null;
    for (;;) {
      if (isVault && !privateSessionKey) return;
      const act = await openAccountPage({ load: async () => (isVault ? vaultMoneyItems() : await moneyItems()), key, symbol: currencySymbol, state, hooks: isVault ? vaultMoneyHooks : moneyHooks });
      if (!act || act.action === 'gone') return;
      state = act.state;
      if (act.action === 'adjust') await adjustFlow(key, isVault);
      else if (act.action === 'match') {
        const b = bookOf(isVault ? vaultMoneyItems() : await moneyItems(), key, currencySymbol);
        const askPassword = (wrong) => askText({ title: wrong ? tap('js.explorerview.wrong_password') : tap('js.explorerview.password_needed'), password: true, isVault });
        const d = await openMatchDialog({ beforePick: beginPickerLaunch, readPdf: async (bytes) => (await import('./pdfviewer.js')).readPdfText(bytes, askPassword), askPassword, items: b.items, key, symbol: b.symbol, hooks: isVault ? vaultMoneyHooks : moneyHooks });
        if (d) await saveBookEntry(b.symbol === currencySymbol ? d : { ...d, cur: b.symbol }, isVault);
      }
      else if (act.action === 'limit') { const sym = bookOf(isVault ? vaultMoneyItems() : await moneyItems(), key, currencySymbol).symbol; const d = await openLimitDialog({ name: act.name, limit: act.limit, symbol: sym, hooks: isVault ? vaultMoneyHooks : moneyHooks }); if (d) await saveBookEntry(inCurrency(d, sym), isVault); }
      else if (act.action === 'rename') { const to = await editAccountFlow(key, isVault); if (to) key = acctKey(to); }
      else if (act.action === 'revive') {
        if (!await askYesNo({ title: tap('js.close.revive'), text: tap('js.close.revive_confirm', { name: act.name }) })) continue;
        const L = ledgerOf(isVault ? vaultMoneyItems() : await moneyItems(), key);
        const r = L && Money.normalize({ ...L.account.details, kind: 'details', account: act.name, closedAt: null, at: Date.now() });
        if (r && r.ok) { await saveBookEntry(r.value, isVault); toast(tap('js.close.revived', { name: act.name })); }
      }
      else if (act.action === 'delete') { if (await closeAccountFlow({ key, name: act.name }, isVault)) return; }
    }
  }
  // Edit (Decision 744): a new name is written to every entry that names the account; the opening in force is rewritten in place.
  async function editAccountFlow(key, isVault) {
    const items = isVault ? vaultMoneyItems() : await moneyItems();
    const account = accountsOf(items).get(key);
    if (!account || !account.opening) return null;
    const d = account.details, o = account.opening;
    const got = await openAddAccountDialog({ existing: new Set([...accountsOf(items).keys()].filter((k) => k !== key)), symbol: currencySymbol, hooks: isVault ? vaultMoneyHooks : moneyHooks,
      edit: { cur: o.cur, name: account.name, type: account.type, amount: o.amount, at: o.at, number: d.number, notes: d.notes, party: account.party, total: account.total, purpose: account.purpose, limit: d.limit } });
    if (!got) return null;
    const to = got.opening.account, renamed = to !== account.name;
    if (renamed) {
      const count = (await moneyEntriesOf(isVault)).filter((it) => renameAccountIn(it.details, key, to)).length;
      if (!await askYesNo({ title: tap('js.mset.rename_title'), text: tap('js.mset.rename_confirm', { name: account.name, to, count }) })) return null;
    }
    const r = await rewriteMoney(isVault, (x) => {
      if (x.kind === 'opening' && acctKey(x.account) === key && x.at === o.at) return got.opening;
      return renamed ? renameAccountIn(x, key, to) : null;
    });
    if (r.failed) { toast(tap('js.mset.renamed_failed', { done: r.done, failed: r.failed, error: r.firstError })); return to; }
    if (renamed) toast(tap('js.mset.renamed', { count: r.done }));
    await changeAccountCurrency(isVault, to, got.currency.cur, got.currency.keep);
    if (got.number !== (d.number || '') || got.notes !== (d.notes || '')) {
      const n = Money.normalize({ ...d, kind: 'details', account: to, number: got.number, notes: got.notes, at: Date.now() });
      if (n.ok) await saveBookEntry(n.value, isVault); else toast(n.error);
    }
    return to;
  }
  // Close replaces Delete (Decision 727): entries and past statements stay. Only an account with nothing on it can close.
  async function closeAccountFlow(act, isVault) {
    const L = ledgerOf(isVault ? vaultMoneyItems() : await moneyItems(), act.key);
    if (!L) return false;
    if (L.close !== 0) { toast(tap('js.close.not_zero', { name: act.name })); return false; }
    if (!await askYesNo({ title: tap('js.close.title'), text: tap('js.close.confirm', { name: act.name }) })) return false;
    const now = Date.now();
    const r = Money.normalize({ ...L.account.details, kind: 'details', account: act.name, closedAt: now, at: now });
    if (!r.ok) { toast(r.error); return false; }
    await saveBookEntry(r.value, isVault);
    toast(tap('js.close.done', { name: act.name }));
    return true;
  }
  async function openMoneySettingsFlow(isVault) {
    // The method names as they were typed: a remembered choice is kept under the lowercase text.
    const names = new Map();
    if (!isVault) for (const d of await moneyItems()) for (const m of [...Money.splitMethods(d.method), ...(d.splits || []).map((p) => p.method)]) if (m) names.set(String(m).trim().toLowerCase(), String(m).trim());
    const remembered = { list: countDefaults, label: (key) => (key === '@none' || key === '@deposit' || key === '@withdrawal' ? MONEY_DEFAULT_LABEL(key) : names.get(key) || key), clear: async (key) => { const cur = await countDefaults(); delete cur[key]; await metaSet('count_defaults', JSON.stringify(cur)); }, clearAll: async () => { await metaSet('count_defaults', '{}'); } };
    for (;;) {
      if (isVault && !privateSessionKey) return;
      const act = await openMoneySettings({
        load: async () => (isVault ? vaultMoneyItems() : await moneyItems()),
        symbol: currencySymbol,
        defaults: isVault ? null : remembered,
        hooks: isVault ? vaultMoneyHooks : moneyHooks
      });
      if (!act) break;
      if (act.action === 'add') await addAccountFlow(isVault);
      else if (act.action === 'open') await accountPageFlow(act.key, isVault);
      else if (act.action === 'closed') {
        for (;;) {
          if (isVault && !privateSessionKey) break;
          const items = isVault ? vaultMoneyItems() : await moneyItems();
          const pick = await openClosedDialog({ items, hooks: isVault ? vaultMoneyHooks : moneyHooks });
          if (!pick) break;
          await accountPageFlow(pick.key, isVault);
        }
      }
      else if (act.action === 'upcoming') {
        for (;;) {
          if (isVault && !privateSessionKey) break;
          const pick = await openUpcomingDialog({ entries: await moneyEntriesOf(isVault), symbol: currencySymbol, hooks: isVault ? vaultMoneyHooks : moneyHooks });
          if (!pick) break;
          const row = isVault ? (getVaultIndex() || []).find((e) => e.id === pick.id)
            : ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [pick.id])).values || [])[0];
          if (row) await editEntryUI(row, isVault);
        }
      }
      else if (act.action === 'currency') await openCurrencyDialog({ symbol: currencySymbol, setCurrency: async (sym) => { await metaSet('currency_symbol', sym); const v = await loadCurrencySymbol(); renderMainTimeline().catch(() => {}); return v; }, hooks: isVault ? vaultMoneyHooks : moneyHooks });
      else if (act.action === 'remembered') await openRememberedDialog({ defaults: remembered, hooks: moneyHooks });
    }
    if (isVault) renderVaultMoneySummary(); else renderMoneySummary();
  }

  async function renderMoneySummary() {
    const box = document.getElementById('money-summary');
    if (openFolderType !== 'money') { box.classList.add('hidden'); box.innerHTML = ''; return; }
    if (!moneyMonth) { const n = new Date(); moneyMonth = { y: n.getFullYear(), m: n.getMonth() }; }
    paintMoneySummary({ box, items: await moneyItems(), month: moneyMonth, setMonth: (v) => { moneyMonth = v; }, rerender: renderMoneySummary, idp: 'ms', hooks: moneyHooks, onStatement: () => openStatement(false), onBalance: () => openBalance(false), chart: { mode: moneyChartMode, setMode: (v) => { moneyChartMode = v; } } });
  }

  // Vault Money: details come from the unlocked index only (Decision 135).
  function vaultMoneyItems() {
    return (getVaultIndex() || []).filter((e) => e.type === 'money' && e.money).map((e) => e.money);
  }
  function renderVaultMoneySummary() {
    const box = document.getElementById('vault-money-summary');
    if (!box) return;
    if (openVaultFolderType !== 'money' || !privateSessionKey) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    if (!vaultMoneyMonth) { const n = new Date(); vaultMoneyMonth = { y: n.getFullYear(), m: n.getMonth() }; }
    paintMoneySummary({ box, items: vaultMoneyItems(), month: vaultMoneyMonth, setMonth: (v) => { vaultMoneyMonth = v; }, rerender: renderVaultMoneySummary, idp: 'vms', hooks: vaultMoneyHooks, onStatement: () => openStatement(true), onBalance: () => openBalance(true), chart: { mode: vaultMoneyChartMode, setMode: (v) => { vaultMoneyChartMode = v; } } });
  }

  async function saveMoneyEntry(details, d) {
    const id = crypto.randomUUID();
    await insertEntry(db, { id, type: 'money', label: d.name, description: d.description || null, money_json: Money.toJson(details) });
    await applyTags(id, d.tags);
    await syncUpcoming();
    await renderMainTimeline();
    toast(tap('js.app.saved'));
  }

  // Edit: form, then the Save dialog. A name still equal to the old summary follows the new details; a typed name is kept.
  // Vault: details come from the index, the name is never derived from them (the label is plaintext), and the
  // details are written into the encrypted body, not money_json (Decision 135).
  async function editMoney(item, isVault = false) {
    const old = isVault ? item.money : Money.fromRow(item);
    if (!old) { toast(tap('js.move.no_readable_amount')); return; }
    await loadCurrencySymbol();
    if (Money.isBook(old)) { await accountPageFlow(acctKey(old.account), isVault); if (isVault) renderVaultMoneySummary(); else renderMoneySummary(); return; } // balances are kept in the account book, not the form (Decision 717)
    const items = isVault ? vaultMoneyItems() : await moneyItems();
    const tags = item.tags || await getEntryTags(item.id);
    const autoName = item.label === Money.summary(old);
    let details = old, d = null, held = { tags, notes: item.description || '' };
    const knownTags = await listKnownTags(db, listTagsForScope, isVault).catch(() => []);
    const mark = overlayAbortCount;
    const draft = formDraft('money', isVault, { id: item.id, label: item.label }); // Decision 190
    try {
      while (!d) {
        details = await openMoneyForm({ details, items, symbol: currencySymbol, heading: tap('js.app.edit_money'), addAccount: () => addAccountFlow(isVault), hooks: isVault ? vaultMoneyHooks : moneyHooks, draft, tags: held.tags, notes: held.notes, known: knownTags, toast, notifyOk: !isVault, ...(isVault ? {} : { defaults: await countDefaults(), onRemember: rememberCount }) });
        if (!details) break;
        held = moneyFormExtras();
        const next = Money.summary(details);
        d = await openSaveDialog({ heading: tap('js.app.save_changes'), name: autoName ? next : item.label, defaultName: next, tags: held.tags, description: held.notes, isVault, discardLabel: tap('js.app.back_to_amount'), draft, notes: false, tagsShown: false });
        if (!d && overlayAbortCount !== mark) break; // locked meanwhile
      }
    } finally { draft.end(); }
    if (!d) { if (!draft.locked) await draft.clear(); return; }
    try {
      await window.Arkly.editEntry(item.id, isVault
        ? { label: d.name, description: d.description, money: details }
        : { label: d.name, description: d.description, money_json: Money.toJson(details) }, {});
      await setEntryTags(item.id, d.tags);
      await draft.clear(); // saved: the draft is no longer needed
      if (isVault) await refreshVaultIndexEntries(db, privateSessionKey, [item.id]); // lists, totals and search read this index
      else await syncUpcoming();
      toast(tap('js.app.saved'));
    } catch (err) { toast(tap('js.app.could_not_save', { reason: err.message || err })); }
  }

  // Mark done or reopen an Upcoming money entry (Decisions 735, 759). Marking done asks for the amount and the account, both changeable for this
  // payment only; a repeating entry stores this time as its own done entry and stays open with the next due day. True when something changed.
  async function markMoneyDone(row, isVault) {
    const cur = isVault ? row.money : Money.fromRow(row);
    if (!cur) return false;
    let r;
    if (cur.doneAt) r = Money.setDone(cur, false);
    else {
      r = Money.markPaid(cur);
      if (!r.ok) { toast(r.error); return false; }
      const names = balances(isVault ? vaultMoneyItems() : await moneyItems()).accounts.map((a) => a.name);
      const ans = await askDone({ details: cur, accounts: names, symbol: cur.cur || currencySymbol });
      if (!ans) return false;
      const paid = { ...r.paid, amount: ans.amount };
      if (ans.account) paid.account = ans.account; else delete paid.account;
      const v = Money.normalize(paid);
      if (!v.ok) { toast(v.error); return false; }
      r.paid = v.value;
    }
    if (!r.ok) { toast(r.error); return false; }
    const relabel = (from, to) => (row.label === Money.summary(from) ? Money.summary(to) : row.label);
    try {
      if (cur.doneAt || r.inPlace) {
        const value = cur.doneAt ? r.value : r.paid;
        const label = relabel(cur, value);
        await window.Arkly.editEntry(row.id, isVault ? { label, money: value } : { label, money_json: Money.toJson(value) }, {});
        if (isVault) await refreshVaultIndexEntries(db, privateSessionKey, [row.id]);
        toast(tap(value.doneAt ? 'js.app.marked_done' : 'js.app.marked_open'));
      } else {
        const tagsOf = isVault ? (row.tags || []) : await getEntryTags(row.id).catch(() => []);
        const paidLabel = relabel(cur, r.paid);
        if (isVault) await captureToVault({ type: 'money', label: paidLabel, tags: tagsOf, description: row.description || '', money: r.paid });
        else { const id = crypto.randomUUID(); await insertEntry(db, { id, type: 'money', label: paidLabel, description: row.description || null, money_json: Money.toJson(r.paid) }); await applyTags(id, tagsOf); }
        await window.Arkly.editEntry(row.id, isVault ? { money: r.next } : { money_json: Money.toJson(r.next) }, {});
        if (isVault) await refreshVaultIndexEntries(db, privateSessionKey, [row.id]);
        toast(tap('js.app.marked_done_next', { date: formatSavedDate(r.next.due) }));
      }
      if (!isVault) await syncUpcoming();
    } catch (err) { toast(tap('js.app.could_not_save', { reason: err.message || err })); return false; }
    return true;
  }

  async function openMoney(item, isVault = false) {
    const fresh = async () => isVault
      ? ((getVaultIndex() || []).find((e) => e.id === item.id) || item)
      : ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [item.id])).values || [])[0] || item;
    const detailsOf = (row) => (isVault ? row.money : Money.fromRow(row)); // Vault: from the unlocked index (Decision 135)
    await openViewer({
      title: tap('js.app.type_money'), isVault, entry: item,
      onEdit: async () => { await editEntryUI(await fresh(), isVault); },
      render: async (body, { refresh }) => {
        const row = await fresh();
        const d = detailsOf(row);
        if (!d) { body.innerHTML = `<p class="screen-sub">${escapeHtml(tap('js.move.no_readable_amount'))}</p>`; return; }
        await loadCurrencySymbol();
        const fmt = (n) => Money.formatAmount(n, d.cur || currencySymbol);
        const tags = isVault ? (row.tags || []) : await getEntryTags(row.id);
        const upcoming = Money.isUpcoming(d);
        const st = Money.status(d);
        const full = (ms) => lf.dateTime(new Date(ms), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
        const line = (k, v) => (v ? `<div><dt>${k}</dt><dd>${escapeHtml(v)}</dd></div>` : '');
        body.innerHTML = `
          <div class="detail-hero${Money.isClosed(d) ? ' inactive' : ''}" data-type="money">
            <span class="row-icon">${iconSvg('money')}</span>
            <div class="hero-when">${escapeHtml(fmt(d.amount))}</div>
            <div class="hero-sub">${escapeHtml(row.label)}</div>
            ${st ? `<span class="status-pill ${st}">${escapeHtml(Money.STATUS_LABELS[st])}</span>` : ''}
          </div>
          <dl class="detail-list">
            ${line(tap('js.app.tp_kind'), Money.KIND_LABELS[d.kind])}
            ${line(tap('js.app.tp_date'), full(d.at))}
            ${line(tap('js.app.tp_name'), d.person)}
            ${line(tap('js.app.tp_via'), d.via ? Money.VIA_LABELS[d.via] : '')}
            ${line(tap('js.app.vw_category'), d.category)}
            ${line(tap('js.app.vw_payment_method'), Money.methodLine(d, fmt))}
            ${d.account ? line(tap('js.app.vw_account'), d.counter ? `${d.account} + ${d.counter}` : d.account) : ''}
            ${line(tap('js.app.tp_due'), d.due ? lf.date(new Date(d.due), { day: 'numeric', month: 'short', year: 'numeric' }) : '')}
            ${d.repeat ? line(tap('js.app.tp_repeats'), Money.REPEAT_LABELS[d.repeat]) : ''}
            ${d.until ? line(tap('js.app.tp_ends'), lf.date(new Date(d.until), { day: 'numeric', month: 'short', year: 'numeric' })) : ''}
            ${line(tap('js.app.tp_notes'), row.description)}
            ${tags.length ? `<div><dt>${escapeHtml(tap('js.app.tp_tags'))}</dt><dd class="tag-wrap">${tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</dd></div>` : ''}
          </dl>
          <div class="detail-actions">
            ${upcoming ? `<button id="mv-done-btn">${escapeHtml(tap(st === 'done' ? 'js.app.vw_mark_open' : (d.kind === 'topay' ? 'js.app.vw_mark_paid' : 'js.app.vw_mark_received')))}</button>` : ''}
            <button id="mv-edit-btn" class="secondary-btn">${escapeHtml(tap('js.app.vw_edit'))}</button>
          </div>`;
        const doneBtn = document.getElementById('mv-done-btn');
        if (doneBtn) doneBtn.onclick = async () => { await markMoneyDone(await fresh(), isVault); await refresh(); };
        document.getElementById('mv-edit-btn').onclick = async () => { await editEntryUI(await fresh(), isVault); await refresh(); };
      }
    });
  }

  async function openReminder(item, isVault = false, list = null) {
    const items = list && list.some((x) => x.id === item.id) ? list.slice() : [item];
    let index = items.findIndex((x) => x.id === item.id), viewerRefresh = () => {}, closed = false;
    const ref = { id: item.id, type: item.type }; // Share, Download, Move and Delete read this: it follows the swipe
    // Vault: the schedule is read from the row (Snooze and Done change it while locked); the note comes from the unlocked index.
    const freshOf = async (it) => {
      const dbRow = ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [it.id])).values || [])[0];
      if (!dbRow) return it;
      if (!isVault) return dbRow;
      const ix = (getVaultIndex() || []).find((e) => e.id === it.id);
      return { ...dbRow, description: ix ? ix.description : '', tags: ix ? ix.tags : [] };
    };
    const fresh = () => freshOf(items[index]);
    const pageHtml = (row, tags) => {
      const st = reminderStatus(row);
      const stLabel = { upcoming: tap('js.app.vw_upcoming'), snoozed: tap('js.app.vw_snoozed'), done: tap('js.app.tp_done'), fired: tap('js.app.vw_fired') }[st];
      const active = st === 'upcoming' || st === 'snoozed';
      const when = lf.dateTime(new Date(reminderNextDue(row)), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
      // A fired one-off can't simply be reopened (its time is past): offer Reschedule instead.
      const canToggle = active || row.completed_at;
      const toggleLabel = active ? (row.repeat_rule ? tap('js.app.vw_done_for_now') : tap('js.app.vw_mark_done')) : tap('js.app.vw_reopen');
      return `
          <div class="detail-hero${active ? '' : ' inactive'}" data-type="reminder">
            <span class="row-icon">${iconSvg('reminder')}</span>
            <div class="hero-when">${escapeHtml(when)}</div>
            <div class="hero-sub">${escapeHtml(row.label)}</div>
            <span class="status-pill ${st}">${stLabel}</span>
          </div>
          <dl class="detail-list">
            ${st === 'snoozed' ? `<div><dt>${escapeHtml(tap('js.app.tp_snoozed_until'))}</dt><dd>${escapeHtml(formatEntryDate(row.snoozed_until))}</dd></div>` : ''}
            <div><dt>${escapeHtml(tap('js.app.vw_repeat'))}</dt><dd>${escapeHtml(repeatLabel(row.repeat_rule))}</dd></div>
            ${row.description ? `<div><dt>${escapeHtml(tap('js.app.tp_notes'))}</dt><dd>${escapeHtml(row.description)}</dd></div>` : ''}
            ${tags.length ? `<div><dt>${escapeHtml(tap('js.app.tp_tags'))}</dt><dd class="tag-wrap">${tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</dd></div>` : ''}
            <div><dt>${escapeHtml(tap('js.app.tp_created'))}</dt><dd>${escapeHtml(formatEntryDate(row.created_at))}</dd></div>
          </dl>
          <div class="detail-actions">
            ${canToggle ? `<button id="rv-toggle-btn">${toggleLabel}</button>` : ''}
            <button id="rv-edit-btn" class="secondary-btn">${escapeHtml(tap('js.app.vw_reschedule'))}</button>
          </div>`;
    };
    // Swipe (Decision 405): the neighbour's page moves with this one, edge to edge.
    const swipe = attachPageSwipe({
      body: document.getElementById('viewer-body'), pageSel: '.vv-wrap',
      canGo: (s) => index + s >= 0 && index + s < items.length,
      ghostHtml: async (step) => {
        const it = items[index + step];
        if (!it) return null;
        const row = await freshOf(it);
        return pageHtml(row, await getEntryTags(row.id));
      },
      onCommit: (step) => {
        if (closed || index + step < 0 || index + step >= items.length) return;
        index += step; ref.id = items[index].id;
        return viewerRefresh();
      }
    });
    await openViewer({
      title: tap('js.app.type_reminder'), isVault, entry: ref, onClose: () => { closed = true; swipe.detach(); },
      onEdit: async () => { await editEntryUI(await fresh(), isVault); },
      render: async (body, { refresh }) => {
        viewerRefresh = refresh;
        const row = await fresh();
        const tags = await getEntryTags(row.id);
        const st = reminderStatus(row);
        const active = st === 'upcoming' || st === 'snoozed';
        body.innerHTML = `<div class="vv-wrap">${pageHtml(row, tags)}</div>`;
        swipe.settle();
        const t = document.getElementById('rv-toggle-btn');
        if (t) t.onclick = async () => { if (active) { await markReminderDone(row.id); if (row.repeat_rule) toast(tap('js.app.done_for_now')); } else await reopenReminder(row.id); window.dispatchEvent(new Event('arkly-reminders-changed')); await refresh(); };
        document.getElementById('rv-edit-btn').onclick = async () => { await editEntryUI(await fresh(), isVault); await refresh(); };
      }
    });
  }

  // Location detail (Decision 93): coordinates, a grid plot drawn from them (no map data, no network), copy, hand-off.
  function formatCoords(lat, lng) {
    return `${Math.abs(lat).toFixed(6)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(6)}° ${lng >= 0 ? 'E' : 'W'}`;
  }
  function locationPlotSvg(lat, lng) {
    const x = Math.min(354, Math.max(6, lng + 180)), y = Math.min(174, Math.max(6, 90 - lat));
    const v = [];
    for (let lo = -150; lo <= 150; lo += 30) v.push(`<line x1="${lo + 180}" y1="0" x2="${lo + 180}" y2="180"${lo === 0 ? ' class="axis"' : ''}/>`);
    for (let la = -60; la <= 60; la += 30) v.push(`<line x1="0" y1="${90 - la}" x2="360" y2="${90 - la}"${la === 0 ? ' class="axis"' : ''}/>`);
    return `<svg class="loc-plot" viewBox="0 0 360 180" role="img" aria-label="${escapeHtml(tap('js.app.vw_plot_label'))}">
      <rect width="360" height="180" rx="6"/>${v.join('')}
      <circle class="ring" cx="${x}" cy="${y}" r="9"/><circle class="pin" cx="${x}" cy="${y}" r="3.5"/></svg>`;
  }

  // Vault: the coordinates come from the unlocked index (Decision 142); the view is otherwise Home's.
  async function openLocation(item, isVault = false, list = null) {
    const items = list && list.some((x) => x.id === item.id) ? list.slice() : [item];
    let index = items.findIndex((x) => x.id === item.id), viewerRefresh = () => {}, closed = false;
    const ref = { id: item.id, type: item.type }; // Share, Download, Move and Delete read this: it follows the swipe
    const freshOf = async (it) => isVault
      ? ((getVaultIndex() || []).find((e) => e.id === it.id) || it)
      : ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [it.id])).values || [])[0] || it;
    const fresh = () => freshOf(items[index]);
    const rowOf = (found) => (isVault // one shape for both: latitude, longitude, created_at
      ? { ...found, latitude: found.location ? found.location.latitude : null, longitude: found.location ? found.location.longitude : null, created_at: found.createdAt }
      : found);
    const pageHtml = (row, tags, provs) => {
      const has = row.latitude != null && row.longitude != null;
      const coords = has ? formatCoords(row.latitude, row.longitude) : '';
      // The default name is "Location" plus the time; the Saved row already shows it. A name the person chose stays, as a row (Decision 347).
      const customLabel = row.label && !/^Location \d{1,2}[:.]\d{2}([:.]\d{2})?(\s?[ap]\.?m\.?)?$/i.test(row.label.trim()) ? row.label : '';
      return `
          <div class="detail-hero" data-type="location">
            <span class="row-icon">${iconSvg('location')}</span>
            <div class="hero-when hero-coords">${has ? escapeHtml(coords) : tap('js.app.tp_no_coordinates')}</div>
            <div class="hero-sub" id="lv-note">${has ? tap('js.app.vw_grid_note') : escapeHtml(row.label)}</div>
            ${has && !isVault ? '<div class="hero-sub hidden" id="lv-zoom"></div>' : ''}
            ${has ? `<div id="lv-plot-host">${locationPlotSvg(row.latitude, row.longitude)}</div>` : ''}
          </div>
          ${has && !isVault ? '<div id="lv-map-wrap" class="lv-map-wrap hidden"><div id="lv-map-host"></div></div>' : ''}
          <dl class="detail-list">
            ${has && customLabel ? `<div><dt>${escapeHtml(tap('js.app.vw_label'))}</dt><dd>${escapeHtml(customLabel)}</dd></div>` : ''}
            ${has ? `<div><dt>${escapeHtml(tap('js.app.tp_decimal'))}</dt><dd>${row.latitude.toFixed(6)}, ${row.longitude.toFixed(6)}</dd></div>` : ''}
            ${row.description ? `<div><dt>${escapeHtml(tap('js.app.tp_notes'))}</dt><dd>${escapeHtml(row.description)}</dd></div>` : ''}
            ${tags.length ? `<div><dt>${escapeHtml(tap('js.app.tp_tags'))}</dt><dd class="tag-wrap">${tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</dd></div>` : ''}
            <div><dt>${escapeHtml(tap('js.app.saved'))}</dt><dd>${escapeHtml(row.created_at ? lf.dateTime(new Date(row.created_at), { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '')}</dd></div>
          </dl>
          ${has ? `<div class="detail-actions">
            <button id="lv-maps-btn">${escapeHtml(tap('js.app.vw_open_in_maps'))}</button>
            <button id="lv-copy-btn" class="secondary-btn">${escapeHtml(tap('js.app.vw_copy'))}</button>
          </div>
          ${isVault ? '' : `<div class="detail-actions lv-actions2">${provs.length > 1 ? provs.map((p) => `<button id="lv-map-btn${p.slot}" class="secondary-btn">${escapeHtml(tap('js.app.show_map_n', { slot: p.slot }))}</button>`).join('') : `<button id="lv-map-btn" class="secondary-btn">${escapeHtml(tap('js.app.show_map'))}</button>`}</div>`}` : ''}`;
    };
    // Swipe (Decision 405): the neighbour's page moves with this one, edge to edge; a map is dragged and pinched, never swiped.
    const swipe = attachPageSwipe({
      body: document.getElementById('viewer-body'), pageSel: '.vv-wrap', ignoreSel: 'button, input, select, a, #lv-map-wrap',
      canGo: (s) => index + s >= 0 && index + s < items.length,
      ghostHtml: async (step) => {
        const it = items[index + step];
        if (!it) return null;
        const found = await freshOf(it), row = rowOf(found);
        const tags = isVault ? (found.tags || []) : await getEntryTags(row.id);
        const has = row.latitude != null && row.longitude != null;
        return pageHtml(row, tags, has && !isVault ? await loadProviders(metaGet) : []);
      },
      onCommit: (step) => {
        if (closed || index + step < 0 || index + step >= items.length) return;
        index += step; ref.id = items[index].id;
        return viewerRefresh();
      }
    });
    await openViewer({
      title: tap('js.app.type_location'), isVault, entry: ref, onClose: () => { closed = true; swipe.detach(); },
      onEdit: async () => { await editEntryUI(await fresh(), isVault); },
      render: async (body, { refresh: redraw }) => {
        viewerRefresh = redraw;
        const found = await fresh();
        const row = isVault // one shape for both: latitude, longitude, created_at
          ? { ...found, latitude: found.location ? found.location.latitude : null, longitude: found.location ? found.location.longitude : null, created_at: found.createdAt }
          : found;
        const tags = isVault ? (found.tags || []) : await getEntryTags(row.id);
        const has = row.latitude != null && row.longitude != null;
        const coords = has ? formatCoords(row.latitude, row.longitude) : '';
        const provs = has && !isVault ? await loadProviders(metaGet) : []; // the providers that are set (Decision 348)
        // The default name is "Location" plus the time; the Saved row already shows it. A name the person chose stays, as a row (Decision 347).
        const customLabel = row.label && !/^Location \d{1,2}[:.]\d{2}([:.]\d{2})?(\s?[ap]\.?m\.?)?$/i.test(row.label.trim()) ? row.label : '';
        body.innerHTML = `<div class="vv-wrap">${pageHtml(row, tags, provs)}</div>`;
        swipe.settle();
        if (!has) return;
        // Optional maps (Decisions 345, 346, 348): the map replaces the grid plot in place. Saved tiles show with no network, on open; a provider
        // is asked only after a tap, for the tiles in view, and Home only. Two providers: two buttons, each with its own saved tiles.
        if (!isVault) {
          const plotHost = document.getElementById('lv-plot-host');
          const wrap = document.getElementById('lv-map-wrap');
          const note = document.getElementById('lv-note');
          const zoomEl = document.getElementById('lv-zoom');
          const two = provs.length > 1;
          const items = (two ? provs : [provs[0] || null]).map((p) => ({ slot: p ? p.slot : 1, prov: p, btn: document.getElementById(two ? `lv-map-btn${p.slot}` : 'lv-map-btn'), saved: false, online: false }));
          let ctl = null, cur = null;
          // The zoom last used on this location (Decision 354): kept per location, shared by both providers, restored on open.
          const zoomKey = `map_zoom:${row.id}`;
          let curZoom = START_Z;
          try { const z = Number(await metaGet(zoomKey, START_Z)); if (Number.isFinite(z) && z >= 3 && z <= 19) curZoom = z; } catch { /* starts at the default */ }
          const noteFor = (it) => {
            const base = it.online ? 'Pinch to zoom. Tiles you view are saved with this location.' : 'Saved map. Pinch to zoom.';
            return two ? `Map ${it.slot}. ${base}` : base;
          };
          const paint = () => items.forEach((it) => {
            if (!it.btn) return;
            if (two) { // the map on screen: "Showing map N" (disabled) while online, "Load more detail" while saved; the other: "Show map N"
              const on = cur === it;
              it.btn.textContent = on ? (it.online ? tap('js.app.showing_map', { slot: it.slot }) : tap('js.app.load_more_detail')) : tap('js.app.show_map_n', { slot: it.slot });
              it.btn.disabled = on && it.online;
            }
            else { it.btn.textContent = it.saved ? tap('js.app.load_more_detail') : tap('js.app.show_map'); it.btn.classList.toggle('hidden', it.online || (it.saved && !it.prov)); }
          });
          const show = (it, online) => {
            plotHost.classList.add('hidden'); // the map takes the plot's place, outside the card and edge to edge (Decision 347)
            wrap.classList.remove('hidden');
            wrap.innerHTML = '<div id="lv-map-host"></div>'; // a fresh box per map: renderMap puts its pinch handlers on it
            items.forEach((x) => { x.online = false; });
            it.online = online; cur = it;
            ctl = renderMap(wrap.firstChild, { lat: row.latitude, lng: row.longitude }, { db, entryId: row.id, provider: it.prov, online, slot: it.slot, zoom: curZoom, onZoomed: (z, done) => { curZoom = z; if (done) Promise.resolve(metaSet(zoomKey, z.toFixed(2))).catch(() => {}); }, onZoom: (t) => { zoomEl.textContent = t; zoomEl.classList.remove('hidden'); } });
            note.textContent = noteFor(it);
            paint();
          };
          for (const it of items) it.saved = await hasTiles(db, row.id, row.latitude, row.longitude, it.slot).catch(() => false);
          // Opens on the map last used for this location (kept per location, on this phone); else the first with saved tiles (Decision 348).
          const lastKey = `map_last:${row.id}`;
          const last = two ? Number(await metaGet(lastKey, 0)) : 0;
          const first = items.find((it) => it.saved && it.slot === last) || items.find((it) => it.saved);
          if (first) show(first, false); else paint();
          items.forEach((it) => {
            if (!it.btn) return;
            it.btn.onclick = () => {
              if (!it.prov) { toast(tap('js.app.set_map_provider')); return; }
              if (cur === it && ctl) { ctl.goOnline(it.prov); it.online = true; note.textContent = noteFor(it); } else show(it, true);
              it.saved = true; paint();
              if (two) Promise.resolve(metaSet(lastKey, String(it.slot))).catch(() => {});
            };
          });
        }
        document.getElementById('lv-copy-btn').onclick = async () => {
          try { await navigator.clipboard.writeText(`${row.latitude.toFixed(6)}, ${row.longitude.toFixed(6)}`); toast(tap('js.app.coordinates_copied')); }
          catch { toast(tap('js.app.could_not_copy')); }
        };
        // geo: URI hands off to the phone's maps app; nothing is fetched by Arkly. Leaving the app locks it like any background.
        document.getElementById('lv-maps-btn').onclick = () => {
          window.location.assign(`geo:${row.latitude.toFixed(6)},${row.longitude.toFixed(6)}?q=${row.latitude.toFixed(6)},${row.longitude.toFixed(6)}(${encodeURIComponent(row.label)})`);
        };
      }
    });
  }

  // Saved voice entry: player plus details. Vault audio is decrypted on open into an in-memory URL, revoked on close.
  // A recording opens in the viewer; swipe sideways moves to the next or previous recording of the folder (Decision 313), the page
  // sliding off and the next one in as in the Gallery. `list`: the folder's recordings in order, or nothing for a single one.
  async function openVoice(item, isVault, list = null) {
    stopRowPlay();
    const items = list && list.some((x) => x.id === item.id) ? list.slice() : [item];
    let index = items.findIndex((x) => x.id === item.id);
    let url = null, player = null, token = 0, closed = false, viewerRefresh = () => {};
    const ref = { id: item.id, type: item.type }; // the viewer's Share, Download, Move and Delete read this: it follows the swipe
    const bodyEl = document.getElementById('viewer-body');
    const freshOf = async (it) => isVault
      ? ((getVaultIndex() || []).find((e) => e.id === it.id) || it)
      : ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [it.id])).values || [])[0] || it;
    const fresh = () => freshOf(items[index]);
    const voicePageHtml = (row, tags, i) => {
      const saved = isVault ? row.createdAt : row.created_at;
      return `
            <div class="detail-hero" data-type="voice">
              <span class="row-icon">${iconSvg('voice')}</span>
              <div class="hero-when hero-coords">${escapeHtml(row.label)}</div>
              <div class="hero-sub">${escapeHtml(tap('js.app.vw_voice_recording'))}${items.length > 1 ? ` · ${i + 1}/${items.length}` : ''}</div>
            </div>
            <div id="vv-player"${playerH ? ` style="min-height:${playerH}px"` : ''}></div>
            <dl class="detail-list">
              ${row.description ? `<div><dt>${escapeHtml(tap('js.app.tp_notes'))}</dt><dd>${escapeHtml(row.description)}</dd></div>` : ''}
              ${tags.length ? `<div><dt>${escapeHtml(tap('js.app.tp_tags'))}</dt><dd class="tag-wrap">${tags.map((tg) => `<span class="tag">${escapeHtml(tg)}</span>`).join('')}</dd></div>` : ''}
              <div><dt>${escapeHtml(tap('js.app.saved'))}</dt><dd>${escapeHtml(formatEntryDate(saved))}</dd></div>
            </dl>
          `;
    };
    const source = async () => {
      if (url) return url;
      if (isVault) { url = (await openVaultEntry(items[index].id)).blobUrl; return url; }
      const row = await fresh();
      url = URL.createObjectURL(new Blob([await readEntryBytes(row)], { type: audioMimeForExtension(row.extension) }));
      return url;
    };
    const release = () => {
      token++;
      if (player) { player.destroy(); player = null; }
      if (url) { URL.revokeObjectURL(url); url = null; }
    };
    const canGo = (s) => index + s >= 0 && index + s < items.length;
    // Swipe (Decision 405): the neighbour's page moves with this one, edge to edge; a touch on the player's own controls is not a swipe.
    let playerH = 0;
    const swipe = attachPageSwipe({
      body: bodyEl, pageSel: '.vv-wrap', ignoreSel: '.audio-player, button, input, select, a', canGo,
      ghostHtml: async (step) => {
        const it = items[index + step];
        if (!it) return null;
        const row = await freshOf(it);
        const tags = isVault ? (row.tags || []) : await getEntryTags(row.id);
        return voicePageHtml(row, tags, index + step);
      },
      onCommit: (step) => {
        if (closed || !canGo(step)) return;
        release();
        index += step; ref.id = items[index].id;
        return viewerRefresh();
      }
    });
    await openViewer({
      title: tap('js.app.type_voice'), isVault, entry: ref,
      onEdit: async () => { await editEntryUI(await fresh(), isVault); },
      onClose: () => { closed = true; release(); swipe.detach(); },
      render: async (body, { refresh }) => {
        viewerRefresh = refresh;
        const mine = ++token;
        const row = await fresh();
        const tags = isVault ? (row.tags || []) : await getEntryTags(row.id);
        if (mine !== token) return;
        body.innerHTML = `<div class="vv-wrap">${voicePageHtml(row, tags, index)}</div>`;
        swipe.settle();
        try {
          voiceOutDefault = (await metaGet('voice_output', 'speaker')) === 'earpiece' ? 'earpiece' : 'speaker';
          const u = await source();
          if (mine !== token) return;
          player = createAudioPlayer(body.querySelector('#vv-player'), u, { onActivity: isVault ? armVaultAutoLock : armAppAutoLock, output: voiceOutDefault });
          playerH = body.querySelector('#vv-player').offsetHeight || playerH;
        } catch (err) {
          const box = mine === token && body.querySelector('#vv-player');
          if (box) box.innerHTML = `<div class="hero-note">Could not open this recording: ${escapeHtml(String(err.message || err))}</div>`;
        }
      }
    });
  }

  // Full-screen image viewer over a list (the folder's images, in grid order): swipe or arrows to move, pinch and
  // double-tap to zoom. One full-size blob URL at a time, revoked on every change and on close or lock (Decision 105).
  // ---- Notes layout (Decision 415): list or grid, and cards per row by pinch (1 to 5, two is the standard). Kept in meta (note_view, note_cols). ----
  let noteView = 'list', noteCols = NOTE_DEFAULT_COLS;
  async function loadNotePrefs() {
    noteView = (await metaGet('note_view', 'list')) === 'grid' ? 'grid' : 'list';
    noteCols = clampNoteCols(await metaGet('note_cols', String(NOTE_DEFAULT_COLS)));
  }
  // ---- Notes split view (Decision 458): the lit row, the first note on arrival, the list kept current while a note is edited. ----
  const autoOpen = { home: false, vault: false }; // open the first note once the list has drawn
  function npAfterDraw(isVault) {
    markActiveNote();
    const key = isVault ? 'vault' : 'home';
    if (!npOn() || document.body.dataset.np !== key) return;
    if (activeEditor && activeNoteId) { // a note deleted from the list leaves the pane
      const id = activeNoteId;
      Promise.resolve(isVault ? (getVaultIndex() || []).some((e) => e.id === id) : db.query(`SELECT 1 FROM entries WHERE id=? AND deleted_at IS NULL`, [id]).then((r) => (r.values || []).length > 0))
        .then((alive) => { if (!alive && activeEditor && activeNoteId === id) { activeEditor.finish(true); autoOpen[key] = true; npAfterDraw(isVault); } }).catch(() => {});
      return;
    }
    if (!autoOpen[key] || activeEditor) return;
    const row = document.getElementById(isVault ? 'vault-folder-list' : 'folder-list').querySelector('.entry-row[data-id]');
    if (!row) return;
    autoOpen[key] = false;
    openEntry(row.dataset.id, isVault).catch(() => {});
  }
  for (const [boxId, vault] of [['folder-list', false], ['vault-folder-list', true]]) {
    const box = document.getElementById(boxId);
    if (box) new MutationObserver(() => requestAnimationFrame(() => npAfterDraw(vault))).observe(box, { childList: true });
  }
  window.addEventListener('arkly-notes-split', () => { // the split turned on or off
    if (!npOn()) { autoOpen.home = autoOpen.vault = false; return; }
    autoOpen[document.body.dataset.np] = !activeEditor;
    requestAnimationFrame(() => npAfterDraw(document.body.dataset.np === 'vault'));
  });
  let npRefreshT = 0;
  window.addEventListener('arkly-note-saved', () => {
    if (!npOn()) return;
    clearTimeout(npRefreshT);
    npRefreshT = setTimeout(() => { if (!npOn()) return; if (document.body.dataset.np === 'vault') renderVault(); else renderMainTimeline(); }, 1200);
  });
  // The title-bar button shows the layout a tap switches to.
  function noteViewBtnHtml() {
    const toGrid = noteView === 'list';
    return `<button type="button" class="title-act title-noteview" aria-label="${toGrid ? tap('js.app.view_grid') : tap('js.app.view_list')}" title="${toGrid ? tap('js.app.view_grid') : tap('js.app.view_list')}">${iconSvg(toGrid ? 'grid' : 'list')}</button>`;
  }
  function paintNoteBtn(isVault) {
    const btn = document.getElementById(isVault ? 'vault-folder-title' : 'folder-title').querySelector('.title-noteview');
    if (btn) btn.outerHTML = noteViewBtnHtml();
  }
  // The first 320 characters of a note, with its bold, italic, underline and colours (Decision 416), as HTML. Style offsets are in the
  // note's words, so the text is cut and runs of blank lines are shortened without moving them.
  function noteRichPreviewHtml(raw) {
    const { text, spans } = splitNoteStyle(raw || '');
    const lead = /^\s*\n/.exec(text), start = lead ? lead[0].length : 0, end = Math.min(text.length, start + 320); // blank lines only: the first line keeps its indent (Decision 425)
    const keyAt = (i) => {
      let b = 0, it = 0, u = 0, c = '';
      for (const [k, f, t, v] of spans) if (i >= f && i < t) { if (k === 'b') b = 1; else if (k === 'i') it = 1; else if (k === 'u') u = 1; else if (k === 'c') c = v; }
      return `${b}${it}${u}${c}`;
    };
    let out = '', run = '', runKey = null, nl = 0;
    const flush = () => {
      if (!run) return;
      const [b, it, u, c] = [runKey[0] === '1', runKey[1] === '1', runKey[2] === '1', runKey.slice(3)];
      const cls = `${b ? ' ns-bold' : ''}${it ? ' ns-ital' : ''}${u ? ' ns-und' : ''}${c ? ` ns-c-${c}` : ''}`.trim();
      out += cls ? `<span class="${cls}">${escapeHtml(run)}</span>` : escapeHtml(run);
      run = '';
    };
    for (let i = start; i < end; i++) {
      const ch = text[i];
      nl = ch === '\n' ? nl + 1 : 0;
      if (nl > 2) continue;
      const k = keyAt(i);
      if (k !== runKey) { flush(); runKey = k; }
      run += ch;
    }
    flush();
    return out.replace(/\s+$/, '');
  }
  // One card per note: the name and a small preview of the text. A Vault note's text is read after the cards are drawn.
  function noteGridHtml(items, dateOf, isVault) {
    const cols = noteCols;
    return `<div class="note-grid" style="--cols:${cols}" data-cols="${cols}">${groupedHtml(items, dateOf, (i) => `<div class="entry-row note-card" role="button" tabindex="0" data-id="${i.id}" data-type="note"><span class="nc-bar" aria-hidden="true"></span><strong class="nc-title">${escapeHtml(i.label || tap('js.app.untitled'))}</strong><span class="nc-body"${isVault ? ` data-vid="${i.id}"` : ''}>${isVault ? '' : noteRichPreviewHtml(i.body_text)}</span></div>`)}</div>`;
  }
  function fillVaultNotePreviews(box) {
    box.querySelectorAll('.nc-body[data-vid]').forEach(async (el) => {
      const t = await vaultNoteText(el.dataset.vid);
      if (el.isConnected) el.innerHTML = noteRichPreviewHtml(t);
    });
  }

  // ---- Gallery layout (Decision 306): grid or list, and items per row by pinch. Both choices are kept in meta (gallery_view, gallery_cols). ----
  let galleryView = 'grid', galleryCols = DEFAULT_COLS;
  async function loadGalleryPrefs() {
    galleryView = (await metaGet('gallery_view', 'grid')) === 'list' ? 'list' : 'grid';
    galleryCols = clampCols(await metaGet('gallery_cols', String(DEFAULT_COLS)));
  }
  // The title-bar button shows the layout a tap switches to.
  function galleryViewBtnHtml() {
    const toList = galleryView === 'grid';
    return `<button type="button" class="title-act" aria-label="${toList ? tap('js.app.view_list') : tap('js.app.view_grid')}" title="${toList ? tap('js.app.view_list') : tap('js.app.view_grid')}">${iconSvg(toList ? 'list' : 'grid')}</button>`;
  }
  function paintGalleryBtn(isVault) {
    const btn = document.getElementById(isVault ? 'vault-folder-title' : 'folder-title').querySelector('.title-act');
    if (btn) btn.outerHTML = galleryViewBtnHtml();
  }
  function renderGallery(box, items, isVault, reopen) {
    const list = galleryView === 'list';
    const dateOf = isVault ? vSavedAt : savedAt; // soft date separators (Decision 350)
    box.innerHTML = !items.length ? emptyStateHtml(folderFind[isVault ? 'vault' : 'home'] ? 'search' : 'folder')
      : list ? groupedHtml(items, dateOf, (i) => entryRowHtml({ id: i.id, type: i.type, label: i.label, ext: i.extension, thumb: true, ...(isVault ? vaultRowProps(i, true) : rowMeta(i, true)) }))
      : thumbGridHtml(items, galleryCols, dateOf);
    box.querySelectorAll(list ? '.entry-row' : '.thumb-tile').forEach((t) => t.addEventListener('click', async () => {
      await openImageViewer(items, items.findIndex((i) => i.id === t.dataset.id), isVault);
      await reopen();
    }));
    if (list && !isVault) fillRowSizes(box, items); // Decision 427
    loadThumbsInto(box, items, isVault);
    paintSelection();
  }
  // Map provider (Decision 345): the gear in the Home Location title. Optional; nothing is fetched here.
  document.getElementById('folder-title').addEventListener('click', async (e) => {
    if (!e.target.closest('.loc-prov-btn') || activeLocProv) return;
    await openProviderDialog({ db, metaGet, metaSet, toast, register: (h) => { activeLocProv = h; updateBackButtonState(); } });
    updateBackButtonState();
    armAppAutoLock();
  });
  for (const isVault of [false, true]) {
    const redraw = () => (isVault ? renderVault() : renderMainTimeline());
    document.getElementById(isVault ? 'vault-folder-title' : 'folder-title').addEventListener('click', async (e) => {
      if (e.target.closest('.title-search')) { if (isVault) armVaultAutoLock(); toggleFolderFind(isVault); return; }
      if (e.target.closest('.title-noteview')) {
        noteView = noteView === 'grid' ? 'list' : 'grid';
        await metaSet('note_view', noteView);
        paintNoteBtn(isVault);
        if (isVault) armVaultAutoLock();
        redraw();
        return;
      }
      if (!e.target.closest('.title-act') || e.target.closest('.loc-prov-btn') || e.target.closest('.rem-sound-btn') || e.target.closest('.rem-set-btn') || e.target.closest('.money-set-btn')) return;
      galleryView = galleryView === 'grid' ? 'list' : 'grid';
      await metaSet('gallery_view', galleryView);
      paintGalleryBtn(isVault);
      if (isVault) armVaultAutoLock();
      redraw();
    });
    const listBox = document.getElementById(isVault ? 'vault-folder-list' : 'folder-list');
    attachGridPinch(document.getElementById(isVault ? 'vault-screen' : 'main-screen'), {
      grid: () => { const g = listBox.querySelector('.thumb-grid'); return g && g.offsetParent ? g : null; }, // null while the folder is hidden
      getCols: () => galleryCols,
      onCols: async (n) => { galleryCols = n; await metaSet('gallery_cols', String(n)); if (isVault) armVaultAutoLock(); }
    });
    attachNoteGridPinch(document.getElementById(isVault ? 'vault-screen' : 'main-screen'), {
      grid: () => { const g = listBox.querySelector('.note-grid'); return g && g.offsetParent ? g : null; }, // null while the folder is hidden
      getCols: () => noteCols,
      onCols: async (n) => { noteCols = n; await metaSet('note_cols', String(n)); if (isVault) armVaultAutoLock(); }
    });
  }

  async function openImageViewer(list, startIndex, isVault) {
    const items = list.slice();
    let index = Math.max(0, Math.min(startIndex, items.length - 1));
    let url = null, urlId = null, zoom = null, token = 0, openViewerRefresh = () => {}, enterDir = 0, shut = false;
    let handoff = null; // { el, id }: the neighbour picture already on screen when a swipe commits; the next render takes it over (Decision 361)
    const ahead = new Map(), making = new Set(), aheadImg = new Map(); // aheadImg: the same pictures as decoded elements, ready to slide in
    const warm = (it, u) => { const el = new Image(); el.src = u; aheadImg.set(it.id, el); if (el.decode) el.decode().catch(() => {}); };
    // The picture just left stays ready as the neighbour on the way back.
    const drop = () => {
      if (!url) return;
      const k = urlId ? items.findIndex((x) => x.id === urlId) : -1;
      if (!shut && k >= 0 && !isVideoExt(items[k].extension) && Math.abs(k - index) === 1 && !ahead.has(urlId)) { ahead.set(urlId, url); warm(items[k], url); }
      else releaseUrl(url);
      url = null; urlId = null;
    };
    let vplayer = null; // the video controls of the item on screen (Decision 324)
    const dropPlayer = () => { if (vplayer) { vplayer.destroy(); vplayer = null; } };
    // The pictures either side are made ahead (images only), so a swipe shows the next one at once.
    const takeUrl = async (item, onProgress) => {
      const u = ahead.get(item.id); if (u) { ahead.delete(item.id); aheadImg.delete(item.id); return u; }
      if (!isVault && isVideoExt(item.extension)) return homeVideoUrl(item, onProgress);
      return imageBlobUrl(item, isVault, onProgress);
    };
    const makeAhead = (i) => {
      const it = items[i];
      if (!it || isVideoExt(it.extension) || ahead.has(it.id) || making.has(it.id)) return;
      making.add(it.id);
      imageBlobUrl(it, isVault).then((u) => {
        making.delete(it.id);
        if (!shut && Math.abs(i - index) === 1) { ahead.set(it.id, u); warm(it, u); } else URL.revokeObjectURL(u);
      }).catch(() => making.delete(it.id));
    };
    const trimAhead = () => {
      for (const [id, u] of ahead) { if (Math.abs(items.findIndex((x) => x.id === id) - index) !== 1) { URL.revokeObjectURL(u); ahead.delete(id); aheadImg.delete(id); } }
    };
    const viewerScreen = document.getElementById('viewer-screen');
    viewerScreen.classList.add('image-mode'); // image fills the screen below the header (Decision 105)
    const fresh = async (item) => isVault
      ? ((getVaultIndex() || []).find((e) => e.id === item.id) || item)
      : ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [item.id])).values || [])[0] || item;
    await openViewer({
      title: items[index]?.label || tap('js.app.tp_as_image'), isVault,
      onEdit: async () => { await editEntryUI(await fresh(items[index]), isVault); },
      onClose: () => { token++; shut = true; dropPlayer(); for (const u of ahead.values()) URL.revokeObjectURL(u); ahead.clear(); aheadImg.clear(); viewerScreen.classList.remove('image-mode'); viewerScreen.querySelectorAll('.img-hdr').forEach((n) => n.remove()); if (zoom) { zoom.destroy(); zoom = null; } drop(); },
      render: async (body, { close, refresh }) => {
        openViewerRefresh = refresh;
        if (!items.length) { close(); return; }
        const item = await fresh(items[index]);
        items[index] = item;
        document.getElementById('viewer-title').textContent = item.label || tap('js.app.tp_as_image');
        const isVid = isVideoExt(item.extension);
        dropPlayer();
        body.innerHTML = `
          <div class="img-stage">${isVid ? '<video class="img-full vid-full" playsinline preload="metadata"></video>' : '<img class="img-blur" alt="" aria-hidden="true" draggable="false"><img class="img-full" alt="" draggable="false">'}
            <div class="img-loading">${escapeHtml(tap('js.app.loading'))}</div>
          </div>`;
        // Header order in image mode: back, name, Edit (rename), Share, Download, Move, Delete, count. Appended after Edit.
        viewerScreen.querySelectorAll('.img-hdr').forEach((n) => n.remove());
        const editBtn = document.getElementById('viewer-edit-btn');
        const hdr = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); const n = t.content.firstChild; editBtn.parentNode.append(n); return n; };
        const shareBtn = hdr(`<button type="button" class="img-hdr icon-btn" aria-label="${escapeHtml(tap('js.app.img_share'))}" title="${escapeHtml(tap('js.app.img_share'))}">${iconSvg('share')}</button>`);
        const downloadBtn = hdr(`<button type="button" class="img-hdr icon-btn" aria-label="${escapeHtml(tap('js.app.img_download'))}" title="${escapeHtml(tap('js.app.img_download'))}">${iconSvg('download')}</button>`);
        const moveLabel = isVault ? tap('js.app.img_move_home') : tap('js.app.img_move_vault');
        const moveBtn = canMove('image') ? hdr(`<button type="button" class="img-hdr icon-btn" aria-label="${moveLabel}" title="${moveLabel}">${iconSvg('move')}</button>`) : null;
        const deleteBtn = hdr(`<button type="button" class="img-hdr icon-btn warning-text" aria-label="${escapeHtml(tap('js.app.delete'))}" title="${escapeHtml(tap('js.app.delete'))}">${iconSvg('trash')}</button>`);
        if (!isVid) hdr(`<button type="button" class="img-hdr icon-btn" aria-label="${escapeHtml(tap('js.imgedit.open'))}">✂</button>`).onclick = async () => {
          try {
            const item = await fresh(items[index]);
            const bytes = isVault ? await vaultFileBytes(item.id) : await readEntryBytes(item);
            const { openImageEditor } = await import('./imgedit.js');
            await openImageEditor({
              stampMap: isVault ? null : stampSource(await loadProviders(metaGet)),
              blob: new Blob([bytes]), ext: item.extension, isVault, toast, confirmLeave: askDiscard,
              onActivity: isVault ? armVaultAutoLock : armAppAutoLock,
              register: (h) => { activeImgEdit = h; updateBackButtonState(); },
              trace: (step) => metaSet('imgedit_step', step), // a save that ends the app leaves its last step for the next launch
              save: async (out, ext, note) => { const made = await saveConvertedCopy(item, out, ext, isVault); toast(tap('js.app.saved_as', { name: made.name }) + (note ? ` · ${note}` : '')); }
            });
          } catch (err) { toast(`${tap('js.imgedit.failed')} ${err.message || err}`); }
        };
        if (isVid && /^(mp4|m4v|mov|3gp|3g2)$/i.test(item.extension)) hdr(`<button type="button" class="img-hdr icon-btn" aria-label="${escapeHtml(tap('js.vidmeta.title'))}" title="${escapeHtml(tap('js.vidmeta.title'))}">📍</button>`).onclick = async () => {
          try {
            const item = await fresh(items[index]);
            body.querySelector('video')?.pause();
            const { openVideoStamp } = await import('./vidmeta.js');
            await openVideoStamp({
              stampMap: isVault ? null : stampSource(await loadProviders(metaGet)),
              isVault, toast, onActivity: isVault ? armVaultAutoLock : armAppAutoLock,
              register: (h) => { activeImgEdit = h; updateBackButtonState(); },
              load: async () => (isVault ? (await vaultFileParts(item.id)).parts : rawReadParts(item)),
              save: async (parts, ext) => { const made = await saveConvertedCopy(item, parts, ext || item.extension, isVault); toast(tap('js.app.saved_as', { name: made.name })); }
            });
          } catch (err) { toast(`${tap('js.vidmeta.failed')} ${err.message || err}`); }
        };
        hdr(`<span class="img-hdr img-count">${index + 1}/${items.length}</span>`);
        const stage = body.querySelector('.img-stage'), img = body.querySelector('.img-full'), loading = body.querySelector('.img-loading');
        // The space the picture leaves is filled with the same picture, zoomed and blurred (Decision 382). The picture itself is never zoomed.
        const blur = body.querySelector('.img-blur');
        { // a single tap hides the title bar, another brings it back; it stays as it is while swiping (Decision 380)
          let d = null;
          stage.addEventListener('pointerdown', (e) => { d = e.isPrimary && !e.target.closest('button') ? { x: e.clientX, y: e.clientY, t: Date.now() } : null; }, { passive: true });
          stage.addEventListener('pointermove', (e) => { if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) d = null; }, { passive: true });
          stage.addEventListener('pointerup', () => { const t = d; d = null; if (t && Date.now() - t.t < 350) viewerScreen.querySelector('.editor-bar')?.classList.toggle('bar-folded'); }, { passive: true });
        }
        const arm = isVault ? armVaultAutoLock : armAppAutoLock;
        // Carousel (Decision 361): image next to image. The neighbour is placed beside this picture on the first sideways move.
        const GAP = 0.35; // the strip between images while swiping: about a third of a pixel (Decisions 378, 381)
        let ghost = null, ghostStep = 0;
        const span = () => stage.clientWidth + GAP;
        const neighbour = (step) => { const it = items[index + step]; return it && !isVideoExt(it.extension) && ahead.has(it.id) && aheadImg.has(it.id) ? it : null; };
        const putGhost = (step, it) => {
          ghost = aheadImg.get(it.id); ghostStep = step;
          ghost.className = 'img-full';
          Object.assign(ghost.style, { position: 'absolute', inset: '0', margin: 'auto', transition: 'none', transform: `translate(${step * span()}px, 0px)` });
          stage.appendChild(ghost);
        };
        const carousel = isVid ? null : {
          gap: GAP,
          has: (step) => !!neighbour(step),
          drag: (dx) => {
            const step = dx < 0 ? 1 : -1;
            if (ghost && ghostStep !== step) { ghost.remove(); ghost = null; }
            if (!ghost) { const it = neighbour(step); if (!it) return; putGhost(step, it); }
            ghost.style.transform = `translate(${step * span() + dx}px, 0px)`;
          },
          commit: (step, ms, ease) => {
            if (!ghost || ghostStep !== step) { if (ghost) ghost.remove(); ghost = null; const it = neighbour(step); if (!it) return; putGhost(step, it); ghost.getBoundingClientRect(); }
            ghost.style.transition = `transform ${ms}ms ${ease}`;
            ghost.style.transform = 'translate(0px, 0px)';
            handoff = { el: ghost, id: items[index + step].id };
            ghost = null;
          },
          cancel: () => {
            if (!ghost) return;
            const g = ghost; ghost = null;
            g.style.transition = 'transform 0.18s ease-out';
            g.style.transform = `translate(${ghostStep * span()}px, 0px)`;
            setTimeout(() => { if (g.parentNode === stage) g.remove(); }, 200);
          }
        };
        const carried = handoff && handoff.id === item.id ? handoff.el : null; // the picture that slid in: stays on screen until this one has loaded
        handoff = null;
        if (carried) {
          Object.assign(carried.style, { position: 'absolute', inset: '0', margin: 'auto', transition: 'none', transform: 'translate(0px, 0px)' });
          stage.appendChild(carried);
          img.style.visibility = 'hidden';
          loading.style.display = 'none';
        }
        const go = (step) => { const n = index + step; if (n < 0 || n >= items.length) { zoom?.reset(); return false; } index = n; enterDir = handoff ? 0 : step; arm(); render2(); return true; };
        const enter = enterDir; enterDir = 0;
        if (enter) img.style.transform = `translate(${enter * stage.clientWidth}px, 0px)`; // waits off screen, slides in once loaded
        const slideIn = () => {
          if (!enter) return;
          img.getBoundingClientRect(); // start the transition from the off-screen position
          img.style.transition = `transform ${SLIDE_MS}ms ${SWIPE_EASE}`;
          img.style.transform = 'translate(0px, 0px) scale(1)';
        };
        const render2 = () => body.isConnected && openViewerRefresh();
        if (zoom) zoom.destroy();
        zoom = isVid ? null : attachZoomPan(stage, img, { onSwipe: go, canSwipe: (s) => index + s >= 0 && index + s < items.length, onActivity: arm, carousel }); // a video keeps its own controls: no pinch on it
        if (isVid) { // a horizontal swipe above the player's controls moves on, as on an image
          let sx = 0, sy = 0, live = false;
          stage.addEventListener('touchstart', (e) => {
            const t0 = e.touches[0];
            live = e.touches.length === 1 && t0.clientY < img.getBoundingClientRect().bottom - 72;
            sx = t0.clientX; sy = t0.clientY;
          }, { passive: true });
          stage.addEventListener('touchend', (e) => {
            if (!live) return;
            live = false;
            const t0 = e.changedTouches[0], dx = t0.clientX - sx, dy = t0.clientY - sy;
            if (Math.abs(dx) > stage.clientWidth * 0.2 && Math.abs(dx) > 2 * Math.abs(dy)) go(dx < 0 ? 1 : -1);
          }, { passive: true });
        }
        shareBtn.onclick = () => window.Arkly.shareEntry(item.id);
        downloadBtn.onclick = () => window.Arkly.downloadPlain(item.id);
        if (moveBtn) moveBtn.onclick = async () => {
          if (!(await moveEntryUI(item.id, !isVault))) return;
          clearVideoCache(item.id);
          items.splice(index, 1);
          if (!items.length) { close(); return; }
          index = Math.min(index, items.length - 1);
          openViewerRefresh();
        };
        deleteBtn.onclick = async () => {
          if (isVault) await deleteVaultEntry(item.id); else await softDelete(db, item.id);
          clearVideoCache(item.id);
          offerUndo([item.id], { isVault });
          items.splice(index, 1);
          if (!items.length) { close(); return; }
          index = Math.min(index, items.length - 1);
          openViewerRefresh();
        };
        const mine = ++token;
        drop();
        try {
          const u = await takeUrl(item, (f) => { if (mine === token && loading.isConnected) loading.textContent = tap('js.app.decrypting', { pct: Math.round(f * 100) }); });
          if (mine !== token) { releaseUrl(u); return; } // moved on or closed while loading
          url = u; urlId = item.id;
          if (isVid) { // a poster keeps the WebView's stretched play icon off the screen (Decision 320)
            const pst = await cachedThumb(item, isVault);
            if (pst && mine === token) img.poster = pst;
          }
          if (!isVid) img.style.opacity = '0'; // a large picture is painted band by band while it decodes: hidden until it is whole (Decision 403)
          await new Promise((res, rej) => { img[isVid ? 'onloadeddata' : 'onload'] = res; img.onerror = () => rej(new Error(isVid ? 'Could not play this video here' : 'Could not display this image')); img.src = u; });
          if (!isVid && img.decode) { try { await img.decode(); } catch { /* shown as it is */ } }
          if (mine !== token) { releaseUrl(u); return; } // moved on or closed while decoding
          if (isVid) { try { img.currentTime = 0.05; } catch { /* the poster stays */ } } // paints the first real frame
          loading.remove();
          if (!isVid) { img.style.opacity = ''; if (blur) { blur.src = img.currentSrc || img.src; blur.classList.add('on'); } }
          if (carried) { img.style.visibility = ''; carried.remove(); aheadImg.delete(item.id); } // same pixels: no change on screen
          if (isVid) {
            vplayer = attachVideoPlayer(stage, img, {
              onActivity: arm,
              onFail: (msg) => { // the codec gives out while playing: offer the phone's own player
                const box = document.createElement('div');
                box.className = 'img-loading img-fail';
                box.innerHTML = `<span>${escapeHtml(msg)}</span><button type="button" class="secondary-btn">${escapeHtml(tap('js.app.img_open_player'))}</button>`;
                box.querySelector('button').onclick = () => openFile(item, isVault);
                stage.appendChild(box);
              }
            });
          }
          slideIn();
          trimAhead(); makeAhead(index + 1); makeAhead(index - 1);
        } catch (err) {
          if (mine !== token) return;
          img.style.opacity = '';
          if (carried) { img.style.visibility = ''; carried.remove(); loading.style.display = ''; }
          slideIn();
          // A format the WebView cannot decode (for example HEIC or some video codecs): offer the phone's own app.
          loading.classList.add('img-fail');
          loading.innerHTML = `<span>${escapeHtml(String(err.message || err))}</span><button type="button" class="secondary-btn">${escapeHtml(tap('js.app.img_open_other'))}</button>`;
          loading.querySelector('button').onclick = () => openFile(item, isVault);
        }
      }
    });
  }

  // Tapping a Files row hands the file straight to the phone's matching app (Phase 16 G, Decision 118).
  // Vault files are decrypted into cache/open/ for that hand-off; the copy is removed on the next launch or resume.
  let openingFile = false;
  async function openFile(item, isVault) {
    if (openingFile) return; // ignore a second tap while the first is still launching
    openingFile = true;
    try {
      if (isVault) {
        if (!privateSessionKey) throw new Error(tap('js.move.vault_locked'));
        armVaultAutoLock();
        const { row, content } = await loadVaultEntryContent(db, privateSessionKey, item.id);
        await openDecryptedFile(item.id, row.extension, content.fileData);
      } else {
        const row = item.file_path ? item : ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [item.id])).values || [])[0];
        if (!row) throw new Error('File not found');
        await openStoredFile(row);
      }
    } catch (err) { toast(String(err.message || err)); }
    finally { openingFile = false; }
  }

  // PDF entry: in-app viewer on a bundled pdf.js, loaded on first open (Phase 16 H, Decision 121). Vault bytes are
  // decrypted into memory only and dropped on close or lock. A document that cannot be read offers the phone's app.
  // Stored file as bytes, read through the app's own file URL so a large file is not also held as a base64 string and its
  // decoded copy (Decision 154). Falls back to the base64 read if the URL read fails.
  // files.js keeps that route for the file URL read and decrypts in memory (Decision 161).
  const readStoredBytes = (row) => readEntryBytes(row);

  // Mark-up output (Decision 166): the marked PDF becomes a new entry beside the original (label + " (marked)", same tags
  // and description), or replaces it: the new entry is written first, then the original is deleted for good.
  function bytesToBase64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  async function saveMarkedPdf(item, bytes, { replace, isVault, suffix = 'marked' }) {
    let label, tags = [], description = '';
    if (isVault) {
      if (!privateSessionKey) throw new Error(tap('js.move.vault_locked'));
      const e = (getVaultIndex() || []).find((x) => x.id === item.id) || item;
      label = e.label; tags = e.tags || []; description = e.description || '';
    } else {
      const row = ((await db.query(`SELECT label, description FROM entries WHERE id = ? AND deleted_at IS NULL`, [item.id])).values || [])[0];
      if (!row) throw new Error('The original is no longer there');
      label = row.label; description = row.description || '';
      tags = ((await db.query(`SELECT t.name FROM entry_tags et JOIN tags t ON t.id = et.tag_id WHERE et.entry_id = ?`, [item.id])).values || []).map((r) => r.name);
    }
    const newLabel = replace ? label : `${label} (${suffix})`;
    const args = { type: 'pdf', label: newLabel, tags, description, fileData: bytesToBase64(bytes), extension: 'pdf' };
    if (isVault) await captureToVault(args); else await captureFile('pdf', args);
    if (replace) await permanentlyDelete(item.id);
    return newLabel;
  }

  // Document editor output for a stored file (Decision 484). Save replaces the bytes of the same entry (a Home file: the new file is written
  // first, then the entry points at it and the old file is removed; a Vault file: the Vault content replace). Save as copy is a new entry,
  // "<label> (copy)", with the original's type and extension, tags and description.
  async function replaceHomeBytes(id, bytes) {
    const row = ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [id])).values || [])[0];
    if (!row || !row.file_path) throw new Error('The original is no longer there');
    const w = await beginFile(); let stored;
    try { await w.append(bytes); stored = await w.finish(); } catch (err) { await w.abort(); throw err; }
    try { await db.run(`UPDATE entries SET file_path = ?, file_key = ?, updated_at = ? WHERE id = ?`, [stored.path, stored.fileKey, Date.now(), id]); }
    catch (err) { await removeFile({ file_path: stored.path }).catch(() => {}); throw err; }
    await removeFile(row).catch(() => {}); // nothing points at it now
  }
  async function saveOfficeFile(item, bytes, { replace, isVault }) {
    if (isVault && !privateSessionKey) throw new Error(tap('js.move.vault_locked'));
    if (replace) {
      if (isVault) await editEntry(db, item.id, { fileData: bytesToBase64(bytes) }, { privateSessionKey });
      else await replaceHomeBytes(item.id, bytes);
      return item.label;
    }
    const { label, tags, description } = await entryMeta(item, isVault);
    const newLabel = `${label} (copy)`;
    const args = { type: item.type, label: newLabel, tags, description, fileData: bytesToBase64(bytes), extension: item.extension };
    if (isVault) await captureToVault(args); else await captureFile(item.type, args);
    return newLabel;
  }
  async function entryMeta(item, isVault) { // label, tags and description of the entry as stored now
    if (isVault) { const e = (getVaultIndex() || []).find((x) => x.id === item.id) || item; return { label: e.label, tags: e.tags || [], description: e.description || '' }; }
    const row = ((await db.query(`SELECT label, description FROM entries WHERE id = ? AND deleted_at IS NULL`, [item.id])).values || [])[0];
    if (!row) throw new Error('The original is no longer there');
    const tags = ((await db.query(`SELECT t.name FROM entry_tags et JOIN tags t ON t.id = et.tag_id WHERE et.entry_id = ?`, [item.id])).values || []).map((r) => r.name);
    return { label: row.label, tags, description: row.description || '' };
  }
  // An old binary file made editable (Decision 506): a new entry, same label (a number after it when that label with the new ending is taken), same tags and description; the original is never touched.
  async function saveConvertedCopy(item, bytes, ext, isVault) { // bytes: one array, or a list of chunks (a video, Decision 810)
    if (isVault && !privateSessionKey) throw new Error(tap('js.move.vault_locked'));
    const { label, tags, description } = await entryMeta(item, isVault);
    const taken = async (l) => isVault
      ? (getVaultIndex() || []).some((e) => e.label === l && e.extension === ext)
      : ((await db.query(`SELECT 1 FROM entries WHERE label = ? AND extension = ? AND deleted_at IS NULL LIMIT 1`, [l, ext])).values || []).length > 0;
    // A label that ends with the source's extension (a file named in the Files list) takes the new ending in its place, so the copy reads as what it is.
    const srcExt = String(item.extension || '').toLowerCase();
    const base = srcExt && label.toLowerCase().endsWith(`.${srcExt}`) ? label.slice(0, -(srcExt.length + 1)) : label;
    const ending = base !== label ? `.${ext}` : '';
    let stem = base; for (let n = 2; await taken(stem + ending) && n < 1000; n++) stem = `${base} ${n}`;
    const newLabel = stem + ending;
    const args = { type: item.type, label: newLabel, tags, description, extension: ext };
    let stored = null;
    if (Array.isArray(bytes)) { // streamed to disk, with no base64 copy
      const w = isVault ? await beginVaultFile(privateSessionKey) : await beginFile();
      try { for (const part of bytes) await w.append(part); stored = await w.finish(); } catch (err) { await w.abort(); throw err; }
      args[isVault ? 'storedFile' : 'stored'] = stored;
    } else args.fileData = bytesToBase64(bytes);
    let id;
    try { id = isVault ? await captureToVault(args) : await captureFile(item.type, args); }
    catch (err) { if (stored) await removeFile({ file_path: stored.path }).catch(() => {}); throw err; }
    const made = isVault ? ((getVaultIndex() || []).find((e) => e.id === id) || { id, type: item.type, label: newLabel, extension: ext })
      : ((await db.query(`SELECT * FROM entries WHERE id = ?`, [id])).values || [])[0];
    return { label: newLabel, name: ending ? newLabel : `${newLabel}.${ext}`, item: made }; // name: the file name as the person sees it (Decision 582)
  }

  // Merge and Make a PDF output (Decision 168): always a new entry, no tags or description (the sources may differ).
  async function saveComposedPdf(bytes, label, isVault) {
    const args = { type: 'pdf', label, tags: [], description: '', fileData: bytesToBase64(bytes), extension: 'pdf' };
    if (isVault) { if (!privateSessionKey) throw new Error(tap('js.move.vault_locked')); await captureToVault(args); } else await captureFile('pdf', args);
  }

  async function openPdf(item, isVault, viewOnly = false) {
    const viewerScreen = document.getElementById('viewer-screen');
    let view = null, tools = null, chrome = null, foldStop = null, token = 0, pwResolve = null;
    const arm = isVault ? armVaultAutoLock : armAppAutoLock;
    // Save button in the title bar (Decision 362): shown by the edit mode while there are unsaved edits.
    const saveBtn = Object.assign(document.createElement('button'), { type: 'button', className: 'pdf-hdr editor-save hidden', textContent: tap('js.app.rec_save') });
    const fresh = async () => isVault
      ? ((getVaultIndex() || []).find((e) => e.id === item.id) || item)
      : ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [item.id])).values || [])[0] || item;
    // Password prompt (Decision 125): inline in the viewer, typed password kept in memory only, field emptied on use.
    const askPassword = (wasWrong, scroll) => new Promise((resolve) => {
      scroll.innerHTML = `<div class="pdf-msg pdf-pw"><div>${wasWrong ? tap('js.app.pdf_pw_wrong') : tap('js.app.pdf_pw_protected')}</div>
        <input id="pdf-pw-input" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" placeholder="${escapeHtml(tap('js.app.pdf_pw_placeholder'))}" aria-label="${escapeHtml(tap('js.app.pdf_pw_aria'))}">
        <button type="button" id="pdf-pw-go">${escapeHtml(tap('js.app.tp_open'))}</button>
        <button type="button" id="pdf-pw-cancel" class="secondary-btn">${escapeHtml(tap('js.app.cancel'))}</button></div>`;
      const input = scroll.querySelector('#pdf-pw-input');
      const done = (value) => {
        if (!pwResolve) return;
        pwResolve = null;
        input.value = '';
        if (value !== null) scroll.innerHTML = `<div class="pdf-msg">${escapeHtml(tap('js.app.opening'))}</div>`;
        resolve(value);
      };
      pwResolve = done;
      const submit = () => { if (!input.value) return; arm(); done(input.value); };
      scroll.querySelector('#pdf-pw-go').onclick = submit;
      scroll.querySelector('#pdf-pw-cancel').onclick = () => done(null);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
      setTimeout(() => input.focus(), 50);
    });
    const clearHeader = () => viewerScreen.querySelectorAll('.pdf-hdr').forEach((n) => n.remove());
    // Mark-up (Decision 166): bytes are read again when it starts, so the viewer's copy (consumed by pdf.js) is not kept.
    const markupCtx = {
      isVault, onActivity: arm, askText, askYesNo, toast, saveButton: saveBtn,
      // Picture tool (Decision 169): one picture from the phone's picker; resolves null when none is chosen.
      pickImage: () => new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file'; input.accept = 'image/*';
        input.onchange = async () => { const f = input.files && input.files[0]; resolve(f ? new Uint8Array(await f.arrayBuffer()) : null); };
        input.addEventListener('cancel', () => resolve(null));
        beginPickerLaunch();
        input.click();
      }),
      closeViewer: () => { if (activeViewer) activeViewer.finish(); },
      loadBytes: async () => {
        if (isVault) {
          if (!privateSessionKey) throw new Error(tap('js.move.vault_locked'));
          armVaultAutoLock();
          return vaultFileBytes(item.id);
        }
        return readStoredBytes(await fresh());
      },
      save: (bytes, opts) => saveMarkedPdf(item, bytes, { ...opts, isVault })
    };
    // Page tools (Decision 167): same save route, always a new copy, label suffix chosen by the tool.
    const pagesCtx = { ...markupCtx, save: (bytes, { suffix }) => saveMarkedPdf(item, bytes, { replace: false, isVault, suffix }) };
    viewerScreen.classList.add('pdf-mode');
    await openViewer({
      title: item.label || 'PDF', isVault, viewOnly,
      onEdit: async () => { await editEntryUI(await fresh(), isVault); },
      guard: async () => !(tools && await tools.closeTop()), // Back closes the form or mark-up, then the Pages panel, then Find, before it leaves the viewer (Decisions 153, 166)
      onClose: () => { token++; if (pwResolve) pwResolve(null); viewerScreen.classList.remove('pdf-mode'); clearHeader(); if (tools) { tools.destroy(); tools = null; } if (chrome) { chrome.destroy(); chrome = null; } if (foldStop) { foldStop(); foldStop = null; } viewerScreen.querySelector('.editor-bar')?.classList.remove('bar-folded'); if (view) { view.destroy(); view = null; } },
      render: async (body) => {
        const row = await fresh();
        document.getElementById('viewer-title').textContent = row.label || 'PDF';
        if (view) return; // rename only: keep the open document and its scroll position
        const mine = ++token;
        body.innerHTML = `<div class="pdf-scroll"><div class="pdf-msg">${escapeHtml(tap('js.app.loading'))}</div></div>`;
        const scroll = body.querySelector('.pdf-scroll');
        let bytes = null, dbRow = null;
        const onRead = (f) => { const m = scroll.querySelector('.pdf-msg'); if (mine === token && m) m.textContent = tap('js.app.decrypting', { pct: Math.round(f * 100) }); };
        try {
          if (isVault) {
            if (!privateSessionKey) throw new Error(tap('js.move.vault_locked'));
            armVaultAutoLock();
            bytes = await vaultFileBytes(item.id, onRead);
          } else {
            dbRow = item.file_path ? item : ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [item.id])).values || [])[0];
            if (!dbRow) throw new Error('PDF not found');
            bytes = await readStoredBytes(dbRow);
          }
          const { createPdfView } = await import('./pdfviewer.js');
          const next = await createPdfView(scroll, bytes, {
            onActivity: arm,
            askPassword: (wasWrong) => askPassword(wasWrong, scroll),
            onPage: (n) => { const c = viewerScreen.querySelector('.pdf-count'); if (c && view) c.textContent = `${n}/${view.pageCount}`; }
          });
          if (mine !== token || !body.isConnected) { next.destroy(); return; } // closed or locked while loading
          view = next;
          clearHeader();
          viewerScreen.querySelector('#viewer-edit-btn').parentNode.append(saveBtn, Object.assign(document.createElement('span'), { className: 'pdf-hdr img-count pdf-count', textContent: `1/${view.pageCount}` }));
          const { mountPdfChrome } = await import('./pdfchrome.js'); // tap the page to fold or bring back the tools; zoom is by pinch (Decision 362)
          if (mine !== token || !body.isConnected) return;
          chrome = mountPdfChrome(body, scroll, { onActivity: arm });
          // Scrolling down folds the title bar, scrolling up a little brings it back (Decisions 235, 364).
          const { mountPdfTools } = await import('./pdftools.js');
          if (mine !== token || !body.isConnected) return; // closed or locked while the tools loaded
          tools = mountPdfTools(body, view, { onActivity: arm });
          if (!viewOnly) try { // mark-up is an extra: if it cannot load, the reading tools stay
            const base = tools;
            const { mountMarkup } = await import('./pdfmark-ui.js');
            if (mine !== token || !body.isConnected) return;
            const mk = mountMarkup(body, view, markupCtx);
            tools = { closeTop: async () => (await mk.closeTop()) || base.closeTop(), destroy: () => { mk.destroy(); base.destroy(); } };
          } catch { /* reading tools only */ }
          if (!viewOnly) try { // page tools are an extra too: if they cannot load, the tools so far stay
            const base = tools;
            const { mountPageTools } = await import('./pdfpages-ui.js');
            if (mine !== token || !body.isConnected) return;
            const pg = mountPageTools(body, view, pagesCtx);
            tools = { closeTop: async () => (await pg.closeTop()) || base.closeTop(), destroy: () => { pg.destroy(); base.destroy(); } };
          } catch { /* tools so far only */ }
        } catch (err) {
          if (mine !== token) return;
          scroll.innerHTML = `<div class="pdf-msg">${escapeHtml(pdfErrorMessage(err))}${viewOnly ? '' : `<button type="button" class="pdf-fallback">${escapeHtml(tap('js.app.open_with_app'))}</button>`}</div>`;
          const fallbackBtn = scroll.querySelector('.pdf-fallback');
          if (fallbackBtn) fallbackBtn.onclick = async () => {
            try {
              if (isVault) {
                if (!privateSessionKey) throw new Error(tap('js.move.vault_locked'));
                await openDecryptedFile(item.id, 'pdf', (await loadVaultEntryContent(db, privateSessionKey, item.id)).content.fileData);
              }
              else if (dbRow) await openStoredFile(dbRow);
            } catch (e2) { toast(String(e2.message || e2)); }
          };
        }
      }
    });
  }

  // The dialog for an archive over the size limit (Decision 448). Resolves 'arkly', 'phone', or null when stopped. The first time it asks and
  // remembers the answer (`big_archive_open`); after that it shows "Opening in ..." for 1.5 s: Open goes at once, Stop ends it, and the other
  // choice is one tap and is remembered. canPhone false (the Trash has no phone app for a trashed file): Arkly only, nothing remembered.
  async function askBigArchive({ name, size, canPhone }) {
    const $b = (id) => document.getElementById(id);
    const dlg = $b('big-open-dialog'), title = $b('bo-title'), text = $b('bo-text'), openB = $b('bo-open-btn'), altB = $b('bo-alt-btn'), stopB = $b('bo-stop-btn');
    const label = (w) => (w === 'phone' ? tap('js.app.big_phone_app') : tap('js.settingsdash.arkly'));
    const sz = size >= 1073741824 ? `${lf.num(size / 1073741824, 1)} GB` : `${Math.round(size / 1048576)} MB`;
    let saved = canPhone ? await metaGet('big_archive_open', '') : 'arkly';
    if (saved !== 'arkly' && saved !== 'phone') saved = '';
    return new Promise((resolve) => {
      let timer = 0;
      const end = (way, remember) => {
        clearTimeout(timer); timer = 0;
        openB.onclick = altB.onclick = stopB.onclick = null;
        dlg.classList.add('hidden'); updateBackButtonState();
        if (remember && way) metaSet('big_archive_open', way).catch(() => {});
        resolve(way);
      };
      stopB.onclick = () => end(null, false);
      if (!saved) {
        title.textContent = tap('js.app.big_title');
        text.textContent = tap('js.app.big_text', { name, size: sz });
        openB.textContent = tap('js.settingsdash.arkly'); openB.onclick = () => end('arkly', true);
        altB.textContent = tap('js.app.big_phone_app'); altB.classList.toggle('hidden', !canPhone); altB.onclick = () => end('phone', true);
        stopB.textContent = tap('js.app.cancel');
      } else {
        const other = saved === 'phone' ? 'arkly' : 'phone';
        title.textContent = tap('js.app.big_opening_in', { where: label(saved) });
        text.textContent = `"${name}" · ${sz}`;
        openB.textContent = tap('js.app.tp_open'); openB.onclick = () => end(saved, false);
        altB.textContent = tap('js.app.big_use_instead', { where: label(other) }); altB.classList.toggle('hidden', !canPhone); altB.onclick = () => end(other, true);
        stopB.textContent = tap('js.app.rec_stop');
        timer = setTimeout(() => end(dlg.classList.contains('hidden') ? null : saved, false), 1500); // a lock that hid the dialog stops it
      }
      dlg.classList.remove('hidden'); updateBackButtonState();
    });
  }
  // A stored archive in the File explorer's archive view, read only (Decision 447): the contents are listed and one file opens in the viewer that
  // fits it. The native reader needs a file, so a decrypted copy sits in the app's private cache until the view closes. Resolves true when the
  // view took the archive, false when the phone's apps should (no native reader, or the person chose them for a large one).
  async function openArchivePeek(item, isVault, viewOnly) {
    if (!window.ArklyArchive) { if (viewOnly) toast(tap('js.app.archives_android_only')); return false; }
    if (activeExplorer) return true;
    const name = `${item.label || 'archive'}.${item.extension || 'zip'}`;
    let row = null, bytes = null;
    try {
      let size;
      if (isVault) {
        if (!privateSessionKey) throw new Error(tap('js.move.vault_locked'));
        bytes = await vaultFileBytes(item.id);
        size = bytes.length;
      } else {
        row = item.file_path ? item : ((await db.query(`SELECT * FROM entries WHERE id = ?`, [item.id])).values || [])[0] || item;
        size = await fileSize(row);
      }
      if (size > PEEK_MAX) { // over the limit: the person decides, and the choice is remembered (Decision 448)
        const way = await askBigArchive({ name, size, canPhone: !viewOnly });
        if (way === null) return true; // stopped
        if (way === 'phone') return false; // the phone's apps
        if (isVault && !privateSessionKey) return true; // locked while the dialog was up
      }
    } catch (err) { toast(tap('js.app.tp_could_not_open', { reason: err.message || err })); return true; }
    // The decrypting and copying run behind the opening card (Decision 449): it opens by itself in the same place, else it waits for Open.
    const base = isVault ? 0 : 0.6;
    const load = async (ctl) => makePeekCopy(name, isVault ? [bytes] : await readEntryParts(row, (f) => ctl.progress(f * base)), (f) => ctl.progress(base + f * (1 - base)));
    const show = (copy) => new Promise((resolve) => {
      if (activeExplorer) { copy.remove(); toast(tap('js.app.close_explorer_first')); resolve(); return; }
      const arm = isVault ? armVaultAutoLock : armAppAutoLock;
      activeExplorer = openExplorer({
        isVault, toast, leaving: beginPickerLaunch, archive: { path: copy.path, name, cleanup: copy.remove },
        ui: { askYesNo, askText, attachZoomPan, onActivity: arm },
        onClose: () => { activeExplorer = null; updateBackButtonState(); resolve(); }
      });
      updateBackButtonState();
    });
    await startOpen({ name: item.label || 'archive', here: () => placeKey(viewOnly), load, show, discard: (copy) => copy?.remove?.() });
    return true;
  }

  // A stored file in Arkly's own viewer (Decision 333). Resolves true when a viewer took it, false when the phone's apps should (no viewer for the type).
  // Where the person is: a Home folder, a Vault folder or the Trash. A finished load opens by itself only in the same place (Decision 449).
  const placeKey = (viewOnly) => (viewOnly ? 'trash' : !document.getElementById('vault-folder-view')?.classList.contains('hidden') ? `v:${openVaultFolderType}` : `h:${openFolderType}`);
  const PRELOAD_MIN = 8 * 1024 * 1024; // a smaller file loads faster than the card would show
  // A big stored file loads first, behind the opening card when it takes over 0.5 s, then opens. Vault files and archives open as before
  // (an archive has its own loading, above).
  async function openFileInArkly(item, isVault, opts = {}) {
    const kind = opts.forceKind || arklyKind(item.extension);
    if (!kind) return false;
    if (kind === 'archive' || isVault) return openFileInArklyNow(item, isVault, opts);
    let row = null, size = 0;
    try { row = item.file_path ? item : ((await db.query(`SELECT * FROM entries WHERE id = ?`, [item.id])).values || [])[0] || null; size = row ? await fileSize(row) : 0; } catch { row = null; }
    if (!row || size < PRELOAD_MIN) return openFileInArklyNow(item, isVault, opts);
    await startOpen({
      name: item.label || 'file', here: () => placeKey(opts.viewOnly),
      load: async (ctl) => { stashLoaded(row.id, await rawReadParts(row, (f) => ctl.progress(f))); return row.id; },
      show: () => openFileInArklyNow(item, isVault, opts),
      discard: (id) => { takeLoaded(id); },
    });
    return true;
  }
  async function openFileInArklyNow(item, isVault, { viewOnly = false, forceKind = null, startEdit = false } = {}) {
    const kind = forceKind || arklyKind(item.extension); // forceKind: the person chose how to read a file (Decision 440)
    if (!kind) return false;
    if (kind === 'archive') return openArchivePeek(item, isVault, viewOnly);
    if (kind === 'image' || kind === 'video') { await openImageViewer([item], 0, isVault); return true; }
    if (kind === 'pdf') { await openPdf(item, isVault, viewOnly); return true; }
    const viewerScreen = document.getElementById('viewer-screen');
    const arm = isVault ? armVaultAutoLock : armAppAutoLock;
    const ui = { askYesNo, askText, attachZoomPan, onActivity: arm };
    const fresh = async () => isVault
      ? ((getVaultIndex() || []).find((e) => e.id === item.id) || item)
      : ((await db.query(`SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL`, [item.id])).values || [])[0] || item;
    const vaultBytes = async (onRead) => {
      if (!privateSessionKey) throw new Error(tap('js.move.vault_locked'));
      arm();
      return vaultFileBytes(item.id, onRead);
    };
    let mounted = null, url = null, token = 0;
    const shut = () => { if (mounted) { try { mounted.destroy(); } catch { /* closing anyway */ } mounted = null; } if (url) { URL.revokeObjectURL(url); url = null; } };
    viewerScreen.classList.add('file-mode');
    if (kind === 'text') viewerScreen.classList.add('pdf-mode', 'text-mode'); // the slim see-through title bar of the PDF view (Decision 443)
    const canEditDoc = !viewOnly && ((kind === 'docx' && /^(docx|odt)$/i.test(item.extension || '')) || (kind === 'xlsx' && /^(xlsx|ods)$/i.test(item.extension || '')) || (kind === 'pptx' && /^(pptx|odp)$/i.test(item.extension || ''))); // the same editor as the File explorer (Decision 484)
    const NEW_EXT = { doc: 'docx', xls: 'xlsx', ppt: 'pptx' }; // an old binary file: Edit makes a copy in the new format (Decisions 471 and 506)
    const convertExt = !viewOnly && !forceKind ? NEW_EXT[String(item.extension || '').toLowerCase()] || null : null;
    let discarding = false; // true while Discard reopens the file as saved
    const unsaved = () => !!(mounted && mounted.dirty && mounted.dirty());
    await openViewer({
      title: item.label || tap('js.app.file_word'), isVault, entry: item, viewOnly,
      onEdit: async () => { if (unsaved()) { toast(tap('js.app.save_or_discard_first')); return; } await editEntryUI(await fresh(), isVault); },
      onClose: () => { token++; shut(); viewerScreen.classList.remove('file-mode', 'pdf-mode', 'text-mode'); },
      guard: async () => { // Back leaves full screen, then the slide overview, before it leaves the viewer; then it asks about unsaved changes
        if (mounted && mounted.closeTop && mounted.closeTop()) return false;
        if (!canEditDoc || !unsaved()) return true;
        const v = await mounted.confirmLeave();
        return v === 'discard' ? true : v === 'save' ? mounted.saveNow() : false;
      },
      render: async (body, { refresh, close } = {}) => {
        if (unsaved() && !discarding) return; // a refresh must not drop unsaved changes
        discarding = false;
        const mine = ++token;
        shut();
        viewerScreen.querySelectorAll('.vwr-menu').forEach((n) => n.remove());
        const say = (text, withApps = true) => {
          body.replaceChildren();
          const box = document.createElement('div'); box.className = 'pdf-msg';
          const p = document.createElement('p'); p.textContent = text; box.appendChild(p);
          if (withApps && !viewOnly) { const b = document.createElement('button'); b.type = 'button'; b.className = 'secondary-btn'; b.textContent = tap('js.app.open_in_phone_apps'); b.onclick = () => openFile(item, isVault); box.appendChild(b); }
          body.appendChild(box);
        };
        const nameOf = `${item.label || 'file'}${item.extension ? `.${item.extension}` : ''}`;
        say(tap('js.app.tp_loading'), false);
        const onRead = (f) => { if (mine === token) say(tap('js.app.decrypting', { pct: Math.round(f * 100) }), false); };
        try {
          const row = isVault ? null : await fresh();
          if (kind === 'audio') {
            let blob;
            if (isVault) blob = new Blob((await vaultFileParts(item.id, onRead)).parts, { type: mimeTypeForVaultRow({ type: 'image', extension: item.extension }) });
            else blob = new Blob(await readEntryParts(row, onRead), { type: mimeTypeForVaultRow({ type: 'image', extension: item.extension }) });
            if (mine !== token) return;
            url = URL.createObjectURL(blob);
            mounted = mountAudioFile(body, url, item.label || tap('js.app.tp_as_audio'), ui);
            return;
          }
          const bytes = isVault ? await vaultBytes(onRead) : await readEntryBytes(row);
          if (mine !== token) return;
          if (bytes.length > (FILE_LIMIT[kind] || Infinity)) { say(tap('js.app.too_large_open')); return; }
          if (kind === 'bytes') {
            const m = await mountBytesFile(body, bytes, nameOf, ui);
            if (mine !== token) { m.destroy(); return; }
            mounted = m; return;
          }
          if (kind === 'text') {
            const header = viewerScreen.querySelector('.editor-bar');
            const chrome = { add: (icon, title, fn) => { // the tools are icons at the right of the title bar
              const b = document.createElement('button');
              b.type = 'button'; b.className = 'icon-btn vwr-menu'; b.title = title; b.setAttribute('aria-label', title);
              b.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-${icon}"/></svg>`;
              b.onclick = () => fn(b); header.appendChild(b); return b; } };
            const m = await mountTextFile(body, bytes, `${item.label || 'file'}.${item.extension || 'txt'}`, ui, chrome);
            if (mine !== token) { m.destroy(); return; }
            mounted = m; return;
          }
          const m = await mountOfficeFile(body, kind, bytes, {
            ui, toast, startEdit,
            edit: convertExt && !canEditDoc ? {
              convert: {
                ext: convertExt,
                save: async (out) => { // the copy is a new entry with the same label, tags and description; the old viewer closes and the copy opens in the editor
                  const made = await saveConvertedCopy(item, out, convertExt, isVault);
                  toast(tap('js.app.saved_as', { name: made.name }));
                  if (close) close();
                  await openFileInArkly(made.item, isVault, { startEdit: true });
                }
              }
            } : !canEditDoc ? null : {
              save: async (out) => { await saveOfficeFile(item, out, { replace: true, isVault }); toast(tap('js.app.saved')); },
              saveCopy: async (out) => { const name = await saveOfficeFile(item, out, { replace: false, isVault }); toast(tap('js.app.saved_as', { name })); },
              reload: () => { if (mine === token && refresh) { discarding = true; refresh(); } }
            },
            setCount: (t) => { if (mine === token) document.getElementById('viewer-title').textContent = t ? `${item.label || tap('js.app.file_word')} · ${t}` : (item.label || tap('js.app.file_word')); },
            openWith: viewOnly ? () => toast(tap('js.app.not_available_in_trash')) : () => openFile(item, isVault),
            pdfCopy: viewOnly ? null : async (bytes) => { const made = await saveConvertedCopy(item, bytes, 'pdf', isVault); toast(tap('js.app.saved_as', { name: made.name })); } // a PDF copy of a presentation: a new entry, like the converted copies
          });
          if (mine !== token) { m.destroy(); return; }
          mounted = m;
          const menu = document.createElement('button'); // the Office toolbar sits behind a menu, as in the File explorer
          menu.type = 'button'; menu.className = 'vwr-act vwr-menu icon-btn'; menu.title = tap('js.app.menu'); menu.setAttribute('aria-label', tap('js.app.menu'));
          menu.innerHTML = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="2" fill="currentColor" stroke="none"/></svg>';
          menu.onclick = () => { arm(); m.toggleMenu(); };
          document.getElementById('viewer-edit-btn').parentNode.append(menu);
        } catch (err) {
          if (mine !== token) return;
          say(err && (err.office || err.notText) ? err.message : tap('js.app.cannot_show'));
          if (err && err.notText) { // not text: the byte view is the way to look (Decision 467)
            const vb = document.createElement('button'); vb.type = 'button'; vb.className = 'secondary-btn'; vb.textContent = tap('js.app.view_bytes');
            vb.onclick = async () => {
              try {
                const raw = isVault ? await vaultBytes() : await readEntryBytes(await fresh());
                if (mine !== token) return;
                viewerScreen.classList.remove('pdf-mode', 'text-mode'); viewerScreen.querySelectorAll('.vwr-menu').forEach((n) => n.remove());
                const m = await mountBytesFile(body, raw, nameOf, ui);
                if (mine !== token) { m.destroy(); return; }
                mounted = m;
              } catch { say(tap('js.app.file_unreadable'), false); }
            };
            const box = body.querySelector('.pdf-msg'); if (box) box.appendChild(vb);
          }
        }
      }
    });
    return true;
  }

  // Tapping a row opens it. Text, reminder, location, voice, image and PDF have viewers; a file opens in the phone's app.
  async function openEntry(id, isVault, known = null) {
    let item = known;
    if (!item) {
      item = isVault
        ? (getVaultIndex() || []).find((e) => e.id === id)
        : ((await db.query(`SELECT * FROM entries WHERE id=? AND deleted_at IS NULL`, [id])).values || [])[0];
    }
    if (!item) return;
    if (item.type === 'note') await openNote(item, isVault);
    else if (item.type === 'money' || (item.type === 'expense' && !isVault)) await openMoney(item, isVault);
    else if (item.type === 'reminder') await openReminder(item, isVault, swipeItems[isVault ? 'vault' : 'home'].reminder);
    else if (item.type === 'location') await openLocation(item, isVault, swipeItems[isVault ? 'vault' : 'home'].location);
    else if (item.type === 'voice') await openVoice(item, isVault, isVault ? voiceFolderItems.vault : voiceFolderItems.home);
    else if (item.type === 'image') await openImageViewer([item], 0, isVault);
    else if (item.type === 'file') {
      // No extension, or a type Arkly does not know: there is no viewer to pick, so ask how to read it, whatever the Files switch says (Decision 468).
      const ext = String(item.extension || '').replace(/^\./, '');
      if (!arklyKind(ext) && (!ext || isUnknownType(`x.${ext}`))) {
        const how = await askOpenHow(item);
        if (how === 'apps') await openFile(item, isVault);
        else if (how && !(await openFileInArkly(item, isVault, { forceKind: how }))) await openFile(item, isVault);
        return;
      }
      // Arkly's own viewer for the kinds it has, when the Files switch is on; anything else, or a switch that is off, goes to the phone's apps (Decision 333).
      if ((await metaGet('files_inapp_viewer', 'on')) === 'on' && (await openFileInArkly(item, isVault))) return;
      await openFile(item, isVault);
    }
    else if (item.type === 'pdf') {
      if ((await metaGet('pdf_inapp_viewer', 'on')) === 'on') await openPdf(item, isVault); // off: the phone's own PDF app (Decision 148)
      else await openFile(item, isVault);
    }
    else toast(tap('js.app.entry_later', { kind: typeLabelFor(item.type).toLowerCase() }));
  }

  // How to open a file that has no viewer of its own: the phone's apps, or one of Arkly's viewers, the Trash's "Open as" list (Decisions 440, 468).
  const OPEN_AS = [[tap('js.app.tp_as_text'), 'text'], [tap('js.app.tp_as_image'), 'image'], [tap('js.app.tp_as_audio'), 'audio'], [tap('js.app.tp_as_video'), 'video'], [tap('js.app.tp_as_pdf'), 'pdf'], [tap('js.app.tp_as_document'), 'docx'], [tap('js.app.tp_as_spreadsheet'), 'xlsx'], [tap('js.app.tp_as_presentation'), 'pptx'], [tap('js.app.tp_as_bytes'), 'bytes']];
  const askOpenHow = (item) => new Promise((resolve) => {
    let value = null;
    openSheet({
      title: item.label || tap('js.app.open_this_file'),
      build: (h, close) => {
        const p = document.createElement('p'); p.className = 'tp-note';
        p.textContent = item.extension ? tap('js.app.open_unknown_type') : tap('js.app.open_no_ext');
        h.appendChild(p);
        const mk = (label, v) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'secondary-btn'; b.textContent = label; b.onclick = () => { value = v; close(v); }; h.appendChild(b); };
        mk(tap('js.app.open_phone_apps'), 'apps');
        for (const [label, kind] of OPEN_AS) mk(tap('js.app.open_in_arkly', { label }), kind);
      },
      onClose: () => resolve(value)
    });
  });

  // ---- Search (Decision 146): a full-screen layer that grows out of its tile, with type filter, period and sort ----
  const searchState = { type: 'all', sort: 'default', period: 'any' };
  const SEARCH_SORTS = () => [['default', tap('js.app.sort_best')], ['new', tap('js.app.sort_newest')], ['old', tap('js.app.sort_oldest')], ['az', tap('js.app.sort_az')], ['za', tap('js.app.sort_za')], ['type', tap('js.app.sort_type')]];
  const sDate = (r) => (searchMode === 'vault' ? vSavedAt(r) : savedAt(r));
  function drawSearch() {
    const term = document.getElementById('search-input').value;
    const toolbar = document.getElementById('search-toolbar'), timeline = document.getElementById('timeline');
    if (!term) { // entries live in their folders; this list is search results only (Decision 81)
      toolbar.innerHTML = '';
      timeline.innerHTML = `<div class="empty-state">${iconSvg('search')}<strong>${escapeHtml(tap('js.app.search_empty_title'))}</strong><span>${escapeHtml(searchMode === 'vault' ? tap('js.app.search_empty_vault') : tap('js.app.search_empty_all'))}</span></div>`;
      return;
    }
    const types = typeCounts(searchRows, browseType, VAULT_TYPES);
    if (searchState.type !== 'all' && !types.some((t) => t.type === searchState.type)) searchState.type = 'all';
    toolbar.innerHTML = searchRows.length
      ? toolbarHtml({ types, total: searchRows.length, type: searchState.type, labelOf: typeLabelFor, sorts: SEARCH_SORTS(), sort: searchState.sort, periods: periods(), period: searchState.period }) : '';
    const rows = browse(searchRows, { ...searchState, dateOf: sDate, nameOf: (r) => r.label, typeOf: browseType, typeOrder: VAULT_TYPES });
    const inVault = searchMode === 'vault';
    const dated = searchState.sort === 'new' || searchState.sort === 'old'; // separators only while the list runs by date (Decision 350)
    timeline.innerHTML = groupedHtml(rows, dated ? sDate : null, (row) => entryRowHtml(inVault ? vaultRowProps(row) : {
      id: row.id, type: row.type, label: row.label, tags: row.tags, ext: row.extension, ...rowMeta(row)
    })) || emptyStateHtml('search');
    timeline.querySelectorAll('.entry-row').forEach((r) => r.addEventListener('click', async () => {
      await openEntry(r.dataset.id, inVault, rows.find((x) => x.id === r.dataset.id));
      if (inVault && privateSessionKey) renderVault();
    }));
    paintSelection();
  }
  bindToolbar(document.getElementById('search-toolbar'), searchState, drawSearch);
  document.getElementById('search-input').addEventListener('input', async (e) => {
    const term = e.target.value;
    if (searchMode === 'vault') { runVaultSearch(); return; }
    searchRows = [];
    if (term) {
      try { searchRows = await searchEntries(db, term); } catch { /* an unreadable query shows no results */ }
      await loadCurrencySymbol();
    }
    drawSearch();
  });
  document.getElementById('search-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); }); // Enter lowers the keyboard so the results are all in view
  document.getElementById('open-search-btn').addEventListener('click', (e) => {
    searchRows = [];
    Object.assign(searchState, { type: 'all', sort: 'default', period: 'any' });
    document.getElementById('search-input').value = '';
    drawSearch();
    openSearchScreen(e.currentTarget);
  });
  document.getElementById('search-close-btn').addEventListener('click', () => closeSearchScreen());

  // Auto-biometric on the app-open lock screen (Decision 56/58) — deliberately the very last
  // thing in this handler. Everything above (settings population, all button/tab wiring) is fully
  // done by the time this line runs, so there is no remaining DOMContentLoaded work left for the
  // biometric flow's own database calls to race against. The short delay on top is a buffer for
  // Android's window-focus timing (the original concern) — an estimate, not a measured value.
  // Home-screen widget links (Decision 266): read before the fingerprint offer, so an open capture is not covered by it.
  await initWidgetCapture({
    db,
    isUnlocked: () => !appLockShowing() && document.getElementById('first-run-setup')?.classList.contains('hidden'),
    beginPickerLaunch,
    toast: (m) => toast(m),
    afterSave: () => { renderMainTimeline().catch(() => {}); }
  });
  if (window.biometricUnlockAvailable && !window.arklyWidgetActive) setTimeout(() => window.tryBiometricUnlockApp(), 300);
});