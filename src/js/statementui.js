// Statement dialog (Decisions 710, 718): period choice, then a PDF made by statementpdf.js to Share, View (full window) or Save. DOM only; reading
// entries, viewing and saving the setting stay in app.js. pdf-lib loads when a PDF is made, not at start.
// Resolves undefined when closed, or { view: { bytes, name }, state } after View: app.js shows the PDF, then opens the dialog again with that state.
import { buildStatement, accountingYearOf } from './statement.js';
import { KIND_LABELS, VIA_LABELS, STATUS_LABELS, status as statusOf, formatPlain } from './money.js';
import * as lf from './fmt.js';
import { t as tst } from './i18n.js';
import { check } from './fieldcheck.js';
import { splitByCurrency } from './currency.js';

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
const CODES = { '₹': 'INR', '$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY', '₩': 'KRW', '₽': 'RUB', '₺': 'TRY', '₪': 'ILS', '₫': 'VND', '฿': 'THB', '₱': 'PHP', '₦': 'NGN', 'R$': 'BRL' }; // the PDF font cannot draw most symbols, so amounts carry a code
const PERIODS = ['this_month', 'last_month', 'this_year', 'last_year', 'month', 'year', 'range', 'all'];
const periodLabel = (p) => ({ this_month: tst('js.statementui.p_this_month'), last_month: tst('js.statementui.p_last_month'), this_year: tst('js.statementui.p_this_year'), last_year: tst('js.statementui.p_last_year'),
  month: tst('js.statementui.p_month'), year: tst('js.statementui.p_year'), range: tst('js.statementui.p_range'), all: tst('js.statementui.p_all') }[p]);
const day = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : NaN; };

// The period object of statement.js for the dialog's choice, or an error text.
export function periodFromChoice(choice, { now = Date.now(), startMonth = 0, month = '', year = '', from = '', to = '' } = {}) {
  const d = new Date(now);
  if (choice === 'this_month') return { period: { type: 'month', y: d.getFullYear(), m: d.getMonth() } };
  if (choice === 'last_month') { const p = new Date(d.getFullYear(), d.getMonth() - 1, 1); return { period: { type: 'month', y: p.getFullYear(), m: p.getMonth() } }; }
  if (choice === 'this_year') return { period: { type: 'year', y: accountingYearOf(now, startMonth), startMonth } };
  if (choice === 'last_year') return { period: { type: 'year', y: accountingYearOf(now, startMonth) - 1, startMonth } };
  if (choice === 'month') {
    const m = /^(\d{4})-(\d{2})$/.exec(month || '');
    return m ? { period: { type: 'month', y: +m[1], m: +m[2] - 1 } } : { error: tst('js.statementui.bad_month') };
  }
  if (choice === 'year') return /^\d{4}$/.test(year) && +year >= 1900 ? { period: { type: 'year', y: +year, startMonth } } : { error: tst('js.statementui.bad_year') };
  if (choice === 'range') {
    const a = day(from), b = day(to);
    return Number.isNaN(a) || Number.isNaN(b) ? { error: tst('js.statementui.bad_range') } : { period: { type: 'range', from: a, to: b } };
  }
  return { period: { type: 'all' } };
}

// items: details objects of one place (Home or Vault, never mixed). notes: Map entry -> note text. actions: { save(bytes, name) -> path, share(bytes, name) }.
// startMonth 0 to 11 is the accounting year's first month; onStartMonth(n) is told when it changed. Resolves when the dialog closes.
export function openStatementDialog({ items = [], notes = new Map(), symbol = '₹', startMonth = 0, onStartMonth = () => {}, actions, hooks = {}, toast = () => {}, now = () => Date.now(), state = null } = {}) {
  return new Promise((resolve) => {
    const dlg = $('statement-dialog'), statusEl = $('st-status');
    const periodEl = $('st-period'), monthEl = $('st-month'), yearEl = $('st-year'), fromEl = $('st-from'), toEl = $('st-to'), startEl = $('st-start');
    const buttons = [$('st-save-btn'), $('st-view-btn'), $('st-share-btn'), $('st-cancel-btn')];
    let done = false, busy = false;
    periodEl.innerHTML = PERIODS.map((p) => `<option value="${p}">${periodLabel(p)}</option>`).join('');
    startEl.innerHTML = Array.from({ length: 12 }, (_, i) => `<option value="${i}">${lf.date(new Date(2000, i, 1), { month: 'long' })}</option>`).join('');
    const n0 = new Date(now());
    periodEl.value = state ? state.choice : 'this_month';
    startEl.value = String(startMonth);
    monthEl.value = state ? state.month : `${n0.getFullYear()}-${pad(n0.getMonth() + 1)}`;
    yearEl.value = state ? state.year : String(n0.getFullYear());
    fromEl.value = state ? state.from : '';
    toEl.value = state ? state.to : '';
    statusEl.textContent = '';
    buttons.forEach((b) => { b.disabled = false; });
    const paintRows = () => {
      const c = periodEl.value;
      $('st-month-row').classList.toggle('hidden', c !== 'month');
      $('st-year-row').classList.toggle('hidden', c !== 'year');
      $('st-range-row').classList.toggle('hidden', c !== 'range');
      $('st-start-row').classList.toggle('hidden', !['this_year', 'last_year', 'year'].includes(c));
      statusEl.textContent = '';
    };
    periodEl.onchange = paintRows;
    paintRows();

    const finish = (v) => {
      if (done) return;
      done = true;
      if (viewing) viewing.close(); // a Vault lock closes the dialog, and the screen with it
      dlg.classList.add('hidden');
      buttons.forEach((b) => { b.disabled = false; });
      document.activeElement?.blur?.();
      if (hooks.close) hooks.close();
      resolve(v);
    };
    let viewing = null;
    const make = async (how) => {
      if (busy) return;
      const sm = Number(startEl.value);
      const r = periodFromChoice(periodEl.value, { now: now(), startMonth: sm, month: monthEl.value, year: yearEl.value.trim(), from: fromEl.value, to: toEl.value });
      if (r.error) { // the box that is wrong is marked, not only a line of text (Decision 719)
        const c = periodEl.value;
        const boxes = c === 'month' ? [[monthEl, true]] : c === 'year' ? [[yearEl, true]] : [[fromEl, Number.isNaN(day(fromEl.value))], [toEl, Number.isNaN(day(toEl.value))]];
        check(boxes.map(([el, bad]) => ({ el, ok: !bad, msg: r.error })), { summary: statusEl });
        return;
      }
      const at = now();
      // One statement per currency, the default first, joined into one file (Decision 771).
      const parts = splitByCurrency(items, symbol).map((g) => ({ symbol: g.symbol, model: buildStatement(g.items, r.period, { now: at }) })).filter((x) => x.model.count);
      if (!parts.length) { statusEl.textContent = tst('js.statementui.empty'); return; }
      busy = true; buttons.forEach((b) => { b.disabled = true; }); statusEl.textContent = tst('js.statementui.working');
      try {
        if (sm !== startMonth) { startMonth = sm; await onStartMonth(sm); }
        if (how === 'view') { // the screen opens over the dialog; its Share or Save then makes the PDF (Decision 778)
          const { openStatementView } = await import('./statementview.js');
          viewing = openStatementView({ title: tst('js.statement.title'), parts });
          const next = await viewing.done;
          viewing = null; busy = false; buttons.forEach((b) => { b.disabled = false; }); statusEl.textContent = '';
          if (next && !done) await make(next);
          return;
        }
        const { drawStatement, joinPdfs } = await import('./statementpdf.js');
        const date = (ms) => lf.date(new Date(ms), { day: '2-digit', month: 'short', year: 'numeric' });
        const { range } = parts[0].model;
        const label = range.label || `${date(range.start)} to ${date(range.end - 86400000)}`;
        const bytes = await joinPdfs(await Promise.all(parts.map(({ symbol, model }) => drawStatement(model, {
          label: parts.length > 1 ? `${label} - ${CODES[symbol] || symbol}` : label, code: CODES[symbol] || '', amt: (x) => formatPlain(x, symbol === '₹'), date,
          dateTime: (ms) => `${date(ms)}, ${lf.time(ms)}`, time: (ms) => lf.time(new Date(ms), { hour: 'numeric', minute: '2-digit' }),
          kind: (k) => KIND_LABELS[k], via: (v) => VIA_LABELS[v] || v, status: (d) => STATUS_LABELS[statusOf(d, at)] || '',
          notes, generated: at, title: tst('js.statement.title')
        }))));
        const name = tst('js.statementui.file', { label });
        if (how === 'save') toast(tst('js.statementui.saved', { path: await actions.save(bytes, name) }));
        else await actions.share(bytes, name);
        busy = false;
        finish();
      } catch (e) {
        busy = false; buttons.forEach((b) => { b.disabled = false; }); statusEl.textContent = tst('js.statementui.failed');
      }
    };
    $('st-save-btn').onclick = () => make('save');
    $('st-share-btn').onclick = () => make('share');
    $('st-view-btn').onclick = () => make('view');
    $('st-cancel-btn').onclick = () => (hooks.leave ? hooks.leave() : finish());
    dlg.classList.remove('hidden');
    if (hooks.open) hooks.open(finish);
  });
}
