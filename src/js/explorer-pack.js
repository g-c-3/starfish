// explorer-pack.js — compress files and folders in the File explorer (Decision 295). The work is native (window.ArklyPack,
// scripts/java/ArklyPackBridge.java, written into the app by scripts/patch-archive.js); this file starts the job, polls it and words
// the outcome. Nothing is sent anywhere.

import { keepRunning } from './keepalive.js';
import { t as tk, tn as tkn } from './i18n.js';

export const FORMATS = [
  { id: 'zip', label: 'ZIP', password: true },
  { id: '7z', label: '7z', password: false },
];
export const LEVELS = [ // the words are read when used, so the language in force then applies
  { id: 1, get label() { return tk('js.explorerpack.level_fastest'); }, get hint() { return tk('js.explorerpack.level_fastest_hint'); } },
  { id: 2, get label() { return tk('js.explorerpack.level_standard'); }, get hint() { return tk('js.explorerpack.level_standard_hint'); } },
  { id: 3, get label() { return tk('js.explorerpack.level_best'); }, get hint() { return tk('js.explorerpack.level_best_hint'); } },
];

// The archive's name (without ending): the item's own name for one item, else the folder's name.
export function packBaseName(items, folderName) {
  if (items.length === 1) {
    const { name, isDir } = items[0];
    const dot = name.lastIndexOf('.');
    return isDir || dot <= 0 ? name : name.slice(0, dot);
  }
  return folderName || tk('js.explorerpack.archive_name');
}

// Starts a job and polls it. Returns { cancel(), done }; done resolves with the final status:
// { state: 'done' | 'error' | 'cancelled', code, message, files, total, skipped, bytes, bytesTotal, current, dest }.
export function startPack(bridge, dir, baseName, { format = 'zip', level = 2, password = '', paths, onProgress = () => {}, pollMs = 300, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let id = '';
  try { id = bridge.start(dir, baseName, format, level, password, paths.map((p) => encodeURIComponent(p)).join(',')); } catch { id = ''; }
  if (!id) return { cancel() {}, done: Promise.resolve({ state: 'error', code: 'busy', message: tk('js.explorerpack.busy') }) };
  // It goes on if the app is left (Decision 999).
  const done = keepRunning(tk('js.app.work_pack'), async (tell) => {
      for (;;) {
        await wait(pollMs);
        let s;
        try { s = JSON.parse(bridge.status(id)); } catch { s = { state: 'error', code: 'io', message: tk('js.explorerpack.no_answer') }; }
        if (s.state !== 'running') { try { bridge.release(id); } catch { /* nothing to release */ } return s; }
        tell(s.bytes / s.bytesTotal);
        onProgress(s);
      }
  });
  return {
    cancel() { try { bridge.cancel(id); } catch { /* already finished */ } },
    pause() { try { bridge.pause?.(id); } catch { /* a build without Pause */ } }, // Decision 449
    resume() { try { bridge.resume?.(id); } catch { /* a build without Pause */ } },
    done,
  };
}

// One line for a finished job. `size`: the formatted size of the new archive, or ''.
export function packResultText(r, size = '') {
  if (r.state === 'cancelled') return tk('js.explorerpack.cancelled');
  if (r.state === 'error') {
    if (r.code === 'space') return tk('js.explorerpack.no_space');
    return tk('js.explorerpack.failed', { message: r.message || tk('js.explorerpack.write_failed') });
  }
  const name = r.dest ? r.dest.split('/').pop() : '';
  const made = size ? tkn('js.explorerpack.created_size', r.files, { name, size }) : tkn('js.explorerpack.created', r.files, { name });
  return r.skipped ? `${made} ${tkn('js.explorerpack.left_out', r.skipped)}` : made;
}
