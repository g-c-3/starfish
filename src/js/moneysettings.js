// Money settings (Decisions 715, 717, 718, 766): a dialog with the account kinds as buttons (a button lists that kind's accounts; a row opens the account's book) and the cards, Default currency and
// Remembered choices, each opening its own dialog. DOM only. Reading entries, renaming, deleting and adding stay in app.js, which reopens the
// settings after each action. openMoneySettings resolves null on Close, or { action: 'add' } | { action: 'open', key } | { action: 'currency' } | { action: 'remembered' } | { action: 'closed' } | { action: 'upcoming' }.
import { isOwed } from './balance.js';
import { accountsOf, balances, balanceTone, groupByType, categoryLabel, SETTINGS_ORDER } from './balance.js';
import { openManaged } from './sheet.js';
import { shownName } from './acctdetails.js';
import { formatAmount, validateSymbol, CURRENCIES, cleanSymbol, isUpcoming, status } from './money.js';
import { bookOf } from './currency.js';
import { date as lfDate } from './fmt.js';
import { t as tms } from './i18n.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const typeLabel = (t) => ({ cash: tms('js.mset.cash_sub'), bank: tms('js.balanceui.type_bank'), credit: tms('js.balanceui.type_credit'), prepaid: tms('js.balanceui.type_prepaid'), loan: tms('js.balanceui.type_loan'), finance: tms('js.balanceui.type_finance') }[t]);

function dialog(id, hooks, setup) {
  return new Promise((resolve) => {
    const dlg = $(id);
    let done = false;
    const finish = (v = null) => {
      if (done) return;
      done = true;
      dlg.classList.add('hidden');
      document.activeElement?.blur?.();
      if (hooks.close) hooks.close();
      resolve(v);
    };
    Promise.resolve(setup(finish)).then(() => { dlg.classList.remove('hidden'); if (hooks.open) hooks.open(finish); });
  });
}
const leaveOr = (hooks, finish) => () => (hooks.leave ? hooks.leave() : finish());

// defaults: null (the Vault keeps none) or { list: async () => ({ key: { a } }) }
export function openMoneySettings({ load, symbol = '\u20b9', defaults = null, hooks = {} } = {}) {
  const sym = cleanSymbol(symbol);
  return dialog('mset-dialog', hooks, async (finish) => {
    const all = await load();
    // Each account's balance is that of its own currency (Decision 770).
    const r = { accounts: balances(all).accounts.map((a) => { const book = bookOf(all, a.key, sym); return { ...a, balance: 0, ...balances(book.items).accounts.find((x) => x.key === a.key), symbol: book.symbol }; }) };
    // The accounts sit behind six buttons, two to a row, one per kind (Decision 766); a button opens the accounts of that kind.
    const groups = groupByType(r.accounts, SETTINGS_ORDER, true);
    $('mset-cats').innerHTML = groups.map((g) => `<button type="button" class="mset-tile mset-cat" data-cat="${esc(g.type)}"><b>${esc(categoryLabel(g.type))}</b><small>${esc(g.accounts.length === 0 ? tms('js.cat.none') : g.accounts.length === 1 ? tms('js.cat.count_single') : tms('js.cat.count_several', { count: String(g.accounts.length) }))}</small></button>`).join('');
    $('mset-cats').querySelectorAll('button[data-cat]').forEach((b) => {
      b.onclick = () => {
        const g = groups.find((x) => x.type === b.dataset.cat);
        openManaged({
          title: categoryLabel(g.type), className: 'cat-overlay',
          build: (host, close) => {
            const list = document.createElement('div'); list.className = 'mset-list cat-list';
            list.innerHTML = g.accounts.map((a) => {
              const amt = isOwed(a.type) ? tms('js.balanceui.owed', { amount: formatAmount(a.balance, a.symbol) }) : formatAmount(a.balance, a.symbol);
              return `<button type="button" class="mset-row" data-key="${esc(a.key)}" aria-label="${esc(tms('js.mset.open_aria', { name: a.name }))}"><span>${esc(shownName(a.name, a.details.number))}<small>${esc(typeLabel(a.type))}</small></span><b class="${balanceTone(a)}">${esc(amt)}</b></button>`;
            }).join('') || `<p class="muted">${esc(tms('js.cat.empty'))}</p>`;
            list.querySelectorAll('button[data-key]').forEach((x) => { x.onclick = () => { close(null); finish({ action: 'open', key: x.dataset.key }); }; });
            host.appendChild(list);
            const add = document.createElement('button'); add.type = 'button'; add.className = 'secondary-btn'; add.textContent = tms('js.cat.add');
            add.onclick = () => { close(null); finish({ action: 'add' }); };
            host.appendChild(add);
          },
        });
      };
    });
    $('mset-rem-tile').classList.toggle('hidden', !defaults);
    $('mset-closed-label').textContent = tms('js.close.list');
    $('mset-upc-label').textContent = tms('js.upc.title');
    $('mset-upc-tile').onclick = () => finish({ action: 'upcoming' });
    $('mset-closed-tile').onclick = () => finish({ action: 'closed' });
    $('mset-add-btn').onclick = () => finish({ action: 'add' });
    $('mset-cur-tile').onclick = () => finish({ action: 'currency' });
    $('mset-rem-tile').onclick = () => finish({ action: 'remembered' });
    $('mset-close-btn').onclick = leaveOr(hooks, finish);
  });
}

// Closed accounts that are out of the lists (Decision 729).
export function closedAccounts(items) {
  const listed = new Set(balances(items).accounts.map((a) => a.key));
  return [...accountsOf(items).values()].filter((a) => a.details.closedAt !== null && !listed.has(a.key));
}

export function openClosedDialog({ items, hooks = {} } = {}) {
  return dialog('closed-dialog', hooks, (finish) => {
    $('closed-heading').textContent = tms('js.close.list');
    $('closed-list').innerHTML = closedAccounts(items).map((a) => `<button type="button" class="mset-row" data-key="${esc(a.key)}"><span>${esc(shownName(a.name, a.details.number))}<small>${esc(typeLabel(a.type))}</small></span></button>`).join('');
    $('closed-list').querySelectorAll('button[data-key]').forEach((b) => { b.onclick = () => finish({ action: 'open', key: b.dataset.key }); });
    $('closed-empty').textContent = tms('js.close.none');
    $('closed-empty').classList.toggle('hidden', closedAccounts(items).length > 0);
    $('closed-close-btn').textContent = tms('js.close.dismiss');
    $('closed-close-btn').onclick = leaveOr(hooks, finish);
  });
}

// Upcoming money not yet paid or received, earliest due first (Decision 735). entries: [{ id, label, details }].
export const openUpcoming = (entries) => entries.filter((e) => isUpcoming(e.details) && !e.details.doneAt)
  .sort((a, b) => (a.details.due || Infinity) - (b.details.due || Infinity));

export function openUpcomingDialog({ entries, symbol = '\u20b9', hooks = {} } = {}) {
  const sym = cleanSymbol(symbol);
  return dialog('upc-dialog', hooks, (finish) => {
    const list = openUpcoming(entries);
    $('upc-heading').textContent = tms('js.upc.title');
    $('upc-list').innerHTML = list.map(({ id, label, details: d }) => {
      const when = d.due ? tms(status(d) === 'overdue' ? 'js.upc.overdue' : 'js.upc.due', { date: lfDate(new Date(d.due), { day: 'numeric', month: 'short', year: 'numeric' }) }) : '';
      const kind = tms(d.kind === 'topay' ? 'js.app.ms_to_pay' : 'js.app.ms_to_receive');
      return `<button type="button" class="mset-row" data-id="${esc(id)}"><span>${esc(label || kind)}<small>${esc(when ? `${kind}, ${when}` : kind)}</small></span><b class="${d.kind === 'toreceive' ? 'amt-pos' : ''}">${esc(formatAmount(d.amount, sym))}</b></button>`;
    }).join('');
    $('upc-list').querySelectorAll('button[data-id]').forEach((b) => { b.onclick = () => finish({ action: 'edit', id: b.dataset.id }); });
    $('upc-empty').textContent = tms('js.upc.none');
    $('upc-empty').classList.toggle('hidden', list.length > 0);
    $('upc-close-btn').textContent = tms('js.close.dismiss');
    $('upc-close-btn').onclick = leaveOr(hooks, finish);
  });
}

// Default currency: a chip for the common symbols, or any symbol up to five characters. Each choice is applied at once; Close returns to the settings.
export function openCurrencyDialog({ symbol = '\u20b9', setCurrency, hooks = {} } = {}) {
  let sym = cleanSymbol(symbol);
  return dialog('cur-dialog', hooks, (finish) => {
    const paint = () => {
      $('mset-cur-chips').innerHTML = CURRENCIES.map((c) => `<button type="button" data-sym="${esc(c.symbol)}" title="${esc(c.name)}" aria-pressed="${c.symbol === sym}" class="${c.symbol === sym ? 'selected' : ''}">${esc(c.symbol)}</button>`).join('');
      $('mset-cur-chips').querySelectorAll('button').forEach((b) => { b.onclick = () => apply(b.dataset.sym); });
      $('mset-cur-status').textContent = tms('js.app.current_symbol', { symbol: sym });
    };
    const apply = async (text) => {
      const v = validateSymbol(text);
      if (!v.ok) { $('mset-cur-status').textContent = v.error; return; }
      try { sym = cleanSymbol(await setCurrency(v.symbol)); } catch { $('mset-cur-status').textContent = tms('js.mset.currency_failed'); return; }
      $('mset-cur-custom').value = '';
      paint();
    };
    $('mset-cur-apply-btn').onclick = () => apply($('mset-cur-custom').value);
    $('mset-cur-custom').onkeydown = (e) => { if (e.key === 'Enter') apply(e.target.value); };
    $('mset-cur-custom').value = '';
    $('cur-close-btn').onclick = leaveOr(hooks, finish);
    paint();
  });
}

// Remembered choices: each method with where it counts; Clear asks again next time. defaults: { list, label(key), clear(key), clearAll() }.
export function openRememberedDialog({ defaults, hooks = {} } = {}) {
  return dialog('rem-dialog', hooks, async (finish) => {
    const paint = async () => {
      const list = Object.entries(await defaults.list());
      $('mset-defaults').innerHTML = list.map(([k, rec]) => `<div class="rem-card"><span><b>${esc(defaults.label(k))}</b><small>${esc(rec && rec.a ? tms('js.mset.counts_toward', { account: rec.a }) : tms('js.mset.not_counted'))}</small></span><button type="button" class="secondary-btn" data-key="${esc(k)}" aria-label="${esc(tms('js.mset.clear_aria', { name: defaults.label(k) }))}">${esc(tms('js.mset.clear'))}</button></div>`).join('');
      $('mset-defaults').querySelectorAll('button').forEach((b) => { b.onclick = async () => { await defaults.clear(b.dataset.key); await paint(); }; });
      $('rem-empty').classList.toggle('hidden', list.length > 0);
      $('rem-clear-all-btn').classList.toggle('hidden', list.length < 2);
    };
    $('rem-clear-all-btn').onclick = async () => { await defaults.clearAll(); await paint(); };
    $('rem-close-btn').onclick = leaveOr(hooks, finish);
    await paint();
  });
}
