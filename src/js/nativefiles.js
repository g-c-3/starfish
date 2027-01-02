// nativefiles.js — the Kotlin file engine, window.ArklyCore (Decision 989). null where it is not there (the checks, a browser).
// It writes the formats of filestore.js. Keys passed here are one file's key; the master and Vault keys stay in the page.
import { toBase64 } from './crypto.js';

const POLL_MS = 100; // the longest wait between looks; the first are short, so a small file is not held

function nativeEngine(scope = globalThis) {
  const core = scope.ArklyCore;
  if (!core || typeof core.begin !== 'function') return null;
  const key = (raw) => (raw ? toBase64(raw) : '');
  const value = (answer) => {
    if (String(answer).startsWith('ok:')) return answer.slice(3);
    throw new Error(String(answer).slice(4));
  };
  return {
    writer(path, level, keyRaw, chunkSize) {
      const id = Number(value(core.begin(path, level, key(keyRaw), chunkSize)));
      return {
        append: (bytes) => { value(core.append(id, toBase64(bytes))); },
        finish: () => { value(core.finish(id)); },
        abort: () => core.abort(id)
      };
    },
    // Writes `from` again as `to`, reads it back and compares. A failure leaves no `to`; err.source says `from` could not be read.
    async rewrite({ from, fromKey, to, level, toKey, chunkSize }, onProgress) {
      const id = core.rewrite(from, key(fromKey), to, level, key(toKey), chunkSize);
      for (let wait = 8; ; wait = Math.min(wait * 2, POLL_MS)) {
        await new Promise((r) => setTimeout(r, wait));
        const s = JSON.parse(core.state(id));
        if (!s.done) { onProgress?.(s.p); continue; }
        if (s.error) throw Object.assign(new Error(s.error), { source: !!s.source });
        onProgress?.(1);
        return;
      }
    }
  };
}

// Kotlin reads a phone backup just written (Decision 996). -> { entries, files, skipped }; null where Kotlin is not there.
async function nativeBackupCheck(name, passkey, onProgress, scope = globalThis) {
  const core = scope.ArklyCore;
  if (!core || typeof core.checkBackup !== 'function') return null;
  const id = core.checkBackup(name, passkey);
  for (let wait = 8; ; wait = Math.min(wait * 2, POLL_MS)) {
    await new Promise((r) => setTimeout(r, wait));
    const s = JSON.parse(core.state(id));
    if (!s.done) { onProgress?.(s.p); continue; }
    if (s.error) throw new Error(s.error);
    return JSON.parse(s.r);
  }
}

export { nativeEngine, nativeBackupCheck };
