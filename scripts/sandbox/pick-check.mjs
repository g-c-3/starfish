// A payment method allows only its own kind of account (Decision 751). Needs jsdom.
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
const dom = new JSDOM(fs.readFileSync(new URL('../../src/index.html', import.meta.url), 'utf8'));
globalThis.CSS = { escape: (v) => v };
Object.assign(globalThis, { window: dom.window, document: dom.window.document });
const { accountsFor, openMoneyForm } = await import('../../src/js/moneyui.js');
const items = ['bank:SBI', 'credit:Visa', 'prepaid:Travel', 'loan:Car', 'finance:Ravi'].map((x) => { const [acctType, account] = x.split(':'); return { kind: 'opening', amount: 100, account, acctType, at: 1 }; });
const got = ['Cash', 'UPI', 'NEFT', 'Credit Card', 'Prepaid Card'].map((m) => accountsFor(m, items).map((a) => a.name).join());
const want = ['Cash in hand', 'SBI', 'SBI', 'Visa', 'Travel'];
const $ = (id) => document.getElementById(id), wait = () => new Promise((r) => setTimeout(r, 5));
const form = openMoneyForm({ items }); await wait();
// A person can only tap what is shown: no hidden ancestor.
const seen = (id) => !$(id).closest('.hidden');
got.push(`new entry shows method and account: ${seen('mf-method-btn')} ${seen('mf-account-btn')}`); want.push('new entry shows method and account: true true');
const tapShown = (id) => { if (!seen(id)) throw new Error(`${id} is hidden`); $(id).click(); };
$('mf-amount').value = '12';
const tile = (t) => [...$('pick-grid').querySelectorAll('button')].find((b) => b.textContent === t).click();
const before = [$('mf-method-btn').classList.contains('hidden'), $('mf-account-btn').disabled];
tapShown('mf-method-btn'); tile('Credit Card');
got.push(JSON.stringify([before, $('mf-account-btn').textContent])); want.push(JSON.stringify([[false, true], 'Visa']));
$('mf-continue-btn').click();
const out = await Promise.race([form, wait().then(() => null)]);
got.push(JSON.stringify(out && out.value ? [out.value.method, out.value.account] : out && [out.method, out.account])); want.push(JSON.stringify(['Credit Card', 'Visa']));
const B = await import('../../src/js/balance.js');
const run = async (received, method, account, from) => {
  const f = openMoneyForm({ items }); await wait();
  $('mf-amount').value = '1';
  if (received) [...document.querySelectorAll('#money-dialog button')].find((b) => b.textContent.trim() === 'Received').click();
  tapShown('mf-method-btn'); tile(method);
  if (account) { tapShown('mf-account-btn'); tile(account); }
  if (from) { tapShown('mf-from-btn'); tile(from); }
  $('mf-continue-btn').click(); await wait();
  const r = await Promise.race([f, wait().then(() => null)]);
  const v = r && (r.value || r);
  if (!v) return null;
  const bal = Object.fromEntries(B.balances([...items, { ...v, at: 2 }]).accounts.map((a) => [a.name, a.balance]));
  return [v.kind, v.account || '', v.counter, bal];
};
const base = { 'Cash in hand': 0, SBI: 100, Visa: 100, Travel: 100, Car: 100, Ravi: 100 };
const expect = async (name, args, kind, account, counter, change) => {
  const r = await run(...args);
  got.push(`${name} ${JSON.stringify(r && [r[0], r[1], r[2], Object.keys(base).map((k) => r[3][k])])}`);
  want.push(`${name} ${JSON.stringify([kind, account, counter, Object.keys(base).map((k) => base[k] + (change[k] || 0))])}`);
};
await expect('repay card from bank', [false, 'Repayment', 'Visa', 'SBI'], 'deposit', 'Visa', 'SBI', { Visa: -100, SBI: -100 });
await expect('top up by card', [false, 'Top up', '', 'Visa'], 'deposit', 'Travel', 'Visa', { Travel: 100, Visa: 100 });
await expect('finance skipped', [false, 'Finance', 'Skip', 'SBI'], 'deposit', '', 'SBI', { SBI: -100 });
await expect('loan received', [true, 'Loan', '', 'SBI'], 'withdrawal', 'Car', 'SBI', { Car: 100, SBI: 100 });
await expect('finance repaid', [true, 'Repayment', '', 'SBI'], 'withdrawal', 'Ravi', 'SBI', { Ravi: -100, SBI: 100 });
const ok = JSON.stringify(got) === JSON.stringify(want);
console.log(ok ? 'ALL PASSED' : `FAILED ${got.filter((g, i) => g !== want[i]).join('\n')}`);
process.exit(ok ? 0 : 1);
