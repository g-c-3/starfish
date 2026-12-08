// Money form and repayment dialogs (Decisions 126, 128). DOM only; saving and reading rows stays in app.js.
// hooks.open(finish) registers the dialog so a lock can close it; hooks.close() clears that.
import { LOAN_KINDS, UPCOMING_KINDS, GROUPS, BANK_VIA, VIA_LABELS, groupOf, splitMethods, joinMethods, parseAmount, normalize, addRepayment, remaining, formatAmount, recentValues } from './money.js';
import { createTagControl, MAX_TAGS } from './tags.js';
import { accountsOf, defaultAccountFor, CASH_ACCOUNT, accountKey } from './balance.js';
import * as lf from './fmt.js';
import { t as tmu } from './i18n.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const toLocalInput = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const toDateInput = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const plainInput = (minor) => (minor / 100).toFixed(2).replace(/\.00$/, '').replace('.', lf.separators().decimal); // the field shows the phone's decimal mark; parseAmount reads either
const shortDate = (ms) => lf.date(new Date(ms), { day: 'numeric', month: 'short', year: 'numeric' });
const DEFAULT_METHODS = ['Cash', 'UPI', 'Debit Card', 'Credit Card', 'IMPS', 'RTGS', 'NEFT'];
const kindHint = () => tmu('js.moneyui.kind_hint'); // read when asked: the status line is compared with it
const sameMinute = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.floor(a / 60000) === Math.floor(b / 60000);

// A method chip adds or removes its name in the field; several make one payment, joined with " + " (Decision 707).
// The field stays typeable: the chips follow what it holds.
function bindMethodChips(box, input, values, onPick = null) {
  box.innerHTML = values.map((v) => `<button type="button" data-v="${esc(v)}">${esc(v)}</button>`).join('');
  const paint = () => {
    const on = new Set(splitMethods(input.value).map((m) => m.toLowerCase()));
    box.querySelectorAll('button').forEach((b) => b.classList.toggle('selected', on.has(b.dataset.v.toLowerCase())));
  };
  box.querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      const list = splitMethods(input.value);
      const at = list.findIndex((m) => m.toLowerCase() === b.dataset.v.toLowerCase());
      if (at >= 0) list.splice(at, 1); else list.push(b.dataset.v);
      input.value = joinMethods(list);
      paint();
      if (onPick) onPick();
    };
  });
  input.addEventListener('input', paint);
  paint();
}

// One name per chip: a stored "Cash + UPI" gives Cash and UPI. The old single "Card" is no longer offered (Debit Card and Credit Card
// replace it); entries that hold it keep reading as before.
function methodChoices(items) {
  const out = [];
  const seen = new Set();
  const add = (m) => { const k = m.toLowerCase(); if (k !== 'card' && !seen.has(k)) { seen.add(k); out.push(m); } };
  for (const v of recentValues(items, 'method', 20)) splitMethods(v).forEach(add);
  for (const it of items) for (const r of (it.repayments || [])) splitMethods(r.method).forEach(add);
  DEFAULT_METHODS.forEach(add);
  return out.slice(0, 12);
}

// What the last completed form held beyond the amount details: the chosen tags and the Notes (Decisions 589, 590).
let lastExtras = { tags: [], notes: '' };
export const moneyFormExtras = () => ({ tags: lastExtras.tags.slice(), notes: lastExtras.notes });

// Resolves a normalized details object, or null (cancelled). details prefills an edit.
// Lent and Borrowed carry a repayments section at the end; the kind is fixed while any repayment is listed,
// because switching it would change what the repayments mean.
// draft (Decision 189): attach('form', get) keeps the fields while the form is open; touch() follows each change.
export function openMoneyForm({ details = null, items = [], symbol = '₹', heading = tmu('js.moneyui.new_entry'), hooks = {}, draft = null, tags = [], notes = '', known = [], toast = () => {} } = {}) {
  return new Promise((resolve) => {
    const dlg = $('money-dialog'), status = $('mf-status');
    const amountEl = $('mf-amount'), methodEl = $('mf-method'), notesEl = $('mf-notes');
    const whenEl = $('mf-when'), personEl = $('mf-person'), dueEl = $('mf-due');
    const repAmt = $('mf-rep-amount'), repWhen = $('mf-rep-when'), repMethod = $('mf-rep-method'), repNote = $('mf-rep-note');
    const viaEl = $('mf-via-chips');
    const reps = details && details.repayments ? details.repayments.map((r) => ({ ...r })) : [];
    let kind = details ? details.kind : 'spent';
    let via = details && details.via ? details.via : '';
    let done = false;

    $('mf-heading').textContent = heading;
    $('mf-symbol').textContent = symbol;
    amountEl.value = details ? plainInput(details.amount) : '';
    notesEl.value = notes || '';
    methodEl.value = details ? details.method : '';
    whenEl.value = toLocalInput(details ? details.at : Date.now());
    personEl.value = details && details.person ? details.person : '';
    dueEl.value = details && details.due ? toDateInput(details.due) : '';
    status.textContent = '';
    repAmt.value = ''; repMethod.value = ''; repNote.value = '';
    repWhen.value = toLocalInput(Date.now());

    const touch = () => { if (draft) draft.touch(); };
    // Tags (Decision 589): the shared control, up to three. An older entry that has a category and no tag starts with it as a tag.
    const seed = tags.length ? tags : String(details && details.category ? details.category : '').split(',').map((t) => t.trim()).filter(Boolean).slice(0, MAX_TAGS);
    const tagCtl = createTagControl($('mf-tags'), { max: MAX_TAGS, selected: seed, getKnown: () => known, toast, onChange: touch });
    // Account (Decision 711): the account the money moved in or out of. A new entry starts with the account last used with its method, until one is chosen.
    const accountEl = $('mf-account'), counterEl = $('mf-counter');
    let accountAuto = !details, counterAuto = !details;
    accountEl.value = details && details.account ? details.account : '';
    counterEl.checked = !!(details && details.counter);
    const fillAccount = () => { accountEl.value = defaultAccountFor(items, splitMethods(methodEl.value)[0]); };
    const paintAccountChips = () => {
      const box = $('mf-account-chips');
      const cash = accountKey(CASH_ACCOUNT);
      const names = [...accountsOf(items).values()].sort((x, y) => (x.key === cash ? -1 : y.key === cash ? 1 : x.name.localeCompare(y.name))).map((a) => a.name);
      box.innerHTML = names.map((n) => `<button type="button" data-v="${esc(n)}" class="${accountKey(accountEl.value) === accountKey(n) ? 'selected' : ''}">${esc(n)}</button>`).join('');
      box.querySelectorAll('button').forEach((b) => { b.onclick = () => { accountEl.value = accountKey(accountEl.value) === accountKey(b.dataset.v) ? '' : b.dataset.v; accountAuto = false; paintAccountChips(); touch(); }; });
    };
    accountEl.addEventListener('input', () => { accountAuto = false; paintAccountChips(); });
    counterEl.addEventListener('change', () => { counterAuto = false; });
    // Deposit takes from Cash in hand by default; Withdrawal gives to it for ATM. Switched off per entry.
    const defaultCounter = () => { if (counterAuto) counterEl.checked = kind === 'deposit' || (kind === 'withdrawal' && via === 'atm'); };
    // Split amounts (Decision 708): two or more methods list one amount field each; one field left empty takes what remains.
    const splitVals = new Map((details && Array.isArray(details.splits) ? details.splits : []).map((p) => [p.method.toLowerCase(), plainInput(p.amount)]));
    const splitAcc = new Map((details && Array.isArray(details.splits) ? details.splits : []).filter((p) => p.account).map((p) => [p.method.toLowerCase(), p.account]));
    const splitBox = $('mf-split'), splitList = $('mf-split-list'), splitLeft = $('mf-split-left');
    const splitRead = () => splitMethods(methodEl.value).map((m) => {
      const el = splitList.querySelector(`input[data-m="${CSS.escape(m.toLowerCase())}"]`);
      const ac = splitList.querySelector(`input[data-a="${CSS.escape(m.toLowerCase())}"]`);
      return { method: m, text: el ? el.value : (splitVals.get(m.toLowerCase()) || ''), account: ac ? ac.value.trim() : (splitAcc.get(m.toLowerCase()) || '') };
    });
    const paintLeft = () => {
      const total = parseAmount(amountEl.value);
      const rows = splitRead();
      if (!total.ok || rows.length < 2) { splitLeft.textContent = ''; return; }
      let sum = 0;
      for (const r of rows) { if (r.text.trim()) { const a = parseAmount(r.text); if (a.ok) sum += a.minor; } }
      const left = total.minor - sum;
      splitLeft.textContent = left > 0 ? tmu('js.moneyui.split_left', { amount: formatAmount(left, symbol) }) : left < 0 ? tmu('js.moneyui.split_over', { amount: formatAmount(-left, symbol) }) : tmu('js.moneyui.split_done');
    };
    const renderSplit = () => {
      const names = splitMethods(methodEl.value);
      for (const r of splitList.querySelectorAll('input[data-m]')) splitVals.set(r.dataset.m, r.value);
      for (const r of splitList.querySelectorAll('input[data-a]')) splitAcc.set(r.dataset.a, r.value);
      const on = names.length > 1;
      splitBox.classList.toggle('hidden', !on);
      if (!on) { splitList.innerHTML = ''; splitLeft.textContent = ''; return; }
      splitList.innerHTML = names.map((m) => `<div class="rep-item"><label>${esc(m)}</label><input type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" data-m="${esc(m.toLowerCase())}" value="${esc(splitVals.get(m.toLowerCase()) || '')}" aria-label="${esc(tmu('js.moneyui.split_aria', { method: m }))}"/><input type="text" autocomplete="off" maxlength="40" placeholder="${esc(tmu('js.moneyui.account_ph'))}" data-a="${esc(m.toLowerCase())}" value="${esc(splitAcc.get(m.toLowerCase()) || '')}" aria-label="${esc(tmu('js.moneyui.account_aria', { method: m }))}"/></div>`).join('');
      splitList.querySelectorAll('input').forEach((el) => el.addEventListener('input', () => { paintLeft(); touch(); }));
      if (accountAuto) fillAccount();
      paintLeft();
    };
    splitList.innerHTML = ''; // the fields of the previous form are not read into this one
    amountEl.addEventListener('input', paintLeft);
    methodEl.addEventListener('input', renderSplit);
    methodEl.addEventListener('input', () => { if (accountAuto) { fillAccount(); paintAccountChips(); } });
    const methods = methodChoices(items);
    bindMethodChips($('mf-method-chips'), methodEl, methods, () => { renderSplit(); if (accountAuto) { fillAccount(); paintAccountChips(); } touch(); });
    renderSplit();
    paintAccountChips();
    bindMethodChips($('mf-rep-chips'), repMethod, methods);

    const kindEl = $('mf-kind'), groupEl = $('mf-group');
    // Bank: how it was made. A second tap on the chosen one clears it.
    const paintVia = () => {
      viaEl.innerHTML = BANK_VIA.map((v) => `<button type="button" data-v="${v}" class="${via === v ? 'selected' : ''}">${esc(VIA_LABELS[v])}</button>`).join('');
      viaEl.querySelectorAll('button').forEach((b) => { b.onclick = () => { via = via === b.dataset.v ? '' : b.dataset.v; paintVia(); defaultCounter(); touch(); }; });
    };
    const applyKind = () => {
      const locked = reps.length > 0;
      const group = groupOf(kind);
      groupEl.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('active', b.dataset.group === group);
        b.disabled = locked && b.dataset.group !== group;
      });
      kindEl.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('hidden', b.dataset.group !== group);
        b.classList.toggle('active', b.dataset.kind === kind);
        b.disabled = locked && b.dataset.kind !== kind;
      });
      const loan = LOAN_KINDS.includes(kind), upcoming = UPCOMING_KINDS.includes(kind);
      $('mf-loan').classList.toggle('hidden', !(loan || upcoming));
      $('mf-repay').classList.toggle('hidden', !loan);
      $('mf-via').classList.toggle('hidden', group !== 'bank');
      $('mf-counter-row').classList.toggle('hidden', group !== 'bank');
      defaultCounter();
      if (locked) { if (!status.textContent) status.textContent = kindHint(); }
      else if (status.textContent === kindHint()) status.textContent = '';
    };
    const renderReps = () => {
      const list = $('mf-rep-list');
      list.innerHTML = reps.map((r, i) => `<div class="rep-item"><span>${esc(formatAmount(r.amount, symbol))} · ${esc(shortDate(r.at))}${r.method ? ` · ${esc(r.method)}` : ''}${r.note ? ` · ${esc(r.note)}` : ''}</span><button type="button" class="rep-del" data-i="${i}" aria-label="${esc(tmu('js.moneyui.remove_repayment'))}">×</button></div>`).join('');
      list.querySelectorAll('.rep-del').forEach((b) => { b.onclick = () => { reps.splice(Number(b.dataset.i), 1); renderReps(); applyKind(); touch(); }; });
    };
    kindEl.querySelectorAll('button').forEach((b) => { b.onclick = () => { if (!reps.length) { kind = b.dataset.kind; applyKind(); touch(); } }; });
    groupEl.querySelectorAll('button').forEach((b) => { b.onclick = () => { if (!reps.length && groupOf(kind) !== b.dataset.group) { kind = GROUPS.find((g) => g.id === b.dataset.group).kinds[0]; applyKind(); touch(); } }; });
    paintVia();
    renderReps();
    applyKind();

    // + keeps the repayment in the list; it is saved with the entry on Continue. Partial amounts can be followed by more.
    $('mf-rep-add').onclick = () => {
      const total = parseAmount(amountEl.value);
      if (!total.ok) { status.textContent = tmu('js.moneyui.enter_amount'); return; }
      const a = parseAmount(repAmt.value);
      if (!a.ok) { status.textContent = a.error; return; }
      const left = total.minor - reps.reduce((n, r) => n + r.amount, 0);
      if (a.minor > left) { status.textContent = left > 0 ? tmu('js.moneyui.left_to_repay', { amount: formatAmount(left, symbol) }) : tmu('js.moneyui.fully_repaid'); return; }
      const at = new Date(repWhen.value).getTime();
      if (Number.isNaN(at)) { status.textContent = tmu('js.moneyui.pick_repay_date'); return; }
      reps.push({ amount: a.minor, at, method: repMethod.value.trim(), note: repNote.value.trim() });
      reps.sort((x, y) => x.at - y.at);
      repAmt.value = ''; repMethod.value = ''; repNote.value = '';
      repWhen.value = toLocalInput(Date.now());
      status.textContent = '';
      renderReps();
      applyKind();
      touch();
    };

    dlg.oninput = dlg.onchange = draft ? touch : null;
    const detach = draft ? draft.attach('form', () => ({
      kind, via, doneAt: details && details.doneAt ? details.doneAt : null, amount: amountEl.value, tags: tagCtl.get(), newTag: tagCtl.typed(), notes: notesEl.value, method: methodEl.value, splits: splitRead(), account: accountEl.value, counter: counterEl.checked ? CASH_ACCOUNT : '', when: whenEl.value,
      person: personEl.value, due: dueEl.value, reps: reps.map((r) => ({ ...r }))
    })) : null;
    const finish = (value) => {
      if (done) return;
      done = true;
      if (detach) detach();
      methodEl.removeEventListener('input', renderSplit);
      amountEl.removeEventListener('input', paintLeft);
      dlg.classList.add('hidden');
      document.activeElement?.blur?.();
      if (hooks.close) hooks.close();
      resolve(value);
    };
    $('mf-continue-btn').onclick = () => {
      const a = parseAmount(amountEl.value);
      if (!a.ok) { status.textContent = a.error; return; }
      let at = new Date(whenEl.value).getTime();
      if (Number.isNaN(at)) { status.textContent = tmu('js.moneyui.pick_date'); return; }
      if (details && sameMinute(at, details.at)) at = details.at; // the picker holds whole minutes; unchanged means unchanged
      const loan = LOAN_KINDS.includes(kind), upcoming = UPCOMING_KINDS.includes(kind);
      if (loan && repAmt.value.trim()) { status.textContent = tmu('js.moneyui.tap_plus'); return; }
      tagCtl.commitTyped(); // a tag typed but not yet added still counts, when there is room
      const chosen = tagCtl.get();
      const input = { kind, amount: a.minor, category: chosen.join(', '), method: methodEl.value, at };
      const acct = accountEl.value.trim();
      if (acct) input.account = acct;
      if (groupOf(kind) === 'bank' && counterEl.checked && acct && accountKey(acct) !== accountKey(CASH_ACCOUNT)) input.counter = CASH_ACCOUNT;
      const names = splitMethods(methodEl.value);
      if (names.length > 1) {
        const rows = splitRead();
        const blank = rows.filter((r) => !r.text.trim());
        const parts = [];
        for (const r of rows) {
          if (!r.text.trim()) continue;
          const p = parseAmount(r.text);
          if (!p.ok) { status.textContent = p.error; return; }
          parts.push({ method: r.method, amount: p.minor, ...(r.account ? { account: r.account } : {}) });
        }
        if (blank.length === 1) parts.push({ method: blank[0].method, amount: a.minor - parts.reduce((n, p) => n + p.amount, 0) });
        else if (blank.length > 1) { status.textContent = tmu('js.money.err_split_part'); return; }
        input.splits = rows.map((r) => parts.find((p) => p.method === r.method));
      }
      if (loan || upcoming) {
        input.person = personEl.value;
        input.due = dueEl.value ? new Date(`${dueEl.value}T00:00:00`).getTime() : null;
      }
      if (loan) input.repayments = reps;
      if (upcoming) input.doneAt = details && details.doneAt ? details.doneAt : null;
      if (groupOf(kind) === 'bank') input.via = via;
      const r = normalize(input);
      if (!r.ok) { status.textContent = r.error; return; }
      lastExtras = { tags: chosen, notes: notesEl.value.trim() };
      finish(r.value);
    };
    $('mf-cancel-btn').onclick = () => (hooks.leave ? hooks.leave() : finish(null));
    dlg.classList.remove('hidden');
    if (hooks.open) hooks.open(finish);
  });
}

// Resolves the details object with the repayment added, or null. The amount is pre-filled with what remains.
export function openRepayDialog({ details, items = [], symbol = '₹', hooks = {} } = {}) {
  return new Promise((resolve) => {
    const dlg = $('repay-dialog'), status = $('rp-status');
    const amountEl = $('rp-amount'), whenEl = $('rp-when'), methodEl = $('rp-method'), noteEl = $('rp-note');
    let done = false;
    amountEl.value = plainInput(remaining(details));
    whenEl.value = toLocalInput(Date.now());
    methodEl.value = '';
    noteEl.value = '';
    status.textContent = '';
    bindMethodChips($('rp-method-chips'), methodEl, methodChoices(items));
    $('rp-hint').textContent = tmu('js.moneyui.remaining', { amount: formatAmount(remaining(details), symbol) });

    const finish = (value) => {
      if (done) return;
      done = true;
      dlg.classList.add('hidden');
      document.activeElement?.blur?.();
      if (hooks.close) hooks.close();
      resolve(value);
    };
    $('rp-add-btn').onclick = () => {
      const at = new Date(whenEl.value).getTime();
      const r = addRepayment(details, { amount: amountEl.value, at: Number.isNaN(at) ? undefined : at, method: methodEl.value, note: noteEl.value });
      if (!r.ok) { status.textContent = r.error; return; }
      finish(r.value);
    };
    $('rp-cancel-btn').onclick = () => (hooks.leave ? hooks.leave() : finish(null));
    dlg.classList.remove('hidden');
    if (hooks.open) hooks.open(finish);
  });
}
