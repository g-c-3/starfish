// Reading a bank's statement file and pairing it with an account's lines (Decision 785). Pure: no DOM, no network; rows are lists of cell text.

export function parseCsv(text) {
  const s = String(text).replace(/^\uFEFF/, ''), head = s.split('\n').slice(0, 10).join('\n');
  const sep = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += c; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// The day as local midnight, else null. Day comes before month unless monthFirst or the year leads.
export function parseDay(text, monthFirst = false) {
  const m = String(text ?? '').trim().match(/^(\d{1,4})[-/. ]([A-Za-z]{3,9}|\d{1,2})[-/. ,'’]+(\d{2,4})/);
  if (!m) return null;
  let y = m[3], mo = m[2], d = m[1];
  if (m[1].length === 4) { y = m[1]; d = m[3]; }
  else if (monthFirst && /^\d+$/.test(mo)) { mo = m[1]; d = m[2]; }
  const month = /^\d+$/.test(mo) ? Number(mo) - 1 : MONTHS.indexOf(mo.slice(0, 3).toLowerCase());
  const year = y.length === 2 ? 2000 + Number(y) : Number(y);
  const t = new Date(year, month, Number(d));
  return month >= 0 && t.getFullYear() === year && t.getMonth() === month && t.getDate() === Number(d) ? t.getTime() : null;
}

// { minor, tag } with tag 'dr', 'cr' or '', else null.
export function parseMoney(text) {
  let s = String(text ?? '').trim();
  s = s.replace(/^\d\s*(?=₹)/, '-'); // some PDF fonts give the minus sign as a digit; no digit stands before a currency sign
  const tag = /\bdr\.?$/i.test(s) ? 'dr' : /\bcr\.?$/i.test(s) ? 'cr' : '';
  const neg = /^\(.*\)$/.test(s) || /^[^\d]*-|-$/.test(s);
  s = s.replace(/\b(dr|cr|inr|rs)\b\.?/gi, '').replace(/[,\s()+-]|[^\d.,]/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const minor = Math.round(Number(s) * 100);
  return { minor: neg ? -minor : minor, tag };
}

// Finds the heading row, then reads each dated row as { at, delta, text }. delta follows the account: a charge raises what is owed.
export function readRows(rows, { owed = false } = {}) {
  let cols = null;
  const entries = [];
  let skipped = 0;
  for (const r of rows) {
    const cells = Array.from(r || [], (c) => String(c ?? '').trim());
    if (!cols) {
      const h = cells.map((c) => c.toLowerCase());
      const type = h.findIndex((c) => /^(dr ?\/ ?cr|cr ?\/ ?dr|(txn |transaction )?type|debit ?\/ ?credit|credit ?\/ ?debit)$/.test(c));
      const find = (re) => h.findIndex((c, i) => i !== type && re.test(c));
      const c = { type, date: find(/date/), dr: find(/debit|withdraw|paid out|^dr\b/), cr: find(/credit(?! card)|deposit|paid in|^cr\b/), amount: find(/amount|^amt/), balance: find(/balance/), text: find(/narration|description|particular|details|remark/) };
      if (c.date >= 0 && (c.dr >= 0 || c.cr >= 0 || c.amount >= 0)) cols = c;
      continue;
    }
    const at = parseDay(cells[cols.date]);
    if (at === null) continue;
    let delta = null;
    if (cols.dr >= 0 || cols.cr >= 0) {
      const out = parseMoney(cells[cols.dr])?.minor || 0, into = parseMoney(cells[cols.cr])?.minor || 0;
      if (out || into) delta = owed ? Math.abs(out) - Math.abs(into) : Math.abs(into) - Math.abs(out);
    } else {
      const a = parseMoney(cells[cols.amount]);
      const tag = a?.tag || (/^d/i.test(cells[cols.type] || '') ? 'dr' : /^c/i.test(cells[cols.type] || '') ? 'cr' : '');
      if (a) delta = !tag ? a.minor : (tag === 'dr') === owed ? Math.abs(a.minor) : -Math.abs(a.minor);
    }
    if (!delta) skipped++;
    else entries.push({ at, delta, text: (cells[cols.text] || '').slice(0, 80), balance: parseMoney(cells[cols.balance])?.minor ?? null });
  }
  const a = entries[0], z = entries[entries.length - 1]; // a statement may run oldest or newest first
  return { found: !!cols, entries, skipped, closing: (a && (a.at <= z.at ? z : a).balance) ?? null };
}

// Pairs by exact day, amount and direction, one to one. missing: file rows with no line.
export function propose(entries, lines) {
  const key = (at, delta) => `${new Date(at).toDateString()}|${delta}`, free = new Map();
  for (const l of lines) { if (l.kind === 'opening' || !l.delta) continue; const k = key(l.at, l.delta); free.set(k, [...(free.get(k) || []), l]); }
  const pairs = [], missing = [];
  for (const e of entries) { const l = free.get(key(e.at, e.delta))?.shift(); if (l) pairs.push({ entry: e, line: l }); else missing.push(e); }
  return { pairs, missing };
}

// A PDF's text as rows. pages: [[{ s, x, y, w }]]. Columns come from the heading line and hold for the pages after it.
export function pdfRows(pages) {
  const rows = [];
  let cols = null;
  for (const items of pages) {
    const lines = [];
    for (const it of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
      const line = lines[lines.length - 1];
      if (line && line.y - it.y <= 3) line.items.push(it); else lines.push({ y: it.y, items: [it] });
    }
    for (const line of lines) {
      const cells = []; // neighbouring pieces of one cell are joined
      for (const it of line.items.sort((a, b) => a.x - b.x)) {
        const p = cells[cells.length - 1];
        if (p && it.x - (p.x + p.w) < 4) { p.s += ` ${it.s}`; p.w = it.x + it.w - p.x; } else cells.push({ ...it });
      }
      if (!cols) {
        if (cells.some((c) => /date/i.test(c.s)) && cells.some((c) => /amount|debit|credit|withdraw|deposit/i.test(c.s))) { cols = cells; rows.push(cells.map((c) => c.s)); }
        continue;
      }
      const row = cols.map(() => '');
      for (const c of cells) {
        // left, right or centre aligned: the nearest of the three decides
        const gap = (h) => Math.min(Math.abs(c.x - h.x), Math.abs(c.x + c.w - h.x - h.w), Math.abs(c.x + c.w / 2 - h.x - h.w / 2));
        const i = cols.reduce((best, h, j) => (gap(h) < gap(cols[best]) ? j : best), 0);
        row[i] = row[i] ? `${row[i]} ${c.s}` : c.s;
      }
      rows.push(row);
    }
  }
  return rows;
}
