// explorer-ops.js — copy and move in the File explorer (Decision 222). The work is native (window.ArklyFileOps,
// scripts/java/ArklyFileOpsBridge.java, written into the app by scripts/patch-fileops.js); this file starts the job, polls it,
// checks a destination before it is offered and words the outcome. Nothing is sent anywhere.
// Words come from the string table (Decision 629). The native job's own message (status.message) is still English, written in Java.
import { keepRunning } from './keepalive.js';
import { t, tn } from './i18n.js';

const parentOf = (p) => { const i = p.replace(/\/+$/, '').lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); };
// Whole keys per operation, written out so the table check sees them.
const K = {
  copy: { cancelledSome: 'js.explorerops.cancelled_some.copy', done: 'js.explorerops.done.copy', failed: 'js.explorerops.failed.copy', failedWhy: 'js.explorerops.failed_why.copy' },
  move: { cancelledSome: 'js.explorerops.cancelled_some.move', done: 'js.explorerops.done.move', failed: 'js.explorerops.failed.move', failedWhy: 'js.explorerops.failed_why.move' }
};

// Starts a job and polls it. `policy` ('rename' | 'replace') says what to do with a name that is already taken; without it the
// native default (a number) applies. Returns { cancel(), done }; done resolves with the final status:
// { state: 'done' | 'error' | 'cancelled', code, message, items, total, failed, skipped, bytes, bytesTotal }.
export function startOps(bridge, op, destDir, paths, { policy = null, onProgress = () => {}, pollMs = 300, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let id = '';
  const csv = paths.map((p) => encodeURIComponent(p)).join(',');
  try { id = policy ? bridge.startWith(op, destDir, csv, policy) : bridge.start(op, destDir, csv); } catch { id = ''; }
  if (!id) return { cancel() {}, done: Promise.resolve({ state: 'error', code: 'busy', message: t('js.explorerops.busy') }) };
  // It goes on if the app is left (Decision 999).
  const done = keepRunning(t(op === 'move' ? 'js.app.work_move' : 'js.app.work_copy'), async (tell) => {
      for (;;) {
        await wait(pollMs);
        let s;
        try { s = JSON.parse(bridge.status(id)); } catch { s = { state: 'error', code: 'io', message: t('js.explorerops.no_answer') }; }
        if (s.state !== 'running') { try { bridge.release(id); } catch { /* nothing to release */ } return s; }
        tell(s.bytes / s.bytesTotal);
        onProgress(s);
      }
  });
  return { cancel() { try { bridge.cancel(id); } catch { /* already finished */ } }, done };
}

// Why a folder cannot be the destination for these sources, or '' when it can. sources: [{ path, name, isDir }].
export function destProblem(op, dest, sources) {
  if (dest.split('/').includes('.arkly-trash')) return t('js.explorerops.into_trash');
  for (const s of sources) {
    if (s.isDir && (dest === s.path || dest.startsWith(`${s.path}/`))) return t('js.explorerops.into_itself', { name: s.name });
  }
  if (op === 'move' && sources.every((s) => parentOf(s.path) === dest)) return t('js.explorerops.same_folder');
  return '';
}

// One line for the outcome of a finished job.
export function resultText(op, r) {
  const k = K[op === 'copy' ? 'copy' : 'move'];
  if (r.state === 'cancelled') return r.items ? tn(k.cancelledSome, r.items) : t('js.explorerops.cancelled_none');
  if (r.state === 'error') return r.code === 'space' ? t('js.explorerops.no_space') : (r.message || t('js.explorerops.job_failed'));
  const parts = [tn(k.done, r.items)];
  if (r.failed) parts.push(r.message ? t(k.failedWhy, { n: r.failed, why: r.message.replace(/\.$/, '') }) : t(k.failed, { n: r.failed }));
  if (r.skipped) parts.push(tn('js.explorerops.skipped', r.skipped));
  return parts.join(' ');
}

// Which sources meet an entry of the same name (ignoring case) in the destination listing. `entries`: [{ name, isDir, size, mtime }].
// A copy beside its own original is not a clash: it simply gets a number. Returns { clashes: [{ src, existing }], clean: [src] }.
export function findConflicts(op, dest, sources, entries) {
  const byName = new Map(entries.map((e) => [e.name.toLowerCase(), e]));
  const clashes = [], clean = [];
  for (const src of sources) {
    const existing = byName.get(src.name.toLowerCase());
    if (existing && !(op === 'copy' && parentOf(src.path) === dest)) clashes.push({ src, existing }); else clean.push(src);
  }
  return { clashes, clean };
}

// A file may replace a file; a folder is never replaced and never replaces anything.
export const canReplace = (src, existing) => !src.isDir && !existing.isDir;
