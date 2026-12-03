// Money form and repayment dialogs (Decisions 126, 128). DOM only; saving and reading rows stays in app.js.
// hooks.open(finish) registers the dialog so a lock can close it; hooks.close() clears that.
import { LOAN_KINDS, parseAmount, normalize, addRepayment, remaining, formatAmount, recentValues } from './money.js';
import { createTagControl, MAX_TAGS } from './tags.js';
import * as lf from './fmt.js';
import { t as tmu } from './i18n.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const toLocalInput = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const toDateInput = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const plainInput = (minor) => (minor / 100).toFixed(2).replace(/\.00$/, '').replace('.', lf.separators().decimal); // the field shows the phone's decimal mark; parseAmount reads either
const shortDate = (ms) => lf.date(new Date(ms), { day: 'numeric', month: 'short', year: 'numeric' });
const DEFAULT_METHODS = ['Cash', 'UPI', 'Card', 'IMPS', 'RTGS', 'NEFT'];
const kindHint = () => tmu('js.moneyui.kind_hint'); // read when asked: the status line is compared with it
const sameMinute = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.floor(a / 60000) === Math.floor(b / 60000);

function fillChips(box, input, values, onPick = null) {
  box.innerHTML = values.map((v) => `<button type="button" data-v="${esc(v)}">${esc(v)}</button>`).join('');
  box.querySelectorAll('button').forEach((b) => { b.onclick = () => { input.value = b.dataset.v; if (onPick) onPick(); }; });
}

// Recent methods (entries, then repayments), then the defaults not already listed.
function methodChoices(items) {
  const out = recentValues(items, 'method');
  const seen = new Set(out.map((m) => m.toLowerCase()));
  for (const it of items) for (const r of (it.repayments || [])) {
    if (r.method && !seen.has(r.method.toLowerCase())) { seen.add(r.method.toLowerCase()); out.push(r.method); }
  }
  for (const m of DEFAULT_METHODS) if (!seen.has(m.toLowerCase())) { seen.add(m.toLowerCase()); out.push(m); }
  return out.slice(0, 10);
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
    const reps = details && details.repayments ? details.repayments.map((r) => ({ ...r })) : [];
    let kind = details ? details.kind : 'spent';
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
    const methods = methodChoices(items);
    fillChips($('mf-method-chips'), methodEl, methods, touch);
    fillChips($('mf-rep-chips'), repMethod, methods);

    const kindEl = $('mf-kind');
    const applyKind = () => {
      const locked = reps.length > 0;
      kindEl.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('active', b.dataset.kind === kind);
        b.disabled = locked && b.dataset.kind !== kind;
      });
      const loan = LOAN_KINDS.includes(kind);
      $('mf-loan').classList.toggle('hidden', !loan);
      $('mf-repay').classList.toggle('hidden', !loan);
      if (locked) { if (!status.textContent) status.textContent = kindHint(); }
      else if (status.textContent === kindHint()) status.textContent = '';
    };
    const renderReps = () => {
      const list = $('mf-rep-list');
      list.innerHTML = reps.map((r, i) => `<div class="rep-item"><span>${esc(formatAmount(r.amount, symbol))} · ${esc(shortDate(r.at))}${r.method ? ` · ${esc(r.method)}` : ''}${r.note ? ` · ${esc(r.note)}` : ''}</span><button type="button" class="rep-del" data-i="${i}" aria-label="${esc(tmu('js.moneyui.remove_repayment'))}">×</button></div>`).join('');
      list.querySelectorAll('.rep-del').forEach((b) => { b.onclick = () => { reps.splice(Number(b.dataset.i), 1); renderReps(); applyKind(); touch(); }; });
    };
    kindEl.querySelectorAll('button').forEach((b) => { b.onclick = () => { if (!reps.length) { kind = b.dataset.kind; applyKind(); touch(); } }; });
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
      kind, amount: amountEl.value, tags: tagCtl.get(), newTag: tagCtl.typed(), notes: notesEl.value, method: methodEl.value, when: whenEl.value,
      person: personEl.value, due: dueEl.value, reps: reps.map((r) => ({ ...r }))
    })) : null;
    const finish = (value) => {
      if (done) return;
      done = true;
      if (detach) detach();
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
      const loan = LOAN_KINDS.includes(kind);
      if (loan && repAmt.value.trim()) { status.textContent = tmu('js.moneyui.tap_plus'); return; }
      tagCtl.commitTyped(); // a tag typed but not yet added still counts, when there is room
      const chosen = tagCtl.get();
      const input = { kind, amount: a.minor, category: chosen.join(', '), method: methodEl.value, at };
      if (loan) {
        input.person = personEl.value;
        input.due = dueEl.value ? new Date(`${dueEl.value}T00:00:00`).getTime() : null;
        input.repayments = reps;
      }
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
    fillChips($('rp-method-chips'), methodEl, methodChoices(items));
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
