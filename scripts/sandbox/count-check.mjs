// Count this toward: bank, credit card and prepaid card are separate choices (Decision 749). Needs jsdom.
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
const root = new URL('../../src/', import.meta.url);
const dom = new JSDOM(fs.readFileSync(new URL('index.html', root), 'utf8'));
Object.assign(globalThis, { window: dom.window, document: dom.window.document });
const { askCount } = await import(new URL('js/moneyui.js', root));
const wait = () => new Promise((r) => setTimeout(r, 5));
const items = ['bank:SBI', 'credit:Visa', 'credit:Amex', 'prepaid:Travel', 'loan:Car'].map((x) => { const [acctType, account] = x.split(':'); return { kind: 'opening', amount: 100, account, acctType, at: 1 }; });
const buttons = () => [...document.querySelectorAll('#count-dialog button')].filter((b) => !b.closest('.hidden') || b.closest('.hidden').id === 'count-dialog');
const tap = async (text) => { const b = buttons().find((x) => x.textContent.trim() === text); if (!b) throw new Error(`no ${text}: ${buttons().map((x) => x.textContent.trim())}`); b.click(); await wait(); };
const p = askCount({ value: { kind: 'spent', amount: 5000, method: '' }, items });
await wait();
const first = buttons().map((b) => b.textContent.trim()).filter((t) => ['Cash in hand', 'Bank account', 'Credit card', 'Prepaid card', "Don't count"].includes(t));
await tap('Credit card'); await tap('Visa');
const r = await p;
const ok = first.length === 5 && r.value.account === 'Visa';
console.log(ok ? 'ALL PASSED' : `FAILED ${JSON.stringify([first, r])}`);
process.exit(ok ? 0 : 1);
