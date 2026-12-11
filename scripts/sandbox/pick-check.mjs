// A payment method allows only its own kind of account (Decision 751). Needs jsdom.
import { JSDOM } from 'jsdom';
import fs from 'node:fs';
const dom = new JSDOM(fs.readFileSync(new URL('../../src/index.html', import.meta.url), 'utf8'));
globalThis.CSS = { escape: (v) => v };
Object.assign(globalThis, { window: dom.window, document: dom.window.document });
const { accountsFor, openMoneyForm } = await import('../../src/js/moneyui.js');
const items = ['bank:SBI', 'credit:Visa', 'prepaid:Travel', 'loan:Car', 'loan:Home', 'finance:Ravi'].map((x) => { const [acctType, account] = x.split(':'); return { kind: 'opening', amount: 100, account, acctType, at: 1 }; });
const got = ['Cash', 'UPI', 'NEFT', 'Credit Card', 'Prepaid Card'].map((m) => accountsFor(m, items).map((a) => a.name).join());
const want = ['Cash in hand', 'SBI,Visa', 'SBI', 'Visa', 'Travel'];
const $ = (id) => document.getElementById(id), wait = () => new Promise((r) => setTimeout(r, 5));
const form = openMoneyForm({ items }); await wait();
// A person can only tap what is shown: no hidden ancestor.
const seen = (id) => !$(id).closest('.hidden');
got.push(`new entry shows method and account: ${seen('mf-method-btn')} ${seen('mf-account-btn')}`); want.push('new entry shows method and account: true true');
const tapShown = (id) => { if (!seen(id)) throw new Error(`${id} is hidden`); $(id).click(); };
$('mf-amount').value = '12';
const tile = (t) => [...$('pick-grid').querySelectorAll('button')].find((b) => (b.querySelector('span')?.textContent ?? b.textContent) === t).click();
const before = [$('mf-method-btn').classList.contains('hidden'), $('mf-account-btn').disabled];
tapShown('mf-method-btn'); tile('Credit Card');
got.push(JSON.stringify([before, $('mf-account-btn').textContent])); want.push(JSON.stringify([[false, true], 'Visa']));
$('mf-person').value = 'Shop'; $('mf-continue-btn').click();
const out = await Promise.race([form, wait().then(() => null)]);
got.push(JSON.stringify(out && out.value ? [out.value.method, out.value.account] : out && [out.method, out.account])); want.push(JSON.stringify(['Credit Card', 'Visa']));
const B = await import('../../src/js/balance.js');
const subs = [];
// o: { received, mode, account, name, link, linkAcct }
const run = async (o) => {
  const f = openMoneyForm({ items }); await wait();
  $('mf-amount').value = '1';
  if (o.received) [...document.querySelectorAll('#money-dialog button')].find((b) => b.textContent.trim() === 'Received').click();
  tapShown('mf-method-btn'); tile(o.mode);
  if (o.account) { tapShown('mf-account-btn'); subs.push([...$('pick-grid').querySelectorAll('small')].map((x) => x.textContent).join()); tile(o.account); }
  if (o.name) $('mf-person').value = o.name;
  if (o.link) { tapShown('mf-link-btn'); tile(o.link); }
  if (o.linkAcct) { tapShown('mf-from-btn'); tile(o.linkAcct); }
  $('mf-continue-btn').click(); await wait();
  const r = await Promise.race([f, wait().then(() => null)]);
  const v = r && (r.value || r);
  if (!v) { $('mf-cancel-btn')?.click(); return null; }
  const bal = Object.fromEntries(B.balances([...items, { ...v, at: 2 }]).accounts.map((a) => [a.name, a.balance]));
  return [v.kind, v.account || '', v.counter || '', v.link || '', Object.keys(base).map((k) => bal[k])];
};
const base = { 'Cash in hand': 0, SBI: 100, Visa: 100, Travel: 100, Car: 100, Home: 100, Ravi: 100 };
const expect = async (name, o, kind, account, counter, link, change) => {
  const r = await run(o);
  got.push(`${name} ${JSON.stringify(r)}`);
  want.push(`${name} ${JSON.stringify(change && [kind, account, counter, link, Object.keys(base).map((k) => base[k] + (change[k] || 0))])}`);
};
await expect('plain payment', { mode: 'UPI', account: 'SBI', name: 'Shop' }, 'spent', 'SBI', '', '', { SBI: -100 });
await expect('To is optional once an account is linked', { mode: 'UPI', account: 'SBI', link: 'Bill Payment', linkAcct: 'Visa' }, 'deposit', 'Visa', 'SBI', 'Bill Payment', { Visa: -100, SBI: -100 });
await expect('UPI offers a credit card', { mode: 'UPI', account: 'Visa', name: 'Shop' }, 'spent', 'Visa', '', '', { Visa: 100 });
await expect('Deposit and Withdrawal are links', { received: true, mode: 'Others', account: 'Cash in hand', link: 'Withdrawal', linkAcct: 'SBI' }, 'withdrawal', 'SBI', 'Cash in hand', 'Withdrawal', { SBI: -100, 'Cash in hand': 100 });
await expect('the To box is required', { mode: 'UPI', account: 'SBI' }, 0, 0, 0, 0, null);
await expect('bill payment', { mode: 'UPI', account: 'SBI', name: 'Card bill', link: 'Bill Payment', linkAcct: 'Visa' }, 'deposit', 'Visa', 'SBI', 'Bill Payment', { Visa: -100, SBI: -100 });
await expect('an account is required once a link is chosen', { mode: 'UPI', account: 'SBI', name: 'x', link: 'Repayment' }, 0, 0, 0, 0, null);

await expect('top-up by card', { mode: 'Credit Card', name: 'Wallet', link: 'Top-up', linkAcct: 'Travel' }, 'deposit', 'Travel', 'Visa', 'Top-up', { Travel: 100, Visa: 100 });
await expect('loan received', { received: true, mode: 'UPI', account: 'SBI', name: 'Bank', link: 'Loan', linkAcct: 'Car' }, 'withdrawal', 'Car', 'SBI', 'Loan', { Car: 100, SBI: 100 });
await expect('finance repaid', { received: true, mode: 'UPI', account: 'SBI', name: 'Ravi', link: 'Repayment', linkAcct: 'Ravi' }, 'withdrawal', 'Ravi', 'SBI', 'Repayment', { Ravi: -100, SBI: 100 });
got.push(`tiles name the type: ${subs[0]}`); want.push('tiles name the type: Bank account,Credit card');
const ok = JSON.stringify(got) === JSON.stringify(want);
console.log(ok ? 'ALL PASSED' : `FAILED ${got.map((g, i) => g === want[i] ? '' : g + '  WANT ' + want[i]).filter(Boolean).join('\n')}`);
process.exit(ok ? 0 : 1);
