// acchistory.js — the plain history of one account, opened from a tap on it in Balance (Decision 762).
// Each line: its name, the date and time, the amount. Money into the account is green, money out is plain. The account page with its
// figures, Adjust, Limit and Edit stays under Money settings. DOM only; reading the entries stays in app.js.
import { ledger, describeLine, isOwed } from './balance.js';
import { shownName } from './acctdetails.js';
import { formatAmount } from './money.js';
import { splitByCurrency, bookOf } from './currency.js';
import * as lf from './fmt.js';
import { t as tah } from './i18n.js';
import { typeLabel } from './balanceui.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PAGE = 100;

export function openHistoryDialog({ load, key, symbol = '\u20b9', hooks = {} } = {}) {
  return new Promise((resolve) => {
    const dlg = $('hist-dialog');
    let done = false, shown = PAGE;
    const finish = (v = null) => {
      if (done) return;
      done = true;
      dlg.classList.add('hidden');
      document.activeElement?.blur?.();
      if (hooks.close) hooks.close();
      resolve(v);
    };
    const paint = async () => {
      const all = await load(), whole = ledger(bookOf(all, key, symbol).items, key);
      if (!whole) { finish({ gone: true }); return false; }
      const a = whole.account, credit = isOwed(a.type);
      $('hist-title').textContent = shownName(a.name, a.details.number);
      $('hist-type').textContent = typeLabel(a.type);
      // Every currency the account has lines in, each amount with its own symbol (Decision 770).
      const every = splitByCurrency(all, symbol).flatMap((g) => (ledger(g.items, key)?.lines || []).map((l) => ({ ...l, symbol: g.symbol }))).sort((x, y) => x.at - y.at).reverse(); // newest first
      $('hist-list').innerHTML = every.slice(0, shown).map((l) => {
        const w = describeLine(l);
        const into = credit ? l.delta < 0 : l.delta > 0; // for a card or a loan, money in is a payment against what is owed
        const sign = !l.delta ? '' : l.delta > 0 ? '+' : '\u2212';
        const when = lf.dateTime(new Date(l.at), { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
        const more = [w.sub, w.note].filter(Boolean).map((x) => ` \u00b7 ${esc(x)}`).join('');
        return `<div class="hist-line"><div class="hist-l"><b>${esc(w.title)}</b><small>${esc(when)}${more}</small></div><b class="hist-amt${l.delta && into ? ' good' : ''}">${esc(sign + formatAmount(Math.abs(l.delta), l.symbol))}</b></div>`;
      }).join('') || `<p class="muted">${esc(tah('js.hist.nothing'))}</p>`;
      $('hist-more').classList.toggle('hidden', every.length <= shown);
      return true;
    };
    $('hist-more').onclick = async () => { shown += PAGE; await paint(); };
    $('hist-close-btn').onclick = () => (hooks.leave ? hooks.leave() : finish());
    paint().then((ok) => { if (!ok) return; dlg.classList.remove('hidden'); if (hooks.open) hooks.open(finish); });
  });
}
