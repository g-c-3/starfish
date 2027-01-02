// keepalive.js — holds Android's foreground service over a long job, so it goes on after the app is left (Decision 998).
// Outside the app (the checks, a browser) the task just runs.

let holders = 0;

// task(tell): tell(line, share 0..1) words the notification. Start it while the app is in front.
async function keepRunning(channel, title, task, scope = globalThis) {
  const work = scope.ArklyWork;
  if (!work || typeof work.start !== 'function') return task(() => {});
  let last = '';
  const tell = (line, share) => {
    const percent = Math.floor(share * 100);
    const now = `${percent} ${line}`;
    if (now === last) return;
    last = now;
    work.progress(line, percent);
  };
  holders += 1;
  work.start(channel, title);
  try {
    return await task(tell);
  } finally {
    holders -= 1;
    if (holders === 0) work.stop();
  }
}

export { keepRunning };
