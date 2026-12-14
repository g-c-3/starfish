// Balance dialog (Decisions 711, 713): the accounts of Home or of the Vault with their balances. Accounts are added from the Add form, under Balance.
// DOM only; reading the entries stays in app.js. Resolves { open: key } when a row is tapped, { review: true } for the Review button, else when the dialog closes.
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
        const exp = new Map(balances(list.items, { expected: true }).accounts.map((a) => [a.key, a.balance])); // open Upcoming entries counted too (Decision 783)
        const shown = (a, v) => (isOwed(a.type) ? tbu('js.balanceui.owed', { amount: formatAmount(v, symbol) }) : formatAmount(v, symbol));
        return groupByType(accountsIn(list, r.accounts, all, symbolDefault)).map((g) => `<section class="bal-group"><div class="bal-cat"><span>${esc(categoryLabel(g.type) + mark)}</span><em>${g.accounts.length}</em></div>${g.accounts.map((a) => {
        const sub = a.opening ? tbu('js.balanceui.opening', { amount: formatAmount(a.opening.amount, symbol), date: lf.date(new Date(a.opening.at), { day: '2-digit', month: 'short', year: 'numeric' }) }) : tbu('js.balanceui.no_opening');
        const amt = shown(a, a.balance);
        const ahead = exp.has(a.key) && exp.get(a.key) !== a.balance ? `<small>${esc(tbu('js.balanceui.expected', { amount: shown(a, exp.get(a.key)) }))}</small>` : '';
        return `<button type="button" class="bal-row bal-open" data-key="${esc(a.key)}" aria-label="${esc(tbu('js.mset.open_aria', { name: shownName(a.name, a.details.number) }))}"><span>${esc(shownName(a.name, a.details.number))}<small>${esc(sub)}</small>${ahead}</span><b class="${balanceTone(a)}">${esc(amt)}</b></button>`;
      }).join('')}</section>`).join('');
      }).join('');
      listEl.querySelectorAll('button[data-key]').forEach((x) => { x.onclick = () => finish({ open: x.dataset.key }); });
      const un = $('bal-unassigned');
      un.classList.toggle('hidden', !moves);
      un.textContent = !moves ? '' : moves === 1 ? tbu('js.balanceui.unassigned_one') : tbu('js.balanceui.unassigned', { count: String(moves) });
      if (moves) un.textContent += ` ${tbu('js.balanceui.review')}`;
      un.onclick = () => finish({ review: true });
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

// Entries linked to no account (Decision 782). Resolves the id of the tapped entry, else null when the dialog closes.
export function openReviewDialog({ rows, symbol = '₹', hooks = {} }) {
  return new Promise((resolve) => {
    const dlg = $('review-dialog'), listEl = $('rv-list');
    let done = false;
    const finish = (v = null) => {
      if (done) return;
      done = true;
      dlg.classList.add('hidden');
      document.activeElement?.blur?.();
      if (hooks.close) hooks.close();
      resolve(v);
    };
    listEl.innerHTML = rows.map((r, i) => {
      const d = r.details, date = lf.date(new Date(d.doneAt || d.at), { day: '2-digit', month: 'short', year: 'numeric' });
      return `<button type="button" class="bal-row bal-open" data-i="${i}"><span>${esc(r.label)}<small>${esc(date)}</small></span><b>${esc(formatAmount(d.amount, d.cur || symbol))}</b></button>`;
    }).join('');
    $('rv-empty').classList.toggle('hidden', !!rows.length);
    listEl.querySelectorAll('button[data-i]').forEach((b) => { b.onclick = () => finish(rows[Number(b.dataset.i)].id); });
    $('rv-close-btn').onclick = () => (hooks.leave ? hooks.leave() : finish());
    dlg.classList.remove('hidden');
    if (hooks.open) hooks.open(finish);
  });
}
