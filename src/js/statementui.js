// Statement dialog (Decision 710): period choice, then a PDF made by statementpdf.js and saved or shared. DOM only; reading entries and
// saving the setting stays in app.js. pdf-lib loads when a PDF is made, not at start.
import { buildStatement, accountingYearOf } from './statement.js';
import { KIND_LABELS, VIA_LABELS, STATUS_LABELS, status as statusOf, remaining, formatPlain } from './money.js';
import * as lf from './fmt.js';
import { t as tst } from './i18n.js';

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
const CODES = { '₹': 'INR', '$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY' }; // the PDF font cannot draw most symbols, so amounts carry a code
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
export function openStatementDialog({ items = [], notes = new Map(), symbol = '₹', startMonth = 0, onStartMonth = () => {}, actions, hooks = {}, toast = () => {}, now = () => Date.now() } = {}) {
  return new Promise((resolve) => {
    const dlg = $('statement-dialog'), statusEl = $('st-status');
    const periodEl = $('st-period'), monthEl = $('st-month'), yearEl = $('st-year'), fromEl = $('st-from'), toEl = $('st-to'), startEl = $('st-start');
    const buttons = [$('st-save-btn'), $('st-share-btn'), $('st-cancel-btn')];
    let done = false, busy = false;
    periodEl.innerHTML = PERIODS.map((p) => `<option value="${p}">${periodLabel(p)}</option>`).join('');
    startEl.innerHTML = Array.from({ length: 12 }, (_, i) => `<option value="${i}">${lf.date(new Date(2000, i, 1), { month: 'long' })}</option>`).join('');
    const n0 = new Date(now());
    periodEl.value = 'this_month';
    startEl.value = String(startMonth);
    monthEl.value = `${n0.getFullYear()}-${pad(n0.getMonth() + 1)}`;
    yearEl.value = String(n0.getFullYear());
    fromEl.value = toEl.value = '';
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

    const finish = () => {
      if (done) return;
      done = true;
      dlg.classList.add('hidden');
      buttons.forEach((b) => { b.disabled = false; });
      document.activeElement?.blur?.();
      if (hooks.close) hooks.close();
      resolve();
    };
    const make = async (how) => {
      if (busy) return;
      const sm = Number(startEl.value);
      const r = periodFromChoice(periodEl.value, { now: now(), startMonth: sm, month: monthEl.value, year: yearEl.value.trim(), from: fromEl.value, to: toEl.value });
      if (r.error) { statusEl.textContent = r.error; return; }
      const at = now();
      const model = buildStatement(items, r.period, { now: at });
      if (!model.count) { statusEl.textContent = tst('js.statementui.empty'); return; }
      busy = true; buttons.forEach((b) => { b.disabled = true; }); statusEl.textContent = tst('js.statementui.working');
      try {
        if (sm !== startMonth) { startMonth = sm; await onStartMonth(sm); }
        const { drawStatement } = await import('./statementpdf.js');
        const date = (ms) => lf.date(new Date(ms), { day: '2-digit', month: 'short', year: 'numeric' });
        const label = model.range.label || `${date(model.range.start)} to ${date(model.range.end - 86400000)}`;
        const bytes = await drawStatement(model, {
          label, code: CODES[symbol] || '', amt: (x) => formatPlain(x, symbol === '₹'), date,
          dateTime: (ms) => `${date(ms)}, ${lf.time(ms)}`,
          kind: (k) => KIND_LABELS[k], via: (v) => VIA_LABELS[v] || v, status: (d) => STATUS_LABELS[statusOf(d, at)] || '',
          remaining, notes, generated: at, title: tst('js.statement.title')
        });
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
    $('st-cancel-btn').onclick = () => (hooks.leave ? hooks.leave() : finish());
    dlg.classList.remove('hidden');
    if (hooks.open) hooks.open(finish);
  });
}
