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
  const m = String(text ?? '').trim().match(/^(\d{1,4})[-/. ]([A-Za-z]{3,9}|\d{1,2})[-/. ,]+(\d{2,4})/);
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
      const type = h.findIndex((c) => /^(dr ?\/ ?cr|cr ?\/ ?dr|(txn |transaction )?type)$/.test(c));
      const find = (re) => h.findIndex((c, i) => i !== type && re.test(c));
      const c = { type, date: find(/date/), dr: find(/debit|withdraw|paid out|^dr\b/), cr: find(/credit(?! card)|deposit|paid in|^cr\b/), amount: find(/amount|^amt/), text: find(/narration|description|particular|details|remark/) };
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
    else entries.push({ at, delta, text: (cells[cols.text] || '').slice(0, 80) });
  }
  return { found: !!cols, entries, skipped };
}

// Pairs by exact day, amount and direction, one to one. missing: file rows with no line.
export function propose(entries, lines) {
  const key = (at, delta) => `${new Date(at).toDateString()}|${delta}`, free = new Map();
  for (const l of lines) { if (l.kind === 'opening' || !l.delta) continue; const k = key(l.at, l.delta); free.set(k, [...(free.get(k) || []), l]); }
  const pairs = [], missing = [];
  for (const e of entries) { const l = free.get(key(e.at, e.delta))?.shift(); if (l) pairs.push({ entry: e, line: l }); else missing.push(e); }
  return { pairs, missing };
}
