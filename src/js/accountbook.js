// The account book (Decision 717): the page of one account with every movement and the balance after it, the Update balance dialog
// (a correction that records what and why) and the Add account dialog. DOM only; reading and saving entries stay in app.js.
import { isOwed } from './balance.js';
import { parseCsv, parseDay, readRows, propose, pdfRows } from './statementfile.js';
import { unlockXlsx, zipEntry } from './lockedfile.js';
import { isOle2 } from './ole2.js';
import { matchUp, ledger, describeLine, balanceTone, accountKey, CASH_ACCOUNT } from './balance.js';
import { formatAmount, parseAmount, normalize, LIMIT_REASONS, ADJUST_REASONS, reasonLabel, cleanSymbol } from './money.js';
import { bookOf, splitByCurrency } from './currency.js';
import { availableOf, shownName } from './acctdetails.js';
import * as lf from './fmt.js';
import { t as tab } from './i18n.js';
import { check } from './fieldcheck.js';
import { openCurrencySheet } from './curbutton.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const typeLabel = (t) => ({ cash: tab('js.balanceui.type_cash'), bank: tab('js.balanceui.type_bank'), credit: tab('js.balanceui.type_credit'), prepaid: tab('js.balanceui.type_prepaid'), loan: tab('js.balanceui.type_loan'), finance: tab('js.balanceui.type_finance') }[t]);
const PAGE = 120; // lines shown before Show more

// A dialog that resolves once. open(hooks) registers it for Back and the lock; the returned finish closes it.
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

// state: { y, m, all } the period shown (this month by default). Resolves null on Close, or { action: 'adjust' | 'rename' | 'delete', name, state }.
export function openAccountPage({ load, key, symbol = '\u20b9', state = null, now = Date.now, hooks = {} } = {}) {
  let sym = cleanSymbol(symbol); // the account's own currency once loaded (Decision 770)
  const n0 = new Date(now());
  const st = state ? { ...state } : { y: n0.getFullYear(), m: n0.getMonth(), all: false, hide: true };
  let shown = PAGE;
  return dialog('acct-dialog', hooks, async (finish) => {
    let name = '', closed = false;
    const fmt = (v) => formatAmount(v, sym);
    const paint = async () => {
      const all = await load(), book = bookOf(all, key, symbol), items = book.items;
      sym = book.symbol;
      const whole = ledger(items, key);
      if (!whole) { finish({ action: 'gone' }); return; }
      name = whole.account.name;
      const credit = isOwed(whole.account.type), card = whole.account.type === 'credit', cash = whole.account.type === 'cash';
      const from = st.all ? null : new Date(st.y, st.m, 1).getTime(), until = st.all ? null : new Date(st.y, st.m + 1, 1).getTime();
      const L = ledger(items, key, { from, until });
      $('acct-title').textContent = shownName(name, whole.account.details.number);
      $('acct-type').textContent = [typeLabel(whole.account.type), whole.account.details.notes].filter(Boolean).join(' \u00b7 ');
      $('acct-hero').innerHTML = `<b class="acct-bal ${balanceTone({ type: whole.account.type, balance: whole.close })}">${esc(credit ? tab('js.balanceui.owed', { amount: fmt(whole.close) }) : fmt(whole.close))}</b><small>${esc((whole.account.purpose ? `${whole.account.purpose} · ` : '') + (whole.account.total ? `${whole.account.party ? `${whole.account.party} · ` : ''}${tab(whole.account.type === 'loan' ? 'js.acct.taken' : 'js.acct.given')} ${fmt(whole.account.total)} · ` : '') + (whole.last ? tab('js.acct.last_movement', { when: lf.dateTime(new Date(whole.last.at), { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) }) : tab('js.acct.no_movement')))}</small>`;
      const limit = card ? whole.account.details.limit : null;
      // Card figures (Decision 747): a credit card's Spent is what is owed now; a prepaid card's is what left it in the period shown.
      const type = whole.account.type, figs = [];
      if (card) {
        figs.push(['js.limit.field_short', limit]); // the tile is the Limit button (Decision 748)
        figs.push(['js.acct.spent', whole.close]);
        if (limit !== null) figs.push(['js.acct.remaining', availableOf(limit, whole.close)]);
      } else if (type === 'prepaid') {
        figs.push(['js.acct.spent', L.lines.reduce((n, l) => (l.kind === 'move' && l.delta < 0 ? n - l.delta : n), 0)], ['js.acct.remaining', whole.close]);
      }
      if (type === 'loan' || type === 'finance') $('acct-hero').querySelector('b').insertAdjacentHTML('afterend', `<small>${esc(tab(type === 'loan' ? 'js.acct.still_owed' : 'js.acct.still_receive'))}</small>`);
      if (figs.length) $('acct-hero').innerHTML += `<div class="acct-figs">${figs.map(([k, v]) => { const tap = k === 'js.limit.field_short', tag = tap ? 'button' : 'div'; return `<${tag}${tap ? ' type="button" id="acct-limit-btn"' : ''} class="acct-fig"><span>${esc(tab(k))}</span><b>${esc(v === null ? tab('js.limit.set') : fmt(v))}</b></${tag}>`; }).join('')}</div>`;
      if (card) $('acct-limit-btn').onclick = () => finish({ action: 'limit', name, limit, state: { ...st } });
      $('acct-month').textContent = st.all ? tab('js.acct.all_time') : lf.date(new Date(st.y, st.m, 1), { month: 'long', year: 'numeric' });
      $('acct-all').textContent = st.all ? tab('js.acct.by_month') : tab('js.acct.all_time');
      $('acct-prev').disabled = $('acct-next').disabled = st.all;
      const upWord = credit ? tab('js.acct.charges') : tab('js.acct.in'), downWord = credit ? tab('js.acct.payments') : tab('js.acct.out');
      $('acct-sum').innerHTML = [[tab('js.acct.opening'), fmt(L.open)], [upWord, fmt(L.in)], [downWord, fmt(L.out)], [tab('js.acct.closing'), fmt(L.close)]].map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
      const every = L.lines.slice().reverse(); // newest first
      const rows = every; // hidden until Show Transactions is tapped (Decision 746)
      $('acct-only').textContent = tab(st.hide ? 'js.close.every' : 'js.close.only');
      $('acct-only').setAttribute('aria-pressed', String(!!st.hide));
      const part = rows.slice(0, shown);
      let html = '', day = '';
      const dayOf = (ms) => lf.date(new Date(ms), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
      for (const l of part) {
        const dk = dayOf(l.at);
        if (dk !== day) { day = dk; html += `<div class="acct-day"><span>${esc(dk)}</span><small>${esc(tab('js.acct.day_close', { amount: fmt(every.find((r) => dayOf(r.at) === dk).balance) }))}</small></div>`; }
        const w = describeLine(l);
        const up = l.delta > 0, good = credit ? !up : up;
        const sign = !l.delta ? '' : up ? '+' : '\u2212';
        const time = lf.time(new Date(l.at), { hour: 'numeric', minute: '2-digit' }); // the time only: the day is in the header above
        const was = l.kind === 'adjust' && Number.isInteger(l.entry.from) ? `<small class="acct-note">${esc(tab('js.acct.was_now', { from: fmt(l.entry.from), to: fmt(l.entry.to) }))}</small>` : '';
        const badge = w.badge ? ` <span class="acct-badge">${esc(w.badge === 'adjust' ? tab('js.acct.badge_correction') : tab('js.acct.badge_opening'))}</span>` : '';
        const more = [w.sub, w.note].filter(Boolean).map((x) => ` · ${esc(x)}`).join('');
        html += `<div class="acct-line${w.badge ? ` ${w.badge}` : ''}"><div class="acct-l"><span class="acct-t"><b>${esc(w.title)}</b>${badge}</span><small><span class="acct-time">${esc(time)}</span>${more}</small>${was}</div><div class="acct-r"><b class="${!l.delta ? '' : good ? 'good' : 'bad'}">${esc(sign + fmt(Math.abs(l.delta)))}</b><small>${esc(tab('js.acct.balance_after', { amount: fmt(l.balance) }))}</small></div></div>`;
      }
      for (const g of splitByCurrency(all, symbol).filter((x) => x.symbol !== sym)) {
        const lines = ledger(g.items, key, { from, until })?.lines || [];
        if (!lines.length) continue;
        html += `<div class="acct-day"><span>${esc(g.symbol)}</span></div>` + lines.slice().reverse().map((l) => `<div class="acct-line"><div class="acct-l"><span class="acct-t"><b>${esc(describeLine(l).title)}</b></span><small>${esc(dayOf(l.at))}</small></div><div class="acct-r"><b>${esc((l.delta > 0 ? '+' : l.delta < 0 ? '\u2212' : '') + formatAmount(Math.abs(l.delta), g.symbol))}</b></div></div>`).join('');
      }
      $('acct-lines').innerHTML = html || `<p class="muted">${esc(tab('js.acct.nothing'))}</p>`;
      $('acct-lines').classList.toggle('hidden', !!st.hide);
      $('acct-more').classList.toggle('hidden', !!st.hide || rows.length <= shown);
      $('acct-rename-btn').classList.toggle('hidden', cash);
      $('acct-delete-btn').classList.toggle('hidden', cash);
      // A closed account is for review: Revive is its only change (Decision 728).
      const shut = whole.account.details.closedAt;
      closed = shut !== null;
      $('acct-match-btn').classList.toggle('hidden', closed);
      $('acct-update-btn').classList.toggle('hidden', closed);
      if (closed) {
        $('acct-rename-btn').classList.add('hidden');
        if (card) $('acct-limit-btn').disabled = true;
        $('acct-type').textContent += ` \u00b7 ${tab('js.close.on', { when: lf.date(new Date(shut), { day: 'numeric', month: 'short', year: 'numeric' }) })}`;
      }
      $('acct-delete-btn').textContent = tab(closed ? 'js.close.revive' : 'js.close.title');
      const shown2 = ['rename', 'update', 'match', 'delete', 'close'].filter((n) => !$(`acct-${n}-btn`).classList.contains('hidden'));
      $('acct-close-btn').classList.toggle('acct-center', shown2.length % 2 === 1);
    };
    const step = (d) => async () => { const x = new Date(st.y, st.m + d, 1); st.y = x.getFullYear(); st.m = x.getMonth(); shown = PAGE; await paint(); };
    $('acct-prev').onclick = step(-1);
    $('acct-next').onclick = step(1);
    $('acct-all').onclick = async () => { st.all = !st.all; shown = PAGE; await paint(); };
    $('acct-only').onclick = async () => { st.hide = !st.hide; shown = PAGE; await paint(); };
    $('acct-more').onclick = async () => { shown += PAGE; await paint(); };
    $('acct-match-btn').onclick = () => finish({ action: 'match', name, state: { ...st } });
    $('acct-update-btn').onclick = () => finish({ action: 'adjust', name, state: { ...st } });
    $('acct-rename-btn').onclick = () => finish({ action: 'rename', name, state: { ...st } });
    $('acct-delete-btn').onclick = () => finish({ action: closed ? 'revive' : 'delete', name, state: { ...st } });
    $('acct-close-btn').onclick = leaveOr(hooks, finish);
    await paint();
  });
}

// "-12.50" is allowed: cash and a bank account can go below zero.
function parseBalance(text) {
  const s = String(text ?? '').trim();
  const neg = s.startsWith('-');
  const body = neg ? s.slice(1).trim() : s;
  if (/^0+([.,]0{1,2})?$/.test(body)) return { ok: true, minor: 0 };
  const r = parseAmount(body);
  return r.ok ? { ok: true, minor: neg ? -r.minor : r.minor } : r;
}

// Update balance: the new balance, why it changes (a reason from the list) and what happened. Resolves a normalized correction, or null.
export function openAdjustDialog({ name, type, balance, symbol = '\u20b9', now = Date.now, hooks = {} } = {}) {
  const sym = cleanSymbol(symbol), credit = isOwed(type);
  const fmt = (v) => formatAmount(v, sym);
  return dialog('adj-dialog', hooks, (finish) => {
    let reason = '';
    $('adj-account').textContent = name;
    $('adj-current').textContent = credit ? tab('js.acct.current_owed', { amount: fmt(balance) }) : tab('js.acct.current', { amount: fmt(balance) });
    $('adj-new-label').textContent = credit ? tab('js.acct.new_owed') : tab('js.acct.new_balance');
    const input = $('adj-new'), note = $('adj-note'), status = $('adj-status');
    input.value = ''; note.value = ''; status.textContent = ''; $('adj-change').textContent = '';
    const chips = $('adj-reasons');
    chips.innerHTML = ADJUST_REASONS.map((r) => `<button type="button" data-r="${r}" aria-pressed="false">${esc(reasonLabel(r))}</button>`).join('');
    const preview = () => {
      const p = parseBalance(input.value);
      if (!input.value.trim() || !p.ok) { $('adj-change').textContent = ''; return null; }
      const diff = p.minor - balance;
      $('adj-change').textContent = !diff ? tab('js.acct.no_change') : diff > 0 ? tab(credit ? 'js.acct.owed_up' : 'js.acct.adds', { amount: fmt(diff) }) : tab(credit ? 'js.acct.owed_down' : 'js.acct.deducts', { amount: fmt(-diff) });
      return diff;
    };
    input.oninput = preview;
    chips.querySelectorAll('button').forEach((b) => { b.onclick = () => { reason = reason === b.dataset.r ? '' : b.dataset.r; chips.querySelectorAll('button').forEach((x) => { const on = x.dataset.r === reason; x.classList.toggle('selected', on); x.setAttribute('aria-pressed', String(on)); }); }; });
    $('adj-save-btn').onclick = () => {
      const text = input.value.trim();
      const p = text ? parseBalance(text) : { ok: false, error: tab('js.acct.enter_balance') };
      const diff = p.ok ? p.minor - balance : 0;
      // Every box that is missing is marked at once, top to bottom (Decision 719).
      if (!check([
        { el: input, ok: p.ok && diff !== 0, msg: p.ok ? tab('js.acct.no_change') : p.error },
        { el: chips, ok: !!reason, msg: tab('js.money.err_reason') },
        { el: note, ok: !!note.value.trim(), msg: tab('js.money.err_what') }
      ], { summary: status })) return;
      const r = normalize({ kind: 'adjust', amount: Math.abs(diff), dir: diff > 0 ? 'up' : 'down', account: name, reason, note: note.value, from: balance, to: p.minor, at: now() });
      if (!r.ok) { status.textContent = r.error; return; }
      finish(r.value);
    };
    $('adj-cancel-btn').onclick = leaveOr(hooks, finish);
  });
}

// Set or change a card's limit (Decision 726). A change asks why. Resolves a normalized limit entry, or null.
export function openLimitDialog({ name, limit = null, symbol = '\u20b9', now = Date.now, hooks = {} } = {}) {
  const sym = cleanSymbol(symbol), had = limit !== null;
  return dialog('limit-dialog', hooks, (finish) => {
    let reason = '';
    const input = $('lim-new'), chips = $('lim-reasons'), status = $('lim-status');
    $('lim-heading').textContent = tab(had ? 'js.limit.change' : 'js.limit.set');
    $('lim-account').textContent = had ? `${name} \u00b7 ${formatAmount(limit, sym)}` : name;
    $('lim-label').textContent = tab('js.limit.field');
    $('lim-why').textContent = tab('js.limit.why');
    $('lim-why').classList.toggle('hidden', !had);
    chips.classList.toggle('hidden', !had);
    $('lim-save-btn').textContent = tab('js.limit.save');
    $('lim-cancel-btn').textContent = tab('js.limit.cancel');
    input.value = ''; status.textContent = '';
    chips.innerHTML = LIMIT_REASONS.map((r) => `<button type="button" data-r="${r}" aria-pressed="false">${esc(tab(`js.limit.reason_${r}`))}</button>`).join('');
    const all = chips.querySelectorAll('button');
    all.forEach((b) => { b.onclick = () => { reason = b.dataset.r; all.forEach((x) => { const on = x === b; x.classList.toggle('selected', on); x.setAttribute('aria-pressed', String(on)); }); }; });
    $('lim-save-btn').onclick = () => {
      const p = parseAmount(input.value.trim());
      const same = p.ok && p.minor === limit;
      if (!check([
        { el: input, ok: p.ok && !same, msg: same ? tab('js.acct.no_change') : p.error },
        ...(had ? [{ el: chips, ok: !!reason, msg: tab('js.money.err_reason') }] : [])
      ], { summary: status })) return;
      const r = normalize({ kind: 'limit', to: p.minor, ...(had ? { from: limit, reason } : {}), account: name, at: now() });
      if (!r.ok) { status.textContent = r.error; return; }
      finish(r.value);
    };
    $('lim-cancel-btn').onclick = leaveOr(hooks, finish);
  });
}

// Add account: Bank account or Credit card (Cash in hand always exists), its name, what it holds or owes now and from when. Resolves an Opening balance, or null.
export function openAddAccountDialog({ existing = new Set(), symbol = '\u20b9', now = Date.now, hooks = {}, edit = null } = {}) {
  const pad = (n) => String(n).padStart(2, '0');
  const local = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  return dialog('addacct-dialog', hooks, (finish) => {
    let type = edit ? edit.type : 'bank';
    const nameEl = $('aa-name'), amtEl = $('aa-amount'), whenEl = $('aa-when'), status = $('aa-status');
    const limEl = $('aa-limit'); limEl.value = ''; $('aa-limit-label').textContent = tab('js.limit.field');
    const numEl = $('aa-number'), noteEl = $('aa-notes'); numEl.value = ''; noteEl.value = '';
    const partyEl = $('aa-party'), totalEl = $('aa-total'); partyEl.value = ''; totalEl.value = ''; $('aa-purpose').value = '';
    $('aa-notes-label').textContent = tab('js.acct.notes'); numEl.placeholder = noteEl.placeholder = tab('js.acct.optional_ph');
    nameEl.value = ''; amtEl.value = ''; whenEl.value = local(now()); status.textContent = '';
    // Edit (Decision 744): the same window filled in. The type stays; the limit changes only through Limit.
    const plain = (v) => (Number.isFinite(v) ? (v / 100).toFixed(2) : '');
    if (edit) {
      nameEl.value = edit.name; numEl.value = edit.number || ''; noteEl.value = edit.notes || ''; amtEl.value = plain(edit.amount); whenEl.value = local(edit.at);
      partyEl.value = edit.party || ''; totalEl.value = plain(edit.total); $('aa-purpose').value = edit.purpose || ''; limEl.value = plain(edit.limit);
    }
    limEl.disabled = !!edit;
    // The account's currency (Decision 774): chosen when added, fixed afterwards.
    const curBtn = $('aa-cur-btn');
    let picked = edit?.cur || symbol, scope = 'keep';
    curBtn.textContent = picked;
    curBtn.onclick = () => openCurrencySheet({
      value: picked, scope, extra: [symbol], scopes: edit ? ['keep', 'switch'] : [],
      onDone: (r) => { picked = r.cur; scope = r.scope || 'keep'; curBtn.textContent = picked; }
    });
    $('aa-heading').textContent = tab(edit ? 'js.acct.edit_title' : 'js.acct.add_title');
    $('aa-save-btn').textContent = tab(edit ? 'js.acct.save' : 'js.acct.add');
    $('aa-type').querySelectorAll('button').forEach((b) => { b.disabled = !!edit; });
    const paint = () => {
      $('aa-type').querySelectorAll('button').forEach((b) => { const on = b.dataset.type === type; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
      const card = type === 'credit' || type === 'prepaid', owed = type === 'credit', loan = type === 'loan', lent = loan || type === 'finance';
      for (const id of ['aa-party', 'aa-party-label']) $(id).classList.toggle('hidden', !loan);
      for (const id of ['aa-total', 'aa-total-label']) $(id).classList.toggle('hidden', !lent);
      for (const id of ['aa-purpose', 'aa-purpose-label']) $(id).classList.toggle('hidden', type !== 'finance');
      $('aa-purpose-label').textContent = tab('js.acct.purpose'); $('aa-purpose').placeholder = tab('js.acct.optional_ph');
      $('aa-party-label').textContent = tab('js.acct.lender'); $('aa-total-label').textContent = tab(loan ? 'js.acct.taken' : 'js.acct.given');
      $('aa-number-label').textContent = card ? tab('js.acct.card_number') : tab('js.acct.number');
      $('aa-amount-label').textContent = owed ? tab('js.acct.owed_now') : loan ? tab('js.acct.still_owed') : lent ? tab('js.acct.still_receive') : tab('js.acct.holds_now');
      $('aa-amount-label').classList.toggle('req', !owed); amtEl.setAttribute('aria-required', String(!owed));
      amtEl.placeholder = owed ? tab('js.acct.optional_ph') : '0.00';
      limEl.classList.toggle('hidden', type !== 'credit'); $('aa-limit-label').classList.toggle('hidden', type !== 'credit');
      if (edit) $('aa-amount-label').textContent = tab('js.acct.opening_amount');
      $('aa-name-label').textContent = card ? tab('js.acct.card_name') : loan ? tab('js.acct.loan_name') : lent ? tab('js.acct.borrower') : tab('js.acct.bank_name');
    };
    $('aa-type').querySelectorAll('button').forEach((b) => { b.onclick = () => { type = b.dataset.type; paint(); }; });
    paint();
    $('aa-save-btn').onclick = () => {
      const nm = nameEl.value.trim();
      const taken = !!nm && (existing.has(accountKey(nm)) || accountKey(nm) === accountKey(CASH_ACCOUNT));
      const missing = type !== 'credit' && !amtEl.value.trim();
      const p = amtEl.value.trim() ? parseBalance(amtEl.value) : { ok: true, minor: 0 };
      const at = new Date(whenEl.value).getTime();
      const lent = type === 'loan' || type === 'finance', total = lent ? parseAmount(totalEl.value.trim()) : null;
      const lim = type === 'credit' && !edit ? parseAmount(limEl.value.trim()) : null;
      if (!check([
        { el: nameEl, ok: !!nm && !taken, msg: taken ? tab('js.mset.name_taken') : tab('js.money.err_account_needed') },
        { el: amtEl, ok: !missing && p.ok && p.minor >= 0, msg: missing ? tab('js.acct.balance_needed') : p.ok ? tab('js.acct.start_negative') : p.error },
        ...(lim ? [{ el: limEl, ok: lim.ok, msg: lim.error }] : []),
        ...(type === 'loan' ? [{ el: partyEl, ok: !!partyEl.value.trim(), msg: tab('js.acct.lender_needed') }] : []),
        ...(total ? [{ el: totalEl, ok: total.ok, msg: total.error }] : []),
        { el: whenEl, ok: !Number.isNaN(at), msg: tab('js.moneyui.pick_date') }
      ], { summary: status })) return;
      if (edit) {
        const o = normalize({ kind: 'opening', cur: edit.cur, amount: p.minor, account: nm, acctType: type, at: whenEl.value === local(edit.at) ? edit.at : at, party: type === 'loan' ? partyEl.value : '', total: total?.minor, purpose: type === 'finance' ? $('aa-purpose').value : '' });
        if (!o.ok) { status.textContent = o.error; return; }
        finish({ opening: o.value, number: numEl.value.trim(), notes: noteEl.value.trim(), currency: { cur: picked, keep: scope === 'keep' } });
        return;
      }
      const cur = picked !== symbol ? picked : undefined; // the default is not stored
      const r = normalize({ kind: 'opening', cur, amount: p.minor, account: nm, acctType: type, at, party: type === 'loan' ? partyEl.value : '', total: total?.minor, purpose: type === 'finance' ? $('aa-purpose').value : '' });
      if (!r.ok) { status.textContent = r.error; return; }
      const first = lim ? normalize({ kind: 'limit', cur, to: lim.minor, account: nm, at }) : null;
      if (first && !first.ok) { status.textContent = first.error; return; }
      const more = cur || numEl.value.trim() || noteEl.value.trim() ? normalize({ kind: 'details', cur, account: nm, number: numEl.value, notes: noteEl.value, at }) : null;
      if (more && !more.ok) { status.textContent = more.error; return; }
      finish({ ...r.value, ...(first ? { firstLimit: first.value } : {}), ...(more ? { firstDetails: more.value } : {}) });
    };
    $('aa-cancel-btn').onclick = leaveOr(hooks, finish);
  });
}

// Match statement (Decision 784): every line starts ticked; the ticks are not saved. Resolves a correction for the difference, or null.
export function openMatchDialog({ items, key, symbol = '\u20b9', now = Date.now, hooks = {}, beforePick = () => {}, readPdf = null, askPassword = async () => null } = {}) {
  const sym = cleanSymbol(symbol), pad = (n) => String(n).padStart(2, '0');
  const fmt = (v) => formatAmount(v, sym), signed = (v) => (v > 0 ? '+' : v < 0 ? '\u2212' : '') + fmt(Math.abs(v));
  const date = (ms) => lf.date(new Date(ms), { day: 'numeric', month: 'short', year: 'numeric' });
  return dialog('match-dialog', hooks, (finish) => {
    const dayEl = $('match-day'), balEl = $('match-balance'), listEl = $('match-list'), fix = $('match-fix-btn');
    const today = new Date(now());
    const unticked = new Set();
    let L, end, result = null;
    const whole = ledger(items, key);
    $('match-account').textContent = whole.account.name;
    $('match-balance-label').textContent = isOwed(whole.account.type) ? tab('js.match.owed') : tab('js.match.balance');
    dayEl.value = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    balEl.value = '';
    const total = () => {
      const p = parseBalance(balEl.value), ok = !!balEl.value.trim() && p.ok && !!L;
      result = ok ? matchUp({ lines: L.lines, close: L.close, statement: p.minor, unticked }) : null;
      $('match-sum').textContent = result ? `${tab('js.match.cleared', { amount: fmt(result.cleared) })} \u00b7 ${result.diff ? tab('js.match.diff', { amount: signed(result.diff) }) : tab('js.match.done')}` : '';
      const name = (l) => `${describeLine(l).title} ${fmt(Math.abs(l.delta))} (${date(l.at)})`;
      $('match-hint').textContent = result?.hint ? tab('js.match.hint', { lines: result.hint.map((l) => `${tab(unticked.has(l.seq) ? 'js.match.tick' : 'js.match.untick')} ${name(l)}`).join(', ') }) : '';
      fix.classList.toggle('hidden', !result?.diff);
      if (result?.diff) fix.textContent = tab('js.match.fix', { amount: signed(result.diff) });
    };
    // A statement file (Decision 785): the days it covers start unticked, and each pair is ticked only when confirmed.
    const props = $('match-proposals');
    const iso = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
    // Asks until the password opens the file or the owner cancels.
    const unlocked = async (open) => {
      for (let wrong = false; ; wrong = true) {
        const password = await askPassword(wrong);
        if (password === null || password === undefined) throw Object.assign(new Error('cancelled'), { code: 'cancelled' });
        try { return await open(password); } catch (err) { if (err.code !== 'wrong') throw err; }
      }
    };
    // Every table the file may hold: one, or one per sheet. A .zip gives its first statement file.
    const tablesOf = async (name, bytes) => {
      if (/\.zip$/i.test(name)) {
        const e = zipEntry(bytes);
        if (!e) throw new Error('no statement inside');
        return tablesOf(e.name, e.locked ? await unlocked(e.open) : await e.open(''));
      }
      if (/\.pdf$/i.test(name)) return [pdfRows(await readPdf(bytes))];
      if (!/\.xlsx$/i.test(name)) return [parseCsv(new TextDecoder().decode(bytes))];
      const { readXlsx } = await import('./office-read.js');
      const book = isOle2(bytes) ? await unlocked((password) => unlockXlsx(bytes, password)) : bytes;
      const wb = readXlsx(book);
      return wb.names.map((_, i) => Array.from(wb.load(i).rows, (r) => Array.from(r || [], (c) => {
        const x = c && wb.xfs[c.s], at = x?.date && c.k === 'n' && /^mm?(?!m)/i.test(x.code) ? parseDay(c.v, true) : null; // a month-first date cell
        return at === null ? c?.v ?? '' : iso(at);
      })));
    };
    let filled = '';
    const show = (got) => {
      if (!got.found || !got.entries.length) { props.textContent = tab('js.match.unreadable'); return; }
      const days = got.entries.map((e) => e.at), first = Math.min(...days);
      dayEl.value = iso(Math.max(...days));
      if (got.closing !== null && (!balEl.value.trim() || balEl.value === filled)) balEl.value = filled = (got.closing / 100).toFixed(2); // a typed balance is kept
      list();
      const box = (l) => listEl.querySelector(`input[data-seq="${l.seq}"]`);
      const tick = (l, on) => { const c = box(l); if (c) { c.checked = on; c.onchange(); } };
      for (const l of L.lines) if (l.at >= first) tick(l, false);
      const { pairs, missing } = propose(got.entries, L.lines);
      const line = (e) => `<span>${esc(e.text || date(e.at))}<small>${esc(date(e.at))}</small></span><b>${esc(signed(e.delta))}</b>`;
      props.innerHTML = `<p>${esc(tab('js.match.found', { pairs: pairs.length, missing: missing.length, skipped: got.skipped }))}</p>`
        + pairs.map((p, i) => `<div class="bal-row">${line(p.entry)}<button type="button" class="secondary-btn" data-i="${i}">${esc(tab('js.match.confirm'))}</button><small class="match-with">${esc(describeLine(p.line).title)}</small></div>`).join('')
        + (missing.length ? `<p class="muted">${esc(tab('js.match.missing'))}</p>${missing.map((e) => `<div class="bal-row">${line(e)}</div>`).join('')}` : '');
      props.querySelectorAll('button[data-i]').forEach((b) => { b.onclick = () => { tick(pairs[Number(b.dataset.i)].line, true); b.parentElement.remove(); }; });
    };
    $('match-file-btn').onclick = () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.zip,application/zip,.pdf,application/pdf,.csv,.xlsx,text/csv,text/comma-separated-values,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file || $('match-dialog').classList.contains('hidden')) return; // closed or locked meanwhile
        try {
          if (file.size > 5 * 1024 * 1024) throw new Error('too large');
          let got = null;
          const name = file.type === 'application/pdf' && !/\.pdf$/i.test(file.name) ? `${file.name}.pdf` : file.name;
          for (const rows of await tablesOf(name, new Uint8Array(await file.arrayBuffer()))) { got = readRows(rows, { owed: isOwed(whole.account.type) }); if (got.entries.length) break; }
          show(got);
        } catch (err) { props.textContent = err.code === 'cancelled' || err.name === 'PasswordException' ? '' : tab('js.match.unreadable'); }
      };
      beforePick();
      input.click();
    };
    props.textContent = '';
    const list = () => {
      props.textContent = '';
      const [y, m, d] = dayEl.value.split('-').map(Number);
      end = y ? new Date(y, m - 1, d + 1).getTime() : null;
      L = end === null ? null : ledger(items, key, { until: end });
      unticked.clear();
      const rows = L ? L.lines.filter((l) => l.kind !== 'opening' && l.delta).reverse() : [];
      listEl.innerHTML = rows.map((l) => `<label class="bal-row"><input type="checkbox" data-seq="${l.seq}" checked><span>${esc(describeLine(l).title)}<small>${esc(date(l.at))}</small></span><b>${esc(signed(l.delta))}</b></label>`).join('');
      listEl.querySelectorAll('input').forEach((c) => { c.onchange = () => { const s = Number(c.dataset.seq); if (c.checked) unticked.delete(s); else unticked.add(s); total(); }; });
      total();
    };
    dayEl.onchange = list;
    balEl.oninput = total;
    fix.onclick = () => {
      if (!result?.diff) return;
      const at = Math.min(now(), end - 1);
      const r = normalize({ kind: 'adjust', amount: Math.abs(result.diff), dir: result.diff > 0 ? 'up' : 'down', account: whole.account.name, reason: 'reconciled', note: tab('js.match.note', { date: date(at) }), from: L.close, to: L.close + result.diff, at });
      if (r.ok) finish(r.value); else $('match-hint').textContent = r.error;
    };
    $('match-close-btn').onclick = leaveOr(hooks, finish);
    list();
  });
}
