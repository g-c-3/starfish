// Balance dialog (Decisions 711, 713): the accounts of Home or of the Vault with their balances. Accounts are added from the Add form, under Balance.
// DOM only; reading the entries stays in app.js. Resolves { open: key } when a row is tapped, else when the dialog closes.
import { isOwed } from './balance.js';
import { shownName } from './acctdetails.js';
import { balances, balanceTone, groupByType, categoryLabel } from './balance.js';
import { formatAmount } from './money.js';
import { splitByCurrency, accountsIn } from './currency.js';
import * as lf from './fmt.js';
import { t as tbu } from './i18n.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const typeLabel = (t) => ({ cash: tbu('js.balanceui.type_cash'), bank: tbu('js.balanceui.type_bank'), credit: tbu('js.balanceui.type_credit'), prepaid: tbu('js.balanceui.type_prepaid'), loan: tbu('js.balanceui.type_loan'), finance: tbu('js.balanceui.type_finance') }[t]);

export function openBalanceDialog({ load, symbol = '₹', hooks = {} } = {}) {
  return new Promise((resolve) => {
    const symbolDefault = symbol;
    const dlg = $('balance-dialog'), listEl = $('bal-list');
    let done = false;
    const paint = async () => {
      const all = await load(), lists = splitByCurrency(all, symbol);
      let moves = 0;
      // One list per currency; the symbol joins the labels only when there is more than one (Decision 769).
      listEl.innerHTML = lists.map((list) => {
        const r = balances(list.items), symbol = list.symbol, mark = lists.length > 1 ? ` · ${symbol}` : '';
        moves += r.unassigned.moves;
        return groupByType(accountsIn(list, r.accounts, all, symbolDefault)).map((g) => `<section class="bal-group"><div class="bal-cat"><span>${esc(categoryLabel(g.type) + mark)}</span><em>${g.accounts.length}</em></div>${g.accounts.map((a) => {
        const sub = a.opening ? tbu('js.balanceui.opening', { amount: formatAmount(a.opening.amount, symbol), date: lf.date(new Date(a.opening.at), { day: '2-digit', month: 'short', year: 'numeric' }) }) : tbu('js.balanceui.no_opening');
        const amt = isOwed(a.type) ? tbu('js.balanceui.owed', { amount: formatAmount(a.balance, symbol) }) : formatAmount(a.balance, symbol);
        return `<button type="button" class="bal-row bal-open" data-key="${esc(a.key)}" aria-label="${esc(tbu('js.mset.open_aria', { name: shownName(a.name, a.details.number) }))}"><span>${esc(shownName(a.name, a.details.number))}<small>${esc(sub)}</small></span><b class="${balanceTone(a)}">${esc(amt)}</b></button>`;
      }).join('')}</section>`).join('');
      }).join('');
      listEl.querySelectorAll('button[data-key]').forEach((x) => { x.onclick = () => finish({ open: x.dataset.key }); });
      const un = $('bal-unassigned');
      un.classList.toggle('hidden', !moves);
      un.textContent = !moves ? '' : moves === 1 ? tbu('js.balanceui.unassigned_one') : tbu('js.balanceui.unassigned', { count: String(moves) });
    };
    const finish = (v) => {
      if (done) return;
      done = true;
      dlg.classList.add('hidden');
      document.activeElement?.blur?.();
      if (hooks.close) hooks.close();
      resolve(v);
    };
    $('bal-close-btn').onclick = () => (hooks.leave ? hooks.leave() : finish());
    paint().then(() => { dlg.classList.remove('hidden'); if (hooks.open) hooks.open(finish); });
  });
}
