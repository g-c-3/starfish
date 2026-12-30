// update-install.js — downloads the update from the public repo's release and hands the APK to the system installer (Decisions 164, 214).
// The download is native: Filesystem.downloadFile follows GitHub's redirect to the asset without the page's CORS rules.
// No token and no header: the release is public.
//
// Update by patch (Decision 620): when the release has a patch from the installed build, that small file is downloaded and
// window.ArklyPatch (scripts/java/ArklyPatchBridge.java) rebuilds the new APK from this install's own APK, checking its SHA-256.
// Any failure on that path falls back to the whole APK. The installer is the same in both cases.
// The status and error texts are table texts (Decision 661); the cause is slotted as {message}.

import { Filesystem, Directory } from '@capacitor/filesystem';
import { FileOpener } from '@capacitor-community/file-opener';
import { t as tui } from './i18n.js';

const DIR = 'update';
const APK_MIME = 'application/vnd.android.package-archive';
const APK_PATH = `${DIR}/arkly-update.apk`;
const PATCH_PATH = `${DIR}/arkly-update.patch`;
const PATCH_WAIT_MS = 120000;

async function purgeUpdateDownload() {
  try { await Filesystem.rmdir({ path: DIR, directory: Directory.Cache, recursive: true }); }
  catch { /* nothing to remove */ }
}

// downloadFile opens the target directly and ignores `recursive` (plugin 6.0.4), so the folder must exist first.
async function freshUpdateDir() {
  await purgeUpdateDownload();
  try { await Filesystem.mkdir({ path: DIR, directory: Directory.Cache, recursive: true }); }
  catch { /* already there */ }
}

// Downloads the patch and has the native bridge build the APK. Resolves true when cache/update/arkly-update.apk is ready.
async function buildFromPatch(patchUrl, bridge, wait) {
  try {
    if (!bridge || typeof bridge.supported !== 'function' || !bridge.supported()) return false;
    await Filesystem.downloadFile({ url: patchUrl, path: PATCH_PATH, directory: Directory.Cache });
    if (!bridge.start()) return false;
    const until = Date.now() + PATCH_WAIT_MS;
    while (Date.now() < until) {
      await wait(250);
      let s;
      try { s = JSON.parse(bridge.status()); } catch { return false; }
      if (s.state === 'done') return true;
      if (s.state === 'error') return false;
    }
    return false;
  } catch {
    return false;
  }
}

async function installBySession(installer, wait) {
  try {
    if (!installer || !installer.supported() || !installer.start()) return false;
    for (;;) {
      const s = installer.status();
      if (s === 'done') return true;
      if (s !== 'running') return false;
      await wait(250);
    }
  } catch {
    return false;
  }
}

// assetUrl: the whole APK's browser_download_url from checkForUpdate. patchUrl: its patch, or null.
// onStatus(text): plain progress text. Resolves 'patch' or 'full'. Throws an Error with a plain message.
async function downloadAndInstallUpdate({
  assetUrl, patchUrl = null, onStatus = () => {},
  bridge = (typeof window !== 'undefined' ? window.ArklyPatch : null),
  installer = (typeof window !== 'undefined' ? window.ArklyInstall : null),
  wait = (ms) => new Promise((r) => setTimeout(r, ms))
}) {
  await freshUpdateDir();
  let how = 'full';
  if (patchUrl) {
    onStatus(tui('js.updateinstall.small'));
    if (await buildFromPatch(patchUrl, bridge, wait)) how = 'patch';
    else {
      onStatus(tui('js.updateinstall.small_failed'));
      await freshUpdateDir();
    }
  }
  if (how === 'full') {
    try {
      await Filesystem.downloadFile({ url: assetUrl, path: APK_PATH, directory: Directory.Cache });
    } catch (err) {
      throw new Error(tui('js.updateinstall.download_failed', { message: err?.message || err }));
    }
  }
  // Android 14 and later: an install session keeps "Full-screen alarms" on (Decision 977). Any failure opens the file as before.
  if (await installBySession(installer, wait)) return how;
  try {
    const { uri } = await Filesystem.getUri({ path: APK_PATH, directory: Directory.Cache });
    await FileOpener.open({ filePath: uri, contentType: APK_MIME, openWithDefault: true });
  } catch (err) {
    throw new Error(tui('js.updateinstall.installer_failed', { message: err?.message || err }));
  }
  return how;
}

export { downloadAndInstallUpdate, purgeUpdateDownload };
