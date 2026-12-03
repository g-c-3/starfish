// pdftools.js — the texts of the PDF reading tools after they moved to the table (Decision 657): the buttons, the find bar through every kind of result (too
// short, no match, a hit, a capped count, a cancelled run, progress, stepping), the pages panel (tabs, go to page, the outline loading, empty and filled), and
// closing, read as the previous module. The viewer is stubbed. Needs esbuild and jsdom (setup.sh).
// Usage, from the repo root: node scripts/sandbox/pdftools-check.mjs <previous pdftools.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/pdftools-check.mjs <previous pdftools.js>'); process.exit(2); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'x-'));
const build = async (file, name, { plugins = [], define = {} } = {}) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { await esbuild.build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: `${tmp}/${name}.mjs`, plugins, define, loader: { '.css': 'empty' }, logLevel: 'error' }); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; if (fails < 8) console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const j = (v) => JSON.stringify(v);
const page = () => { const dom = new JSDOM('<!doctype html><body></body>'); globalThis.window = dom.window; globalThis.document = dom.window.document; return dom; };
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const keysCheck = async (mod, file) => { const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
  const src = fs.readFileSync(file, 'utf8'); const used = new Set([...src.matchAll(new RegExp(`'(js\\.${mod}\\.[a-z_]+)'`, 'g'))].map((m) => m[1]));
  same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith(`js.${mod}.`) && !used.has(k)).join(','));
  same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(',')); };
const finish = () => { console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`); process.exit(fails ? 1 : 0); };

const A = await build(prev, 'old'), B = await build('src/js/pdftools.js', 'new');
const scenario = async (M) => {
  page(); const out = [], log = []; const body = document.createElement('div'); document.body.appendChild(body); let res = { tooShort: true }; let outline = []; let release;
  const view = { pageCount: 12, clearSearch: () => log.push('clear'), search: async (q, o) => { log.push(['search', q]); if (res.progress) { o.onProgress({ page: 3, total: 4 }); out.push(`during search: ${q === undefined ? '' : body.querySelector('.pdf-find-count').textContent}`); } return res; }, stepHit: (d) => { log.push(['step', d]); return res; },
    goToPage: (p) => log.push(['goto', p]), currentPage: () => 2, attachThumbnails: (el) => { el.textContent = 'thumbs'; return { destroy: () => log.push('thumbs off'), markCurrent: () => {} }; }, getOutline: () => (release ? new Promise((r) => { release = r; }) : Promise.resolve(outline)) };
  const tools = M.mountPdfTools(body, view, { onActivity: () => {} }); const q = (s) => body.querySelector(s), snap = (l) => out.push(`${l}: ${body.innerHTML} || ${j(log)}`);
  const type = (v) => { const i = q('.pdf-find-input'); i.value = v; i.dispatchEvent(new window.Event('input', { bubbles: true })); };
  const enter = () => q('.pdf-find-input').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  snap('mounted'); q('.pdf-find-btn').click(); snap('find open');
  type('a'); res = { tooShort: true }; enter(); await wait(5); snap('too short'); type(''); res = { tooShort: true }; enter(); await wait(5); snap('too short, empty');
  type('hello'); res = { total: 0 }; enter(); await wait(5); snap('no matches'); res = { total: 5, index: 0 }; enter(); await wait(5); snap('hit'); res = { total: 5, index: 4, capped: true }; enter(); await wait(5); snap('capped');
  res = { total: 7, index: 1, progress: true }; enter(); await wait(5); snap('progress then result'); res = { cancelled: true }; q('.pdf-find-next').click(); snap('step cancelled'); res = { total: 9, index: 2 }; q('.pdf-find-next').click(); snap('next'); q('.pdf-find-prev').click(); snap('prev');
  type('typed'); await wait(600); snap('debounced search'); q('.pdf-find-close').click(); snap('find closed');
  q('.pdf-pages-btn').click(); snap('panel open'); q('.pdf-goto-input').value = 'x'; q('.pdf-goto-go').click(); snap('go invalid'); release = true; outline = []; q('.pdf-tab[data-tab="outline"]').click(); snap('outline loading'); release(outline); await wait(5); snap('outline empty');
  outline = [{ title: 'Intro <b>', page: 1, depth: 0 }, { title: 'Deep', page: 5, depth: 9 }]; release = false; q('.pdf-tab[data-tab="outline"]').click(); await wait(5); snap('outline filled'); q('.pdf-ol-item').click(); snap('outline jump');
  q('.pdf-pages-btn').click(); q('.pdf-tab[data-tab="pages"]').click(); q('.pdf-goto-input').value = '7'; q('.pdf-goto-go').click(); snap('go 7'); q('.pdf-pages-btn').click(); out.push(`closeTop panel ${tools.closeTop()}`); q('.pdf-find-btn').click(); out.push(`closeTop find ${tools.closeTop()}`); out.push(`closeTop none ${tools.closeTop()}`);
  tools.destroy(); out.push(`log ${j(log)}`); return out.join('\n');
};
const a = await scenario(A), b = await scenario(B); const la = a.split('\n'), lb = b.split('\n');
same('line count', String(la.length), String(lb.length)); la.forEach((l, i) => same(`line ${i}: ${l.slice(0, 40)}`, l, lb[i]));
const seen = ['Find in PDF', 'Previous match', 'Next match', 'Close find', 'Type 2 or more characters', 'No matches', '1 of 5', '5 of 5+', 'during search: Searching… 3/12 · 4', 'Pages and outline', 'Page 1–12', 'Go to page', 'Loading…', 'This PDF has no outline.', 'Outline', 'Pages'].filter((x) => b.includes(x));
console.log('lines compared:', la.length, '| texts seen:', seen.length, 'of 16');
await keysCheck('pdftools', 'src/js/pdftools.js'); finish();
