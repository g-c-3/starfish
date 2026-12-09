// Money settings dialog (Decisions 715, 717): Accounts (list with balances; a row opens the account's book; Add), Default currency, remembered "Count this toward" choices.
// DOM only. Reading entries, renaming, deleting and adding stay in app.js, which reopens the dialog after each action. Resolves null on Close, or
// { action: 'add' } | { action: 'open', key }.
import { balances } from './balance.js';
import { formatAmount, validateSymbol, CURRENCIES, cleanSymbol } from './money.js';
import { t as tms } from './i18n.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const typeLabel = (t) => ({ cash: tms('js.balanceui.type_cash'), bank: tms('js.balanceui.type_bank'), credit: tms('js.balanceui.type_credit') }[t]);

// defaults: null (the Vault keeps none) or { list: async () => ({ key: { a } }), clear: async (key) => void, label: (key) => text }
export function openMoneySettings({ load, symbol = '\u20b9', setCurrency, defaults = null, hooks = {} } = {}) {
  return new Promise((resolve) => {
    const dlg = $('mset-dialog');
    let done = false, sym = cleanSymbol(symbol);
    const paintAccounts = async () => {
      const r = balances(await load());
      $('mset-accounts').innerHTML = r.accounts.map((a) => {
        const amt = a.type === 'credit' ? tms('js.balanceui.owed', { amount: formatAmount(a.balance, sym) }) : formatAmount(a.balance, sym);
        return `<button type="button" class="bal-row bal-open" data-act="open" data-key="${esc(a.key)}" aria-label="${esc(tms('js.mset.open_aria', { name: a.name }))}"><span>${esc(a.name)}<small>${esc(typeLabel(a.type))}</small></span><b>${esc(amt)}</b></button>`;
      }).join('');
      $('mset-accounts').querySelectorAll('button[data-act]').forEach((b) => { b.onclick = () => finish({ action: 'open', key: b.dataset.key }); });
    };
    const paintCurrency = () => {
      $('mset-cur-chips').innerHTML = CURRENCIES.map((c) => `<button type="button" data-sym="${esc(c.symbol)}" title="${esc(c.name)}" class="${c.symbol === sym ? 'selected' : ''}">${esc(c.symbol)}</button>`).join('');
      $('mset-cur-chips').querySelectorAll('button').forEach((b) => { b.onclick = () => applyCurrency(b.dataset.sym); });
      $('mset-cur-status').textContent = tms('js.app.current_symbol', { symbol: sym });
    };
    const applyCurrency = async (text) => {
      const v = validateSymbol(text);
      if (!v.ok) { $('mset-cur-status').textContent = v.error; return; }
      try { sym = cleanSymbol(await setCurrency(v.symbol)); } catch { $('mset-cur-status').textContent = tms('js.mset.currency_failed'); return; }
      $('mset-cur-custom').value = '';
      paintCurrency();
      await paintAccounts();
    };
    const paintDefaults = async () => {
      const box = $('mset-defaults-box');
      const list = defaults ? Object.entries(await defaults.list()) : [];
      box.classList.toggle('hidden', !list.length);
      $('mset-defaults').innerHTML = list.map(([k, rec]) => `<div class="bal-row"><span>${esc(defaults.label(k))}<small>${esc(rec && rec.a ? rec.a : tms('js.moneyui.count_none'))}</small></span><button type="button" class="secondary-btn" data-key="${esc(k)}" aria-label="${esc(tms('js.mset.clear_aria', { name: defaults.label(k) }))}">${esc(tms('js.mset.clear'))}</button></div>`).join('');
      $('mset-defaults').querySelectorAll('button').forEach((b) => { b.onclick = async () => { await defaults.clear(b.dataset.key); await paintDefaults(); }; });
    };
    const finish = (v = null) => {
      if (done) return;
      done = true;
      dlg.classList.add('hidden');
      document.activeElement?.blur?.();
      if (hooks.close) hooks.close();
      resolve(v);
    };
    $('mset-add-btn').onclick = () => finish({ action: 'add' });
    $('mset-cur-apply-btn').onclick = () => applyCurrency($('mset-cur-custom').value);
    $('mset-cur-custom').onkeydown = (e) => { if (e.key === 'Enter') applyCurrency(e.target.value); };
    $('mset-cur-custom').value = '';
    $('mset-close-btn').onclick = () => (hooks.leave ? hooks.leave() : finish());
    paintCurrency();
    Promise.all([paintAccounts(), paintDefaults()]).then(() => { dlg.classList.remove('hidden'); if (hooks.open) hooks.open(finish); });
  });
}
