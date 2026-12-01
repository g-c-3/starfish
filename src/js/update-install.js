// update-install.js — downloads the update from the public repo's release and hands the APK to the system installer (Decisions 164, 214).
// The download is native: Filesystem.downloadFile follows GitHub's redirect to the asset without the page's CORS rules.
// No token and no header: the release is public.
//
// Update by patch (Decision 620): when the release has a patch from the installed build, that small file is downloaded and
// window.ArklyPatch (scripts/java/ArklyPatchBridge.java) rebuilds the new APK from this install's own APK, checking its SHA-256.
// Any failure on that path falls back to the whole APK. The installer is the same in both cases.

import { Filesystem, Directory } from '@capacitor/filesystem';
import { FileOpener } from '@capacitor-community/file-opener';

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

// assetUrl: the whole APK's browser_download_url from checkForUpdate. patchUrl: its patch, or null.
// onStatus(text): plain progress text. Resolves 'patch' or 'full'. Throws an Error with a plain message.
async function downloadAndInstallUpdate({
  assetUrl, patchUrl = null, onStatus = () => {},
  bridge = (typeof window !== 'undefined' ? window.ArklyPatch : null),
  wait = (ms) => new Promise((r) => setTimeout(r, ms))
}) {
  await freshUpdateDir();
  let how = 'full';
  if (patchUrl) {
    onStatus('Downloading the small update…');
    if (await buildFromPatch(patchUrl, bridge, wait)) how = 'patch';
    else {
      onStatus('Small update not usable. Downloading the full update…');
      await freshUpdateDir();
    }
  }
  if (how === 'full') {
    try {
      await Filesystem.downloadFile({ url: assetUrl, path: APK_PATH, directory: Directory.Cache });
    } catch (err) {
      throw new Error(`Download failed: ${err?.message || err}`);
    }
  }
  try {
    const { uri } = await Filesystem.getUri({ path: APK_PATH, directory: Directory.Cache });
    await FileOpener.open({ filePath: uri, contentType: APK_MIME, openWithDefault: true });
  } catch (err) {
    throw new Error(`Could not open the installer: ${err?.message || err}`);
  }
  return how;
}

export { downloadAndInstallUpdate, purgeUpdateDownload };
