// Money settings (Decisions 715, 717, 718): a dialog with the accounts (a row opens the account's book) and two cards, Default currency and
// Remembered choices, each opening its own dialog. DOM only. Reading entries, renaming, deleting and adding stay in app.js, which reopens the
// settings after each action. openMoneySettings resolves null on Close, or { action: 'add' } | { action: 'open', key } | { action: 'currency' } | { action: 'remembered' }.
import { accountsOf, balances, balanceTone } from './balance.js';
import { formatAmount, validateSymbol, CURRENCIES, cleanSymbol } from './money.js';
import { t as tms } from './i18n.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const typeLabel = (t) => ({ cash: tms('js.mset.cash_sub'), bank: tms('js.balanceui.type_bank'), credit: tms('js.balanceui.type_credit') }[t]);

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
    const r = balances(await load());
    const gone = closedAccounts(await load());
    $('mset-accounts').innerHTML = r.accounts.map((a) => {
      const amt = a.type === 'credit' ? tms('js.balanceui.owed', { amount: formatAmount(a.balance, sym) }) : formatAmount(a.balance, sym);
      return `<button type="button" class="mset-row" data-key="${esc(a.key)}" aria-label="${esc(tms('js.mset.open_aria', { name: a.name }))}"><span>${esc(a.name)}<small>${esc(typeLabel(a.type))}</small></span><b class="${balanceTone(a)}">${esc(amt)}</b></button>`;
    }).join('');
    $('mset-accounts').querySelectorAll('button[data-key]').forEach((b) => { b.onclick = () => finish({ action: 'open', key: b.dataset.key }); });
    $('mset-cur-sym').textContent = sym;
    const n = defaults ? Object.keys(await defaults.list()).length : 0;
    $('mset-rem-count').textContent = String(n);
    $('mset-rem-tile').classList.toggle('hidden', !defaults);
    $('mset-closed-count').textContent = String(gone.length);
    $('mset-closed-label').textContent = tms('js.close.list');
    $('mset-closed-sub').textContent = tms('js.close.tile');
    $('mset-closed-tile').classList.toggle('hidden', !gone.length);
    const tiles = 1 + (defaults ? 1 : 0) + (gone.length ? 1 : 0);
    $('mset-tiles').classList.toggle('single', tiles === 1);
    $('mset-closed-tile').classList.toggle('wide', tiles === 3);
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
    $('closed-list').innerHTML = closedAccounts(items).map((a) => `<button type="button" class="mset-row" data-key="${esc(a.key)}"><span>${esc(a.name)}<small>${esc(typeLabel(a.type))}</small></span></button>`).join('');
    $('closed-list').querySelectorAll('button[data-key]').forEach((b) => { b.onclick = () => finish({ action: 'open', key: b.dataset.key }); });
    $('closed-close-btn').textContent = tms('js.close.dismiss');
    $('closed-close-btn').onclick = leaveOr(hooks, finish);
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
