// Statement View (Decisions 722, 778): the statement as cards to read on screen. The PDF stays in statementpdf.js.
import { openManaged } from './sheet.js';
import { t } from './i18n.js';
import { formatAmount } from './money.js';

const make = (tag, className = '', text) => { const n = document.createElement(tag); n.className = className; if (text !== undefined) n.textContent = text; return n; };
const SVG = (inner, box, cls) => { const d = make('div', cls); d.innerHTML = `<svg viewBox="${box}" preserveAspectRatio="${cls === 'sv-line' ? 'none' : 'xMidYMid meet'}" aria-hidden="true">${inner}</svg>`; return d; };

function card(host, title) { const c = make('section', 'sv-card'); c.appendChild(make('h4', '', title)); host.appendChild(c); return c; }
function bar(box, label, value, max, fmt, tone = '') {
  const row = make('div', 'sv-row'), head = make('div', 'sv-head'), track = make('div', 'sv-track'), fill = make('i', tone);
  head.append(make('span', '', label), make('b', '', fmt(value)));
  fill.style.width = `${max && value ? Math.max(1, Math.round((Math.abs(value) / max) * 100)) : 0}%`;
  track.appendChild(fill); row.append(head, track); box.appendChild(row);
}
const peak = (list) => Math.max(0, ...list.map((v) => Math.abs(v)));

function paint(host, model, fmt) {
  const p = model.payment, sum = card(host, t('js.statement.summary'));
  const top = peak([p.spent, p.received]);
  bar(sum, t('js.statement.spent'), p.spent, top, fmt, 'out');
  bar(sum, t('js.statement.received'), p.received, top, fmt, 'in');
  bar(sum, t('js.stview.net'), p.net, top, fmt, p.net < 0 ? 'out' : 'in');
  // Bank and Upcoming: each a card only when it has an amount.
  const b = model.bank, u = model.upcoming;
  for (const [title, pairs] of [
    ['bank', [['deposited', b.deposits, 'out'], ['withdrawn', b.withdrawals, 'in']]],
    ['upcoming', [['to_pay', u.toPay.total, 'out'], ['to_receive', u.toReceive.total, 'in']]],
  ]) {
    if (!pairs.some(([, v]) => v)) continue;
    const c = card(host, t(`js.stview.${title}`)), max = peak(pairs.map(([, v]) => v));
    for (const [key, v, tone] of pairs) bar(c, t(`js.statement.${key}`), v, max, fmt, tone);
  }
  if (model.months.length) {
    const c = card(host, t('js.statement.by_month')), max = peak(model.months.flatMap((m) => [m.spent, m.received]));
    for (const m of model.months) { bar(c, `${m.label} · ${t('js.statement.spent')}`, m.spent, max, fmt, 'out'); bar(c, `${m.label} · ${t('js.statement.received')}`, m.received, max, fmt, 'in'); }
  }
  for (const [key, list] of [['by_tag', p.tags], ['by_method', p.spentBy]]) {
    if (!list.length) continue;
    const c = card(host, t(`js.stview.${key}`));
    for (const r of list) bar(c, r.name, r.amount, list[0].amount, fmt);
  }
  for (const a of model.accounts) {
    const c = card(host, a.label);
    c.appendChild(make('p', 'sv-big', fmt(a.close)));
    const points = [a.open, ...a.lines.map((l) => l.balance)];
    if (points.length > 1) {
      const lo = Math.min(...points), span = Math.max(...points) - lo || 1;
      c.appendChild(SVG(`<polyline points="${points.map((v, i) => `${(i / (points.length - 1)) * 100},${38 - ((v - lo) / span) * 36}`).join(' ')}"/>`, '0 0 100 40', 'sv-line'));
    }
    if (a.type === 'credit' && a.limit > 0) {
      const used = Math.round((Math.max(0, a.close) / a.limit) * 100);
      c.appendChild(SVG(`<circle cx="21" cy="21" r="16"/><circle class="used" cx="21" cy="21" r="16" pathLength="100" stroke-dasharray="${Math.min(100, used)} 100" transform="rotate(-90 21 21)"/><text x="21" y="24">${used}%</text>`, '0 0 42 42', 'sv-ring'));
      c.appendChild(make('p', 'sv-note', `${t('js.stview.limit')} ${fmt(a.limit)}`));
    }
  }
  const rp = model.repayments;
  if (rp.rows.length) {
    const c = card(host, t('js.statement.repayments')), max = peak(rp.rows.map((r) => r.amount));
    for (const r of rp.rows) bar(c, `${r.type}: ${r.from} - ${r.to}`, r.amount, max, fmt, 'in');
  }
}

// parts: [{ symbol, model }]. Returns { close, done }; done resolves 'share', 'save' or null.
export function openStatementView({ title, parts }) {
  let finish;
  const done = new Promise((r) => { finish = r; });
  const sheet = openManaged({
    title, className: 'sp-overlay st-view', onClose: (v) => finish(v || null),
    build: (host, close) => {
      for (const { symbol, model } of parts) {
        if (parts.length > 1) host.appendChild(make('h3', 'sv-cur', symbol));
        const grid = make('div', 'sv-grid');
        paint(grid, model, (n) => formatAmount(n, symbol));
        host.appendChild(grid);
      }
      const acts = make('div', 'sv-actions');
      for (const how of ['share', 'save']) { const b = make('button', how === 'share' ? 'primary-btn' : 'secondary-btn', t(`js.stview.${how}`)); b.type = 'button'; b.dataset.how = how; b.onclick = () => close(how); acts.appendChild(b); }
      host.appendChild(acts);
    },
  });
  return { close: () => sheet.close(null), done };
}
