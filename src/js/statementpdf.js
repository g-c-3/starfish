// Draws a Money statement (statement.js) as an A4 PDF with pdf-lib (Decision 708). No database, no DOM, no network.
// Only the PDF standard font is used, so text is cut to what it can draw and amounts carry a currency code (the symbol can be one it cannot draw).
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { t as ts } from './i18n.js';
import { tallyCheck, timeOf, partsOf, tagsOf } from './statement.js';

const W = 595.28, H = 841.89, M = 36, CW = W - 2 * M, TOP = H - 64, BOTTOM = 50;
const hex = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const C = { brand: '#2E7D6F', hero: '#3F2680', ink: '#1F2937', muted: '#6B7280', line: '#D1D5DB', fill: '#F3F4F6', in: '#15803D', out: '#B91C1C',
  payment: '#2E7D6F', bank: '#0F766E', loan: '#B45309', upcoming: '#BE185D', cash: '#5B8C3A', bankacct: '#2F6F9F', credit: '#8E4A9E' };
const tint = (h) => { const n = (i) => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.12 + 255 * 0.88).toString(16).padStart(2, '0'); return `#${n(1)}${n(3)}${n(5)}`; };
// The standard font draws Latin-1 and a few Windows-1252 marks; anything else becomes a question mark.
const safe = (s) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/[^\x20-\x7e\xa0-\xff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u20ac\u2026]/g, '?');

// opts: { label (period name), amt(minor) -> text without symbol, code (currency code or ''), date(ms), dateTime(ms), kind(kind), via(key), status(d), remaining(d),
//         notes (Map: entry -> its note), generated (ms), title }
export async function drawStatement(model, opts) {
  const doc = await PDFDocument.create();
  doc.setTitle(safe(opts.title || ts('js.statement.title'))); doc.setCreator('Arkly'); doc.setProducer('Arkly');
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const amt = (n) => safe(opts.amt(n));
  const pages = [];
  let page, y;
  const wid = (s, size, f = font) => f.widthOfTextAtSize(safe(s), size);
  const wrap = (text, w, size, f = font) => {
    const out = [];
    for (const para of String(text ?? '').split(/\r?\n/)) {
      let line = '';
      for (const word of safe(para).split(' ')) {
        let wd = word;
        while (wid(wd, size, f) > w && wd.length > 1) { let k = wd.length - 1; while (k > 1 && wid(wd.slice(0, k), size, f) > w) k--; if (line) { out.push(line); line = ''; } out.push(wd.slice(0, k)); wd = wd.slice(k); }
        const next = line ? `${line} ${wd}` : wd;
        if (wid(next, size, f) <= w) line = next; else { if (line) out.push(line); line = wd; }
      }
      out.push(line);
    }
    return out.length ? out : [''];
  };
  const text = (s, x, yy, { size = 8.5, f = font, color = C.ink, align = 'left', w = 0 } = {}) => {
    const str = safe(s); const tw = f.widthOfTextAtSize(str, size);
    page.drawText(str, { x: align === 'right' ? x + w - tw : align === 'center' ? x + (w - tw) / 2 : x, y: yy, size, font: f, color: hex(color) });
  };
  const rect = (x, yy, w, h, color) => page.drawRectangle({ x, y: yy, width: w, height: h, color: hex(color) });
  const hline = (yy, color = C.line, x1 = M, x2 = W - M) => page.drawLine({ start: { x: x1, y: yy }, end: { x: x2, y: yy }, thickness: 0.5, color: hex(color) });
  const newPage = () => {
    page = doc.addPage([W, H]); pages.push(page); y = TOP;
    rect(0, H - 40, W, 40, C.hero);
    text('Arkly', M, H - 26, { size: 15, f: bold, color: '#FFFFFF' });
    text(ts('js.statement.title'), M + 52, H - 25, { size: 9.5, color: '#E6DFF7' });
    text(opts.label, M, H - 26, { size: 9.5, f: bold, color: '#FFFFFF', align: 'right', w: CW });
  };
  const need = (h) => { if (y - h < BOTTOM) newPage(); };
  const heading = (label, color) => { y -= 6; need(70); rect(M, y - 4, 4, 16, color); text(label, M + 10, y, { size: 12, f: bold, color }); y -= 22; };

  // Table: cols [{ label, w, align }], rows [{ cells: [string | string[]], style: 'row' | 'sub' | 'total' }]. The head repeats on a new page.
  const table = (cols, rows, color) => {
    const sz = 7.8, lh = 10, pad = 4;
    const head = () => {
      need(62); rect(M, y - 14, CW, 18, color);
      let x = M; for (const c of cols) { text(c.label, x + pad, y - 8.5, { size: 7.8, f: bold, color: '#FFFFFF', align: c.align || 'left', w: c.w - 2 * pad }); x += c.w; }
      y -= 18;
    };
    head();
    let zebra = false;
    for (const r of rows) {
      const lines = r.cells.map((c, i) => { const f = r.style === 'total' ? bold : font; return (Array.isArray(c) ? c : [c]).flatMap((s) => wrap(s, cols[i].w - 2 * pad, sz, f)); });
      const h = Math.max(...lines.map((l) => l.length)) * lh + 2 * pad - 2;
      if (y - h < BOTTOM) { newPage(); head(); }
      if (r.style === 'total') rect(M, y - h, CW, h, tint(color)); else if (r.style !== 'sub' && zebra) rect(M, y - h, CW, h, C.fill);
      let x = M;
      lines.forEach((ls, i) => {
        const c = cols[i];
        ls.forEach((s, k) => text(s, x + pad, y - pad - 6 - k * lh, { size: r.style === 'sub' ? 7.2 : sz, f: r.style === 'total' ? bold : font, color: r.style === 'sub' ? C.muted : (c.color && s ? c.color : C.ink), align: c.align || 'left', w: c.w - 2 * pad }));
        x += c.w;
      });
      y -= h; hline(y);
      if (r.style !== 'sub') zebra = !zebra;
    }
    y -= 14;
  };
  const ranked = (title, list, max = 6) => {
    const rows = list.slice(0, max).map((r) => [r.name, amt(r.amount)]);
    if (list.length > max) rows.push([ts('js.statement.others', { n: list.length - max }), amt(list.slice(max).reduce((n, r) => n + r.amount, 0))]);
    return { title, rows };
  };

  // ---- Page 1: title and summary
  newPage();
  text(ts('js.statement.title'), M, y, { size: 20, f: bold, color: C.hero }); y -= 20;
  text(opts.label, M, y, { size: 11.5, f: bold }); y -= 15;
  const meta = [[ts('js.statement.period'), `${opts.date(model.range.start)} - ${opts.date(model.range.end - 86400000)}`], [ts('js.statement.generated'), opts.dateTime(opts.generated)],
    [ts('js.statement.entries'), String(model.count)], [ts('js.statement.amounts_in'), opts.code || '-']];
  rect(M, y - 38, CW, 44, C.fill);
  meta.forEach(([k, v], i) => { const x = M + 10 + i * (CW / 4); text(k, x, y - 6, { size: 7.5, color: C.muted }); text(v, x, y - 20, { size: 9.5, f: bold, w: CW / 4 - 10 }); });
  y -= 62;

  heading(ts('js.statement.summary'), C.brand);
  const sumCols = [{ label: ts('js.statement.section'), w: 150 }, { label: ts('js.statement.entries'), w: 55, align: 'right' }, { label: ts('js.statement.in'), w: 106, align: 'right' }, { label: ts('js.statement.out'), w: 106, align: 'right' }, { label: ts('js.statement.net'), w: 106, align: 'right' }];
  const secName = (id) => ({ payment: ts('js.statement.sec_payment'), bank: ts('js.statement.sec_bank'), loan: ts('js.statement.sec_loan'), upcoming: ts('js.statement.sec_upcoming') })[id];
  const sumRows = model.summary.map((r) => ({ cells: [secName(r.id), String(r.count), amt(r.in), amt(r.out), `${r.net < 0 ? '-' : ''}${amt(Math.abs(r.net))}`] }));
  table(sumCols, sumRows, C.brand);
  text(ts('js.statement.summary_note'), M, y + 6, { size: 7.3, color: C.muted }); y -= 8;

  // ---- Accounts: opening, in, out and closing of each account, one row each (Decision 717); the books follow the entry lists
  const typeName = (t) => ({ cash: ts('js.statement.acct_cash'), bank: ts('js.statement.acct_bank'), credit: ts('js.statement.acct_credit'), prepaid: ts('js.statement.acct_prepaid'), loan: ts('js.balanceui.type_loan'), finance: ts('js.balanceui.type_finance') })[t];
  const signed = (n) => `${n < 0 ? '-' : ''}${amt(Math.abs(n))}`;
  const books = model.accounts || [];
  if (books.length) {
    heading(ts('js.statement.accounts'), C.brand);
    table([{ label: ts('js.statement.col_account'), w: 140 }, { label: ts('js.statement.col_type'), w: 82 }, { label: ts('js.statement.opening'), w: 76, align: 'right' }, { label: ts('js.statement.in'), w: 76, align: 'right' }, { label: ts('js.statement.out'), w: 76, align: 'right' }, { label: ts('js.statement.closing'), w: 73, align: 'right' }],
      books.map((a) => ({ cells: [a.label, typeName(a.type), signed(a.open), amt(a.in), amt(a.out), signed(a.close)] })), C.brand);
    text(ts('js.statement.accounts_note'), M, y + 6, { size: 7.3, color: C.muted }); y -= 8;
    if (model.unassigned) { text(model.unassigned === 1 ? ts('js.balanceui.unassigned_one') : ts('js.balanceui.unassigned', { count: model.unassigned }), M, y + 6, { size: 7.3, color: C.muted }); y -= 8; }
  }

  // ---- Breakdowns, two columns per row
  const cards = [];
  const p = model.payment, b = model.bank, l = model.loan, u = model.upcoming;
  cards.push({ color: C.payment, title: secName('payment'), rows: [[ts('js.statement.spent'), amt(p.spent), C.out], [ts('js.statement.received'), amt(p.received), C.in], [ts('js.statement.net'), `${p.net < 0 ? '-' : ''}${amt(Math.abs(p.net))}`]], lists: [ranked(ts('js.statement.spent_by'), p.spentBy), ranked(ts('js.statement.received_by'), p.receivedBy), ranked(ts('js.statement.by_tag'), p.tags)] });
  cards.push({ color: C.bank, title: secName('bank'), rows: [[ts('js.statement.deposited'), amt(b.deposits), C.in], [ts('js.statement.withdrawn'), amt(b.withdrawals), C.out], [ts('js.statement.net'), `${b.net < 0 ? '-' : ''}${amt(Math.abs(b.net))}`]],
    lists: [ranked(ts('js.statement.deposits_via'), b.depositsVia.map((r) => ({ ...r, name: opts.via(r.name) }))), ranked(ts('js.statement.withdrawals_via'), b.withdrawalsVia.map((r) => ({ ...r, name: opts.via(r.name) })))] });
  cards.push({ color: C.loan, title: secName('loan'), rows: [[ts('js.statement.lent'), amt(l.lent), C.out], [ts('js.statement.borrowed'), amt(l.borrowed), C.in], [ts('js.statement.repaid_to_you'), amt(l.repaidToYou)], [ts('js.statement.repaid_by_you'), amt(l.repaidByYou)], [ts('js.statement.owed_to_you'), amt(l.owedToYou)], [ts('js.statement.you_owe'), amt(l.youOwe)]], lists: [] });
  const upRows = (x, label, col) => [[`${label}: ${ts('js.statement.total')}`, amt(x.total), col], [ts('js.statement.st_open'), amt(x.open)], [ts('js.statement.st_overdue'), amt(x.overdue), x.overdue ? C.out : C.ink], [ts('js.statement.st_done'), amt(x.done)]];
  cards.push({ color: C.upcoming, title: secName('upcoming'), rows: [...upRows(u.toPay, ts('js.statement.to_pay'), C.out), ...upRows(u.toReceive, ts('js.statement.to_receive'), C.in)], lists: [] });
  const colW = (CW - 16) / 2;
  const measure = (c) => 26 + c.rows.length * 13 + c.lists.reduce((n, li) => n + (li.rows.length ? 16 + li.rows.length * 12 : 0), 0) + 8;
  const drawCard = (c, x, top) => {
    let yy = top;
    rect(x, yy - 18, colW, 20, tint(c.color)); rect(x, yy - 18, 3, 20, c.color); text(c.title, x + 10, yy - 11, { size: 9.5, f: bold, color: c.color }); yy -= 30;
    for (const [k, v, col] of c.rows) { text(k, x + 10, yy, { size: 8.3, color: C.muted }); text(v, x + 10, yy, { size: 8.8, f: bold, color: col || C.ink, align: 'right', w: colW - 20 }); yy -= 13; }
    for (const li of c.lists) {
      if (!li.rows.length) continue; yy -= 4; text(li.title, x + 10, yy, { size: 7.6, f: bold, color: c.color }); yy -= 12;
      for (const [k, v] of li.rows) { text(wrap(k, colW - 110, 7.8)[0], x + 14, yy, { size: 7.8 }); text(v, x + 10, yy, { size: 7.8, align: 'right', w: colW - 20 }); yy -= 12; }
    }
  };
  for (let i = 0; i < cards.length; i += 2) {
    const pair = cards.slice(i, i + 2), h = Math.max(...pair.map(measure));
    need(h + 6);
    pair.forEach((c, k) => drawCard(c, M + k * (colW + 16), y));
    y -= h + 6;
  }

  // ---- Month by month
  if (model.months.length) {
    heading(ts('js.statement.by_month'), C.brand);
    const cw = [60, 54, 54, 50, 52, 50, 50, 50, 50, 53];
    const labels = [ts('js.statement.month'), ts('js.statement.spent'), ts('js.statement.received'), ts('js.statement.deposited'), ts('js.statement.withdrawn'), ts('js.statement.lent'), ts('js.statement.borrowed'), ts('js.statement.to_pay'), ts('js.statement.to_receive'), ts('js.statement.entries')];
    const scale = CW / cw.reduce((n, x) => n + x, 0);
    const cols = labels.map((label, i) => ({ label, w: cw[i] * scale, align: i ? 'right' : 'left' }));
    const keys = ['spent', 'received', 'deposit', 'withdrawal', 'lent', 'borrowed', 'topay', 'toreceive'];
    const rows = model.months.map((r) => ({ cells: [r.label, ...keys.map((k) => (r[k] ? amt(r[k]) : '-')), String(r.count)] }));
    const tot = (k) => model.months.reduce((n, r) => n + r[k], 0);
    rows.push({ style: 'total', cells: [ts('js.statement.total'), ...keys.map((k) => amt(tot(k))), String(model.count)] });
    table(cols, rows, C.brand);
  }

  // ---- One list per section
  const detail = (d) => {
    const L = [];
    if (d.person) L.push(`${ts(d.kind === 'lent' || d.kind === 'topay' ? 'js.statement.to_name' : ['spent', 'received', 'deposit', 'withdrawal'].includes(d.kind) ? 'js.statement.name_label' : 'js.statement.from_name')}: ${d.person}`);
    const tg = tagsOf(d); if (tg.length) L.push(`${ts('js.statement.tags')}: ${tg.join(', ')}`);
    return L;
  };
  const methodLines = (d) => partsOf(d).map((x) => (partsOf(d).length > 1 ? `${x.method}  ${amt(x.amount)}` : x.method));
  const section = (id, kinds, build, cols) => {
    const arr = model.sections[id]; if (!arr.length) return;
    heading(`${secName(id)} - ${ts('js.statement.entries_list')}`, C[id]);
    const rows = [];
    let tin = 0, tout = 0;
    for (const d of arr) {
      const isIn = d.kind === kinds[0];
      if (isIn) tin += d.amount; else tout += d.amount;
      const cells = build(d);
      cells[4] = isIn ? '' : amt(d.amount); cells[5] = isIn ? amt(d.amount) : '';
      rows.push({ cells });
      for (const r of d.repayments || []) {
        const rin = d.kind === 'lent';
        rows.push({ style: 'sub', cells: [opts.date(r.at), ts('js.statement.repayment'), [r.method ? `${ts('js.statement.method')}: ${r.method}` : '', r.note ? `${ts('js.statement.notes')}: ${r.note}` : ''].filter(Boolean), '', rin ? '' : amt(r.amount), rin ? amt(r.amount) : ''] });
      }
    }
    rows.push({ style: 'total', cells: [ts('js.statement.total'), String(arr.length), '', '', amt(tout), amt(tin)] });
    table(cols, rows, C[id]);
  };
  const cols = (c4, outL, inL, color) => [{ label: ts('js.statement.date'), w: 58 }, { label: ts('js.statement.type'), w: 62 }, { label: ts('js.statement.details'), w: 166 }, { label: c4, w: 90 },
    { label: outL, w: 73, align: 'right', color: C.out }, { label: inL, w: 74, align: 'right', color: C.in }].map((c) => ({ ...c, color: c.color }));
  const nt = (d) => (opts.notes && opts.notes.get(d) ? [`${ts('js.statement.notes')}: ${opts.notes.get(d)}`] : []);
  const stamp = (d) => `${ts('js.statement.entered')}: ${opts.date(d.at)}`;
  section('payment', ['received', 'spent'], (d) => [opts.date(d.at), opts.kind(d.kind), [...detail(d), ...nt(d)], methodLines(d)], cols(ts('js.statement.method'), ts('js.statement.spent'), ts('js.statement.received')));
  section('bank', ['deposit', 'withdrawal'], (d) => [opts.date(d.at), opts.kind(d.kind), [...detail(d), `${ts('js.statement.method')}: ${methodLines(d).join(' + ')}`, ...nt(d)], d.via ? opts.via(d.via) : '-'], cols(ts('js.statement.via'), ts('js.statement.withdrawn'), ts('js.statement.deposited')));
  section('loan', ['borrowed', 'lent'], (d) => [opts.date(d.at), opts.kind(d.kind), [...detail(d), `${ts('js.statement.method')}: ${methodLines(d).join(' + ')}`, ...nt(d)],
    [opts.status(d), d.due ? `${ts('js.statement.due')}: ${opts.date(d.due)}` : '', `${ts('js.statement.balance')}: ${amt(opts.remaining(d))}`].filter(Boolean)], cols(ts('js.statement.status'), ts('js.statement.out'), ts('js.statement.in')));
  if (model.sections.loan.length) { y += 4; text(ts('js.statement.loan_note'), M, y, { size: 7.3, color: C.muted }); y -= 16; }
  section('upcoming', ['toreceive', 'topay'], (d) => [opts.date(d.due), opts.kind(d.kind), [...detail(d), `${ts('js.statement.method')}: ${methodLines(d).join(' + ')}`, ...nt(d)],
    [opts.status(d), d.doneAt ? `${ts('js.statement.done_on')}: ${opts.date(d.doneAt)}` : '', stamp(d)].filter(Boolean)], cols(ts('js.statement.status'), ts('js.statement.to_pay'), ts('js.statement.to_receive')));

  // ---- One account book per kind of account (Decision 717): Cash in hand, Bank accounts, Credit cards, each line with its date, time and balance after it
  const book = (type, titleKey, color, colLabels) => {
    const mine = books.filter((a) => a.type === type);
    if (!mine.length) return;
    need(130); // a heading never stands alone at the foot of a page
    heading(ts(titleKey), color);
    for (const a of mine) {
      need(90);
      rect(M, y - 4, CW, 18, tint(color)); text(a.label, M + 8, y, { size: 10, f: bold, color }); text(`${ts('js.statement.opening')} ${signed(a.open)}  ->  ${ts('js.statement.closing')} ${signed(a.close)}`, M, y, { size: 8.5, f: bold, align: 'right', w: CW - 8 });
      y -= 24;
      const cols = [{ label: ts('js.statement.date_time'), w: 76 }, { label: ts('js.statement.details'), w: 200 }, { label: colLabels[0], w: 68, align: 'right', color: type === 'credit' ? C.out : C.in }, { label: colLabels[1], w: 68, align: 'right', color: type === 'credit' ? C.in : C.out }, { label: colLabels[2], w: 111, align: 'right' }];
      const rows = [{ style: 'sub', cells: [opts.date(model.range.start), ts('js.statement.opening_period'), '', '', signed(a.open)] }];
      for (const l of a.lines) {
        const det = [l.title, l.sub, ...(l.kind === 'adjust' ? [l.note ? `${ts('js.statement.notes')}: ${l.note}` : '', Number.isInteger(l.from) ? ts('js.statement.was_now', { from: signed(l.from), to: signed(l.to) }) : ''] : [])].filter(Boolean);
        rows.push({ cells: [opts.time ? [opts.date(l.at), opts.time(l.at)] : opts.dateTime(l.at), det, l.delta > 0 ? amt(l.delta) : '', l.delta < 0 ? amt(-l.delta) : '', signed(l.balance)] });
      }
      rows.push({ style: 'total', cells: [ts('js.statement.total'), (a.count === 1 ? ts('js.statement.movement_one') : ts('js.statement.movements', { n: a.count })), amt(a.in), amt(a.out), signed(a.close)] });
      table(cols, rows, color);
    }
  };
  book('cash', 'js.statement.book_cash', C.cash, [ts('js.statement.in'), ts('js.statement.out'), ts('js.statement.balance')]);
  book('bank', 'js.statement.book_bank', C.bankacct, [ts('js.statement.in'), ts('js.statement.out'), ts('js.statement.balance')]);
  book('prepaid', 'js.statement.book_prepaid', C.bankacct, [ts('js.statement.in'), ts('js.statement.out'), ts('js.statement.balance')]);
  book('loan', 'js.statement.book_loan', C.credit, [ts('js.statement.charges'), ts('js.statement.payments'), ts('js.statement.owed')]);
  book('finance', 'js.statement.book_finance', C.bankacct, [ts('js.statement.in'), ts('js.statement.out'), ts('js.statement.balance')]);
  book('credit', 'js.statement.book_credit', C.credit, [ts('js.statement.charges'), ts('js.statement.payments'), ts('js.statement.owed')]);

  // ---- Close
  need(60);
  const ok = tallyCheck(model);
  rect(M, y - 34, CW, 38, tint(ok ? C.in : C.out));
  text(ts(ok ? 'js.statement.tally_ok' : 'js.statement.tally_bad'), M + 10, y - 12, { size: 8.8, f: bold, color: ok ? C.in : C.out });
  text(ts('js.statement.tally_note', { n: model.count }), M + 10, y - 26, { size: 7.6, color: C.muted });
  // Footers need the page count.
  pages.forEach((pg, i) => {
    page = pg; hline(34, C.line);
    text(`Arkly - ${ts('js.statement.title')} - ${opts.label}`, M, 22, { size: 7.3, color: C.muted });
    text(ts('js.statement.page', { n: i + 1, total: pages.length }), M, 22, { size: 7.3, color: C.muted, align: 'right', w: CW });
  });
  return doc.save();
}
