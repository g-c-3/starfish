// Money form and repayment dialogs (Decisions 126, 128). DOM only; saving and reading rows stays in app.js.
// hooks.open(finish) registers the dialog so a lock can close it; hooks.close() clears that.
import { isLent } from './balance.js';
import { shownName } from './acctdetails.js';
import { check } from './fieldcheck.js';
import { LOAN_KINDS, UPCOMING_KINDS, GROUPS, KIND_LABELS, groupOf, splitMethods, joinMethods, parseAmount, normalize, addRepayment, remaining, formatAmount, recentValues } from './money.js';
import { createTagControl, MAX_TAGS } from './tags.js';
import { accountsOf, CASH_ACCOUNT, accountKey } from './balance.js';
import * as lf from './fmt.js';
import { t as tmu } from './i18n.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const toLocalInput = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const toDateInput = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const plainInput = (minor) => (minor / 100).toFixed(2).replace(/\.00$/, '').replace('.', lf.separators().decimal); // the field shows the phone's decimal mark; parseAmount reads either
const shortDate = (ms) => lf.date(new Date(ms), { day: 'numeric', month: 'short', year: 'numeric' });
// A payment's method fixes the kind of account (Decision 751). A method of the person's own fits any.
const METHOD_TYPE = { cash: ['cash'], upi: ['bank', 'credit'], online: ['bank', 'credit', 'prepaid'], 'debit card': ['bank'], imps: ['bank'], rtgs: ['bank'], neft: ['bank'], 'credit card': ['credit'], 'prepaid card': ['prepaid'] }; // Others, and a mode of the person's own, fit any account
export const accountsFor = (method, items) => [...accountsOf(items).values()].filter((a) => {
  const t = METHOD_TYPE[String(method).trim().toLowerCase()], type = a.key === accountKey(CASH_ACCOUNT) ? 'cash' : a.type;
  return a.details.closedAt === null && !isLent(type) && (!t || t.includes(type));
});

// An optional link to another account turns a payment into a move between two accounts (Decision 755):
// [the types of account it lands on or comes from]. A move is never Spent or Received.
export const LINKS = {
  spent: { Deposit: ['bank'], Repayment: ['loan'], Transfer: ['bank', 'finance'], 'Top-up': ['prepaid'], 'Bill Payment': ['credit'] },
  received: { Withdrawal: ['bank'], Loan: ['loan'], Repayment: ['finance'], 'Cash advance': ['credit'], Transfer: ['bank'] },
};
export const ofTypes = (types, items) => [...accountsOf(items).values()].filter((a) => a.details.closedAt === null && types.includes(a.key === accountKey(CASH_ACCOUNT) ? 'cash' : a.type));

const DEFAULT_METHODS = ['Cash', 'UPI', 'Debit Card', 'Credit Card', 'Prepaid Card', 'Online', 'IMPS', 'RTGS', 'NEFT', 'Others'];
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
export function openMoneyForm({ details = null, items = [], symbol = '₹', heading = tmu('js.moneyui.new_entry'), hooks = {}, draft = null, tags = [], notes = '', known = [], toast = () => {}, defaults = {}, onRemember = null, addAccount = null } = {}) {
  return new Promise((resolve) => {
    const dlg = $('money-dialog'), status = $('mf-status');
    const amountEl = $('mf-amount'), methodEl = $('mf-method'), notesEl = $('mf-notes');
    const whenEl = $('mf-when'), personEl = $('mf-person'), dueEl = $('mf-due');
    const repAmt = $('mf-rep-amount'), repWhen = $('mf-rep-when'), repMethod = $('mf-rep-method'), repNote = $('mf-rep-note');
    const reps = details && details.repayments ? details.repayments.map((r) => ({ ...r })) : [];
    let kind = details ? details.kind : 'spent';
    const groupNow = () => groupOf(kind);
    const via = details && details.via ? details.via : ''; // an old Bank entry keeps how it was made; the form no longer asks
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
    // The account of a new entry is asked after Continue (Decision 713). An edit of a linked entry shows it as chips and keeps what is stored.
    const accountEl = $('mf-account');
    let syncSmart = () => {};
    const hasAccount = !!(details && details.account);
    const counterKept = details && details.counter ? details.counter : '';
    accountEl.value = hasAccount ? details.account : '';
    const paintAccountChips = () => {
      const box = $('mf-account-chips');
      const cash = accountKey(CASH_ACCOUNT);
      const names = [...accountsOf(items).values()].filter((a) => a.key === accountKey(accountEl.value) || (a.details.closedAt === null && !isLent(a.type))).sort((x, y) => (x.key === cash ? -1 : y.key === cash ? 1 : x.name.localeCompare(y.name))).map((a) => a.name);
      const all = accountsOf(items);
      box.innerHTML = names.map((n) => `<button type="button" data-v="${esc(n)}" class="${accountKey(accountEl.value) === accountKey(n) ? 'selected' : ''}">${esc(shownName(n, all.get(accountKey(n))?.details.number))}</button>`).join('');
      box.querySelectorAll('button').forEach((b) => { b.onclick = () => { accountEl.value = accountKey(accountEl.value) === accountKey(b.dataset.v) ? '' : b.dataset.v; paintAccountChips(); touch(); }; });
    };
    accountEl.addEventListener('input', paintAccountChips);
    // Split amounts (Decision 708): two or more methods list one amount field each; one field left empty takes what remains.
    const splitVals = new Map((details && Array.isArray(details.splits) ? details.splits : []).map((p) => [p.method.toLowerCase(), plainInput(p.amount)]));
    const splitAcc = new Map((details && Array.isArray(details.splits) ? details.splits : []).filter((p) => p.account).map((p) => [p.method.toLowerCase(), p.account]));
    const splitBox = $('mf-split'), splitList = $('mf-split-list'), splitLeft = $('mf-split-left');
    const splitRead = () => splitMethods(methodEl.value).map((m) => {
      const el = splitList.querySelector(`input[data-m="${CSS.escape(m.toLowerCase())}"]`);
      return { method: m, text: el ? el.value : (splitVals.get(m.toLowerCase()) || ''), account: splitAcc.get(m.toLowerCase()) || '' };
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
      const on = names.length > 1;
      splitBox.classList.toggle('hidden', !on);
      if (!on) { splitList.innerHTML = ''; splitLeft.textContent = ''; return; }
      splitList.innerHTML = names.map((m) => `<div class="rep-item"><label>${esc(m)}</label><input type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" data-m="${esc(m.toLowerCase())}" value="${esc(splitVals.get(m.toLowerCase()) || '')}" aria-label="${esc(tmu('js.moneyui.split_aria', { method: m }))}"/></div>`).join('');
      splitList.querySelectorAll('input').forEach((el) => el.addEventListener('input', () => { paintLeft(); touch(); }));
      paintLeft();
    };
    splitList.innerHTML = ''; // the fields of the previous form are not read into this one
    amountEl.addEventListener('input', paintLeft);
    methodEl.addEventListener('input', renderSplit);
    const methods = methodChoices(items);
    bindMethodChips($('mf-method-chips'), methodEl, methods, () => { renderSplit(); touch(); });
    renderSplit();
    paintAccountChips();
    bindMethodChips($('mf-rep-chips'), repMethod, methods);

    const kindEl = $('mf-kind'), groupEl = $('mf-group');
    const applyKind = () => {
      const locked = reps.length > 0;
      const group = groupNow();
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
      $('mf-methodbox').classList.toggle('hidden', group === 'bank'); // Bank asks only amount, day, name and notes (Decisions 713, 716)
      $('mf-accountbox').classList.toggle('hidden', !hasAccount);
      syncSmart();
      if (locked) { if (!status.textContent) status.textContent = kindHint(); }
      else if (status.textContent === kindHint()) status.textContent = '';
    };
    const renderReps = () => {
      const list = $('mf-rep-list');
      list.innerHTML = reps.map((r, i) => `<div class="rep-item"><span>${esc(formatAmount(r.amount, symbol))} · ${esc(shortDate(r.at))}${r.method ? ` · ${esc(r.method)}` : ''}${r.note ? ` · ${esc(r.note)}` : ''}</span><button type="button" class="rep-del" data-i="${i}" aria-label="${esc(tmu('js.moneyui.remove_repayment'))}">×</button></div>`).join('');
      list.querySelectorAll('.rep-del').forEach((b) => { b.onclick = () => { reps.splice(Number(b.dataset.i), 1); renderReps(); applyKind(); touch(); }; });
    };
    kindEl.querySelectorAll('button').forEach((b) => { b.onclick = () => { if (reps.length) return; kind = b.dataset.kind; applyKind(); touch(); }; });
    groupEl.querySelectorAll('button').forEach((b) => { b.onclick = () => { if (reps.length || groupNow() === b.dataset.group) return; kind = GROUPS.find((g) => g.id === b.dataset.group).kinds[0]; applyKind(); touch(); }; });
    renderReps();
    applyKind();

    // + keeps the repayment in the list; it is saved with the entry on Continue. Partial amounts can be followed by more.
    $('mf-rep-add').onclick = () => {
      const total = parseAmount(amountEl.value);
      const a = parseAmount(repAmt.value);
      const left = total.ok ? total.minor - reps.reduce((n, r) => n + r.amount, 0) : 0;
      const at = new Date(repWhen.value).getTime();
      if (!check([
        { el: amountEl, ok: total.ok, msg: tmu('js.moneyui.enter_amount') },
        { el: repAmt, ok: a.ok && (!total.ok || a.minor <= left), msg: a.ok ? (left > 0 ? tmu('js.moneyui.left_to_repay', { amount: formatAmount(left, symbol) }) : tmu('js.moneyui.fully_repaid')) : a.error },
        { el: repWhen, ok: !Number.isNaN(at), msg: tmu('js.moneyui.pick_repay_date') }
      ], { summary: status })) return;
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
      kind, via, doneAt: details && details.doneAt ? details.doneAt : null, amount: amountEl.value, tags: tagCtl.get(), newTag: tagCtl.typed(), notes: notesEl.value, method: methodEl.value, splits: splitRead(), account: accountEl.value, counter: counterKept, when: whenEl.value,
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
    let busy = false;
    $('mf-continue-btn').onclick = async () => {
      if (busy) return;
      const bank = groupNow() === 'bank';
      const a = parseAmount(amountEl.value);
      let at = new Date(whenEl.value).getTime();
      // Every box that is missing or wrong is marked at once (Decision 719).
      const checks = [{ el: amountEl, ok: a.ok, msg: a.error }, { el: whenEl, ok: !Number.isNaN(at), msg: tmu('js.moneyui.pick_date') }];
      const names0 = bank ? [] : splitMethods(methodEl.value);
      if (names0.length > 1) {
        const rows0 = splitRead(), blank0 = rows0.filter((r) => !r.text.trim());
        for (const r of rows0) {
          const el = splitList.querySelector(`input[data-m="${CSS.escape(r.method.toLowerCase())}"]`);
          if (!el) continue;
          if (r.text.trim()) { const p = parseAmount(r.text); checks.push({ el, ok: p.ok, msg: p.error }); }
          else if (blank0.length > 1) checks.push({ el, ok: false, msg: tmu('js.money.err_split_part') });
        }
      }
      if (smart()) {
        const key = accountKey(accountEl.value), kept = !!details && accountEl.value === details.account && methodEl.value === details.method;
        checks.push({ el: methodBtn, ok: !!methodEl.value.trim(), msg: tmu('js.pick.need_method') },
          { el: accountBtn, ok: accountsFor(methodEl.value, items).some((x) => x.key === key) || kept, msg: tmu('js.pick.need_account') },
          { el: personEl, ok: !!link || !!personEl.value.trim(), msg: tmu(kind === 'spent' ? 'js.pick.need_to' : 'js.pick.need_from') });
        if (link) checks.push({ el: linkAcctBtn, ok: ofTypes(LINKS[kind][link] || [], items).some((x) => x.key === accountKey(linkAcct)) && accountKey(linkAcct) !== key, msg: tmu('js.pick.need_account') });
      }
      if (LOAN_KINDS.includes(kind) && repAmt.value.trim()) checks.push({ el: repAmt, ok: false, msg: tmu('js.moneyui.tap_plus') });
      if (!check(checks, { summary: status })) return;
      if (details && sameMinute(at, details.at)) at = details.at; // the picker holds whole minutes; unchanged means unchanged
      tagCtl.commitTyped(); // a tag typed but not yet added still counts, when there is room
      const chosen = tagCtl.get();
      const loan = LOAN_KINDS.includes(kind), upcoming = UPCOMING_KINDS.includes(kind);
      const input = { kind, amount: a.minor, category: chosen.join(', '), method: bank ? (details && details.method) || '' : methodEl.value, at };
      const acct = accountEl.value.trim();
      if (acct) input.account = acct;
      if (bank && counterKept && acct && accountKey(acct) !== accountKey(CASH_ACCOUNT)) input.counter = counterKept;
      if (smart() && link) { input.kind = kind === 'spent' ? 'deposit' : 'withdrawal'; input.counter = input.account; input.account = linkAcct; input.link = link; }
      const names = bank ? [] : splitMethods(methodEl.value);
      if (names.length > 1) {
        const rows = splitRead();
        const blank = rows.filter((r) => !r.text.trim());
        const parts = [];
        for (const r of rows) {
          if (!r.text.trim()) continue;
          const p = parseAmount(r.text);
          parts.push({ method: r.method, amount: p.minor, ...(r.account ? { account: r.account } : {}) });
        }
        if (blank.length === 1) parts.push({ method: blank[0].method, amount: a.minor - parts.reduce((n, p) => n + p.amount, 0) });
        input.splits = rows.map((r) => parts.find((p) => p.method === r.method));
      }
      input.person = personEl.value;
      if (loan || upcoming) {
        input.due = dueEl.value ? new Date(`${dueEl.value}T00:00:00`).getTime() : null;
      }
      if (loan) input.repayments = reps;
      if (upcoming) input.doneAt = details && details.doneAt ? details.doneAt : null;
      if (bank) input.via = via;
      const r = normalize(input);
      if (!r.ok) { status.textContent = r.error; return; }
      lastExtras = { tags: chosen, notes: notesEl.value.trim() };
      let out = r.value;
      // An entry with no account asks what to count it toward (Decision 713). Cancel there returns to the form.
      if (!out.account && !(out.splits || []).some((p) => p.account)) {
        busy = true;
        try {
          const lock0 = hooks.locks ? hooks.locks() : 0;
          const res = await askCount({ value: out, items, defaults, canRemember: !!onRemember, symbol, hooks, toast });
          if (!res) { if (hooks.locks && hooks.locks() !== lock0) finish(null); else if (hooks.open) hooks.open(finish); return; }
          out = res.value;
          for (const [key, rec, label] of res.remember) { if (onRemember) onRemember(key, rec); toast(rec.a ? tmu('js.moneyui.remembered', { method: label, account: rec.a }) : tmu('js.moneyui.remembered_none', { method: label })); }
        } finally { busy = false; }
      }
      finish(out);
    };
    $('mf-cancel-btn').onclick = () => (hooks.leave ? hooks.leave() : finish(null));
    dlg.classList.remove('hidden');
    // Payment: method and account are each one choice from a button (Decision 751). An older split entry keeps its boxes.
    const methodBtn = $('mf-method-btn'), accountBtn = $('mf-account-btn'), linkBtn = $('mf-link-btn'), linkAcctBtn = $('mf-from-btn');
    let link = '', linkAcct = '';
    if (details && details.link && (details.kind === 'deposit' || details.kind === 'withdrawal')) {
      kind = details.kind === 'deposit' ? 'spent' : 'received'; link = details.link; linkAcct = details.account || ''; accountEl.value = details.counter || ''; applyKind();
    }
    const smart = () => groupNow() === 'payment' && splitMethods(methodEl.value).length < 2;
    const nameOf = (a) => shownName(a.name, a.details.number);
    const labels = (map) => { for (const [id, text] of Object.entries(map)) { const l = document.querySelector(`label[for="${id}"]`); if (!l) continue; l.dataset.orig ??= l.textContent; l.textContent = text ?? l.dataset.orig; } };
    syncSmart = () => {
      const on = smart(), paid = kind === 'spent';
      for (const el of [methodEl, $('mf-method-chips'), accountEl, $('mf-account-chips')]) el.classList.toggle('hidden', on);
      for (const el of [methodBtn, accountBtn]) el.classList.toggle('hidden', !on);
      // A new entry hides the account box (it was asked after Continue); the buttons live in it.
      $('mf-accountbox').classList.toggle('hidden', !(on || hasAccount));
      $('mf-linkbox').classList.toggle('hidden', !on);
      linkAcctBtn.classList.toggle('hidden', !on || !link);
      labels({ 'mf-method': on ? tmu(paid ? 'js.pick.mode_paid' : 'js.pick.mode_received') : null, 'mf-account': on ? tmu(paid ? 'js.pick.from_account' : 'js.pick.to_account') : null, 'mf-person': on ? tmu(paid ? 'js.pick.to' : 'js.pick.from') : null });
      // To and From are asked only when no account is linked (Decision 756).
      personEl.placeholder = on && !link ? '' : tmu('js.pick.optional');
      document.querySelector('label[for="mf-person"]').classList.toggle('req', on && !link);
      if (!on) return;
      const acct = accountsOf(items).get(accountKey(accountEl.value)), la = accountsOf(items).get(accountKey(linkAcct));
      methodBtn.textContent = methodEl.value.trim() || tmu('js.pick.mode');
      accountBtn.textContent = acct ? nameOf(acct) : accountEl.value || tmu('js.pick.account');
      accountBtn.disabled = !methodEl.value.trim();
      linkBtn.textContent = link ? `${tmu('js.pick.link')}: ${link}` : tmu('js.pick.link');
      linkAcctBtn.textContent = la ? nameOf(la) : linkAcct || tmu('js.pick.account');
    };
    const pick = (title, options, selected, done, add = false) => {
      const dlg = $('pick-dialog'), lock0 = hooks.locks ? hooks.locks() : 0;
      const close = () => { dlg.classList.add('hidden'); if (hooks.locks && hooks.locks() !== lock0) finish(null); else if (hooks.open) hooks.open(finish); };
      const list = add && addAccount ? [...options, { label: tmu('js.pick.add'), value: '\u0000add' }] : options;
      $('pick-heading').textContent = title;
      $('pick-grid').innerHTML = list.map((o, n) => `<button type="button" data-i="${n}" class="pick-tile${o.value === selected ? ' selected' : ''}"><span>${esc(o.label)}</span>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button>`).join('');
      $('pick-empty').textContent = tmu('js.pick.none');
      $('pick-empty').classList.toggle('hidden', list.length > 0);
      $('pick-grid').querySelectorAll('button').forEach((b) => { b.onclick = async () => {
        const v = list[Number(b.dataset.i)].value;
        if (v === '\u0000add') {
          dlg.classList.add('hidden');
          const made = await addAccount();
          if (made) { items.push(made); done(made.account); } 
          if (hooks.locks && hooks.locks() !== lock0) { finish(null); return; }
          if (hooks.open) hooks.open(finish);
        } else { done(v); close(); }
        syncSmart(); touch();
      }; });
      $('pick-cancel-btn').textContent = tmu('js.pick.cancel');
      $('pick-cancel-btn').onclick = close;
      dlg.classList.remove('hidden');
      if (hooks.open) hooks.open(close);
    };
    const typeOf = (a) => tmu(`js.pick.type_${a.key === accountKey(CASH_ACCOUNT) ? 'cash' : a.type}`);
    const choices = (list) => list.map((a) => ({ label: nameOf(a), sub: typeOf(a), value: a.name }));
    methodBtn.onclick = () => pick(tmu('js.pick.mode'), methods.map((m) => ({ label: m, value: m })), methodEl.value, (m) => {
      methodEl.value = m;
      const fit = accountsFor(m, items);
      if (!fit.some((a) => a.key === accountKey(accountEl.value))) accountEl.value = fit.length === 1 ? fit[0].name : '';
      renderSplit();
    });
    accountBtn.onclick = () => pick(tmu('js.pick.account'), choices(accountsFor(methodEl.value, items)), accountEl.value, (v) => { accountEl.value = v; }, true);
    linkBtn.onclick = () => pick(tmu('js.pick.link'), [{ label: tmu('js.pick.none_link'), value: '' }, ...Object.keys(LINKS[kind] || {}).map((l) => ({ label: l, value: l }))], link, (v) => {
      link = v; linkAcct = '';
      if (v) { const l = ofTypes(LINKS[kind][v], items).filter((a) => a.key !== accountKey(accountEl.value)); if (l.length === 1) linkAcct = l[0].name; }
    });
    linkAcctBtn.onclick = () => pick(tmu('js.pick.account'), choices(ofTypes(LINKS[kind][link] || [], items).filter((a) => a.key !== accountKey(accountEl.value))), linkAcct, (v) => { linkAcct = v; }, true);
    // A new payment starts with no account until a method is chosen.
    if (!details && smart() && !methodEl.value.trim()) accountEl.value = '';
    syncSmart();
    if (hooks.open) hooks.open(finish);
  });
}

// One step of the "Count this toward" pop-up (Decision 713). It stays open between steps; askCount closes it. Resolves { i, remember } or null (Cancel, Back, lock).
function choose({ prompt, options, canRemember = false, hooks = {} }) {
  return new Promise((resolve) => {
    const dlg = $('count-dialog'), box = $('cd-options'), tick = $('cd-remember');
    $('cd-prompt').textContent = prompt;
    box.innerHTML = options.map((o, i) => `<button type="button" class="secondary-btn" data-i="${i}">${esc(o)}</button>`).join('');
    $('cd-remember-row').classList.toggle('hidden', !canRemember);
    tick.checked = false;
    let done = false;
    const end = (v) => { if (done) return; done = true; resolve(v); };
    box.querySelectorAll('button').forEach((b) => { b.onclick = () => end({ i: Number(b.dataset.i), remember: canRemember && tick.checked }); });
    $('cd-cancel-btn').onclick = () => (hooks.leave ? hooks.leave() : end(null));
    dlg.classList.remove('hidden');
    if (hooks.open) hooks.open(end);
  });
}

// Which account an entry counts toward. Payment, Loan and Upcoming ask once per payment part: Cash in hand, Bank (a second step picks the bank when
// there is more than one) or Don't count. Deposit and Withdrawal ask which bank and whether Cash in hand moves too. defaults holds the remembered
// choices ({ method or @kind: { a: account, c: 1 } }); a remembered account that no longer exists is asked again.
// Resolves { value, remember: [[key, record, label]] }, or null when cancelled.
export async function askCount({ value, items = [], defaults = {}, canRemember = false, symbol = '₹', hooks = {}, toast = () => {} } = {}) {
  // The form already holds a payment's account, and both sides of a move (Decisions 751, 753).
  if (value.link && value.counter) return { value, remember: [] };
  if (groupOf(value.kind) === 'payment' && value.account && !(value.splits || []).length) return { value, remember: [] };
  const cashKey = accountKey(CASH_ACCOUNT);
  const banks = [...accountsOf(items).values()].filter((a) => a.key !== cashKey && a.details.closedAt === null && !isLent(a.type)).map((a) => a.name).sort((x, y) => x.localeCompare(y));
  // Cards are their own choices (Decision 749); a deposit or withdrawal is with a bank account only.
  const typeOf = (n) => accountsOf(items).get(accountKey(n))?.type;
  const byType = { bank: banks.filter((n) => typeOf(n) === 'bank'), credit: banks.filter((n) => typeOf(n) === 'credit'), prepaid: banks.filter((n) => typeOf(n) === 'prepaid') };
  const known = new Set([cashKey, ...banks.map(accountKey)]);
  const shown = (n) => shownName(n, accountsOf(items).get(accountKey(n))?.details.number);
  const live = (rec) => !!rec && typeof rec.a === 'string' && (rec.a === '' || known.has(accountKey(rec.a)));
  const out = { ...value }, remember = [];
  const dlg = $('count-dialog');
  const close = () => { dlg.classList.add('hidden'); document.activeElement?.blur?.(); if (hooks.close) hooks.close(); };
  try {
    if (groupOf(value.kind) === 'bank') {
      const key = `@${value.kind}`, rec = defaults[key];
      if (live(rec) && rec.a) { out.account = rec.a; if (rec.c) out.counter = CASH_ACCOUNT; return { value: out, remember }; }
      if (!byType.bank.length) { toast(tmu('js.moneyui.no_bank')); return { value: out, remember }; }
      let bank = byType.bank[0];
      if (byType.bank.length > 1) {
        const r = await choose({ prompt: tmu('js.moneyui.count_which_bank', { kind: KIND_LABELS[value.kind], amount: formatAmount(value.amount, symbol) }), options: byType.bank.map(shown), hooks });
        if (!r) return null;
        bank = byType.bank[r.i];
      }
      const mv = await choose({ prompt: tmu('js.moneyui.count_move_cash'), options: [tmu('js.moneyui.count_yes'), tmu('js.moneyui.count_no')], canRemember, hooks });
      if (!mv) return null;
      out.account = bank;
      if (mv.i === 0) out.counter = CASH_ACCOUNT;
      if (mv.remember) remember.push([key, { a: bank, c: mv.i === 0 ? 1 : 0 }, KIND_LABELS[value.kind]]);
      return { value: out, remember };
    }
    const split = Array.isArray(value.splits) && value.splits.length > 1;
    const parts = split ? value.splits.map((p) => ({ method: p.method, amount: p.amount })) : [{ method: value.method, amount: value.amount }];
    const picked = [];
    for (const p of parts) {
      const key = String(p.method || '').trim().toLowerCase() || '@none', rec = defaults[key];
      if (live(rec)) { picked.push(rec.a); continue; }
      const opts = [tmu('js.moneyui.count_cash')], kinds = ['cash'];
      for (const t of ['bank', 'credit', 'prepaid']) if (byType[t].length) { opts.push(tmu(`js.moneyui.count_${t}`)); kinds.push(t); }
      opts.push(tmu('js.moneyui.count_none')); kinds.push('none');
      const amt = formatAmount(p.amount, symbol);
      const r = await choose({ prompt: p.method ? tmu('js.moneyui.count_part', { method: p.method, amount: amt }) : tmu('js.moneyui.count_amount', { amount: amt }), options: opts, canRemember, hooks });
      if (!r) return null;
      let acct = '';
      if (kinds[r.i] === 'cash') acct = CASH_ACCOUNT;
      else if (kinds[r.i] !== 'none') {
        const t = kinds[r.i], list = byType[t];
        if (list.length === 1) acct = list[0];
        else {
          const b = await choose({ prompt: tmu(`js.moneyui.count_which_${t}`, { kind: '', amount: amt }).trim(), options: list.map(shown), hooks });
          if (!b) return null;
          acct = list[b.i];
        }
      }
      picked.push(acct);
      if (r.remember) remember.push([key, { a: acct }, p.method || KIND_LABELS[value.kind]]);
    }
    if (split) out.splits = out.splits.map((s, i) => (picked[i] ? { ...s, account: picked[i] } : s));
    else if (picked[0]) out.account = picked[0];
    return { value: out, remember };
  } finally { close(); }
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
      const p = parseAmount(amountEl.value);
      if (!check([{ el: amountEl, ok: p.ok, msg: p.error }, { el: whenEl, ok: !Number.isNaN(at), msg: tmu('js.moneyui.pick_repay_date') }], { summary: status })) return;
      const r = addRepayment(details, { amount: amountEl.value, at, method: methodEl.value, note: noteEl.value });
      if (!r.ok) { check([{ el: amountEl, ok: false, msg: r.error }], { summary: status }); return; }
      finish(r.value);
    };
    $('rp-cancel-btn').onclick = () => (hooks.leave ? hooks.leave() : finish(null));
    dlg.classList.remove('hidden');
    if (hooks.open) hooks.open(finish);
  });
}
