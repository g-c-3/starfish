// Cases for UpcomingCheck.kt, answered by the current app. Run: node native/sandbox/upcoming-fixtures.mjs out.json
import { writeFileSync } from 'node:fs';
import { openUpcoming } from '../../src/js/moneysettings.js';

let s = 892;
const rnd = (n) => { s = (s * 48271) % 2147483647; return s % n; };
const cases = Array.from({ length: 300 }, () => {
  const items = Array.from({ length: rnd(12) }, (_, n) => {
    const d = { n: String(n), kind: ['topay', 'toreceive', 'spent', 'received'][rnd(4)], amount: 100 };
    if (rnd(3)) d.due = 1000 * (1 + rnd(5)); else if (rnd(2)) d.due = 0;
    if (!rnd(4)) d.doneAt = 5000; else if (rnd(2)) d.doneAt = null;
    return d;
  });
  return { items, want: openUpcoming(items.map((details) => ({ details }))).map((e) => e.details.n).join(',') };
});
writeFileSync(process.argv[2], JSON.stringify(cases));
