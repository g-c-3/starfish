// Expected outputs from the current app's money.js for MoneyCheck.kt. Usage: node native/sandbox/money-fixtures.mjs <out.json>
import { writeFileSync } from 'node:fs';
import * as M from '../../src/js/money.js';

const amounts = ['12', '12.5', '12,50', '1,234.50', '1.234,50', '1 234', '0', '0.00', 'abc', '', '1.234', '100000000000.00', '100000000000.01', '5.', '.5', '1234567.89', '7,5', '12.345'];
const cases = [
  { kind: 'spent', amount: 12550, category: 'Food', method: 'Cash', person: 'Ravi', at: 1000 },
  { kind: 'received', amount: 100, category: '', method: '', person: '', at: 2000 },
  { kind: 'topay', amount: 123456789, category: 'Rent', method: 'UPI', person: 'Asha', at: 3000, due: 5000 },
  { kind: 'toreceive', amount: 99, category: '', method: '', person: '', at: 4000, due: 6000 },
];
const out = {
  amounts: amounts.map((text) => ({ text, minor: (() => { const r = M.parseAmount(text); return r.ok ? r.minor : null; })() })),
  cases: cases.map((c) => { const r = M.normalize(c); return { input: c, summary: M.summary(r.value), json: JSON.parse(M.toJson(r.value)) }; }),
};
writeFileSync(process.argv[2], JSON.stringify(out));
