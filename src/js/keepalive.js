// keepalive.js — holds Android's foreground service over long work, so it goes on after the app is left (Decisions 998, 999).
// Outside the app (the checks, a browser) nothing is held and the task just runs.
import { t } from './i18n.js';

const holders = []; // oldest first; the notification shows the first one's line
let shown = '';

function paint(work) {
  const { line, percent } = holders[0];
  const now = `${percent} ${line}`;
  if (now === shown) return;
  shown = now;
  work.progress(line, percent); // percent -1: how far is not known
}

// hold(title) -> { tell(share 0..1, line), release() }. Take it while the app is in front. The title names no item.
function hold(title, scope = globalThis) {
  const work = scope.ArklyWork;
  if (!work || typeof work.start !== 'function') return { tell() {}, release() {} };
  const me = { line: title, percent: -1 };
  holders.push(me);
  if (holders.length === 1) { shown = `-1 ${title}`; work.start(t('js.app.work_channel'), title); }
  return {
    tell(share, line = title) {
      if (!holders.includes(me)) return;
      me.line = line;
      me.percent = Number.isFinite(share) ? Math.floor(Math.max(0, Math.min(1, share)) * 100) : -1;
      paint(work);
    },
    release() {
      const at = holders.indexOf(me);
      if (at < 0) return;
      holders.splice(at, 1);
      if (holders.length === 0) work.stop(); else paint(work);
    }
  };
}

async function keepRunning(title, task, scope = globalThis) {
  const held = hold(title, scope);
  try { return await task(held.tell); } finally { held.release(); }
}

export { hold, keepRunning };
