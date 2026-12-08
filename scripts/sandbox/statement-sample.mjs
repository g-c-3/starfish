// statement-sample.mjs — builds sample entries for every section, a statement from them (statement.js, statementpdf.js) and writes the PDF.
// Needs pdf-lib. Usage, from the repo root: node scripts/sandbox/statement-sample.mjs <out.pdf> [month|year|range|empty]
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
const root = process.cwd();
const imp = (f) => import(pathToFileURL(path.join(root, 'src/js', f)));
const M = await imp('money.js'), S = await imp('statement.js'), P = await imp('statementpdf.js');
export const NOW = new Date(2026, 11, 8, 12, 0).getTime();
const at = (y, m, d, h = 10) => new Date(y, m, d, h, 30).getTime();
const n = (o) => M.normalize({ at: NOW, ...o }, NOW).value;
export const notes = new Map();
const mk = (o, note) => { const d = n(o); if (note) notes.set(d, note); return d; };
export const items = [
  mk({ kind: 'spent', amount: 124550, category: 'Groceries, Home', method: 'Cash + UPI', splits: [{ method: 'Cash', amount: 50000 }, { method: 'UPI', amount: 74550 }], at: at(2026, 3, 4) }, 'Weekly shopping, split between the wallet and the phone'),
  mk({ kind: 'spent', amount: 3200000, category: 'Rent', method: 'IMPS', at: at(2026, 3, 1) }, 'April rent'),
  mk({ kind: 'spent', amount: 89900, category: 'Fuel, Car', method: 'Credit Card', at: at(2026, 4, 12) }),
  mk({ kind: 'spent', amount: 2499900, category: 'Electronics, Gift', method: 'Debit Card + Credit Card', splits: [{ method: 'Debit Card', amount: 1000000 }, { method: 'Credit Card', amount: 1499900 }], at: at(2026, 5, 20) }, 'Birthday gift: a very long note to show how the text wraps inside the details column without cutting anything off at the end of the line'),
  mk({ kind: 'received', amount: 8500000, category: 'Salary', method: 'NEFT', at: at(2026, 4, 1) }, 'May salary'),
  mk({ kind: 'received', amount: 1200000, category: 'Freelance', method: 'UPI', at: at(2026, 7, 15) }),
  mk({ kind: 'spent', amount: 45000, category: 'Food', method: 'UPI', at: at(2026, 7, 16) }),
  mk({ kind: 'spent', amount: 1810000, category: 'Insurance', method: 'RTGS', at: at(2026, 10, 2) }),
  mk({ kind: 'deposit', amount: 5000000, via: 'cheque', method: 'Cash', at: at(2026, 4, 3) }, 'Cheque no. 004512'),
  mk({ kind: 'deposit', amount: 1000000, via: 'challan', method: 'Cash', at: at(2026, 8, 9) }),
  mk({ kind: 'withdrawal', amount: 1000000, via: 'atm', method: 'Debit Card', at: at(2026, 5, 6) }),
  mk({ kind: 'withdrawal', amount: 4500000, via: 'draft', method: 'Cash', at: at(2026, 9, 18) }, 'Demand draft for the course fee'),
  mk({ kind: 'lent', amount: 1500000, person: 'Ravi Kumar', method: 'UPI', due: at(2026, 8, 30), repayments: [{ amount: 500000, at: at(2026, 6, 15), method: 'UPI', note: 'First part' }, { amount: 400000, at: at(2026, 9, 2), method: 'Cash', note: '' }], at: at(2026, 5, 2) }, 'For the house deposit'),
  mk({ kind: 'borrowed', amount: 2000000, person: 'Meera', method: 'IMPS', due: at(2027, 1, 31), repayments: [{ amount: 2000000, at: at(2026, 10, 20), method: 'IMPS', note: 'Cleared' }], at: at(2026, 8, 5) }),
  mk({ kind: 'topay', amount: 125000, person: 'Electricity board', category: 'Bills', method: 'UPI', due: at(2026, 11, 3), at: at(2026, 10, 25) }, 'Bill for November'),
  mk({ kind: 'topay', amount: 3200000, person: 'Landlord', category: 'Rent', method: 'IMPS', due: at(2026, 11, 20), at: at(2026, 10, 25) }),
  mk({ kind: 'topay', amount: 99900, person: 'Streaming', category: 'Subscription', method: 'Credit Card', due: at(2026, 10, 10), doneAt: at(2026, 10, 9), at: at(2026, 9, 25) }),
  mk({ kind: 'toreceive', amount: 600000, person: 'Client A', category: 'Freelance', method: 'NEFT', due: at(2026, 11, 28), at: at(2026, 10, 25) }, 'Invoice 118'),
];
const fmtDate = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
export const opts = (label) => ({ label, code: 'INR', amt: (x) => M.formatPlain(x, true), date: fmtDate, dateTime: (ms) => `${fmtDate(ms)}, ${new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`,
  kind: (k) => M.KIND_LABELS[k], via: (v) => (M.VIA_LABELS[v] || v), status: (d) => M.STATUS_LABELS[M.status(d, NOW)] || '', remaining: M.remaining, notes, generated: NOW, title: 'Money statement' });
if (process.argv[2]) {
  const mode = process.argv[3] || 'year';
  const period = mode === 'month' ? { type: 'month', y: 2026, m: 3 } : mode === 'range' ? { type: 'range', from: at(2026, 4, 1), to: at(2026, 7, 31) } : mode === 'all' ? { type: 'all' } : { type: 'year', y: 2026, startMonth: 3 };
  const model = S.buildStatement(mode === 'empty' ? [] : items, period, { now: NOW });
  const label = model.range.label || `${fmtDate(model.range.start)} to ${fmtDate(model.range.end - 86400000)}`;
  fs.writeFileSync(process.argv[2], await P.drawStatement(model, opts(label)));
  console.log('wrote', process.argv[2], mode, 'entries', model.count);
}
