// Balance dialog (Decision 711): the accounts of Home or of the Vault with their balances, and Add account (an Opening balance entry).
// DOM only; reading the entries and saving stay in app.js. Resolves when the dialog closes.
import { balances, ACCOUNT_TYPES } from './balance.js';
import { normalize, parseAmount, formatAmount } from './money.js';
import * as lf from './fmt.js';
import { t as tbu } from './i18n.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const typeLabel = (t) => ({ cash: tbu('js.balanceui.type_cash'), bank: tbu('js.balanceui.type_bank'), credit: tbu('js.balanceui.type_credit') }[t]);
const day = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : NaN; };

export function openBalanceDialog({ load, save, symbol = '₹', hooks = {}, toast = () => {}, now = () => Date.now() } = {}) {
  return new Promise((resolve) => {
    const dlg = $('balance-dialog'), statusEl = $('bal-status'), listEl = $('bal-list');
    let done = false;
    const paint = async () => {
      const r = balances(await load());
      listEl.innerHTML = r.accounts.map((a) => {
        const sub = a.opening ? tbu('js.balanceui.opening', { amount: formatAmount(a.opening.amount, symbol), date: lf.date(new Date(a.opening.at), { day: '2-digit', month: 'short', year: 'numeric' }) }) : tbu('js.balanceui.no_opening');
        const amt = a.type === 'credit' ? tbu('js.balanceui.owed', { amount: formatAmount(a.balance, symbol) }) : formatAmount(a.balance, symbol);
        return `<div class="bal-row"><span>${esc(a.name)}<small>${esc(typeLabel(a.type))} · ${esc(sub)}</small></span><b>${esc(amt)}</b></div>`;
      }).join('');
      const un = $('bal-unassigned');
      un.classList.toggle('hidden', !r.unassigned.moves);
      un.textContent = r.unassigned.moves ? tbu('js.balanceui.unassigned', { count: String(r.unassigned.moves) }) : '';
    };
    const showAdd = (on) => {
      $('bal-add').classList.toggle('hidden', !on);
      $('bal-actions').classList.toggle('hidden', on);
      statusEl.textContent = '';
      if (on) { $('bal-name').value = ''; $('bal-amount').value = ''; $('bal-type').value = 'bank'; const d = new Date(now()); $('bal-when').value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
    };
    $('bal-type').innerHTML = ACCOUNT_TYPES.map((t) => `<option value="${t}">${esc(typeLabel(t))}</option>`).join('');
    showAdd(false);
    const finish = () => {
      if (done) return;
      done = true;
      dlg.classList.add('hidden');
      document.activeElement?.blur?.();
      if (hooks.close) hooks.close();
      resolve();
    };
    $('bal-add-btn').onclick = () => showAdd(true);
    $('bal-back-btn').onclick = () => showAdd(false);
    $('bal-close-btn').onclick = () => (hooks.leave ? hooks.leave() : finish());
    $('bal-save-btn').onclick = async () => {
      const text = $('bal-amount').value.trim();
      let minor = 0;
      if (text) { const a = parseAmount(text); if (!a.ok) { statusEl.textContent = a.error; return; } minor = a.minor; }
      const at = day($('bal-when').value);
      if (Number.isNaN(at)) { statusEl.textContent = tbu('js.balanceui.bad_date'); return; }
      const r = normalize({ kind: 'opening', amount: minor, account: $('bal-name').value, acctType: $('bal-type').value, at });
      if (!r.ok) { statusEl.textContent = r.error; return; }
      try { await save(r.value); } catch { statusEl.textContent = tbu('js.balanceui.failed'); return; }
      toast(tbu('js.balanceui.saved'));
      showAdd(false);
      await paint();
    };
    paint().then(() => { dlg.classList.remove('hidden'); if (hooks.open) hooks.open(finish); });
  });
}
