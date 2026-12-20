// Expected outputs from the current app's money.js and acctdetails.js for LimitCheck.kt. Usage: node native/sandbox/limit-fixtures.mjs <out.json>
import { writeFileSync } from 'node:fs';
import * as M from '../../src/js/money.js';
import { detailsOf, availableOf } from '../../src/js/acctdetails.js';

let seed = 863;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const MAX = 10_000_000_000_000;

// A limit entry as normalize builds it, valid and not.
const entries = [];
for (let n = 0; n < 200; n++) {
  const c = {
    account: pick(['Visa', ' Amex ', '', ' ', 'C'.repeat(50)]),
    to: pick([0, 1, 500000, 12345678, MAX, MAX + 1]),
    from: pick([null, null, 100, 500000]),
    reason: pick(['increased', 'decreased', 'correction', 'other', '']),
    at: 1_700_000_000_000 + n,
  };
  const r = M.normalize({ kind: 'limit', to: c.to, ...(c.from === null ? {} : { from: c.from, reason: c.reason }), account: c.account, at: c.at });
  entries.push({ ...c, ok: r.ok, json: r.ok ? JSON.parse(M.toJson(r.value)) : null });
}

// The limit in force from lists of entries: limit entries, details entries with and without a limit, other kinds, name case, ties in time.
const lists = [];
for (let n = 0; n < 300; n++) {
  const items = [];
  const count = Math.floor(rnd() * 7);
  for (let i = 0; i < count; i++) {
    const kind = pick(['limit', 'limit', 'details', 'details', 'spent', 'opening']);
    const account = pick(['Visa', 'visa', ' VISA ', 'Amex']);
    const at = 1_700_000_000_000 + Math.floor(rnd() * 4);
    if (kind === 'limit') items.push({ kind, account, at, to: pick([null, 100, 5000, 70000]) });
    else if (kind === 'details') items.push({ kind, account, at, number: '', notes: '', loanName: '', ...(rnd() < 0.5 ? { limit: pick([null, 900, 9000]) } : {}) });
    else items.push({ kind, account, at, amount: 100 });
  }
  lists.push({ items, name: pick(['Visa', 'visa ', 'Amex', 'Other']), limit: detailsOf(items, pick(['visa'])).limit });
}
// the key the lists were worked out with is fixed to 'visa'; the name is checked against it
for (const l of lists) l.limit = detailsOf(l.items, l.name.trim().toLowerCase()).limit;

const left = [];
for (let n = 0; n < 50; n++) { const limit = pick([1, 100000, MAX]), spent = pick([0, 99999, 100000, 200000, -500]); left.push({ limit, spent, left: availableOf(limit, spent) }); }
writeFileSync(process.argv[2], JSON.stringify({ entries, lists, left }));
