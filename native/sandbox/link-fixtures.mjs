// Expected outputs from the current app's money.js and moneyui.js for LinkCheck.kt. Usage: node native/sandbox/link-fixtures.mjs <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
import * as M from '../../src/js/money.js';

// The LINKS table is read from the current app's source, so a changed table fails the check.
const src = readFileSync(new URL('../../src/js/moneyui.js', import.meta.url), 'utf8');
const links = new Function(`return ${/export const LINKS = (\{[\s\S]*?\n\});/.exec(src)[1]}`)();
const types = ['cash', 'bank', 'credit', 'prepaid', 'loan', 'finance'];
const cases = [
  { kind: 'deposit', amount: 5000, category: '', method: '', at: 1000, account: 'HDFC', counter: 'Visa', link: 'Bill Payment', person: '' },
  { kind: 'withdrawal', amount: 700, category: 'Food', method: '', at: 2000, account: 'Card', counter: 'Cash in hand', link: 'Cash advance', person: 'Ann' },
  { kind: 'deposit', amount: 100, category: '', method: '', at: 3000, account: 'HDFC', counter: '', link: 'Transfer', person: '' },
  { kind: 'deposit', amount: 100, category: '', method: '', at: 3000, account: 'HDFC', counter: 'Wallet', link: 'A very long link name over twenty', person: '' },
  { kind: 'spent', amount: 100, category: '', method: 'Cash', at: 4000, account: 'Wallet', counter: 'X', link: 'Transfer', person: 'Ravi' },
  { kind: 'deposit', amount: 250, category: '', method: '', at: 5000, account: 'HDFC', counter: 'Wallet', link: '', person: '' },
];
const out = {
  links,
  types,
  cases: cases.map((c) => { const r = M.normalize(c); return { input: c, summary: M.summary(r.value), json: JSON.parse(M.toJson(r.value)) }; }),
};
writeFileSync(process.argv[2], JSON.stringify(out));
