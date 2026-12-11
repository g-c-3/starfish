// Money statement: which entries fall in a period and what they add up to (Decision 708). Pure functions: no database, no DOM, no network.
// Input is the list of details objects of money.js (Home or Vault, never mixed); output is a plain model that statementpdf.js draws.

import { shownName } from './acctdetails.js';
import { isLoan, isUpcoming, isBank, isBook, repaid, remaining, status, splitMethods, BANK_VIA } from './money.js';
import { accountsOf, ledger, describeLine, effectsOf } from './balance.js';

const startOfDay = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const UNSPECIFIED = 'Not stated';

// period: { type: 'range', from, to } (two times, both days included), { type: 'month', y, m }, { type: 'year', y, startMonth }
// (startMonth 0 is the calendar year; 3 is April to March, named by the year it starts in), or { type: 'all' } (from the oldest entry to the later of today and the newest, so Upcoming entries due ahead are in).
export function periodRange(period, now = Date.now(), first = now, last = now) {
  const p = period || { type: 'all' };
  if (p.type === 'month') {
    const s = new Date(p.y, p.m, 1);
    return { start: s.getTime(), end: new Date(p.y, p.m + 1, 1).getTime(), label: `${MONTHS[s.getMonth()]} ${s.getFullYear()}` };
  }
  if (p.type === 'year') {
    const sm = Number.isInteger(p.startMonth) ? p.startMonth : 0;
    const s = new Date(p.y, sm, 1), e = new Date(p.y + 1, sm, 1);
    const last = new Date(e.getFullYear(), e.getMonth() - 1, 1);
    const label = sm === 0 ? `${p.y}` : `${MONTHS[sm]} ${p.y} to ${MONTHS[last.getMonth()]} ${last.getFullYear()}`;
    return { start: s.getTime(), end: e.getTime(), label };
  }
  if (p.type === 'range') {
    const a = startOfDay(Math.min(p.from, p.to)), b = startOfDay(Math.max(p.from, p.to)) + 86400000;
    return { start: a, end: b, label: null };
  }
  const a = startOfDay(first);
  return { start: a, end: startOfDay(Math.max(now, last)) + 86400000, label: null };
}

// The accounting year that holds a time, for the "this year" choices: the year it starts in.
export function accountingYearOf(ms, startMonth) {
  const d = new Date(ms);
  return d.getMonth() >= startMonth ? d.getFullYear() : d.getFullYear() - 1;
}

// The time an entry is listed under: Upcoming by its due day, the rest by their date.
export const timeOf = (d) => (isUpcoming(d) ? d.due : d.at);

// How one entry was paid: its parts, each with an amount. An entry with no split has one part of the whole amount.
export function partsOf(d) {
  if (Array.isArray(d.splits) && d.splits.length) return d.splits.map((s) => ({ method: s.method || UNSPECIFIED, amount: s.amount }));
  return [{ method: d.method || UNSPECIFIED, amount: d.amount }];
}
export const tagsOf = (d) => String(d.category || '').split(',').map((t) => t.trim()).filter(Boolean);

const add = (map, key, n) => map.set(key, (map.get(key) || 0) + n);
const rank = (map) => [...map.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).map(([name, amount]) => ({ name, amount }));
const byTime = (a, b) => timeOf(a) - timeOf(b) || a.at - b.at;

// Builds the statement model. now is the day Upcoming status is read on.
export function buildStatement(items, period, { now = Date.now() } = {}) {
  const list = (items || []).filter((d) => d && !isBook(d)); // an Opening balance and a Balance correction are not payments (Decisions 711, 717)
  const first = list.length ? Math.min(...list.map(timeOf)) : now;
  const last = list.length ? Math.max(...list.map(timeOf)) : now;
  const range = periodRange(period, now, first, last);
  const inRange = list.filter((d) => { const t = timeOf(d); return t >= range.start && t < range.end; }).sort(byTime);
  const sec = { payment: [], bank: [], loan: [], upcoming: [] };
  for (const d of inRange) {
    if (isUpcoming(d)) sec.upcoming.push(d); else if (isBank(d)) sec.bank.push(d); else if (isLoan(d)) sec.loan.push(d); else sec.payment.push(d);
  }
  const sum = (arr, kind) => arr.filter((d) => d.kind === kind).reduce((n, d) => n + d.amount, 0);

  // Payment
  const spent = sum(sec.payment, 'spent'), received = sum(sec.payment, 'received');
  const payTags = new Map(), payMethods = new Map(), recMethods = new Map();
  for (const d of sec.payment) {
    for (const t of tagsOf(d)) add(payTags, t, d.amount);
    for (const p of partsOf(d)) add(d.kind === 'spent' ? payMethods : recMethods, p.method, p.amount);
  }
  // Bank
  const deposits = sum(sec.bank, 'deposit'), withdrawals = sum(sec.bank, 'withdrawal');
  const viaIn = new Map(), viaOut = new Map();
  for (const d of sec.bank) add(d.kind === 'deposit' ? viaIn : viaOut, d.via || UNSPECIFIED, d.amount);
  // Loan: repayments are counted by their own date, inside the period.
  const lent = sum(sec.loan, 'lent'), borrowed = sum(sec.loan, 'borrowed');
  let repaidToYou = 0, repaidByYou = 0;
  for (const d of list.filter(isLoan)) {
    for (const r of d.repayments || []) {
      if (r.at < range.start || r.at >= range.end) continue;
      if (d.kind === 'lent') repaidToYou += r.amount; else repaidByYou += r.amount;
    }
  }
  const owedToYou = sec.loan.filter((d) => d.kind === 'lent').reduce((n, d) => n + remaining(d), 0);
  const youOwe = sec.loan.filter((d) => d.kind === 'borrowed').reduce((n, d) => n + remaining(d), 0);
  // Upcoming
  const up = (kind) => {
    const a = sec.upcoming.filter((d) => d.kind === kind);
    const by = (st) => a.filter((d) => status(d, now) === st).reduce((n, d) => n + d.amount, 0);
    return { total: a.reduce((n, d) => n + d.amount, 0), open: by('open'), overdue: by('overdue'), done: by('done'), count: a.length };
  };
  const toPay = up('topay'), toReceive = up('toreceive');

  // Month by month, when the period is longer than a month.
  const months = [];
  const span = new Date(range.end - 1);
  const s0 = new Date(range.start);
  if ((span.getFullYear() - s0.getFullYear()) * 12 + span.getMonth() - s0.getMonth() >= 1) {
    for (let y = s0.getFullYear(), m = s0.getMonth(); y < span.getFullYear() || (y === span.getFullYear() && m <= span.getMonth()); m++) {
      if (m > 11) { m = 0; y++; }
      const lo = new Date(y, m, 1).getTime(), hi = new Date(y, m + 1, 1).getTime();
      const inM = (arr, k) => arr.filter((d) => timeOf(d) >= lo && timeOf(d) < hi && d.kind === k).reduce((n, d) => n + d.amount, 0);
      const row = { y, m, label: `${MONTHS[m]} ${y}`, spent: inM(sec.payment, 'spent'), received: inM(sec.payment, 'received'), deposit: inM(sec.bank, 'deposit'), withdrawal: inM(sec.bank, 'withdrawal'),
        lent: inM(sec.loan, 'lent'), borrowed: inM(sec.loan, 'borrowed'), topay: inM(sec.upcoming, 'topay'), toreceive: inM(sec.upcoming, 'toreceive') };
      row.count = [...sec.payment, ...sec.bank, ...sec.loan, ...sec.upcoming].filter((d) => timeOf(d) >= lo && timeOf(d) < hi).length;
      months.push(row);
      if (y === span.getFullYear() && m === span.getMonth()) break;
    }
  }

  // The account books of the period (Decision 717): for each account, its opening, every movement with the balance after it, and its closing.
  const accounts = [];
  for (const key of accountsOf(items || []).keys()) {
    const L = ledger(items || [], key, { from: range.start, until: range.end });
    if (!L || (!L.count && !L.open)) continue;
    accounts.push({
      key, name: L.account.name, label: shownName(L.account.name, L.account.details?.number), type: L.account.type, open: L.open, in: L.in, out: L.out, close: L.close, count: L.count,
      lines: L.lines.map((l) => ({ at: l.at, delta: l.delta, balance: l.balance, kind: l.kind, ...describeLine(l), ...(l.kind === 'adjust' && Number.isInteger(l.entry.from) ? { from: l.entry.from, to: l.entry.to } : {}) })),
    });
  }
  const order = { cash: 0, bank: 1, credit: 2, prepaid: 3, loan: 4, finance: 5 };
  accounts.sort((x, y) => order[x.type] - order[y.type] || x.name.localeCompare(y.name));
  let unassigned = 0;
  for (const d of list) for (const e of effectsOf(d)) if (!e.account && e.at >= range.start && e.at < range.end) unassigned++;
  return {
    range, now, count: inRange.length, sections: sec,
    accounts, unassigned,
    payment: { spent, received, net: received - spent, tags: rank(payTags), spentBy: rank(payMethods), receivedBy: rank(recMethods) },
    bank: { deposits, withdrawals, net: deposits - withdrawals, depositsVia: rank(viaIn), withdrawalsVia: rank(viaOut), viaOrder: BANK_VIA },
    loan: { lent, borrowed, repaidToYou, repaidByYou, owedToYou, youOwe },
    upcoming: { toPay, toReceive },
    months,
    // One row per section for the summary: what came in, what went out, and the entries behind them.
    summary: [
      { id: 'payment', in: received, out: spent, count: sec.payment.length },
      { id: 'bank', in: deposits, out: withdrawals, count: sec.bank.length },
      { id: 'loan', in: borrowed, out: lent, count: sec.loan.length },
      { id: 'upcoming', in: toReceive.total, out: toPay.total, count: sec.upcoming.length },
    ].map((r) => ({ ...r, net: r.in - r.out })),
  };
}

// The check printed on the last page: every section's listed rows add up to its summary row.
export function tallyCheck(model) {
  const s = model.sections;
  const tot = (arr, k) => arr.filter((d) => d.kind === k).reduce((n, d) => n + d.amount, 0);
  const rows = [
    ['payment', tot(s.payment, 'received'), tot(s.payment, 'spent')], ['bank', tot(s.bank, 'deposit'), tot(s.bank, 'withdrawal')],
    ['loan', tot(s.loan, 'borrowed'), tot(s.loan, 'lent')], ['upcoming', tot(s.upcoming, 'toreceive'), tot(s.upcoming, 'topay')],
  ];
  return rows.every(([id, i, o]) => { const r = model.summary.find((x) => x.id === id); return r.in === i && r.out === o; })
    && model.summary.reduce((n, r) => n + r.count, 0) === model.count
    && (model.accounts || []).every((a) => a.open + a.in - a.out === a.close && a.lines.every((l, i) => l.balance === (i ? a.lines[i - 1].balance : a.open) + l.delta));
}
