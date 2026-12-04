// office-render.js — draws what office-read.js returns into the explorer viewer (Decisions 226, 227, 233, 234). Every string from a file
// is set with textContent; no markup from a file is ever parsed. Pictures become object URLs, revoked on destroy.

import { Preferences } from '@capacitor/preferences';
import { nodeToJpeg, pagesToPdf } from './office-pdf.js';
import { chartSvg } from './office-chart.js';
import { chromeOnScroll } from './chrome-scroll.js';
import { paginate, paginateAuto, hasSavedBreaks, pickHF } from './office-pages.js';
import { readDocx, readXlsx, readPptx, colName, OfficeError, DOC_BLOCK_MAX, SHEET_ROW_MAX, SHEET_COL_MAX } from './office-read.js';
import { odfKind, readOdt, readOds, readOdp } from './office-odf.js';
import { readXls, isXls } from './office-xls.js';
import { registerEditor, hasEditor, loadEditor, createShell } from './office-shell.js';
import { readDoc, isDoc } from './office-doc.js';
import { readPpt, isPpt } from './office-ppt.js';
import { t as tof, tn } from './i18n.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

function urls() {
  const made = new Map();
  return {
    get(path, media) {
      const m = media[path];
      if (!m) return null;
      if (!made.has(path)) made.set(path, URL.createObjectURL(new Blob([m.bytes], { type: m.mime })));
      return made.get(path);
    },
    revoke() { for (const u of made.values()) URL.revokeObjectURL(u); made.clear(); },
    retain(keep) { for (const [k, u] of made) if (!keep.has(k)) { URL.revokeObjectURL(u); made.delete(k); } } // a picture the next slide shares stays decoded: no flash of an empty slide
  };
}

// ---- colours: every colour is set for both themes, so switching needs no redraw (see the .eo-* rules in style.css) ----
const toRgb = (h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
function lum(h) { const [r, g, b] = toRgb(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
function hsl(h) {
  const [r, g, b] = toRgb(h).map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [hh * 60, s, l];
}
function fromHsl(h, s, l) {
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}
// A dark text colour becomes a light one of the same hue; light colours stay.
function adaptText(h) { const [hh, s, l] = hsl(h); return l >= 0.5 ? h : fromHsl(hh, Math.min(s, 0.8), Math.min(0.93, 1 - l * 0.6)); }
// Sets the light and dark variants of one colour role on an element (key: c text, f fill, bt bb bl br borders).
function cv(e, key, light, dark) {
  e.classList.add(`eo-${key}`);
  e.style.setProperty(`--${key}-l`, `#${light}`);
  e.style.setProperty(`--${key}-d`, dark ? `#${dark}` : 'transparent');
}
const nearWhite = (hex) => Math.min(...toRgb(hex)) >= 225; // a near-white fill becomes the dark page in dark mode; colours stay
const fillInfo = (hex) => ({ hex, kept: !nearWhite(hex) });
function applyFill(e, hex) {
  const fi = fillInfo(hex);
  cv(e, 'f', hex, fi.kept ? hex : null);
  const dark = lum(hex) > 0.5 ? '111111' : 'FFFFFF';
  cv(e, 'c', dark, fi.kept ? dark : 'E8E6F2');
  return fi;
}
// ---- fonts: bundled stand-ins (Decisions 231, 232), a similar bundled font for any other name, and a notice for missing ones ----
const BUNDLED = new Set(['Anton', 'Aptos', 'Arial', 'Caladea', 'Calibri', 'Calibri Light', 'Cambria', 'Candara', 'Century Gothic', 'Comic Neue', 'Comic Sans MS', 'Consolas', 'Corbel', 'Courier New', 'Cousine', 'Gelasio', 'Georgia', 'Gotham', 'Helvetica', 'Helvetica Neue', 'Impact', 'Lato', 'Lucida Console', 'Montserrat', 'Open Sans', 'Poppins', 'Roboto', 'Segoe UI', 'Tahoma', 'Times', 'Times New Roman', 'Trebuchet MS', 'Verdana']);
// Names that say what the face looks like: the stand-in copies the weight and, where one is bundled, the shape. close: near enough in width to need no notice.
const FACES = [
  { re: /^arial rounded/i, use: 'Arial', bold: true, close: true },
  { re: /^(arial black|impact|aharoni|haettenschweiler|bernard mt condensed|stencil)/i, use: 'Anton', bold: true, close: true },
  { re: /^algerian/i, use: 'Georgia', bold: true, upper: true }, // a face with capitals only: lowercase letters are drawn as capitals
  { re: /^(elephant|rockwell extra bold|showcard gothic|broadway|goudy stout|bodoni mt (black|poster))/i, use: 'Georgia', bold: true },
  { re: /^lucida (fax|bright)/i, use: 'Georgia' },
  { re: /^(franklin gothic (heavy|demi)|gill sans ultra|berlin sans fb demi|britannic)/i, use: 'Arial', bold: true }
];
// letter spacing (em) that brings a stand-in to the width of the face it replaces
const SPACING = [[/^comic sans/i, 0.065], [/^algerian/i, -0.09]]; // Algerian is a narrow face; its serif stand-in is 18% wider (measured against the converter's PDF)
const spacingOf = (n) => { const f = SPACING.find((x) => x[0].test(n || '')); return f ? f[1] : 0; };
const faceOf = (n) => FACES.find((f) => f.re.test(n)) || null;
const fontBold = (n) => { const f = n && faceOf(n); return f ? !!f.bold : /\b(bold|black|heavy|ultra|demi ?bold|semi ?bold)\b/i.test(n || ''); };
// fonts whose bundled stand-in has the same character widths: text set in them lays out as in the file
const TWIN = new Set(['arial', 'times new roman', 'calibri', 'calibri light', 'cambria', 'courier new', 'helvetica', 'helvetica neue', 'times', 'georgia', 'arimo', 'tinos', 'carlito', 'caladea', 'cousine', 'gelasio']);
const substituted = (n) => !TWIN.has(String(n || 'Calibri').toLowerCase());
const SERIF = /times|georgia|cambria|garamond|palatino|book antiqua|bookman|baskerville|minion|century schoolbook|constantia|didot|serif/i;
const MONO = /courier|consolas|mono|menlo|lucida console|andale|typewriter/i;
let usedFonts = new Set();
let embeddedNames = new Set();
function stack(name) {
  const n = name.replace(/[^\p{L}\p{N} _.-]/gu, '').trim() || 'sans-serif';
  usedFonts.add(n);
  const fc = faceOf(n);
  if (fc) return `"${n}", "${fc.use}", ${fc.use === 'Georgia' ? 'serif' : 'sans-serif'}`;
  if (BUNDLED.has(n)) {
    const gen = SERIF.test(n) && !/sans/i.test(n) ? 'serif' : MONO.test(n) ? 'monospace' : 'sans-serif';
    return `"${n}", ${gen}`;
  }
  if (SERIF.test(n) && !/sans/i.test(n)) return `"${n}", "Times New Roman", serif`;
  if (MONO.test(n)) return `"${n}", "Courier New", monospace`;
  return `"${n}", "Open Sans", sans-serif`;
}
// Whether the phone itself has a font: a name that changes the width of a test string against plain fallbacks is present.
function phoneHasFont(name) {
  try {
    const c = document.createElement('canvas').getContext('2d');
    if (!c) return true;
    const t = 'mmmmmmmmmmlliWW@';
    const w = (f) => { c.font = `72px ${f}`; return c.measureText(t).width; };
    return ['monospace', 'serif', 'sans-serif'].some((g) => w(`"${name}",${g}`) !== w(g));
  } catch { return true; }
}
function fontNotice(host) {
  const missing = [...usedFonts].filter((n) => !BUNDLED.has(n) && !(faceOf(n) && faceOf(n).close) && !embeddedNames.has(n) && !/^(sans-serif|serif|monospace)$/.test(n) && !phoneHasFont(n));
  if (!missing.length) return null;
  const note = el('div', 'eo-fontnote');
  note.appendChild(el('span', 'eo-fontnote-t', missing.length > 4 ? tof('js.officerender.fonts_missing_more', { fonts: missing.slice(0, 4).join(', '), more: missing.length - 4 }) : tof('js.officerender.fonts_missing', { fonts: missing.slice(0, 4).join(', ') })));
  const x = el('button', 'eo-fontnote-x', '\u00d7'); x.type = 'button'; x.setAttribute('aria-label', tof('js.officerender.close_notice'));
  x.onclick = () => note.remove();
  note.appendChild(x);
  const bar = host.querySelector('.eo-bar');
  if (bar) bar.after(note); else host.prepend(note);
  return note;
}

// ---- viewer settings: one theme for the three viewers, kept on this phone (Decision 227) ----
const PREF_KEY = 'arkly_office_prefs';
const prefs = { theme: 'system', doc: 'page' };
let prefsLoaded = null;
function loadPrefs() {
  if (!prefsLoaded) {
    prefsLoaded = Preferences.get({ key: PREF_KEY }).then(({ value }) => {
      const p = value ? JSON.parse(value) : {};
      if (['system', 'light', 'dark'].includes(p.theme)) prefs.theme = p.theme;
      if (['page', 'reflow'].includes(p.doc)) prefs.doc = p.doc;
    }).catch(() => {});
  }
  return prefsLoaded;
}
const savePrefs = () => { try { Preferences.set({ key: PREF_KEY, value: JSON.stringify(prefs) }).catch(() => {}); } catch { /* a setting that cannot be saved still applies for now */ } };


// ---- tools shared by the three viewers: Find, Copy, Info (Decision 234). Text is only read and highlighted; the file is never changed. ----
function mark(root, q) { // wraps each match of q in a <mark>; a match inside one run of text
  const out = [];
  if (!root || !q) return out;
  const lq = q.toLowerCase(); const nodes = [];
  const w = document.createTreeWalker(root, 4); // text nodes
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const par = n.parentElement;
    if (n.nodeValue.toLowerCase().includes(lq) && par && !par.closest('mark.eo-hit, .eo-mark')) nodes.push(n);
  }
  for (const n of nodes) {
    const t = n.nodeValue; const lt = t.toLowerCase(); const frag = document.createDocumentFragment(); let i = 0;
    for (let j = lt.indexOf(lq); j >= 0; j = lt.indexOf(lq, i)) {
      frag.appendChild(document.createTextNode(t.slice(i, j)));
      const m = el('mark', 'eo-hit', t.slice(j, j + q.length)); frag.appendChild(m); out.push(m); i = j + q.length;
    }
    frag.appendChild(document.createTextNode(t.slice(i)));
    n.parentNode.replaceChild(frag, n);
  }
  return out;
}
function unmark(root) {
  if (!root) return;
  for (const m of Array.from(root.querySelectorAll('mark.eo-hit'))) m.replaceWith(document.createTextNode(m.textContent));
  root.normalize();
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back below */ }
  try {
    const ta = el('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return !!ok;
  } catch { return false; }
}
const plural = (key, n) => tn(key, n, { n: n.toLocaleString() });
const wordCount = (t) => (t.trim() ? t.trim().split(/\s+/).length : 0);
const fontList = () => (usedFonts && usedFonts.size ? ` \u00b7 ${tof('js.officerender.fonts', { fonts: [...usedFonts].slice(0, 6).join(', ') })}` : '');
// t: { find: { count(q), go(k, q), clear() }, copy(), info(), goto?(n) }
function buildTools(host, ui, bar, t) {
  const closeMenu = () => host.classList.remove('eo-menu-open');
  const seg = el('div', 'eo-seg'); bar.appendChild(seg);
  const mkb = (text, label) => { const b = el('button', 'eo-segbtn', text); b.type = 'button'; b.setAttribute('aria-label', label); seg.appendChild(b); return b; };
  const bFind = mkb(tof('js.officerender.find'), tof('js.officerender.find_label')); const bCopy = mkb(tof('js.officerender.copy'), tof('js.officerender.copy_label')); const bInfo = mkb(tof('js.officerender.info'), tof('js.officerender.info_label'));
  const o = t.outline || null; const bOut = o ? mkb(o.label, o.title) : null;
  if (t.open) { const bo = mkb(tof('js.officerender.open_with'), tof('js.officerender.open_with_label')); bo.onclick = () => { closeMenu(); ui.onActivity(); t.open(); }; }
  if (t.pdfCopy) { const bp = mkb(tof('js.officerender.pdf_copy'), tof('js.officerender.pdf_copy_label')); bp.onclick = () => { closeMenu(); ui.onActivity(); t.pdfCopy(); }; }
  const fbar = el('div', 'eo-fbar'); fbar.hidden = true;
  const inp = el('input', 'eo-finput'); inp.type = 'search'; inp.placeholder = tof('js.officerender.find'); inp.setAttribute('aria-label', tof('js.officerender.find_input_label'));
  const cnt = el('span', 'eo-fcount');
  const fb = (text, label) => { const b = el('button', 'eo-segbtn eo-fbtn', text); b.type = 'button'; b.setAttribute('aria-label', label); return b; };
  const fp = fb('\u2039', tof('js.officerender.prev_match')); const fn = fb('\u203a', tof('js.officerender.next_match')); const fx = fb('\u00d7', tof('js.officerender.close_find'));
  fbar.append(inp, cnt, fp, fn);
  let gi = null;
  if (t.goto) { gi = el('input', 'eo-finput eo-gin'); gi.type = 'number'; gi.min = '1'; gi.placeholder = tof('js.officerender.go_placeholder'); gi.setAttribute('aria-label', tof('js.officerender.go_label')); fbar.appendChild(gi); }
  fbar.appendChild(fx);
  const info = el('div', 'eo-info'); info.hidden = true;
  const panel = el('div', `eo-outline${o && o.strip ? ' eo-strip' : ''}`); panel.hidden = true;
  host.append(fbar, info, panel);
  let n = 0; let k = 0; let last = ''; let timer = null;
  const run = () => {
    const q = inp.value.trim(); last = q; ui.onActivity();
    t.find.clear(); n = q ? t.find.count(q) : 0; k = 0;
    cnt.textContent = !q ? '' : n ? `1/${n}` : tof('js.officerender.no_match');
    if (n) t.find.go(0, q);
  };
  const step = (d) => { if (!n) return; ui.onActivity(); k = (k + d + n) % n; cnt.textContent = `${k + 1}/${n}`; t.find.go(k, last); };
  inp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 350); });
  inp.addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; clearTimeout(timer); if (n && inp.value.trim() === last) step(1); else run(); });
  fp.onclick = () => step(-1); fn.onclick = () => step(1);
  if (gi) gi.addEventListener('keydown', (e) => { if (e.key === 'Enter' && gi.value) { ui.onActivity(); t.goto(Number(gi.value)); } });
  const toggleFind = () => {
    fbar.hidden = !fbar.hidden; bFind.classList.toggle('active', !fbar.hidden);
    if (fbar.hidden) { clearTimeout(timer); inp.value = ''; cnt.textContent = ''; n = 0; t.find.clear(); } else { ui.onActivity(); closeMenu(); inp.focus(); }
  };
  bFind.onclick = toggleFind; fx.onclick = toggleFind;
  let flash = null;
  bCopy.onclick = async () => {
    ui.onActivity(); const ok = await copyText(t.copy());
    bCopy.textContent = ok ? tof('js.officerender.copied') : tof('js.officerender.not_copied'); clearTimeout(flash); flash = setTimeout(() => { bCopy.textContent = tof('js.officerender.copy'); }, 1400);
  };
  bInfo.onclick = () => { ui.onActivity(); info.hidden = !info.hidden; bInfo.classList.toggle('active', !info.hidden); if (!info.hidden) { info.textContent = t.info(); closeMenu(); } };
  const closePanel = () => { panel.hidden = true; if (bOut) bOut.classList.remove('active'); if (o) o.release(); panel.replaceChildren(); };
  if (bOut) bOut.onclick = () => {
    ui.onActivity();
    if (!panel.hidden) { closePanel(); return; }
    closeMenu(); panel.hidden = false; bOut.classList.add('active'); o.fill(panel, closePanel);
  };
  return { destroy() { clearTimeout(timer); clearTimeout(flash); if (o) o.release(); } };
}
const scrollTo = (e) => { if (e && e.scrollIntoView) e.scrollIntoView({ block: 'center', inline: 'center' }); };
const setCur = (state, m) => { if (state.cur) state.cur.classList.remove('eo-cur'); state.cur = m || null; if (state.cur) state.cur.classList.add('eo-cur'); };

// load timings of the open Word file, shown in Info while load time is being tuned (Decision 248)
const loadNote = (doc) => { const t = doc && doc.timing; if (!t || t.unzip === undefined) return ''; const s = (v) => `${((v || 0) / 1000).toFixed(1)} s`; return ` \u00b7 Load: unzip ${s(t.unzip)}, parse ${s(t.parse)}, read ${s(t.read)}, pages ${s(t.pages)}${t.sheets ? `, drew ${t.sheets} sheets in ${s(t.fill)}` : ''}`; };
function docTools(host, doc) {
  const root = () => host.querySelector('.eo-scroll'); const st = { cur: null }; let marks = [];
  const all = () => { if (doc && doc.ensureAll) doc.ensureAll(); };
  const text = () => { // an equation is read as its linear text, not as its drawing (Decision 251)
    all(); const r = root(); if (!r) return '';
    const swaps = [];
    for (const m of r.querySelectorAll('.eo-math[data-lin]')) { const v = m.firstChild; if (v) { const t = document.createTextNode(m.dataset.lin); m.replaceChild(t, v); swaps.push([m, t, v]); } }
    try { const c = r.querySelectorAll('.eo-sh-content'); return c.length ? Array.from(c, (x) => x.innerText || x.textContent || '').join('\n') : r.innerText || r.textContent || ''; }
    finally { for (const [m, t, v] of swaps) m.replaceChild(v, t); }
  };;
  return {
    find: { count(q) { all(); marks = mark(root(), q); return marks.length; }, go(k) { setCur(st, marks[k]); scrollTo(marks[k]); }, clear() { unmark(root()); marks = []; st.cur = null; } },
    copy: text,
    info: () => { const t = text(); return `${plural('js.officerender.words', wordCount(t))} \u00b7 ${plural('js.officerender.characters', t.replace(/\s/g, '').length)}${fontList()}${loadNote(doc)}`; },
    // headings outline (Decision 240): one row per top-level heading, indented by level; a tap scrolls to it
    outline: {
      label: tof('js.officerender.outline'), title: tof('js.officerender.outline_title'),
      fill(panel, done) {
        all();
        let n = 0;
        for (const h of (doc && doc.heads) || []) {
          const label = (h.textContent || '').replace(/\s+/g, ' ').trim();
          if (!label || n >= 500) continue;
          n++;
          const lv = Math.min(6, Math.max(1, Number(h.tagName.slice(1)) - 1));
          const b = el('button', 'eo-orow', label.length > 90 ? `${label.slice(0, 89)}\u2026` : label); b.type = 'button';
          b.style.paddingLeft = `${14 + (lv - 1) * 14}px`;
          b.onclick = () => { done(); h.scrollIntoView({ block: 'start' }); };
          panel.appendChild(b);
        }
        if (!n) panel.appendChild(el('div', 'eo-ohint', tof('js.officerender.no_headings')));
      },
      release() {}
    }
  };
}
function xlTools(model, xl, host) {
  let hits = []; const st = { cur: null };
  const cells = () => host.querySelector('.eo-cells');
  return {
    find: {
      count(q) {
        const lq = q.toLowerCase(); hits = [];
        for (let i = 0; i < model.names.length && hits.length < 2000; i++) {
          let s; try { s = model.load(i); } catch { continue; }
          s.rows.forEach((row, r) => row.forEach((cell, c) => { if (cell && cell.v && hits.length < 2000 && cell.v.toLowerCase().includes(lq)) hits.push({ i, r, c }); }));
        }
        return hits.length;
      },
      go(k, q) {
        const h = hits[k]; if (!h) return;
        if (xl.cur() !== h.i) xl.show(h.i);
        unmark(cells());
        const td = host.querySelector(`.eo-cells tr[data-r="${h.r}"] td[data-c="${h.c}"]`); if (!td) return;
        setCur(st, mark(td, q)[0]); scrollTo(td); td.click();
      },
      clear() { unmark(cells()); hits = []; st.cur = null; }
    },
    copy: () => { const s = model.load(xl.cur()); return s.rows.map((row) => Array.from({ length: s.ncols }, (_, c) => (row[c] ? row[c].v : '')).join('\t')).join('\n'); },
    info: () => { const s = model.load(xl.cur()); return `${tn('js.officerender.sheets', model.names.length)} \u00b7 ${tof('js.officerender.sheet_size', { rows: s.rows.length.toLocaleString(), columns: s.ncols })}${fontList()}`; }
  };
}
const slideParas = (s) => { // one string per paragraph, in drawing order
  const out = []; const body = (b) => { for (const p of b.paras) out.push(p.runs.filter((r) => !r.br).map((r) => r.text).join('')); };
  for (const it of s.items) { if (it.text) body(it.text); if (it.t === 'table') for (const row of it.rows) for (const c of row.cells) if (!c.skip && c.body) body(c.body); }
  return out;
};
const slideRuns = (s) => { // one string per run, the units the drawing writes
  const out = []; const body = (b) => { for (const p of b.paras) for (const r of p.runs) if (!r.br && r.text) out.push(r.text); };
  for (const it of s.items) { if (it.text) body(it.text); if (it.t === 'table') for (const row of it.rows) for (const c of row.cells) if (!c.skip && c.body) body(c.body); }
  return out;
};
function pptTools(model, pp) {
  let hits = []; const st = { cur: null }; let tu = null; let io = null;
  return {
    find: {
      count(q) {
        const lq = q.toLowerCase(); hits = [];
        for (let i = 0; i < model.count && hits.length < 2000; i++) {
          let s; try { s = model.load(i); } catch { continue; }
          let k = 0;
          for (const t of slideRuns(s)) { const lt = t.toLowerCase(); for (let j = lt.indexOf(lq); j >= 0; j = lt.indexOf(lq, j + lq.length)) { if (hits.length < 2000) hits.push({ i, k }); k++; } }
        }
        return hits.length;
      },
      go(k, q) {
        const h = hits[k]; if (!h) return;
        if (pp.cur() !== h.i) pp.go(h.i);
        unmark(pp.stage); setCur(st, mark(pp.stage, q)[h.k]);
      },
      clear() { unmark(pp.stage); hits = []; st.cur = null; }
    },
    copy: () => { const s = model.load(pp.cur()); return [...slideParas(s), ...(s.notes ? ['', tof('js.officerender.notes'), s.notes] : [])].join('\n'); },
    info: () => { const s = model.load(pp.cur()); return `${plural('js.officerender.slides', model.count)} \u00b7 ${tof('js.officerender.slide_words', { number: pp.cur() + 1, words: plural('js.officerender.words', wordCount(slideParas(s).join(' '))) })}${fontList()}`; },
    goto: (n) => pp.go(Math.min(Math.max(1, n), model.count) - 1),
    // slide thumbnails (Decision 240): a strip drawn lazily with the slide drawing, scaled down; own object URLs, released on close
    outline: {
      label: tof('js.officerender.slides_label'), title: tof('js.officerender.slides_title'), strip: true,
      fill(panel, done) {
        tu = urls();
        const W = 132; const bh = Math.round(W * model.size.h / model.size.w);
        const draw = (row) => {
          if (row.dataset.done) return; row.dataset.done = '1';
          let s; try { s = model.load(Number(row.dataset.i)); } catch { return; }
          const k = W / s.w; const box = row.querySelector('.eo-tbox');
          box.style.height = `${Math.round(s.h * k)}px`;
          const sc = el('div', 'eo-tscale'); sc.style.width = `${s.w}px`; sc.style.height = `${s.h}px`; sc.style.transform = `scale(${k})`;
          sc.appendChild(slideDom(s, tu)); box.appendChild(sc);
          const first = slideParas(s)[0]; if (first) row.querySelector('.eo-ttitle').textContent = first.slice(0, 60);
        };
        if (window.IntersectionObserver) {
          io = new window.IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { draw(e.target); io.unobserve(e.target); } }, { root: panel, rootMargin: '200px' });
        }
        for (let i = 0; i < model.count; i++) {
          const row = el('button', `eo-trow${i === pp.cur() ? ' eo-ocur' : ''}`); row.type = 'button'; row.dataset.i = String(i);
          row.setAttribute('aria-label', tof('js.officerender.slide_n', { n: i + 1 }));
          const box = el('div', 'eo-tbox'); box.style.height = `${bh}px`;
          const cap = el('div', 'eo-tcap'); cap.append(el('span', 'eo-tnum', String(i + 1)), el('span', 'eo-ttitle'));
          row.append(box, cap);
          row.onclick = () => { done(); pp.go(i); };
          panel.appendChild(row);
          if (io) io.observe(row); else if (i < 20) draw(row);
        }
        const cur = panel.querySelector('.eo-ocur'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ inline: 'center', block: 'nearest' });
      },
      release() { if (io) { io.disconnect(); io = null; } if (tu) { tu.revoke(); tu = null; } }
    }
  };
}

// ---- toolbar: theme switch (all kinds), view and zoom (docx) ----
function segment(labels, current, onPick) {
  const wrap = el('div', 'eo-seg');
  const btns = labels.map(([value, text, label]) => {
    const b = el('button', 'eo-segbtn', text); b.type = 'button'; b.setAttribute('aria-label', label);
    b.onclick = () => onPick(value);
    wrap.appendChild(b);
    return [value, b];
  });
  const sync = (v) => btns.forEach(([k, b]) => { b.classList.toggle('active', k === v); b.setAttribute('aria-pressed', String(k === v)); });
  sync(current);
  return { wrap, sync };
}
function buildBar(host, ui, extra, tools) {
  const bar = el('div', 'eo-bar');
  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const applyTheme = () => { host.dataset.theme = prefs.theme === 'system' ? (mq && mq.matches ? 'dark' : 'light') : prefs.theme; };
  const theme = segment([['system', tof('js.officerender.theme_auto'), tof('js.officerender.theme_system')], ['light', tof('js.officerender.theme_light'), tof('js.officerender.theme_light_label')], ['dark', tof('js.officerender.theme_dark'), tof('js.officerender.theme_dark_label')]], prefs.theme, (v) => {
    ui.onActivity(); prefs.theme = v; theme.sync(v); applyTheme(); savePrefs();
  });
  bar.appendChild(theme.wrap);
  if (extra) extra(bar);
  host.appendChild(bar);
  const tb = tools ? buildTools(host, ui, bar, tools) : null;
  applyTheme();
  if (mq && mq.addEventListener) mq.addEventListener('change', applyTheme);
  let gone = false;
  loadPrefs().then(() => { if (!gone) { theme.sync(prefs.theme); applyTheme(); } });
  return { theme, applyTheme, destroy() { gone = true; if (tb) tb.destroy(); if (mq && mq.removeEventListener) mq.removeEventListener('change', applyTheme); } };
}

// An anchored picture, shape or text box (Decision 250). Wrapped floats sit in the text; the rest overlay the paragraph.
function floatNode(f, media, u, ctx) {
  const it = slideItem(f.item, media, u, '#404040', ctx && ctx.pg); if (!it) return null;
  const w = el('span', 'eo-float'); const st = w.style; const { w: fw, h: fh } = f.item; const d = f.dist;
  st.width = `${fw}px`; st.height = `${fh}px`; w.appendChild(it);
  const col = ctx.col || null;
  const x = f.h.rel === 'page' && col ? f.h.off - col.l : f.h.off; // from the column's left edge
  if (f.wrap === 'topandbottom') {
    st.position = 'relative'; st.display = 'block'; st.clear = 'both'; st.margin = `${d.t}px 0 ${d.b}px 0`;
    if (f.h && f.h.rel === 'page' && !f.h.align && f.h.off !== undefined) w.dataset.hpage = String(f.h.off); // x from the page's left edge, as for the other floats (Decision 540)
    if (f.v && f.v.rel === 'paragraph' && f.v.off > 0) w.dataset.tboff = String(f.v.off); // set below the paragraph's top: the gap is worked out once laid out (Decision 538)
    if (f.h.align === 'center') { st.marginLeft = 'auto'; st.marginRight = 'auto'; } else if (f.h.align === 'right') st.marginLeft = 'auto'; else if (x > 0) st.marginLeft = `${x}px`;
  } else if (f.wrap !== 'none' && !f.behind) {
    const right = f.h.align === 'right' || (f.h.align !== 'left' && f.h.align !== 'center' && col && x + fw / 2 > col.w / 2);
    st.position = 'relative'; st.float = right ? 'right' : 'left'; st.margin = `${d.t}px ${d.r}px ${d.b}px ${d.l}px`;
  } else {
    st.position = 'absolute'; st.zIndex = f.behind ? '-1' : '2'; st.pointerEvents = 'none';
    if (col && !f.h.align) w.dataset.hpage = String(x + col.l); // page x; set against the paragraph's left in placeFloats
    if (f.h.align === 'right') st.right = '0'; else if (f.h.align === 'center') { st.left = '50%'; st.transform = 'translateX(-50%)'; } else st.left = `${f.h.align === 'left' ? 0 : x}px`;
    if (f.v.rel === 'paragraph') { st.top = `${f.v.off}px`; w.dataset.pof = String(f.v.off); } // measured from the top of the paragraph's space before (Decision 542)
    else if (f.v.rel === 'line') st.top = `${f.v.off}px`;
    else { st.top = `${f.v.off}px`; w.dataset.vrel = f.v.rel; w.dataset.voff = String(f.v.off); if (f.v.align) w.dataset.valign = f.v.align; }
  }
  return w;
}
// Page- and margin-relative vertical positions are set once the sheet is laid out.
// A tab runs to the next tab stop: a custom one of the paragraph (left, centre, right, decimal as right) or, past the last, the default grid (Decision 541).
// Positions are from the text margin, so the paragraph's own left margin is added to where the tab sits.
function placeTabs(sh) {
  const spans = sh.querySelectorAll('.eo-tabstop'); if (!spans.length) return;
  const sr = sh.getBoundingClientRect(); const k = sr.width / sh.offsetWidth || 1;
  const byP = new Map();
  for (const t of spans) { const p = t.closest('.eo-p'); if (!p) continue; if (!byP.has(p)) byP.set(p, []); byP.get(p).push(t); }
  for (const [p, list] of byP) {
    let stops = []; try { stops = p.dataset.tabs ? JSON.parse(p.dataset.tabs) : []; } catch (e) { stops = []; }
    stops = stops.filter((t) => t.val !== 'clear' && t.val !== 'bar');
    const def = Number(p.dataset.tabdef) || 48; const ml = parseFloat(getComputedStyle(p).marginLeft) || 0;
    for (const t of list) t.style.width = '0px';
    const left0 = p.getBoundingClientRect().left; const last = stops.length ? stops[stops.length - 1].pos : 0;
    list.forEach((t, i) => {
      const x = (t.getBoundingClientRect().left - left0) / k + ml;
      const stop = stops.find((q) => q.pos > x + 0.5);
      const pos = stop ? stop.pos : (Math.floor((Math.max(x, last) + 0.5) / def) + 1) * def; const kind = stop ? stop.val : 'left'; // half a pixel of slack above: a tab that ends on a stop starts the next beyond it (Decision 579)
      let w = pos - x;
      if (kind === 'right' || kind === 'center' || kind === 'decimal') {
        const rg = document.createRange(); rg.setStartAfter(t); if (list[i + 1]) rg.setEndBefore(list[i + 1]); else rg.setEnd(p, p.childNodes.length);
        const tw = rg.getBoundingClientRect().width / k; w = kind === 'center' ? pos - x - tw / 2 : pos - x - tw;
      }
      t.style.width = `${Math.max(0, w)}px`;
      const ld = stop ? stop.leader : '';
      if (ld === 'dot' || ld === 'middleDot') { t.style.backgroundImage = 'radial-gradient(circle, currentColor 0.9px, transparent 1.1px)'; t.style.backgroundSize = '5px 5px'; t.style.backgroundRepeat = 'repeat-x'; t.style.backgroundPosition = 'left bottom 2px'; }
      else if (ld === 'underscore') t.style.borderBottom = '1px solid currentColor';
      else if (ld === 'hyphen') t.style.borderBottom = '1px dashed currentColor';
    });
  }
}

function placeFloats(sh, q) {
  const list = sh.querySelectorAll('.eo-float[data-vrel], .eo-float[data-hpage], .eo-float[data-tboff], .eo-float[data-pof]'); if (!list.length) return;
  const sr = sh.getBoundingClientRect(); const k = sr.width / q.w || 1;
  for (const w of list) {
    if (w.dataset.tboff && w.dataset.hpage) { w.style.left = '0px'; w.style.left = `${Number(w.dataset.hpage) - (w.getBoundingClientRect().left - sr.left) / k}px`; }
    if (w.dataset.tboff) { const need = Number(w.dataset.tboff) - w.offsetTop; if (need > 0) w.style.marginTop = `${(parseFloat(w.style.marginTop) || 0) + need}px`; continue; }
    if (w.dataset.pof && w.parentNode) w.style.top = `${Number(w.dataset.pof) - (parseFloat(getComputedStyle(w.parentNode).marginTop) || 0)}px`;
    const rel = w.dataset.vrel; const al = w.dataset.valign; const h = w.offsetHeight; const par = w.offsetParent; if (!par) continue;
    if (w.dataset.hpage) { w.style.left = '0px'; w.style.left = `${Number(w.dataset.hpage) - (w.getBoundingClientRect().left - sr.left) / k}px`; } // measured from where the box sits, so a paragraph's indent does not shift it (Decision 540)
    if (!rel) continue;
    const top = rel === 'page' || rel === 'topMargin' ? 0 : rel === 'bottomMargin' ? q.h - q.b : q.t;
    const span = rel === 'page' ? q.h : rel === 'topMargin' ? q.t : rel === 'bottomMargin' ? q.b : q.h - q.t - q.b;
    const y = al === 'top' ? 0 : al === 'center' ? (span - h) / 2 : al === 'bottom' ? span - h : Number(w.dataset.voff);
    w.style.top = `${top + y - (par.getBoundingClientRect().top - sr.top) / k}px`;
  }
}
// ---- equations (Decision 251): the tree from office-read.js drawn with spans and CSS; text only through textContent ----
const MATH_BR = { // stretched delimiters, a path in a 10 x 100 box
  '(': 'M8 0Q1 50 8 100', ')': 'M2 0Q9 50 2 100', '[': 'M8 0H2V100H8', ']': 'M2 0H8V100H2',
  '{': 'M8 0Q4 0 4 15V40Q4 50 1 50Q4 50 4 60V85Q4 100 8 100', '}': 'M2 0Q6 0 6 15V40Q6 50 9 50Q6 50 6 60V85Q6 100 2 100',
  '|': 'M5 0V100', '\u2016': 'M3 0V100M7 0V100', '\u27e8': 'M8 0L2 50L8 100', '\u27e9': 'M2 0L8 50L2 100',
  '\u2308': 'M8 0H2V100', '\u2309': 'M2 0H8V100', '\u230a': 'M2 0V100H8', '\u230b': 'M8 0V100H2'
};
const MATH_ACC = { '\u0302': '^', '\u0303': '~', '\u0307': '\u02d9', '\u0308': '\u00a8', '\u030c': '\u02c7', '\u0301': '\u00b4', '\u0300': '`', '\u20d7': '\u2192', '\u0306': '\u02d8' };
const MATH_REL = /[=<>\u2260\u2264\u2265\u2248\u2261\u2208\u2209\u2282\u2283\u2286\u2287\u2192\u21d2\u21d4\u2194\u221d\u223c\u2245]/;
const MATH_BIN = /[+\-\u2212\u00d7\u00f7\u00b1\u2213\u22c5\u2218\u2227\u2228\u222a\u2229\u2216]/;
const MATH_ITAL = /[A-Za-z\u03b1-\u03c9\u03d1\u03d5\u03d6\u03f1\u03f5]/;
const MATH_TALL = new Set(['f', 'rad', 'nary', 'mat', 'lim', 'arr', 'grp']);
const mathTall = (v) => { if (Array.isArray(v)) return v.some(mathTall); if (v && typeof v === 'object') return MATH_TALL.has(v.k) || Object.values(v).some(mathTall); return false; };
function mathSvg(d, cls) {
  const ns = 'http://www.w3.org/2000/svg'; const s = document.createElementNS(ns, 'svg'); const p = document.createElementNS(ns, 'path');
  s.setAttribute('viewBox', '0 0 10 100'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '1.2'); p.setAttribute('vector-effect', 'non-scaling-stroke');
  s.appendChild(p); return s;
}
const mspan = (cls, ...kids) => { const s = el('span', cls); for (const k of kids) if (k) s.appendChild(k); return s; };
function mathBuild(nodes, ctx) {
  const frag = document.createDocumentFragment();
  (nodes || []).forEach((n, i) => { const x = mathOne(n, ctx, i === 0); if (x) frag.appendChild(x); });
  return frag;
}
const mathStack = (sup, sub, ctx) => mspan('eo-mss', mspan('eo-mssu', mathBuild(sup, ctx)), mspan('eo-mssb', mathBuild(sub, ctx)));
function mathText(n, ctx, lead) {
  const t = ctx.strip ? n.text.replace(/&/g, '') : n.text; const plain = n.plain || ctx.plain;
  const wrap = el('span', n.b ? 'eo-mb' : ''); if (n.color) cv(wrap, 'c', n.color, adaptText(n.color));
  let buf = ''; let ital = null; let idx = 0;
  const flush = () => { if (buf) { wrap.appendChild(el('span', ital ? 'eo-mi' : '', buf)); buf = ''; } };
  for (const ch of t) {
    const rel = MATH_REL.test(ch); const bin = !rel && MATH_BIN.test(ch);
    if (rel || bin) { flush(); const unary = bin && lead && idx === 0; wrap.appendChild(el('span', unary ? '' : rel ? 'eo-mrel' : 'eo-mbin', ch === '-' ? '\u2212' : ch)); }
    else { const it = !plain && MATH_ITAL.test(ch); if (it !== ital) flush(); ital = it; buf += ch; }
    idx++;
  }
  flush(); return wrap;
}
const mathDelim = (chr, tall) => { if (!chr) return null; return tall && MATH_BR[chr] ? mathSvg(MATH_BR[chr], 'eo-mbr') : el('span', 'eo-mch', chr); };
function mathOne(n, ctx, lead) {
  switch (n.k) {
    case 'r': return mathText(n, ctx, lead);
    case 'f':
      if (n.type === 'lin' || n.type === 'skw') return mspan('', mathBuild(n.num, ctx), el('span', '', '/'), mathBuild(n.den, ctx));
      return mspan('eo-mf', mspan(n.type === 'noBar' ? 'eo-mfn eo-mnb' : 'eo-mfn', mathBuild(n.num, ctx)), mspan('eo-mfd', mathBuild(n.den, ctx)));
    case 'sup': return mspan('', mathBuild(n.e, ctx), mspan('eo-msup', mathBuild(n.sup, ctx)));
    case 'sub': return mspan('', mathBuild(n.e, ctx), mspan('eo-msub', mathBuild(n.sub, ctx)));
    case 'ss': return mspan('', mathBuild(n.e, ctx), mathStack(n.sup, n.sub, ctx));
    case 'pre': return mspan('', mathStack(n.sup, n.sub, ctx), mathBuild(n.e, ctx));
    case 'rad': return mspan('eo-mrad', !n.noDeg && n.deg.length ? mspan('eo-mdeg', mathBuild(n.deg, ctx)) : null, mathSvg('M0 60L2 56L5 96L10 1', 'eo-mrs'), mspan('eo-mrb', mathBuild(n.e, ctx)));
    case 'nary': {
      const op = n.chr ? el('span', ctx.disp ? 'eo-mnop eo-mbig' : 'eo-mnop', n.chr) : null;
      const sub = n.sub || []; const sup = n.sup || []; let head = op;
      if (n.und && ctx.disp && (sub.length || sup.length)) head = mspan('eo-mund', sup.length ? mspan('eo-mul', mathBuild(sup, ctx)) : null, op, sub.length ? mspan('eo-mul', mathBuild(sub, ctx)) : null);
      else if (sub.length || sup.length) head = mspan('', op, mathStack(sup, sub, ctx));
      return mspan('', head, mspan('eo-mnb2', mathBuild(n.e, ctx)));
    }
    case 'd': {
      const t = mathTall(n.es); const d = el('span', t ? 'eo-md eo-mdt' : 'eo-md'); const inner = el('span', 'eo-mdi');
      n.es.forEach((e, i) => { if (i && n.sep) inner.appendChild(el('span', 'eo-msep', n.sep)); inner.appendChild(mathBuild(e, ctx)); });
      for (const x of [mathDelim(n.beg, t), inner, mathDelim(n.end, t)]) if (x) d.appendChild(x);
      return d;
    }
    case 'func': return mspan('', mspan('eo-mfun', mathBuild(n.name, { ...ctx, plain: true })), el('span', '', '\u2009'), mathBuild(n.e, ctx));
    case 'acc':
      if (n.chr === '\u0304' || n.chr === '\u00af') return mspan('eo-mbar eo-mtop', mathBuild(n.e, ctx));
      return mspan('eo-macc', mathBuild(n.e, ctx), el('span', 'eo-mac', MATH_ACC[n.chr] || n.chr));
    case 'bar': return mspan(n.top ? 'eo-mbar eo-mtop' : 'eo-mbar eo-mbot', mathBuild(n.e, ctx));
    case 'grp': {
      const c = el('span', 'eo-mgc', n.chr); const b = mspan('eo-mlb', mathBuild(n.e, ctx));
      return n.top ? mspan('eo-mlim', c, b) : mspan('eo-mlim eo-mlow', b, c);
    }
    case 'lim': {
      const b = mspan('eo-mlb', mathBuild(n.e, ctx)); const l = mspan('eo-mll', mathBuild(n.lim, ctx));
      return n.low ? mspan('eo-mlim eo-mlow', b, l) : mspan('eo-mlim', l, b);
    }
    case 'mat': { const t = el('span', 'eo-mmat'); for (const row of n.rows) { const r = el('span', 'eo-mmr'); for (const c of row) r.appendChild(mspan('eo-mmc', mathBuild(c, ctx))); t.appendChild(r); } return t; }
    case 'arr': { const t = el('span', 'eo-mmat eo-marr'); for (const row of n.rows) t.appendChild(mspan('eo-mmr', mspan('eo-mmc', mathBuild(row, { ...ctx, strip: true })))); return t; }
    case 'bbox': return mspan('eo-mbb', mathBuild(n.e, ctx));
    default: return null;
  }
}
const mpar = (s) => (s.length > 1 ? `(${s})` : s);
function mathLin(ns) { return (ns || []).map(mathLinOne).join(''); }
function mathLinOne(n) {
  const L = mathLin;
  switch (n.k) {
    case 'r': return n.text;
    case 'f': return n.type === 'lin' || n.type === 'skw' ? `${L(n.num)}/${L(n.den)}` : `${mpar(L(n.num))}/${mpar(L(n.den))}`;
    case 'sup': return `${L(n.e)}^${mpar(L(n.sup))}`;
    case 'sub': return `${L(n.e)}_${mpar(L(n.sub))}`;
    case 'ss': return `${L(n.e)}_${mpar(L(n.sub))}^${mpar(L(n.sup))}`;
    case 'pre': return `_${mpar(L(n.sub))}^${mpar(L(n.sup))}${L(n.e)}`;
    case 'rad': return `${!n.noDeg && n.deg.length ? mpar(L(n.deg)) : ''}\u221a(${L(n.e)})`;
    case 'nary': return `${n.chr}${n.sub && n.sub.length ? `_${mpar(L(n.sub))}` : ''}${n.sup && n.sup.length ? `^${mpar(L(n.sup))}` : ''} ${L(n.e)}`;
    case 'd': return `${n.beg}${n.es.map(L).join(n.sep)}${n.end}`;
    case 'func': return `${L(n.name)} ${L(n.e)}`;
    case 'acc': case 'bar': case 'grp': case 'bbox': return L(n.e);
    case 'lim': return `${L(n.e)}${n.low ? '_' : '^'}${mpar(L(n.lim))}`;
    case 'mat': return `[${n.rows.map((r) => r.map(L).join(', ')).join('; ')}]`;
    case 'arr': return n.rows.map((r) => L(r).replace(/&/g, '')).join('; ');
    default: return '';
  }
}
function mathNode(r) {
  const root = el('span', r.disp ? 'eo-math eo-mdisp' : 'eo-math');
  if (r.size) root.style.fontSize = `${r.size}px`;
  if (r.color) cv(root, 'c', r.color, adaptText(r.color));
  root.dataset.lin = mathLin(r.math); // Copy and Info read this instead of the drawing
  root.appendChild(mspan('eo-mvis', mathBuild(r.math, { disp: !!r.disp })));
  return root;
}

// A line height given as a multiple (Word: auto, 240ths of a line) is a multiple of the font's own line height, not of its size
// (Decision 526); below 1.1 it stays a multiple of the size (Decision 528: a file whose pages are laid out line by line, with multiples such as 1.04, overflowed its pages by a line). Times New Roman and Arial are 1.149 of their size, Calibri 1.22. A font not listed takes 1.17.
const JUSTIFY_SHRINK = -0.03;
const NAT = { 'times new roman': 1.149, tinos: 1.149, 'liberation serif': 1.149, times: 1.149, arial: 1.149, arimo: 1.149, 'liberation sans': 1.149, helvetica: 1.149, calibri: 1.22, carlito: 1.22, cambria: 1.172, caladea: 1.172, 'courier new': 1.133, cousine: 1.133, verdana: 1.215, tahoma: 1.207, georgia: 1.136, gelasio: 1.136, 'trebuchet ms': 1.16, 'segoe ui': 1.33, 'comic sans ms': 1.39, 'comic neue': 1.39, roboto: 1.172, inter: 1.21, lato: 1.2, 'open sans': 1.362, montserrat: 1.219, poppins: 1.5 };
const lineMult = (m, font) => m < 1.1 ? String(m) : String(+(m * (NAT[String(font || '').toLowerCase().replace(/["']/g, '').trim()] || 1.17)).toFixed(4));
function appendRuns(parent, runs, media, u, ctx = {}) {
  const late = []; // a box wrapped above and below, set below the paragraph's top, sits after its text (Decision 534)
  // two or more boxes wrapped above and below, set against the paragraph, share one band: each at its own x and offset, the text below the lowest (Decision 535)
  const band = runs.filter((r) => r.float && r.float.wrap === 'topandbottom' && r.float.v && r.float.v.rel === 'paragraph').map((r) => r.float);
  const inBand = band.length > 1 ? new Set(band) : null; let bandDone = false;
  for (const r of runs) {
    if (r.br) { parent.appendChild(document.createElement('br')); continue; }
    if (r.math) { parent.appendChild(mathNode(r)); continue; }
    if (r.lrb) continue;
    if (r.float && inBand && inBand.has(r.float)) {
      if (bandDone) continue; bandDone = true;
      const base = Math.min(0, ...band.map((f) => f.v.off)); const gap = Math.max(...band.map((f) => Math.max(f.dist.t, f.dist.b)));
      const box = el('span', 'eo-floatrow'); const bs = box.style; bs.position = 'relative'; bs.display = 'block'; bs.clear = 'both'; bs.height = `${Math.max(...band.map((f) => f.v.off + f.item.h)) - base + gap}px`;
      for (const f of band) {
        const n = floatNode(f, media, u, ctx); if (!n) continue;
        const ns = n.style; ns.position = 'absolute'; ns.margin = '0'; ns.clear = 'none'; ns.left = `${f.h.rel === 'page' && ctx.col ? f.h.off - ctx.col.l : f.h.off}px`; ns.top = `${f.v.off - base}px`;
        box.appendChild(n);
      }
      parent.appendChild(box); continue;
    }
    if (r.float) { if (r.float.wrap === 'topandbottom' && r.float.v && r.float.v.rel === 'paragraph' && r.float.v.off > 0) { late.push(r.float); continue; } const fl = floatNode(r.float, media, u, ctx); if (fl) parent.appendChild(fl); continue; }
    if (r.pb) { parent.appendChild(el('span', 'eo-pb')); continue; }
    if (r.chart) {
      const w = el('span', 'eo-chartwrap'); w.style.width = `${r.w}px`; cv(w, 'c', '404040', 'E8E6F2');
      w.appendChild(chartSvg(r.chart, r.w, r.h)); parent.appendChild(w);
      continue;
    }
    if (r.img) {
      const src = u.get(r.img, media);
      if (src) { const im = el('img', 'eo-img'); im.alt = ''; im.src = src; if (r.w) im.style.width = `${r.w}px`; if (r.w && r.h) im.style.aspectRatio = `${r.w} / ${r.h}`; parent.appendChild(im); } // the size the file states, as Word draws it (Decision 529)
      continue;
    }
    let node = el('span', r.text === '\u25ba' && !r.field ? 'eo-tri' : '', r.field && ctx.pg ? ({ page: ctx.pg.label, numpages: String(ctx.pg.total), sectionpages: String(ctx.pg.secPages) })[r.field] : r.text);
    if (r.sup) { const s = el('sup'); s.appendChild(node); node = s; } else if (r.sub) { const s = el('sub'); s.appendChild(node); node = s; }
    const t = node;
    const st = t.style;
    if (r.font) st.fontFamily = stack(r.font);
    if (r.size) st.fontSize = `${r.size}px`;
    if (r.ls) st.letterSpacing = `${r.ls}px`;
    if (ctx.lm) st.lineHeight = lineMult(ctx.lm, r.font);
    if (ctx.js) st.wordSpacing = `${JUSTIFY_SHRINK}em`; // a justified line may close its spaces a little, as in Word (Decision 527)
    if (r.b) st.fontWeight = '700';
    if (r.i) st.fontStyle = 'italic';
    const deco = [r.u ? 'underline' : '', r.s ? 'line-through' : ''].filter(Boolean).join(' ');
    if (deco) st.textDecoration = deco;
    if (r.caps) st.textTransform = 'uppercase'; else if (r.sc) st.fontVariant = 'small-caps';
    if (r.text && r.text.includes('\t')) st.whiteSpace = 'pre-wrap';
    let fill = ctx.fill || null;
    if (r.bg) fill = applyFill(t, r.bg);
    if (r.color) cv(t, 'c', r.color, fill && fill.kept ? r.color : adaptText(r.color));
    if (r.text && r.text.includes('\t') && !r.field) { // each tab is its own box, sized once laid out (Decision 541)
      node.textContent = ''; r.text.split('\t').forEach((seg, i) => { if (i) node.appendChild(el('span', 'eo-tabstop', '\t')); if (seg) node.appendChild(document.createTextNode(seg)); });
    }
    parent.appendChild(node);
  }
  for (const f of late) { const fl = floatNode(f, media, u, ctx); if (fl) parent.appendChild(fl); }
}

// The page changes between Page and Reflow behind a fade (the one recipe: opacity only): it leaves, the view is rebuilt while hidden and drawn
// (two frames, so the sheets have filled), then it arrives. Resolves when the new view is in place (Decision 486).
function fadeSwap(node, change) {
  const nodes = [].concat(node);
  return new Promise((resolve) => {
    if (!window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); resolve(); return; }
    nodes.forEach((n) => n.classList.add('eo-swap-out'));
    setTimeout(() => {
      change();
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => {
        nodes.forEach((n) => { n.classList.remove('eo-swap-out'); n.classList.add('eo-swap-in'); });
        setTimeout(() => { nodes.forEach((n) => n.classList.remove('eo-swap-in')); resolve(); }, 320);
      }, 40)));
    }, 180);
  });
}

// ---- docx: Page view (the page as set in the file, scaled to the screen) or Reflow ----
function borderStyle(e, key, side, spec) {
  const Side = { bt: 'Top', bb: 'Bottom', bl: 'Left', br: 'Right' }[key];
  if (!spec) return;
  if (spec.none) { e.style[`border${Side}`] = 'none'; return; }
  e.style[`border${Side}Width`] = `${spec.w}px`; e.style[`border${Side}Style`] = spec.style;
  if (spec.color) cv(e, key, spec.color, adaptText(spec.color)); else e.style[`border${Side}Color`] = 'var(--eo-line)';
}
function docxTable(b, media, u, ctx) {
  const wrap = el('div', 'eo-tablewrap');
  const t = el('table', 'eo-table eo-dtable');
  const total = b.grid.reduce((a, x) => a + (x || 0), 0);
  if (b.pct) t.style.width = `${b.pct}%`; else if (total) t.style.width = `${total}px`;
  if (b.grid.length && total) { t.style.tableLayout = 'fixed'; const cg = el('colgroup'); for (const g of b.grid) { const c = el('col'); if (g) c.style.width = `${g}px`; cg.appendChild(c); } t.appendChild(cg); }
  if (b.align === 'center') t.style.margin = '0 auto'; else if (b.align === 'right') t.style.marginLeft = 'auto'; else if (b.ind > 0) t.style.marginLeft = `${b.ind}px`; // left indent of the table (Decision 533)
  const tb = el('tbody');
  const last = b.rows.length - 1;
  b.rows.forEach((row, ri) => {
    const tr = el('tr');
    row.forEach((cell, ci) => {
      if (cell.skip) return;
      const td = el('td');
      if (cell.span > 1) td.colSpan = cell.span;
      if (cell.rowSpan > 1) td.rowSpan = cell.rowSpan;
      if (b.pad.l !== undefined) td.style.paddingLeft = `${b.pad.l}px`;
      if (b.pad.r !== undefined) td.style.paddingRight = `${b.pad.r}px`;
      if (b.pad.t !== undefined) td.style.paddingTop = `${b.pad.t}px`;
      if (b.pad.b !== undefined) td.style.paddingBottom = `${b.pad.b}px`;
      if (cell.valign === 'center') td.style.verticalAlign = 'middle'; else if (cell.valign === 'bottom') td.style.verticalAlign = 'bottom';
      const own = cell.borders || {};
      const lastCol = ci === row.length - 1;
      borderStyle(td, 'bt', 't', own.t || (ri === 0 ? b.borders.t : b.borders.h));
      borderStyle(td, 'bb', 'b', own.b || (ri === last ? b.borders.b : b.borders.h));
      borderStyle(td, 'bl', 'l', own.l || (ci === 0 ? b.borders.l : b.borders.v));
      borderStyle(td, 'br', 'r', own.r || (lastCol ? b.borders.r : b.borders.v));
      let fill = ctx.fill || null;
      if (cell.bg) fill = applyFill(td, cell.bg);
      if (cell.bold) td.style.fontWeight = '700';
      docxBlocks(cell.blocks, td, media, u, { fill, pg: ctx.pg });
      tr.appendChild(td);
    });
    tb.appendChild(tr);
  });
  t.appendChild(tb); wrap.appendChild(t);
  return wrap;
}
function docxBlocks(blocks, parent, media, u, ctx = {}) {
  for (const b of blocks) {
    if (b.t === 'table') { parent.appendChild(docxTable(b, media, u, ctx)); continue; }
    const pr = b.pr;
    const p = el(b.level ? `h${Math.min(b.level + 1, 6)}` : 'p', 'eo-p');
    const st = p.style;
    if (pr.align) st.textAlign = pr.align;
    st.marginTop = `${pr.sb || 0}px`; st.marginBottom = `${pr.sa || 0}px`;
    if (pr.l) st.marginLeft = `calc(${pr.l}px * var(--eo-indk, 1))`;
    if (pr.r) st.marginRight = `calc(${pr.r}px * var(--eo-indk, 1))`;
    if (pr.first) st.textIndent = `calc(${pr.first}px * var(--eo-indk, 1))`;
    const blank = !b.runs.length; // an empty paragraph is as high as its mark (Decision 526)
    if (blank && b.mk) { if (b.mk.font) st.fontFamily = stack(b.mk.font); if (b.mk.size) st.fontSize = `${b.mk.size}px`; }
    if (pr.line) st.lineHeight = pr.line.mult ? lineMult(pr.line.mult, b.mk && b.mk.font) : `${pr.line.px}px`;
    else { const nf = NAT[String((b.runs.find((x) => x.font) || b.mk || {}).font || '').toLowerCase().replace(/["']/g, '').trim()]; if (nf) st.lineHeight = String(nf); } // single spacing is the font's own line height (Decision 536)
    let fill = ctx.fill || null;
    if (pr.bg) fill = applyFill(p, pr.bg);
    if (pr.borders) { const bd = pr.borders; for (const [k, s] of [['bt', bd.t], ['bb', bd.b], ['bl', bd.l], ['br', bd.r]]) borderStyle(p, k, k, s); if ([bd.t, bd.b, bd.l, bd.r].some((e) => e && !e.none)) st.padding = '2px 4px'; /* only a drawn border pads (Decision 580) */ }
    if (pr.tabs) p.dataset.tabs = JSON.stringify(pr.tabs);
    if (b.nh) p.dataset.nh = '1';
    if (tabDef !== 48) p.dataset.tabdef = String(tabDef);
    if (pr.pb) p.classList.add('eo-pbb');
    if (b.src !== undefined) p.dataset.pi = String(b.src);
    if (b.list) {
      const m = el('span', b.list.marker === '\u25ba' ? 'eo-mark eo-tri' : 'eo-mark', b.list.marker); // an arrowhead label is drawn (Decision 581)
      const f = b.list.fmt || {};
      if (f.font) m.style.fontFamily = stack(f.font);
      if (f.size) m.style.fontSize = `${f.size}px`;
      if (f.b) m.style.fontWeight = '700';
      if (f.i) m.style.fontStyle = 'italic';
      if (b.list.hang) m.style.minWidth = `calc(${b.list.hang}px * var(--eo-indk, 1))`; else m.style.marginRight = '6px';
      if (f.color) cv(m, 'c', f.color, fill && fill.kept ? f.color : adaptText(f.color));
      p.appendChild(m);
    }
    appendRuns(p, b.runs, media, u, { fill, pg: ctx.pg, col: ctx.col, lm: pr.line && pr.line.mult ? pr.line.mult : 0, js: pr.align === 'justify' });
    if (!blank && b.runs.every((r) => r.img || r.float || r.lrb || r.pb)) p.classList.add('eo-imgonly'); // a paragraph of pictures is as high as the picture (Decision 526)
    if (blank || (b.runs.length && b.runs.every((r) => r.float && r.float.wrap !== 'topandbottom' && (r.float.wrap === 'none' || r.float.behind)))) p.appendChild(el('br')); // a paragraph holding only absolutely placed boxes keeps its empty line (Decision 543)
    if (ctx.heads && b.level && b.runs.length && !b.cont) ctx.heads.push(p);
    parent.appendChild(p);
  }
}
// Zoom shared by docx and xlsx: CSS zoom on the content, two-finger pinch around the midpoint, 0.5 to 5 times.
function setupZoom(scroll, zoomer, fit, ui) {
  let user = 1;
  const level = () => fit() * user;
  const apply = () => { zoomer.style.zoom = String(level()); };
  const by = (factor, cx = 0, cy = 0) => {
    const z0 = level(); user = Math.max(0.5, Math.min(5, user * factor)); const z1 = level(); apply();
    if (z0 > 0) { scroll.scrollLeft = (scroll.scrollLeft + cx) * (z1 / z0) - cx; scroll.scrollTop = (scroll.scrollTop + cy) * (z1 / z0) - cy; }
  };
  let pinch = null;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  scroll.addEventListener('touchstart', (e) => { if (e.touches.length === 2) pinch = { d: dist(e.touches), last: 1 }; }, { passive: true });
  scroll.addEventListener('touchmove', (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault(); ui.onActivity();
    const f = dist(e.touches) / pinch.d; const rc = scroll.getBoundingClientRect();
    by(f / pinch.last, (e.touches[0].clientX + e.touches[1].clientX) / 2 - rc.left, (e.touches[0].clientY + e.touches[1].clientY) / 2 - rc.top);
    pinch.last = f;
  }, { passive: false });
  scroll.addEventListener('touchend', () => { pinch = null; }, { passive: true });
  return { apply, by, user: () => user, reset() { user = 1; apply(); } };
}
function zoomButtons(ui, zoom) {
  const zin = el('button', 'eo-segbtn eo-zbtn', '+'); const zout = el('button', 'eo-segbtn eo-zbtn', '\u2212');
  zin.type = zout.type = 'button'; zin.setAttribute('aria-label', tof('js.officerender.zoom_in')); zout.setAttribute('aria-label', tof('js.officerender.zoom_out'));
  zin.onclick = () => { ui.onActivity(); zoom.by(1.25); }; zout.onclick = () => { ui.onActivity(); zoom.by(0.8); };
  const z = el('div', 'eo-seg'); z.append(zout, zin);
  return z;
}

// Measuring for files with no saved page marker (Decision 243): the blocks are drawn once in a hidden column as wide as the
// page text area; tops and bottoms are read back, and a paragraph is cut at the last line that ends above the page bottom.
function makeEnv(model, u) {
  let host = null; let kids = []; let top0 = 0;
  const lineH = (c) => { const cs = getComputedStyle(c); const v = parseFloat(cs.lineHeight); return Number.isFinite(v) ? v : (parseFloat(cs.fontSize) || 16) * 1.2; };
  return {
    measure(blocks, page) {
      if (host) host.remove();
      host = el('div', 'eo-paper eo-measure'); host.style.width = `${page.w - page.l - page.r}px`; host.style.setProperty('--eo-indk', '1');
      document.body.appendChild(host);
      docxBlocks(blocks, host, model.media, u, {}); placeTabs(host); // a tab is as wide here as on the sheet, so a line breaks where it will (Decision 579)
      top0 = host.getBoundingClientRect().top; kids = Array.from(host.children);
      return kids.map((c) => {
        const r = c.getBoundingClientRect();
        const m = { top: r.top - top0, bottom: r.bottom - top0, lh: lineH(c) };
        const tb = c.querySelector('table');
        if (tb) m.rows = Array.from(tb.rows).map((tr) => { const q = tr.getBoundingClientRect(); return { top: q.top - top0, bottom: q.bottom - top0 }; });
        return m;
      });
    },
    cut(i, limit) {
      const p = kids[i]; const nodes = []; let total = 0;
      const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentNode && n.parentNode.closest && n.parentNode.closest('.eo-mark, .eo-math') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
      for (let n = w.nextNode(); n; n = w.nextNode()) { nodes.push({ n, s: total }); total += n.data.length; }
      const rg = document.createRange();
      const bottomAt = (o) => {
        let k = 0; while (k < nodes.length - 1 && o > nodes[k].s + nodes[k].n.data.length) k++;
        rg.setStart(p, 0); rg.setEnd(nodes[k].n, o - nodes[k].s);
        return rg.getBoundingClientRect().bottom - top0;
      };
      if (!nodes.length) return { offset: 0, bottom: p.getBoundingClientRect().bottom - top0 };
      let lo = 0; let hi = total;
      while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (bottomAt(mid) <= limit + 0.5) lo = mid; else hi = mid - 1; }
      return { offset: lo, bottom: bottomAt(lo) };
    },
    done() { if (host) host.remove(); host = null; kids = []; }
  };
}
// While a document is open the phone's text size is fixed at 100 percent (Decision 525): the web view scales text by it and not the page boxes,
// which moved the page breaks. window.ArklyNav.textLock exists in the app only; one lock is held per open document.
let textLocks = 0; let textSettled = Promise.resolve();
const lockText = () => {
  let held = false;
  try {
    const nav = window.ArklyNav;
    if (nav && typeof nav.textLock === 'function') { if (textLocks === 0) { nav.textLock(true); textSettled = new Promise((r) => setTimeout(r, 120)); } textLocks++; held = true; }
  } catch { /* the text keeps the phone's size */ }
  return () => {
    if (!held) return; held = false; textLocks--;
    if (textLocks === 0) { try { window.ArklyNav.textLock(false); } catch { /* nothing to put back */ } }
  };
};
const fontsReady = () => Promise.all([Promise.race([document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve(), new Promise((r) => setTimeout(r, 2500))]), textSettled]).then(() => {});

registerEditor('docx', () => import('./docview-edit.js'));
registerEditor('xlsx', () => import('./xlsview-edit.js'));
registerEditor('pptx', () => import('./pptview-edit.js'));
// Page border (Decision 524): one box over the sheet, each side with its own style, width and colour; the double and
// thin-thick styles are drawn as one double line.
const BD_CSS = (v) => (v === 'dotted' ? 'dotted' : /^dash/.test(v) ? 'dashed' : v === 'single' || v === 'thick' ? 'solid' : /double|thinThick|thickThin|triple/i.test(v) ? 'double' : 'solid');
function pageBorder(q) {
  const b = q.bd; if (!b) return null;
  const d = el('div', 'eo-pgb'); d.setAttribute('aria-hidden', 'true');
  const edge = { top: q.t, left: q.l, bottom: q.b, right: q.r };
  for (const side of ['top', 'left', 'bottom', 'right']) {
    const e = b[side]; const sp = e ? e.s : 0; const cap = side[0].toUpperCase() + side.slice(1);
    d.style[side] = `${Math.max(0, b.from === 'text' ? edge[side] - sp : sp)}px`;
    d.style[`border${cap}`] = e ? `${BD_CSS(e.v) === 'double' ? Math.max(3, e.w) : e.w}px ${BD_CSS(e.v)} ${e.c || 'var(--eo-line)'}` : '0 none';
  }
  return d;
}
let tabDef = 48; // the document's default tab stop in px, set when it is mounted
function mountDocx(model, host, u, ui, bars) {
  tabDef = model.tabStop || 48;
  const scroll = el('div', 'eo-scroll'); const zoomer = el('div', 'eo-zoomer'); const paper = el('div', 'eo-paper');
  const saved = hasSavedBreaks(model);
  const TP = performance.now();
  const hard0 = saved || !model.blocks.length ? null : paginate(model, { hard: true }); // the file's own hard breaks, when it has any
  let lay = saved ? paginate(model) : hard0;
  const timing = { ...(model.timing || {}), pages: performance.now() - TP }; // sheets from the saved breaks (Decision 242), the file's own breaks, or measuring (Decision 243); null: one sheet
  // 'check': the file's own sheets are drawn at once and a sample is measured afterwards (Decision 246); 'idle': measuring runs the first time Page view is shown
  let auto = saved || !model.blocks.length ? 'done' : hard0 ? 'check' : 'idle';
  let gone = false; let forceFlow = false; // editing is drawn in Reflow: every paragraph is one element (Decision 474)
  const pgOf = () => (lay ? { ...model.page, w: Math.max(...lay.sheets.map((s) => model.sections[s.sec].page.w)) } : model.page);
  let pg = pgOf();
  const heads = []; // top-level heading elements, for the outline (Decision 240); refilled on each build
  let built = null;
  const banner = (t) => paper.appendChild(el('div', 'ev-banner', t));
  const notesOf = (list, parent) => {
    const fn = el('div', 'eo-fn');
    for (const f of list) { const row = el('div', 'eo-fnrow'); row.appendChild(el('sup', '', String(f.n))); const c = el('div'); docxBlocks(f.blocks, c, model.media, u); row.appendChild(c); fn.appendChild(row); }
    parent.appendChild(fn);
  };
  const flowDom = () => {
    if (model.notice) banner(model.notice);
    if (model.truncated) banner(tof('js.officerender.doc_truncated', { max: DOC_BLOCK_MAX.toLocaleString() }));
    if (auto === 'busy') banner(tof('js.officerender.laying_out'));
    else if (!lay && auto === 'done' && !saved && model.blocks.length && prefs.doc === 'page') banner(tof('js.officerender.pages_failed'));
    if (model.header.length) { const h = el('div', 'eo-hf'); docxBlocks(model.header, h, model.media, u); paper.appendChild(h); }
    docxBlocks(model.blocks, paper, model.media, u, { heads, col: { w: model.page.w - model.page.l - model.page.r, l: model.page.l } });
    if (!model.blocks.length) paper.appendChild(el('p', 'ev-media-msg', tof('js.office.doc_no_text')));
    if (model.footnotes.length) notesOf(model.footnotes, paper);
    if (model.footer.length) { const h = el('div', 'eo-hf'); docxBlocks(model.footer, h, model.media, u); paper.appendChild(h); }
  };
  // Sheets are drawn as empty shells of the right size and filled when they come near the screen (Decision 247);
  // Find, Copy, Info and Outline fill them all first.
  let io = null; let recs = [];
  const fillSheet = (rec) => {
    if (rec.done) return; rec.done = true; const tf = performance.now();
    const { s, q, ctx, head, body, foot } = rec;
    const hb = pickHF(model, s, 'hdr'); if (hb.length) { const h = el('div', 'eo-hf'); docxBlocks(hb, h, model.media, u, ctx); head.appendChild(h); }
    const content = el('div', 'eo-sh-content'); docxBlocks(s.blocks, content, model.media, u, { heads: rec.heads, col: ctx.col }); body.appendChild(content);
    const notes = s.fns.map((n) => model.footnotes.find((f) => f.n === n)).filter(Boolean);
    if (notes.length) notesOf(notes, body);
    const fb = pickHF(model, s, 'ftr'); if (fb.length) { const h = el('div', 'eo-hf'); docxBlocks(fb, h, model.media, u, ctx); foot.appendChild(h); }
    placeFloats(rec.sh, rec.q); placeTabs(rec.sh);
    timing.fill = (timing.fill || 0) + (performance.now() - tf); timing.sheets = (timing.sheets || 0) + 1;
  };
  const ensureAll = () => {
    if (!recs.length) return;
    for (const rec of recs) fillSheet(rec);
    heads.length = 0; for (const rec of recs) heads.push(...rec.heads); // in document order
  };
  const sheetsDom = () => {
    if (model.notice) banner(model.notice);
    if (model.truncated) banner(tof('js.officerender.doc_truncated', { max: DOC_BLOCK_MAX.toLocaleString() }));
    if (lay.note) banner(lay.note);
    const col = el('div', 'eo-sheetcol');
    const byEl = new Map();
    for (const s of lay.sheets) {
      const q = model.sections[s.sec].page;
      const sh = el('section', 'eo-sheet'); sh.style.width = `${q.w}px`; sh.style.minHeight = `${q.h}px`;
      const head = el('div', 'eo-sh-head'); head.style.padding = `${q.hd}px ${q.r}px 0 ${q.l}px`; head.style.minHeight = `${q.t}px`;
      const body = el('div', 'eo-sh-body'); body.style.padding = `0 ${q.r}px 0 ${q.l}px`;
      const foot = el('div', 'eo-sh-foot'); foot.style.padding = `0 ${q.r}px ${q.ft}px ${q.l}px`; foot.style.minHeight = `${q.b}px`;
      sh.append(head, body, foot); const bdr = pageBorder(q); if (bdr) sh.appendChild(bdr); col.appendChild(sh);
      const rec = { s, q, sh, ctx: { pg: { label: s.label, total: lay.total, secPages: s.secPages }, col: { w: q.w - q.l - q.r, l: q.l } }, head, body, foot, heads: [], done: false };
      recs.push(rec); byEl.set(sh, rec);
    }
    paper.appendChild(col);
    if (window.IntersectionObserver) {
      io = new window.IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { fillSheet(byEl.get(e.target)); io.unobserve(e.target); } }, { root: scroll, rootMargin: '1500px 0px' });
      for (const sh of byEl.keys()) io.observe(sh);
    } else ensureAll();
  };
  const build = (page) => { // the DOM is rebuilt only when the view changes
    if (built === page) return;
    built = page; paper.replaceChildren(); heads.length = 0;
    if (io) io.disconnect(); io = null; recs = [];
    if (page && lay) sheetsDom(); else flowDom();
  };
  const fit = () => (prefs.doc === 'page' && !forceFlow && scroll.clientWidth ? Math.max(0.2, (scroll.clientWidth - 16) / pg.w) : 1);
  const zoom = setupZoom(scroll, zoomer, fit, ui);
  // page counter (Decision 524): the sheet under the upper part of the view, as n / total
  const cnt = el('div', 'eo-pgcount-w'); const pill = el('div', 'eo-pgcount'); cnt.appendChild(pill); cnt.hidden = true;
  let raf = 0;
  const pgNow = () => {
    raf = 0; cnt.hidden = !recs.length; if (!recs.length) return;
    const mid = scroll.getBoundingClientRect().top + scroll.clientHeight * 0.4; let i = recs.length - 1;
    for (let k = 0; k < recs.length; k++) if (recs[k].sh.getBoundingClientRect().bottom > mid) { i = k; break; }
    pill.textContent = `${i + 1} / ${recs.length}`;
  };
  const onScr = () => { if (!raf) raf = requestAnimationFrame(pgNow); };
  const apply = () => {
    const page = prefs.doc === 'page' && !forceFlow; const sheeted = page && !!lay;
    if (page && (auto === 'idle' || auto === 'check')) { // idle: show the text at once, then lay the pages out
      auto = 'busy'; const before = lay;
      setTimeout(async () => {
        await fontsReady();
        if (gone) return;
        const env = makeEnv(model, u);
        const hard = hard0; // a file that already breaks its own pages keeps them unless measuring finds far more (Decision 244)
        // up to 12 of its pages, spread over the file, are measured alone; the share that overflows decides whether the whole file is measured (Decision 245)
        const overflow = () => {
          const n = hard.sheets.length; const k = Math.min(12, n); let extra = 0;
          for (let j = 0; j < k; j++) {
            const sh = hard.sheets[Math.floor((j * (n - 1)) / Math.max(1, k - 1))];
            const sub = { ...model, blocks: sh.blocks.map((b) => (b.sectEnd !== undefined ? { ...b, sectEnd: undefined } : b)), sections: [model.sections[sh.sec]] };
            const one = paginateAuto(sub, env); extra += one ? one.total - 1 : 12;
          }
          return extra / k;
        };
        let est = null;
        try {
          if (hard && overflow() <= 0.15) lay = hard;
          else { est = paginateAuto(model, env); lay = hard && (!est || est.total <= hard.total * 1.15) ? hard : est; }
        } catch { lay = hard || null; }
        env.done();
        auto = 'done';
        if (lay !== before || !lay) { pg = pgOf(); built = null; apply(); } // the sheets already shown stay when the check agrees
      }, 30);
    }
    build(page);
    paper.classList.toggle('eo-pagemode', page && !lay); paper.classList.toggle('eo-sheets', sheeted); paper.classList.toggle('eo-reflow', !page);
    paper.style.setProperty('--eo-indk', page ? '1' : '0.5');
    zoomer.style.width = page ? `${pg.w}px` : '100%';
    paper.style.padding = sheeted ? '0' : page ? `${pg.t}px ${pg.r}px ${pg.b}px ${pg.l}px` : '16px';
    zoom.apply(); pgNow();
  };
  bars.extra = (bar) => {
    const view = segment([['page', tof('js.officerender.view_page'), tof('js.officerender.view_page_label')], ['reflow', tof('js.officerender.view_reflow'), tof('js.officerender.view_reflow_label')]], prefs.doc, (v) => { ui.onActivity(); prefs.doc = v; view.sync(v); zoom.reset(); apply(); savePrefs(); });
    bar.append(view.wrap, zoomButtons(ui, zoom));
    bars.viewSync = () => view.sync(prefs.doc);
  };
  zoomer.appendChild(paper); scroll.appendChild(zoomer); scroll.appendChild(cnt); host.appendChild(scroll);
  scroll.addEventListener('scroll', onScr, { passive: true });
  apply();
  let ro = null;
  if (window.ResizeObserver) { ro = new window.ResizeObserver(apply); ro.observe(scroll); }
  return { heads, ensureAll, timing, flow(on) { if (forceFlow === on) return Promise.resolve(); forceFlow = on; return fadeSwap(scroll, apply); }, destroy() { gone = true; scroll.removeEventListener('scroll', onScr); if (raf) cancelAnimationFrame(raf); if (ro) ro.disconnect(); if (io) io.disconnect(); } };
}

// ---- xlsx: a tab per sheet; cells keep font, fill, border, alignment, number format, widths, heights, merges ----
const HEAD_H = 24; const ROWNO_W = 44;
const BORDER_W = { hair: 1, thin: 1, dotted: 1, dashed: 1, medium: 2, mediumDashed: 2, thick: 3, double: 3 };
function cellCss(x, n) {
  const f = x.font; const L = []; const D = [];
  L.push(`font-family:${stack(f.name)}`, `font-size:${(f.size * 4 / 3).toFixed(2)}px`);
  if (f.b) L.push('font-weight:700'); if (f.i) L.push('font-style:italic');
  const deco = [f.u ? 'underline' : '', f.s ? 'line-through' : ''].filter(Boolean).join(' '); if (deco) L.push(`text-decoration:${deco}`);
  const kept = !!x.fill && !nearWhite(x.fill);
  if (x.fill) { L.push(`background:#${x.fill}`); D.push(`background:${kept ? `#${x.fill}` : 'transparent'}`); }
  if (f.color) { L.push(`color:#${f.color}`); D.push(`color:#${kept ? f.color : adaptText(f.color)}`); }
  else if (x.fill) { const ink = lum(x.fill) > 0.5 ? '111111' : 'FFFFFF'; L.push(`color:#${ink}`); D.push(`color:${kept ? `#${ink}` : '#E8E6F2'}`); }
  if (x.border) {
    for (const [k, Side] of [['t', 'top'], ['b', 'bottom'], ['l', 'left'], ['r', 'right']]) {
      const s = x.border[k]; if (!s) continue;
      const dashed = /dash/i.test(s.style) ? 'dashed' : /dot/i.test(s.style) ? 'dotted' : s.style === 'double' ? 'double' : 'solid';
      L.push(`border-${Side}:${BORDER_W[s.style] || 1}px ${dashed} #${s.color || '000000'}`);
      D.push(`border-${Side}-color:#${s.color ? adaptText(s.color) : 'E8E6F2'}`);
    }
  }
  if (x.h === 'left' || x.h === 'center' || x.h === 'right') L.push(`text-align:${x.h}`); else if (x.h === 'justify') L.push('text-align:justify');
  if (x.v === 'top') L.push('vertical-align:top'); else if (x.v === 'center') L.push('vertical-align:middle');
  if (x.wrap) L.push('white-space:pre-wrap', 'word-break:break-word');
  if (x.indent && (x.h === 'left' || x.h === 'general')) L.push(`padding-left:${x.indent * 9 + 3}px`);
  return `.xs${n}{${L.join(';')}}${D.length ? `.eo-host[data-theme="dark"] .xs${n}{${D.join(';')}}` : ''}`;
}
function mountXlsx(model, host, ui, bars, u) {
  const tabs = el('div', 'eo-tabs'); const grid = el('div', 'eo-grid'); const zoomer = el('div', 'eo-xzoom');
  const css = el('style'); const cellbar = el('div', 'eo-cellbar'); cellbar.hidden = true;
  const cbRef = el('span', 'eo-cbref'); const cbText = el('div', 'eo-cbtext'); cellbar.append(cbRef, cbText);
  grid.appendChild(zoomer);
  host.append(tabs, cellbar, grid, css);
  let selected = null;
  // tap a cell to read all of it, including text the cell is too small to show
  zoomer.addEventListener('click', (e) => {
    const td = e.target.closest && e.target.closest('td');
    if (selected) { selected.classList.remove('eo-sel'); selected = null; }
    if (!td || td.dataset.c === undefined) { cellbar.hidden = true; return; }
    ui.onActivity();
    selected = td; td.classList.add('eo-sel');
    cbRef.textContent = `${colName(Number(td.dataset.c))}${Number(td.parentElement.dataset.r) + 1}`;
    cbText.textContent = td.textContent; cellbar.hidden = false;
  });
  const zoom = setupZoom(grid, zoomer, () => 1, ui);
  bars.extra = (bar) => bar.appendChild(zoomButtons(ui, zoom));
  let cur = 0; let afterShow = null; // the editor puts its changes back after a sheet is drawn (Decision 489)
  let buttons = [];
  const buildTabs = () => {
    tabs.replaceChildren();
    buttons = model.names.map((name, i) => {
      const b = el('button', 'eo-tab', name); b.type = 'button';
      b.onclick = () => { ui.onActivity(); show(i); };
      tabs.appendChild(b);
      return b;
    });
  };
  buildTabs();
  function show(i) {
    cur = i;
    buttons.forEach((b, k) => b.classList.toggle('active', k === i));
    zoomer.replaceChildren(); css.textContent = ''; grid.scrollTop = 0; grid.scrollLeft = 0; cellbar.hidden = true; selected = null;
    let s;
    try { s = model.load(i); } catch (e) { zoomer.appendChild(el('p', 'ev-media-msg', e instanceof OfficeError ? e.message : tof('js.office.sheet_unreadable'))); return; }
    if (!s.ncols && !s.rows.some((r) => r.length)) { zoomer.appendChild(el('p', 'ev-media-msg', tof('js.office.sheet_empty'))); return; }
    const notes = [];
    if (s.truncated) notes.push(tof('js.officerender.sheet_truncated', { rows: SHEET_ROW_MAX.toLocaleString(), columns: SHEET_COL_MAX }));
    if (s.hasDrawing) notes.push(tof('js.officerender.sheet_drawings'));
    for (const n of notes) zoomer.appendChild(el('div', 'ev-banner', n));
    // styles used by this sheet
    const used = new Set();
    for (const row of s.rows) for (const c of row) if (c && c.s) used.add(c.s);
    css.textContent = [...used].map((n) => cellCss(model.xfs[n] || model.xfs[0], n)).join('\n');
    const nrows = s.rows.length;
    const width = (c) => (s.colW[c] !== undefined ? s.colW[c] : s.defCol);
    const height = (r) => (s.rowH[r] !== undefined ? s.rowH[r] : s.defRow);
    const merge = new Map(); const skip = new Set(); const spilled = new Set();
    for (const m of s.merges) { merge.set(`${m.r},${m.c}`, m); for (let r = m.r; r < m.r + m.rs; r++) for (let c = m.c; c < m.c + m.cs; c++) if (r !== m.r || c !== m.c) skip.add(`${r},${c}`); }
    // how many columns a text cell runs over: the empty, unstyled cells to its right, as in a spreadsheet
    const spanOf = (r, c) => {
      const row = s.rows[r] || []; const cell = row[c]; const x = cell && model.xfs[cell.s];
      if (!cell || cell.k !== 's' || cell.v === '' || x.wrap || !(x.h === 'general' || x.h === 'left') || merge.has(`${r},${c}`)) return 1;
      const need = cell.v.length * x.font.size * 0.6 * 4 / 3; let have = width(c); let cs = 1;
      while (have < need && c + cs < SHEET_COL_MAX && width(c + cs) > 0) {
        const nx = row[c + cs];
        if (skip.has(`${r},${c + cs}`) || merge.has(`${r},${c + cs}`) || (nx && (nx.v !== '' || model.xfs[nx.s].fill || model.xfs[nx.s].border))) break;
        have += width(c + cs); cs++;
      }
      return cs;
    };
    // the table gets the columns that text runs into, and a few spare ones, so nothing is cut at the table edge
    let vcols = s.ncols;
    for (let r = 0; r < nrows; r++) { const row = s.rows[r] || []; for (let c = 0; c < row.length; c++) if (row[c]) vcols = Math.max(vcols, c + spanOf(r, c)); }
    vcols = Math.min(SHEET_COL_MAX, Math.max(vcols, s.ncols + 3));
    const topOf = []; let acc = HEAD_H; for (let r = 0; r < Math.min(s.freeze.rows, nrows); r++) { topOf[r] = acc; acc += height(r); }
    const leftOf = []; acc = ROWNO_W; for (let c = 0; c < s.freeze.cols; c++) { leftOf[c] = acc; acc += width(c); }
    const wrap = el('div', 'eo-sheet'); const t = el('table', `eo-cells${s.grid ? '' : ' eo-nogrid'}`);
    let total = ROWNO_W; for (let c = 0; c < vcols; c++) total += width(c);
    t.style.width = `${total}px`;
    const cg = el('colgroup'); const c0 = el('col'); c0.style.width = `${ROWNO_W}px`; cg.appendChild(c0);
    for (let c = 0; c < vcols; c++) { const col = el('col'); if (width(c) === 0) col.style.visibility = 'collapse'; else col.style.width = `${width(c)}px`; cg.appendChild(col); }
    t.appendChild(cg);
    const head = el('tr'); head.appendChild(el('th', 'eo-corner'));
    for (let c = 0; c < vcols; c++) { const th = el('th', 'eo-col', colName(c)); th.dataset.hcol = String(c); if (c < s.freeze.cols && s.freeze.cols) { th.style.left = `${leftOf[c]}px`; th.style.zIndex = '4'; } head.appendChild(th); }
    const thead = el('thead'); thead.appendChild(head); t.appendChild(thead);
    const tb = el('tbody');
    for (let r = 0; r < nrows; r++) {
      const tr = el('tr'); tr.dataset.r = String(r);
      if (height(r) === 0) { tr.style.display = 'none'; tb.appendChild(tr); continue; }
      tr.style.height = `${height(r)}px`;
      const rn = el('th', 'eo-row', String(r + 1));
      if (r < s.freeze.rows) { rn.style.top = `${topOf[r]}px`; rn.style.zIndex = '4'; }
      tr.appendChild(rn);
      const row = s.rows[r] || [];
      for (let c = 0; c < vcols; c++) {
        if (skip.has(`${r},${c}`) || spilled.has(`${r},${c}`)) continue;
        const cell = row[c];
        const x = cell ? model.xfs[cell.s] || model.xfs[0] : null;
        const td = el('td', cell && cell.s ? `xs${cell.s}` : '');
        td.dataset.col = String(c);
        if (cell && cell.v !== '') { td.textContent = cell.v; td.dataset.c = String(c); }
        if (cell && cell.k === 'n' && x.h === 'general') td.classList.add('eo-r'); else if (cell && cell.k === 'b' && x.h === 'general') td.classList.add('eo-ctr');
        const m = merge.get(`${r},${c}`);
        let cs = 1;
        if (m) { if (m.cs > 1) td.colSpan = m.cs; if (m.rs > 1) td.rowSpan = m.rs; cs = m.cs; }
        else {
          cs = spanOf(r, c);
          for (let k = 1; k < cs; k++) spilled.add(`${r},${c + k}`);
          if (cs > 1) td.colSpan = cs;
        }
        const fr = r < s.freeze.rows; const fc = c < s.freeze.cols;
        if (fr || fc) { td.classList.add('eo-frz'); if (fr) td.style.top = `${topOf[r]}px`; if (fc) td.style.left = `${leftOf[c]}px`; td.style.zIndex = fr && fc ? '3' : '2'; }
        tr.appendChild(td);
      }
      tb.appendChild(tr);
    }
    t.appendChild(tb);
    // charts and pictures sit over the cells they were placed on, behind the frozen headers
    if (s.objects && s.objects.length) {
      const ov = el('div', 'eo-xobjs');
      const colLeft = (c) => { let x = ROWNO_W; for (let k = 0; k < c; k++) x += width(k); return x; };
      const rowTop = (r) => { let y = HEAD_H; for (let k = 0; k < r; k++) y += height(k); return y; };
      for (const o of s.objects) {
        let x; let y; let w = 0; let h = 0;
        if (o.from) { x = colLeft(o.from.col) + o.from.colOff; y = rowTop(o.from.row) + o.from.rowOff; } else { x = ROWNO_W + o.abs.x; y = HEAD_H + o.abs.y; }
        if (o.to) { w = colLeft(o.to.col) + o.to.colOff - x; h = rowTop(o.to.row) + o.to.rowOff - y; } else if (o.ext) { w = o.ext.w; h = o.ext.h; }
        if (!(w > 8 && h > 8)) continue;
        const box = el('div', `eo-xobj${o.t === 'chart' ? ' eo-xchart' : ''}`);
        box.style.left = `${x}px`; box.style.top = `${y}px`; box.style.width = `${w}px`; box.style.height = `${h}px`;
        if (o.t === 'chart') { cv(box, 'c', '404040', 'E8E6F2'); box.appendChild(chartSvg(o.model, w, h)); }
        else if (o.t === 'shape') { // a plain shape: fill, line and one block of text
          const st = box.style; st.boxSizing = 'border-box'; if (o.fill) st.background = `#${o.fill}`; if (o.line) st.border = `${o.line.w}px solid #${o.line.color}`;
          if (o.geom === 'ellipse') st.borderRadius = '50%'; else if (o.geom === 'roundRect') st.borderRadius = '12%';
          if (o.text) { const tx = el('div'); tx.textContent = o.text; const ts = tx.style; ts.whiteSpace = 'pre-wrap'; ts.overflow = 'hidden'; ts.padding = '2px 4px'; ts.fontSize = `${o.size}px`; ts.color = `#${o.color}`; if (o.b) ts.fontWeight = '700'; if (o.i) ts.fontStyle = 'italic'; box.appendChild(tx); }
        }
        else { const src = u.get(o.path, s.media); if (!src) continue; const im = el('img'); im.alt = ''; im.src = src; box.appendChild(im); }
        ov.appendChild(box);
      }
      wrap.appendChild(ov);
    }
    wrap.appendChild(t); zoomer.appendChild(wrap);
    if (afterShow) afterShow(i);
  }
  show(0);
  // the editor changed the structure: the workbook is read again from the changed file, the sheets and tabs are drawn anew behind a fade
  const setModel = (m, i) => fadeSwap([grid, tabs], () => { Object.assign(model, m); buildTabs(); show(Math.max(0, Math.min(i, model.names.length - 1))); });
  return { show, cur: () => cur, setAfterShow: (f) => { afterShow = f; }, setModel };
}

// ---- pptx: a slide on a canvas at the size set in the file, scaled to fit and centred; First, Previous, Play/Pause, Next, Last, swipe, zoom ----
const css = (c) => (c.a < 1 ? `rgba(${parseInt(c.hex.slice(0, 2), 16)},${parseInt(c.hex.slice(2, 4), 16)},${parseInt(c.hex.slice(4, 6), 16)},${c.a})` : `#${c.hex}`);
function fillCss(f) {
  if (!f) return '';
  if (f.grad) return `linear-gradient(${f.ang}deg,${f.grad.map((g) => `${css(g.c)} ${g.pos}%`).join(',')})`;
  return css(f);
}
const CLIP = { triangle: 'polygon(50% 0,100% 100%,0 100%)', rtTriangle: 'polygon(0 0,100% 100%,0 100%)', diamond: 'polygon(50% 0,100% 50%,50% 100%,0 50%)', hexagon: 'polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)', pentagon: 'polygon(50% 0,100% 38%,82% 100%,18% 100%,0 38%)', parallelogram: 'polygon(25% 0,100% 0,75% 100%,0 100%)', trapezoid: 'polygon(25% 0,75% 0,100% 100%,0 100%)', rightArrow: 'polygon(0 25%,60% 25%,60% 0,100% 50%,60% 100%,60% 75%,0 75%)', leftArrow: 'polygon(100% 25%,40% 25%,40% 0,0 50%,40% 100%,40% 75%,100% 75%)', chevron: 'polygon(0 0,75% 0,100% 50%,75% 100%,0 100%,25% 50%)', homePlate: 'polygon(0 0,75% 0,100% 50%,75% 100%,0 100%)' };
// The outline of a preset shape in pixels, from its own size and adjust values (the share of the shorter side, as in the file).
function clipPx(g, w, h, a1, a2) {
  const ss = Math.min(w, h); const P = (pts) => `polygon(${pts.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(',')})`;
  const cl = (a, d, mx) => Math.max(0, Math.min(mx, a === null || a === undefined ? d : a));
  if (g === 'parallelogram') { const x = ss * cl(a1, 25000, 100000 * w / ss) / 100000; return P([[x, 0], [w, 0], [w - x, h], [0, h]]); }
  if (g === 'trapezoid') { const x = ss * cl(a1, 25000, 50000 * w / ss) / 100000; return P([[x, 0], [w - x, 0], [w, h], [0, h]]); }
  if (g === 'homePlate') { const x = ss * cl(a1, 50000, 100000 * w / ss) / 100000; return P([[0, 0], [w - x, 0], [w, h / 2], [w - x, h], [0, h]]); }
  if (g === 'chevron') { const x = ss * cl(a1, 50000, 100000 * w / ss) / 100000; return P([[0, 0], [w - x, 0], [w, h / 2], [w - x, h], [0, h], [x, h / 2]]); }
  if (g === 'rightArrow' || g === 'leftArrow') {
    const t = h * cl(a1, 50000, 100000) / 200000; const hd = ss * cl(a2, 50000, 100000 * w / ss) / 100000; const c = h / 2;
    return g === 'rightArrow' ? P([[0, c - t], [w - hd, c - t], [w - hd, 0], [w, c], [w - hd, h], [w - hd, c + t], [0, c + t]]) : P([[w, c - t], [hd, c - t], [hd, 0], [0, c], [hd, h], [hd, c + t], [w, c + t]]);
  }
  if (g === 'can') { // a cylinder: the body with its curved ends; the lighter top ellipse is a second layer (see slideItem)
    const y = ss * cl(a1, 25000, 50000) / 200000; const rx = w / 2;
    return `path('M0 ${y.toFixed(1)}A${rx.toFixed(1)} ${y.toFixed(1)} 0 0 1 ${w.toFixed(1)} ${y.toFixed(1)}L${w.toFixed(1)} ${(h - y).toFixed(1)}A${rx.toFixed(1)} ${y.toFixed(1)} 0 0 1 0 ${(h - y).toFixed(1)}Z')`;
  }
  if (g === 'downArrow' || g === 'upArrow') {
    const t = w * cl(a1, 50000, 100000) / 200000; const hd = ss * cl(a2, 50000, 100000 * h / ss) / 100000; const c = w / 2;
    return g === 'downArrow' ? P([[c - t, 0], [c + t, 0], [c + t, h - hd], [w, h - hd], [c, h], [0, h - hd], [c - t, h - hd]]) : P([[c - t, h], [c + t, h], [c + t, hd], [w, hd], [c, 0], [0, hd], [c - t, hd]]);
  }
  if (g === 'cloud') { // a ring of round bumps along an ellipse: the arcs bulge outward, the points sit one bump's depth inside the box
    const per = Math.PI * (3 * (w / 2 + h / 2) - Math.sqrt((3 * w / 2 + h / 2) * (w / 2 + 3 * h / 2))); const c0 = ss * 0.62;
    const n = Math.max(8, Math.min(26, Math.round(per / c0))); const chord = per / n; const r = chord * 0.62; const bulge = r - Math.sqrt(Math.max(0, r * r - chord * chord / 4));
    const ax = Math.max(1, w / 2 - bulge); const by = Math.max(1, h / 2 - bulge); let d = '';
    for (let i = 0; i <= n; i++) { const t = (2 * Math.PI * i) / n - Math.PI / 2; const x = w / 2 + ax * Math.cos(t); const y = h / 2 + by * Math.sin(t); d += i === 0 ? `M${x.toFixed(1)} ${y.toFixed(1)}` : `A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`; }
    return `path('${d}Z')`;
  }
  if (g === 'cube') { const y = ss * cl(a1, 25000, 100000) / 100000; return P([[0, y], [y, 0], [w, 0], [w, h - y], [w - y, h], [0, h]]); }
  if (g === 'hexagon') { const x = ss * cl(a1, 25000, 50000 * w / ss) / 100000; return P([[x, 0], [w - x, 0], [w, h / 2], [w - x, h], [x, h], [0, h / 2]]); }
  return null;
}
// Where a preset shape puts its text: the space left of its rectangle, in pixels (the "text rectangle" of the shape definition).
function textInset(g, w, h, a1) {
  const ss = Math.min(w, h); const z = { l: 0, t: 0, r: 0, b: 0 };
  if (g === 'parallelogram') {
    const mx = 100000 * w / ss; const a = Math.max(0, Math.min(mx, a1 === null || a1 === undefined ? 25000 : a1));
    const q1 = -mx / 2; const q2 = a + q1; const q3 = q2 > 0 ? 4 : 2; const q4 = q2 > 0 ? 3 : 2; const q5 = q2 > 0 ? q1 : 0; const q8 = q3 + ((a + q5) / q1) * q4 / -1;
    return { l: w * q8 / 24, r: w * q8 / 24, t: h * q8 / 24, b: h * q8 / 24 };
  }
  if (g === 'cloud') return { l: w * 0.12, r: w * 0.12, t: h * 0.14, b: h * 0.1 };
  if (g === 'ellipse') { const k = (1 - Math.SQRT1_2) / 2; return { l: w * k, r: w * k, t: h * k, b: h * k }; }
  if (g === 'roundRect') { const k = ss * (a1 === null || a1 === undefined ? 16667 : a1) / 100000 * 0.29289; return { l: k, r: k, t: k, b: k }; }
  if (g === 'can') { const y = ss * (a1 === null || a1 === undefined ? 25000 : a1) / 100000; return { ...z, t: y, b: y / 2 }; }
  if (g === 'cube') { const y = ss * (a1 === null || a1 === undefined ? 25000 : a1) / 100000; return { ...z, t: y, r: y }; }
  if (g === 'downArrow' || g === 'upArrow') { const x = w * (1 - (a1 === null || a1 === undefined ? 50000 : a1) / 100000) / 2; return { ...z, l: x, r: x }; } // the text sits in the shaft
  return z;
}
const fz = (px) => `calc(${px}px * var(--fit, 1))`; // the size set in the file, times the fit that a substituted font needs (see fitText)
function paragraphs(body, parent, u, scale, pg) {
  for (const p of body.paras) {
    const d = el('div');
    const st = d.style;
    st.textAlign = p.algn; st.whiteSpace = body.wrap === false ? 'pre' : 'pre-wrap';
    if (p.marL) st.marginLeft = `${p.marL}px`;
    const size = (p.size || 24) * scale;
    if (p.indent) st.textIndent = `${p.indent}px`;
    if (p.sb) st.marginTop = p.sb.px !== undefined ? `${p.sb.px}px` : `${p.sb.pct * size}px`;
    if (p.sa) st.marginBottom = p.sa.px !== undefined ? `${p.sa.px}px` : `${p.sa.pct * size}px`;
    if (p.ln) st.lineHeight = p.ln.pct !== undefined ? String(p.ln.pct * 1.2) : `${p.ln.px}px`; else st.lineHeight = '1.2';
    if (p.bullet) {
      const m = el('span', 'eo-mark', p.bullet.text);
      m.style.display = 'inline-block'; m.style.textIndent = '0';
      if (p.indent < 0) m.style.minWidth = `${-p.indent}px`; else m.style.marginRight = '6px';
      if (p.bullet.color) m.style.color = css(p.bullet.color);
      if (p.bullet.size) m.style.fontSize = fz(size * p.bullet.size);
      d.appendChild(m);
    }
    for (const r of p.runs) {
      if (r.br) { d.appendChild(document.createElement('br')); continue; }
      let node = el('span', '', r.field && pg ? ({ page: pg.label, numpages: String(pg.total), sectionpages: String(pg.secPages) })[r.field] : r.text);
      if (r.sup) { const x = el('sup'); x.appendChild(node); node = x; } else if (r.sub) { const x = el('sub'); x.appendChild(node); node = x; }
      const ns = node.style;
      ns.fontFamily = stack(r.font || 'Calibri'); ns.fontSize = fz((r.size || 24) * scale);
      if (substituted(r.font)) node.dataset.sub = '1';
      { const ls = spacingOf(r.font); if (ls) { ns.letterSpacing = `${ls}em`; if (ls < 0) ns.wordSpacing = `${-ls}em`; } } // a narrowing keeps the spaces at their own width: lines are often pushed across a box by spaces
      if (r.color) ns.color = css(r.color);
      if (r.b || fontBold(r.font)) ns.fontWeight = '700'; if (r.i) ns.fontStyle = 'italic';
      const deco = [r.u ? 'underline' : '', r.s ? 'line-through' : ''].filter(Boolean).join(' '); if (deco) ns.textDecoration = deco;
      if (r.caps || (faceOf(r.font || '') || {}).upper) ns.textTransform = 'uppercase';
      d.appendChild(node);
    }
    if (!p.runs.length) { d.appendChild(el('br')); st.fontSize = fz(size); }
    { const t0 = p.runs.map((r) => r.text || '').join(''); if (/^ {8,}\S/.test(t0) && t0.trim().length <= 40 && !p.runs.some((r) => r.br)) d.dataset.pad = '1'; } // a short line pushed across the box by spaces: kept on one line (see fitText)
    parent.appendChild(d);
  }
}
function slideItem(it, media, u, ink, pg) {
  const n = el('div', 'eo-it'); const st = n.style; if (it.sid) n.dataset.sid = it.sid;
  st.left = `${it.x}px`; st.top = `${it.y}px`; st.width = `${it.w}px`; st.height = `${it.h}px`;
  const tf = [it.rot ? `rotate(${it.rot}deg)` : '', it.fh ? 'scaleX(-1)' : '', it.fv ? 'scaleY(-1)' : ''].filter(Boolean).join(' '); if (tf) st.transform = tf;
  if (it.t === 'pic') {
    const url = u.get(it.path, media);
    if (!url) return null;
    st.overflow = 'hidden';
    const im = el('img'); im.alt = ''; im.src = url; im.style.position = 'absolute';
    if (it.crop && (it.crop.l || it.crop.r || it.crop.t || it.crop.b)) {
      const iw = it.w * 100 / Math.max(1, 100 - it.crop.l - it.crop.r); const ih = it.h * 100 / Math.max(1, 100 - it.crop.t - it.crop.b);
      im.style.width = `${iw}px`; im.style.height = `${ih}px`; im.style.left = `${-iw * it.crop.l / 100}px`; im.style.top = `${-ih * it.crop.t / 100}px`;
    } else { im.style.width = '100%'; im.style.height = '100%'; }
    n.appendChild(im);
    if (it.line && it.line.color) { st.boxSizing = 'border-box'; st.border = `${it.line.w}px ${it.line.dash} ${css(it.line.color)}`; }
  } else if (it.t === 'table') {
    const total = it.cols.reduce((a, x) => a + x, 0);
    st.width = `${total}px`; st.height = 'auto';
    const t = el('table', 'eo-ptable'); t.style.width = `${total}px`;
    const cg = el('colgroup'); for (const w of it.cols) { const c = el('col'); c.style.width = `${w}px`; cg.appendChild(c); } t.appendChild(cg);
    const tb = el('tbody');
    for (const row of it.rows) {
      const tr = el('tr'); tr.style.height = `${row.h}px`;
      for (const c of row.cells) {
        if (c.skip) continue;
        const td = el('td'); const ts = td.style;
        if (c.span > 1) td.colSpan = c.span; if (c.rowSpan > 1) td.rowSpan = c.rowSpan;
        if (c.fill) ts.background = fillCss(c.fill);
        for (const [k, side] of [['l', 'Left'], ['r', 'Right'], ['t', 'Top'], ['b', 'Bottom']]) { const b = c.bd[k]; ts[`border${side}`] = b && b.color ? `${b.w}px ${b.dash} ${css(b.color)}` : 'none'; }
        ts.padding = `${c.pt}px ${c.pr}px ${c.pb}px ${c.pl}px`; ts.verticalAlign = c.anchor === 'ctr' ? 'middle' : c.anchor === 'b' ? 'bottom' : 'top';
        paragraphs(c.body, td, u, 1, pg);
        tr.appendChild(td);
      }
      tb.appendChild(tr);
    }
    t.appendChild(tb); n.appendChild(t);
  } else if (it.t === 'chart') {
    st.background = 'rgba(255,255,255,0)';
    n.appendChild(chartSvg(it.chart, it.w, it.h, ink));
  } else if (it.t === 'group') {
    for (const c of it.items) { const cn = slideItem(c, media, u, ink, pg); if (cn) n.appendChild(cn); }
  } else if (it.t === 'note') {
    st.border = '1px dashed #888'; st.display = 'flex'; st.alignItems = 'center'; st.justifyContent = 'center'; st.color = '#666'; st.fontSize = '16px'; st.background = 'rgba(128,128,128,.08)';
    n.textContent = it.text;
  } else {
    const g = it.geom;
    st.boxSizing = 'border-box';
    if (it.cust) { // free-form outline (Decision 252)
      const ns = 'http://www.w3.org/2000/svg'; const sv = document.createElementNS(ns, 'svg'); const pa = document.createElementNS(ns, 'path');
      sv.setAttribute('viewBox', `0 0 ${it.cust.w} ${it.cust.h}`); sv.setAttribute('preserveAspectRatio', 'none'); sv.setAttribute('width', String(Math.max(1, it.w))); sv.setAttribute('height', String(Math.max(1, it.h))); sv.style.overflow = 'visible';
      pa.setAttribute('d', it.cust.d); pa.setAttribute('fill', it.fill && !it.cust.nf ? fillCss(it.fill) : 'none');
      pa.setAttribute('stroke', it.line && it.line.color ? css(it.line.color) : 'none'); if (it.line) { pa.setAttribute('stroke-width', String(it.line.w)); pa.setAttribute('vector-effect', 'non-scaling-stroke'); if (it.line.dash !== 'solid') pa.setAttribute('stroke-dasharray', it.line.dash === 'dotted' ? '2 3' : '6 4'); }
      sv.appendChild(pa); n.appendChild(sv);
    } else if (/^(line|straightConnector1|bentConnector\d|curvedConnector\d)$/.test(g)) {
      const ns = 'http://www.w3.org/2000/svg';
      const sv = document.createElementNS(ns, 'svg'); sv.setAttribute('width', String(Math.max(1, it.w))); sv.setAttribute('height', String(Math.max(1, it.h))); sv.style.overflow = 'visible';
      const ln = document.createElementNS(ns, 'line'); ln.setAttribute('x1', '0'); ln.setAttribute('y1', '0'); ln.setAttribute('x2', String(it.w)); ln.setAttribute('y2', String(it.h));
      ln.setAttribute('stroke', it.line && it.line.color ? css(it.line.color) : '#000'); ln.setAttribute('stroke-width', String(it.line ? it.line.w : 1));
      if (it.line && it.line.dash !== 'solid') ln.setAttribute('stroke-dasharray', it.line.dash === 'dotted' ? '2 3' : '6 4');
      sv.appendChild(ln); n.appendChild(sv);
    } else {
      const poly = clipPx(g, it.w, it.h, it.adj, it.adj2) || CLIP[g];
      if (poly) { // the fill is clipped to the outline on a layer of its own: the text on top is not cut by it
        const bg = el('div', 'eo-bg'); if (it.fill) bg.style.background = fillCss(it.fill); bg.style.clipPath = poly; n.appendChild(bg);
        if (g === 'cube' && it.fill) { // the top face lighter, the right face darker
          const y = Math.min(it.w, it.h) * (it.adj === null || it.adj === undefined ? 25000 : it.adj) / 100000; const f = (v) => v.toFixed(1);
          const top = el('div', 'eo-bg'); top.style.background = 'rgba(255,255,255,.32)'; top.style.clipPath = `polygon(0 ${f(y)}px,${f(y)}px 0,${f(it.w)}px 0,${f(it.w - y)}px ${f(y)}px)`; n.appendChild(top);
          const rt = el('div', 'eo-bg'); rt.style.background = 'rgba(0,0,0,.28)'; rt.style.clipPath = `polygon(${f(it.w - y)}px ${f(y)}px,${f(it.w)}px 0,${f(it.w)}px ${f(it.h - y)}px,${f(it.w - y)}px ${f(it.h)}px)`; n.appendChild(rt);
        }
        if (g === 'can' && it.fill) { // the top of a cylinder: its ellipse, lighter than the body
          const y = Math.min(it.w, it.h) * (it.adj === null || it.adj === undefined ? 25000 : it.adj) / 200000; const rx = it.w / 2;
          const top = el('div', 'eo-bg'); top.style.background = 'rgba(255,255,255,.28)';
          top.style.clipPath = `path('M0 ${y.toFixed(1)}A${rx.toFixed(1)} ${y.toFixed(1)} 0 0 1 ${it.w.toFixed(1)} ${y.toFixed(1)}A${rx.toFixed(1)} ${y.toFixed(1)} 0 0 1 0 ${y.toFixed(1)}Z')`; n.appendChild(top);
        }
      } else {
        if (it.fill) st.background = fillCss(it.fill);
        if (it.line && it.line.color) st.border = `${it.line.w}px ${it.line.dash} ${css(it.line.color)}`;
        if (g === 'ellipse') st.borderRadius = '50%';
        else if (g === 'roundRect') st.borderRadius = `${Math.min(it.w, it.h) * (it.adj ? it.adj / 100000 : 0.16667)}px`;
      }
    }
    if (it.text) {
      const b = it.text; const tx = el('div', 'eo-tx'); const ts = tx.style;
      const ins = textInset(g, it.w, it.h, it.adj);
      ts.padding = `${b.t + ins.t}px ${b.r + ins.r}px ${b.b + ins.b}px ${b.l + ins.l}px`;
      ts.justifyContent = b.anchor === 'ctr' ? 'center' : b.anchor === 'b' ? 'flex-end' : 'flex-start';
      paragraphs(b, tx, u, b.scale, pg);
      if (tx.querySelector('[data-sub]')) tx.dataset.fit = '1';
      n.appendChild(tx);
    }
  }
  return n;
}
function slideDom(s, u) {
  const cv = el('div', 'eo-canvas');
  const ink = s.bg && s.bg.hex && lum(s.bg.hex) < 0.35 ? '#F2F2F2' : '#404040'; // chart text against this slide's background
  cv.style.width = `${s.w}px`; cv.style.height = `${s.h}px`;
  if (s.bg && s.bg.img) { const url = u.get(s.bg.img, s.media); if (url) { cv.style.backgroundImage = `url(${url})`; cv.style.backgroundSize = '100% 100%'; } }
  else if (s.bg) cv.style.background = fillCss(s.bg);
  for (const it of s.items) {
    const n = slideItem(it, s.media, u, ink);
    if (n) cv.appendChild(n);
  }
  return cv;
}
const ICONS = {
  first: 'M6 5h2.4v14H6zM19 5v14L9 12z', prev: 'M17 5v14L7 12z', play: 'M8 5v14l11-7z', pause: 'M6.5 5h4v14h-4zM13.5 5h4v14h-4z',
  next: 'M7 5v14l10-7z', last: 'M15.6 5H18v14h-2.4zM5 5v14l10-7z',
  full: 'M5 5h5v2H7v3H5zM14 5h5v5h-2V7h-3zM5 14h2v3h3v2H5zM17 14h2v5h-5v-2h3z', exitfull: 'M8 5v3H5v2h5V5zM14 5v5h5V8h-3V5zM5 14v2h3v3h2v-5zM14 14v5h2v-3h3v-2z'
};
function icon(kind) {
  const ns = 'http://www.w3.org/2000/svg';
  const sv = document.createElementNS(ns, 'svg'); sv.setAttribute('viewBox', '0 0 24 24'); sv.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path'); path.setAttribute('d', ICONS[kind]); path.setAttribute('fill', 'currentColor');
  sv.appendChild(path);
  return sv;
}
// A substituted font is wider or narrower than the one the file was laid out with. A text that now runs past its shape is scaled
// down until it fits (never up, never below 55%), and a short line pushed across its box by spaces is kept on one line.
function fitText(root) {
  const tx = [...root.querySelectorAll('.eo-tx[data-fit]')]; const pd = [...root.querySelectorAll('[data-pad]')];
  for (const x of tx) x.style.removeProperty('--fit');
  for (const x of pd) x.style.removeProperty('--fit');
  for (const t of tx) {
    let k = 1;
    for (let n = 0; n < 16 && k > 0.55 && t.scrollHeight > t.clientHeight + 1.5; n++) { k *= 0.95; t.style.setProperty('--fit', k.toFixed(3)); }
  }
  const padK = new Map(); // the smallest fit of the padded lines of one text box
  for (const p of pd) { // offsetHeight: the layout height, not the one a zoom transform scales
    const base = parseFloat(getComputedStyle(p).getPropertyValue('--fit')) || 1; let k = base;
    const line = () => { const sp = p.querySelector('span'); const lh = p.style.lineHeight; return /px$/.test(lh) ? parseFloat(lh) : (parseFloat(lh) || 1.2) * parseFloat(getComputedStyle(sp || p).fontSize); }; // the height of one line, from the text's own size
    for (let n = 0; n < 16 && k > 0.55 && p.offsetHeight > line() * 1.5; n++) { k *= 0.95; p.style.setProperty('--fit', k.toFixed(3)); }
    const box = p.parentElement; padK.set(box, Math.min(padK.get(box) || 1, k));
  }
  // lines of one box that are pushed by spaces keep their positions relative to each other only when they are scaled alike
  for (const p of pd) { const k = padK.get(p.parentElement); if (k && k < 1) p.style.setProperty('--fit', k.toFixed(3)); }
}
// the fit is measured with the fonts in; it is measured again when they have loaded
const fitWhenFonts = (root) => { fitText(root); if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (root.isConnected) fitText(root); }); };
// Waits (at most `ms`) until the pictures of a slide are decoded, so it appears whole instead of filling in.
function decoded(cv, ms) {
  const srcs = [...cv.querySelectorAll('img')].map((i) => i.src);
  const bg = /url\("?([^")]+)"?\)/.exec(cv.style.backgroundImage || ''); if (bg) srcs.push(bg[1]);
  const jobs = srcs.filter((x) => x).map((x) => { const im = new Image(); im.src = x; return im.decode ? im.decode().catch(() => {}) : null; }).filter(Boolean);
  if (!jobs.length) return null;
  return Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, ms))]);
}
// One pane gives way to another inside the viewer (single slide, overview): the old one leaves (0.17 s), the new one arrives after 0.11 s,
// with the page recipe's keyframes and easing (see motion.css, .eo-sw-*). Nothing moves under reduced motion.
const calm = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
function swapPane(out, inc, fwd, after) {
  const done = () => {
    out.classList.add('hidden'); out.classList.remove('eo-sw-out-l', 'eo-sw-out-r'); inc.classList.remove('hidden');
    if (!calm()) { inc.classList.add(fwd ? 'eo-sw-in-r' : 'eo-sw-in-l'); setTimeout(() => inc.classList.remove('eo-sw-in-r', 'eo-sw-in-l'), 340); }
    if (after) after();
  };
  if (calm() || out.classList.contains('hidden')) { done(); return; }
  out.classList.add(fwd ? 'eo-sw-out-l' : 'eo-sw-out-r');
  setTimeout(done, 110);
}
const PLAY_MS = 5000; // time each slide stays up while playing

// root is the viewer host (the part of the page that goes full screen while playing)
function mountPptx(model, host, ui, count, u, bars, root) {
  const scroll = el('div', 'eo-scroll eo-pscroll'); const zoomer = el('div', 'eo-zoomer'); const stage = el('div'); const notes = el('div', 'eo-notes-wrap');
  const veil = el('div', 'eo-veil');
  const bar = el('div', 'eo-slidebar');
  const wrap = el('div', 'eo-pwrap'); const ovw = el('div', 'eo-ovw hidden');
  const pill = el('button', 'eo-slidecount eo-ctl'); pill.type = 'button'; pill.setAttribute('aria-label', tof('js.officerender.all_slides'));
  const fsB = el('button', 'eo-fsbtn eo-ctl'); fsB.type = 'button'; fsB.setAttribute('aria-label', tof('js.officerender.full_screen')); fsB.appendChild(icon('full')); // top right, in both orientations: full screen on, and off
  let full = false; let bare = false; // full screen; the controls hidden by a long press
  const mk = (label, kind) => { const b = el('button', 'eo-nav eo-navi'); b.type = 'button'; b.setAttribute('aria-label', label); b.appendChild(icon(kind)); return b; };
  const first = mk(tof('js.officerender.first_slide'), 'first'); const prev = mk(tof('js.officerender.prev_slide'), 'prev'); const play = mk(tof('js.officerender.play'), 'play'); const next = mk(tof('js.officerender.next_slide'), 'next'); const last = mk(tof('js.officerender.last_slide'), 'last');
  bar.append(first, prev, play, next, last);
  zoomer.appendChild(stage); scroll.append(zoomer, notes); wrap.append(scroll, ovw, pill, fsB); host.append(veil, wrap, bar);
  const sw = model.size.w; const sh = model.size.h;
  // the whole slide fits the area, in portrait and in landscape
  const fit = () => {
    const cw = scroll.clientWidth - (full ? 0 : 16); const ch = scroll.clientHeight - (full ? 0 : 24); // full screen: the slide takes the whole area
    if (!(cw > 0)) return 1;
    const byW = cw / sw;
    return Math.max(0.1, ch > 0 ? Math.min(byW, ch / sh) : byW);
  };
  const zoom = setupZoom(scroll, zoomer, fit, ui);
  zoomer.style.width = `${sw}px`;
  bars.extra = (b) => b.appendChild(zoomButtons(ui, zoom));
  let index = 0; let playing = false; let timer = null;
  let token = 0; let shown = -1; // shown: the slide on the stage
  function show(i) {
    index = i;
    // the number and the buttons follow the slide that is on the stage, not the one asked for (a slide may wait for its pictures)
    const label = () => { count(`${i + 1}/${model.count}`); pill.textContent = `${i + 1}/${model.count}`; first.disabled = prev.disabled = i === 0; next.disabled = last.disabled = i === model.count - 1; };
    const mine = ++token;
    let s;
    try { s = model.load(i); } catch (e) { label(); stage.replaceChildren(el('p', 'ev-media-msg', e instanceof OfficeError ? e.message : tof('js.office.slide_unreadable'))); notes.replaceChildren(); u.revoke(); return; }
    const used = new Set(); const uu = { get: (path, media) => { used.add(path); return u.get(path, media); } };
    const cv = slideDom(s, uu);
    // the new slide is built beside the old one and swapped in whole once its pictures are decoded (a slow picture does not hold it past 700 ms)
    const put = () => {
      if (mine !== token) return;
      // the slide on view leaves (0.17 s) toward where the next one comes from, the next arrives after 0.11 s: the page recipe, forward from the right
      const fwd = i > shown; const old = stage.firstElementChild; const anim = !!old && shown >= 0 && shown !== i && !calm();
      const arrive = () => {
        if (mine !== token) return;
        stage.replaceChildren(cv); notes.replaceChildren(); u.retain(used); shown = i; label();
        zoom.reset(); scroll.scrollTop = 0; scroll.scrollLeft = 0;
        fitWhenFonts(cv);
        if (anim) { cv.classList.add(fwd ? 'eo-sw-in-r' : 'eo-sw-in-l'); setTimeout(() => cv.classList.remove('eo-sw-in-r', 'eo-sw-in-l'), 340); }
        showNotes();
      };
      const showNotes = () => {
      if (s.notes) { const n = el('div', 'eo-notes'); n.appendChild(el('div', 'eo-notes-h', tof('js.officerender.notes'))); n.appendChild(el('div', 'eo-notes-t', s.notes)); notes.appendChild(n); }
      };
      if (anim && old.isConnected) {
        old.classList.remove('eo-sw-in-r', 'eo-sw-in-l'); old.classList.add(fwd ? 'eo-sw-out-l' : 'eo-sw-out-r'); setTimeout(arrive, 110);
      } else arrive();
    };
    const wait = decoded(cv, 700);
    if (wait) wait.then(put); else put();
  }
  // Play: each slide stays PLAY_MS, then the next; stops on the last. Playing blurs the rest of the page (see .eo-playing).
  // The timer is not user activity, so the auto-lock still applies.
  const arm = () => { if (timer) clearInterval(timer); timer = setInterval(() => { if (index < model.count - 1) show(index + 1); else setPlaying(false); }, PLAY_MS); };
  function setPlaying(on) {
    playing = on;
    if (timer) { clearInterval(timer); timer = null; }
    root.classList.toggle('eo-playing', on);
    play.replaceChildren(icon(on ? 'pause' : 'play')); play.setAttribute('aria-label', on ? tof('js.officerender.pause') : tof('js.officerender.play'));
    if (on) arm();
    zoom.reset();
  }
  const go = (i) => {
    if (ovOpen) { closeOverview(Math.max(0, Math.min(i, model.count - 1))); return; }
    if (i < 0 || i >= model.count || i === index) return; ui.onActivity(); show(i); if (playing) arm();
  };
  first.onclick = () => go(0); prev.onclick = () => go(index - 1); next.onclick = () => go(index + 1); last.onclick = () => go(model.count - 1);
  play.onclick = () => { ui.onActivity(); if (!playing && index === model.count - 1) show(0); setPlaying(!playing); };
  // ---- Overview: every slide stacked one after the other like the pages of a PDF, each with its number; a tap on one opens it ----
  let ovOpen = false; let ovIndex = 0; let ovItems = []; let ovIo = null;
  const ovUrls = { get: (path, media) => u.get(path, media) };
  const ovScale = () => { for (const it of ovItems) { const cv = it.firstChild.firstChild; if (cv) cv.style.transform = `scale(${it.clientWidth / sw})`; } };
  function paintOv(it) {
    const box = it.firstChild; if (box.firstChild) return;
    try { const cv = slideDom(model.load(Number(it.dataset.i)), ovUrls); cv.style.transformOrigin = '0 0'; cv.style.transform = `scale(${it.clientWidth / sw})`; box.appendChild(cv); fitWhenFonts(cv); } catch { /* a slide that cannot be read stays empty */ }
  }
  const ovMid = () => { const it = ovItems[0]; if (!it) return 0; const h = it.offsetHeight + 14; return Math.max(0, Math.min(model.count - 1, Math.floor((ovw.scrollTop + ovw.clientHeight / 2 - 12) / h))); };
  const onOvScroll = () => { const m = ovMid(); if (m !== ovIndex) { ovIndex = m; pill.textContent = `${m + 1}/${model.count}`; ovItems.forEach((x, k) => x.classList.toggle('cur', k === m)); } };
  function openOverview() {
    if (ovOpen) return; ovOpen = true; ui.onActivity(); if (playing) setPlaying(false);
    ovw.replaceChildren(); const lst = el('div', 'eo-ovl'); ovw.appendChild(lst); ovItems = []; ovIndex = index;
    ovIo = window.IntersectionObserver ? new window.IntersectionObserver((es) => { for (const e of es) { if (e.isIntersecting) paintOv(e.target); else e.target.firstChild.replaceChildren(); } }, { root: ovw, rootMargin: '120% 0px' }) : null;
    for (let i = 0; i < model.count; i++) {
      const it = el('div', 'eo-ovp'); it.dataset.i = String(i); it.style.aspectRatio = `${sw} / ${sh}`;
      it.append(el('div', 'eo-ovc'), el('div', 'eo-ovn', `${i + 1}/${model.count}`));
      it.onclick = () => closeOverview(i);
      lst.appendChild(it); ovItems.push(it);
    }
    swapPane(scroll, ovw, true, () => {
      const it = ovItems[index]; ovw.scrollTop = it ? it.offsetTop - Math.max(0, (ovw.clientHeight - it.offsetHeight) / 2) : 0;
      ovItems.forEach((x, k) => x.classList.toggle('cur', k === index));
      if (ovIo) ovItems.forEach((x) => ovIo.observe(x)); else ovItems.forEach(paintOv);
      pill.textContent = `${index + 1}/${model.count}`; ovIndex = index;
    });
  }
  function closeOverview(i) {
    if (!ovOpen) return; ovOpen = false; ui.onActivity();
    if (ovIo) { ovIo.disconnect(); ovIo = null; }
    index = Math.max(0, Math.min(i, model.count - 1)); show(index);
    swapPane(ovw, scroll, false, () => { ovw.replaceChildren(); ovItems = []; });
  }
  ovw.addEventListener('scroll', onOvScroll, { passive: true });
  pill.onclick = () => { if (ovOpen) closeOverview(ovIndex); else openOverview(); };
  // ---- Full screen: only the slide, the slide number and the exit button; a long press on the slide hides those two, another brings them back ----
  const nativeFull = (on) => { try { if (window.ArklyScreen) window.ArklyScreen.immersive(on, false); } catch { /* no native bridge: the window-filling mode stays */ } };
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  let overlay = false;
  const onFsChange = () => { if (fsEl() === root) overlay = true; else if (overlay) { overlay = false; if (full) setFull(false); } };
  document.addEventListener('fullscreenchange', onFsChange);
  function setFull(on) {
    if (on === full) return; full = on; bare = false;
    if (on && playing) setPlaying(false);
    root.classList.toggle('eo-full', on); root.classList.remove('eo-bare'); fsB.replaceChildren(icon(on ? 'exitfull' : 'full')); fsB.setAttribute('aria-label', on ? tof('js.officerender.exit_full_screen') : tof('js.officerender.full_screen'));
    if (!calm()) { root.classList.add('eo-fade-in'); setTimeout(() => root.classList.remove('eo-fade-in'), 340); }
    nativeFull(on);
    try {
      if (on) { if (window.ArklyScreen && root.requestFullscreen) { const r = root.requestFullscreen(); if (r && r.catch) r.catch(() => {}); } }
      else { overlay = false; if (fsEl() && document.exitFullscreen) { const r = document.exitFullscreen(); if (r && r.catch) r.catch(() => {}); } }
    } catch { /* the window-filling mode stays */ }
    zoom.reset();
  }
  fsB.onclick = () => { ui.onActivity(); setFull(!full); };
  // Back leaves full screen first, then the overview; true when it did something
  const closeTop = () => { if (full) { setFull(false); return true; } if (ovOpen) { closeOverview(ovIndex); return true; } return false; };
  // long press (a finger held still for 0.5 s) toggles the controls in full screen; the lift after it is not a tap
  let lpT = null; let lp = false;
  scroll.addEventListener('contextmenu', (e) => { if (full) e.preventDefault(); });
  // swipe sideways, or tap the left half (previous) or the right half (next), only while not zoomed in; each tap is one slide
  let t0 = null;
  scroll.addEventListener('touchstart', (e) => {
    t0 = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() } : null;
    clearTimeout(lpT); lpT = null;
    if (full && t0) lpT = setTimeout(() => { lpT = null; lp = true; bare = !bare; root.classList.toggle('eo-bare', bare); }, 500);
  }, { passive: true });
  scroll.addEventListener('touchmove', (e) => { if (lpT && t0 && e.touches.length && Math.hypot(e.touches[0].clientX - t0.x, e.touches[0].clientY - t0.y) > 10) { clearTimeout(lpT); lpT = null; } }, { passive: true });
  scroll.addEventListener('touchcancel', () => { clearTimeout(lpT); lpT = null; lp = false; t0 = null; }, { passive: true });
  scroll.addEventListener('touchend', (e) => {
    clearTimeout(lpT); lpT = null;
    if (lp) { lp = false; t0 = null; return; }
    if (!t0 || !e.changedTouches.length || zoom.user() > 1.05) { t0 = null; return; }
    const c = e.changedTouches[0]; const dx = c.clientX - t0.x; const dy = c.clientY - t0.y; const dt = Date.now() - t0.t; t0 = null;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 50) { go(dx < 0 ? index + 1 : index - 1); return; }
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && dt < 400 && !(e.target.closest && e.target.closest('a,button,input,textarea'))) {
      const r = scroll.getBoundingClientRect(); go(c.clientX < r.left + r.width / 2 ? index - 1 : index + 1);
    }
  }, { passive: true });
  show(0);
  let ro = null;
  if (window.ResizeObserver) { ro = new window.ResizeObserver(() => zoom.apply()); ro.observe(scroll); }
  // the editor gives a new model: the slide count and the slides are read from it (Decision 498)
  const setModel = (m, i) => { model = m; show(Math.max(0, Math.min(i, m.count - 1))); };
  // A PDF copy of the deck: every slide drawn off screen, one after the other, as a picture on its own page (Decision 577)
  let pdfBusy = false;
  async function makePdf(save, toast) {
    if (pdfBusy) return; pdfBusy = true; let cancel = false;
    const prog = el('button', 'eo-pdfprog', tof('js.officerender.pdf_start', { count: model.count })); prog.type = 'button'; prog.onclick = () => { cancel = true; prog.textContent = tof('js.officerender.pdf_cancelling'); };
    wrap.appendChild(prog);
    const pu = urls(); const off = el('div'); off.style.cssText = `position:fixed;left:-20000px;top:0;width:${sw}px;height:${sh}px;overflow:hidden;`; document.body.appendChild(off);
    try {
      const bytes = await pagesToPdf(model.count, async (i) => {
        const cv = slideDom(model.load(i), pu); off.replaceChildren(cv);
        const wait = decoded(cv, 4000); if (wait) await wait;
        fitText(cv); if (document.fonts && document.fonts.ready) await document.fonts.ready; fitText(cv);
        const jpg = await nodeToJpeg(cv, sw, sh, 1.5); off.replaceChildren(); return jpg;
      }, { onProgress: (n, c) => { prog.textContent = tof('js.officerender.pdf_progress', { n, count: c }); }, isCancelled: () => cancel });
      await save(bytes);
    } catch (e) { toast(e && e.cancelled ? tof('js.officerender.pdf_cancelled') : e && e.code === 'limit' ? tof('js.officerender.pdf_too_many') : tof('js.officerender.pdf_failed')); }
    finally { pu.revoke(); off.remove(); prog.remove(); pdfBusy = false; }
  }
  return { stage, go, cur: () => index, setModel, closeTop, makePdf, destroy() { token++; clearTimeout(lpT); if (timer) clearInterval(timer); if (ovIo) ovIo.disconnect(); document.removeEventListener('fullscreenchange', onFsChange); if (full) setFull(false); root.classList.remove('eo-playing', 'eo-full', 'eo-bare'); if (ro) ro.disconnect(); } };
}

// Reads the bytes and draws them into host (an empty element). Returns { destroy }. Throws OfficeError with a message
// fit to show; any other error is shown as the generic one by the caller.
export function mountOffice(kind, bytes, host, ctx) {
  const unlock = lockText();
  try {
    const m = mountOfficeView(kind, bytes, host, ctx); const end = m.destroy;
    m.destroy = () => { try { end(); } finally { unlock(); } };
    return m;
  } catch (e) { unlock(); throw e; }
}
function mountOfficeView(kind, bytes, host, ctx) {
  const { ui, setCount = () => {}, toast = () => {}, edit = null } = ctx;
  let shell = null; let editor = null; // the tool shell and the editor of a docx that may be changed (Decision 474)
  const u = urls();
  host.classList.add('ev-office');
  usedFonts = new Set(); embeddedNames = new Set();
  const faces = [];
  const bars = {};
  let inner = {};
  // an OpenDocument file arrives under the same kind as its Word, Excel or PowerPoint counterpart (Decision 452)
  const odf = odfKind(bytes);
  const old = !!(edit && edit.convert && bytes[0] === 0xd0 && bytes[1] === 0xcf); // an old binary file: Edit makes an editable copy first (Decision 506)
  let model = kind === 'docx' ? (odf === 'text' ? readOdt(bytes) : isDoc(bytes) ? readDoc(bytes) : readDocx(bytes)) : kind === 'xlsx' ? (odf === 'spreadsheet' ? readOds(bytes) : isXls(bytes) ? readXls(bytes) : readXlsx(bytes)) : kind === 'pptx' ? (odf === 'presentation' ? readOdp(bytes) : isPpt(bytes) ? readPpt(bytes) : readPptx(bytes)) : null;
  if (!model) throw new OfficeError(tof('js.office.type_unsupported'));
  if (kind === 'docx' && model.embedded.length && typeof FontFace !== 'undefined') {
    for (const f of model.embedded) {
      try {
        const face = new FontFace(f.name, f.bytes, { weight: f.b ? '700' : '400', style: f.i ? 'italic' : 'normal' });
        face.load().then(() => document.fonts.add(face)).catch(() => {});
        faces.push(face); embeddedNames.add(f.name);
      } catch { /* a font that cannot be read is skipped */ }
    }
  }
  if (kind === 'docx') {
    // the toolbar comes first; the docx mount fills in its view and zoom controls through bars.extra
    const holder = el('div'); const tmp = { extra: null };
    inner = mountDocx(model, holder, u, ui, tmp);
    tmp.tools = docTools(host, inner); tmp.tools.open = ctx.openWith;
    bars.bar = buildBar(host, ui, tmp.extra, tmp.tools);
    if (edit && hasEditor('docx') && (old || ((!odf || odf === 'text') && bytes[0] === 0x50 && bytes[1] === 0x4B))) shell = makeShell(inner);
    if (tmp.viewSync) loadPrefs().then(tmp.viewSync);
    while (holder.firstChild) host.appendChild(holder.firstChild);
  } else if (kind === 'xlsx') {
    const holder = el('div'); const tmp = { extra: null };
    inner = mountXlsx(model, holder, ui, tmp, u);
    tmp.tools = xlTools(model, inner, host); tmp.tools.open = ctx.openWith;
    bars.bar = buildBar(host, ui, tmp.extra, tmp.tools);
    if (edit && hasEditor('xlsx') && (old || ((!odf || odf === 'spreadsheet') && bytes[0] === 0x50 && bytes[1] === 0x4B))) shell = makeShell(inner, 'xlsx');
    while (holder.firstChild) host.appendChild(holder.firstChild);
  } else {
    const holder = el('div'); const tmp = { extra: null };
    inner = mountPptx(model, holder, ui, setCount, u, tmp, host);
    tmp.tools = pptTools({ get count() { return model.count; }, load: (i) => model.load(i) }, inner); tmp.tools.open = ctx.openWith; tmp.tools.pdfCopy = ctx.pdfCopy && inner.makePdf ? () => inner.makePdf(ctx.pdfCopy, ctx.toast || (() => {})) : null; // read through `model`: the editor replaces it
    bars.bar = buildBar(host, ui, tmp.extra, tmp.tools);
    if (edit && hasEditor('pptx') && (old || ((!odf || odf === 'presentation') && bytes[0] === 0x50 && bytes[1] === 0x4B))) shell = makeShell(inner, 'pptx');
    while (holder.firstChild) host.appendChild(holder.firstChild);
  }
  if (kind === 'pptx' && model.notice) { const sc = host.querySelector('.eo-pscroll'); if (sc) sc.insertBefore(el('div', 'ev-banner', model.notice), sc.firstChild); }
  // Edit: the editor loads on the first tap; the page is drawn in Reflow while it is open. Save replaces the file, Save as copy never does.
  function makeShell(view, type = 'docx') {
    // an old file: the copy is made in the new format, the person is told what it holds, the app writes it and opens it (Decisions 471 and 506)
    const NAME = { docx: tof('js.officerender.format_word'), xlsx: tof('js.officerender.format_excel'), pptx: tof('js.officerender.format_powerpoint') };
    const convertCopy = async () => {
      try {
        const mod = await import('./office-convert.js');
        const r = type === 'xlsx' ? mod.xlsToXlsx(model) : type === 'pptx' ? mod.pptToPptx(model) : mod.docToDocx(model);
        const text = tof('js.officerender.old_file', { format: NAME[type], ext: edit.convert.ext, warnings: r.warnings.join(' ') });
        if (!ui.askYesNo) throw new Error(tof('js.officerender.edit_cannot'));
        if (await ui.askYesNo({ title: tof('js.officerender.edit_as', { ext: edit.convert.ext }), text, yes: tof('js.officerender.make_copy'), no: tof('js.officerender.cancel') })) await edit.convert.save(r.bytes);
      } catch (e) { toast(e && e.message ? e.message : tof('js.officerender.copy_failed')); }
      sh.setEditing(false);
    };
    const failed = (e) => toast(e && e.message ? tof('js.officerender.save_failed_message', { message: e.message }) : tof('js.officerender.save_failed'));
    const saveNow = async () => { if (!editor) return false; try { await edit.save(editor.bytes()); editor.markClean(); return true; } catch (e) { failed(e); return false; } };
    const sh = createShell(host, {
      groups: [], onActivity: ui.onActivity, save: saveNow,
      saveCopy: async () => { if (editor) { try { await edit.saveCopy(editor.bytes()); } catch (e) { failed(e); } } },
      onEdit: async (on) => {
        if (on && old) { await convertCopy(); return; }
        if (!on) { if (editor) editor.setEditable(false); return; }
        if (editor) { editor.setEditable(true); return; }
        try {
          const mod = await loadEditor(type);
          if (view.flow) await view.flow(true);
          if (type === 'xlsx') {
            editor = mod.mountEditor({ zoomer: host.querySelector('.eo-xzoom'), host, model, sheet: () => view.cur(), onShown: view.setAfterShow, setModel: view.setModel, bytes, toast, onActivity: ui.onActivity, onDirty: () => sh.sync() });
            sh.setGroups(editor.groups); editor.setEditable(true);
            if (!editor.count) toast(tof('js.officerender.nothing_editable'));
            return;
          }
          if (type === 'pptx') {
            editor = mod.mountEditor({ stage: inner.stage, host, model, cur: () => inner.cur(), setModel: (m, i) => { model = m; inner.setModel(m, i); }, bytes, toast, onActivity: ui.onActivity, onDirty: () => sh.sync() });
            sh.setGroups(editor.groups); editor.setEditable(true);
            return;
          }
          const redraw = (files, want) => { // list markers and indents of the wanted paragraphs, drawn from the file as it now stands (Decision 479)
            const m = odf === 'text' ? readOdt(null, files) : readDocx(null, files); const out = new Map();
            const walk = (bs) => { for (const b of bs) { if (b.t === 'table') { for (const r of b.rows) for (const c of r) walk(c.blocks || []); } else if (b.src !== undefined && want.has(b.src)) { const t = el('div'); docxBlocks([b], t, model.media, u, {}); out.set(b.src, t.firstElementChild); } } };
            walk(m.blocks); return out;
          };
          editor = mod.mountEditor({ paper: host.querySelector('.eo-paper'), bytes, toast, onActivity: ui.onActivity, onDirty: () => sh.sync(), redraw });
          sh.setGroups(editor.groups); editor.setEditable(true);
          if (!editor.count) toast(tof('js.officerender.nothing_editable'));
        } catch (e) { if (view.flow) view.flow(false); editor = null; toast(e && e.office ? e.message : tof('js.officerender.edit_cannot')); sh.setEditing(false); }
      },
      onDone: async () => {
        if (editor && editor.dirty()) {
          const v = await sh.confirmLeave();
          if (v === 'keep') return;
          if (v === 'save') { if (!(await saveNow())) return; } else { edit.reload(); return; } // discard: the file is opened again as it was saved
        }
        if (editor && !editor.touched()) { editor.destroy(); editor = null; const back = view.flow ? view.flow(false) : null; sh.setEditing(false); await back; return; } // the rows and the page change together
        sh.setEditing(false);
      }
    });
    sh.saveNow = saveNow;
    return sh;
  }
  if (ctx.startEdit && shell && !old) shell.setEditing(true); // a copy just made: it opens in the editor (Decision 506)
  const fnote = fontNotice(host);
  // the notice folds away with the title bar on scroll (Decision 243)
  const stopChrome = chromeOnScroll(host, (h) => { if (fnote) fnote.classList.toggle('eo-folded', h); if (ctx.onChrome) ctx.onChrome(h); }, '.eo-scroll, .eo-grid');
  return { closeTop: () => !!(inner.closeTop && inner.closeTop()), dirty: () => !!(editor && editor.dirty()), confirmLeave: () => shell.confirmLeave(), saveNow: () => shell.saveNow(), destroy() { stopChrome(); if (editor) editor.destroy(); if (shell) shell.destroy(); for (const f of faces) { try { document.fonts.delete(f); } catch { /* not added */ } } if (inner.destroy) inner.destroy(); bars.bar.destroy(); u.revoke(); host.replaceChildren(); host.classList.remove('ev-office'); delete host.dataset.theme; setCount(''); } };
}
