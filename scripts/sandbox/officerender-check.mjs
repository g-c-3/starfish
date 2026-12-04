// office-render.js after its texts moved to the table (Decision 667). Three proofs.
// 1 The edits: the previous source with the listed edits applied (each old fragment counted, then replaced by its table call) equals the new source,
//   so nothing else in the 1700 lines changed.
// 2 The texts: for every edit, each table text its new fragment names, with the slots taken out, is found in the old fragment with its expressions
//   taken out (escapes read as the characters they write), so every sentence the old code wrote is the sentence of the table.
// 3 The plural forms: words, characters, slides and sheets read as the previous helper wrote them (n, with thousands separators, and the word with
//   an s unless n is 1). The module needs a page, so the drawing itself is checked on a device.
// Usage, from the repo root: node scripts/sandbox/officerender-check.mjs <previous office-render.js>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/officerender-check.mjs <previous office-render.js>'); process.exit(2); }
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const { t, tn } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/i18n.js')));
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${String(b).slice(0, 300)}\n  want ${String(a).slice(0, 300)}`); } };
const EDITS = [
[
"`Fonts not on this phone, shown in a similar one: ${missing.slice(0, 4).join(', ')}${missing.length > 4 ? ` and ${missing.length - 4} more` : ''}.`",
"missing.length > 4 ? tof('js.officerender.fonts_missing_more', { fonts: missing.slice(0, 4).join(', '), more: missing.length - 4 }) : tof('js.officerender.fonts_missing', { fonts: missing.slice(0, 4).join(', ') })",
1
],
[
"x.setAttribute('aria-label', 'Close notice')",
"x.setAttribute('aria-label', tof('js.officerender.close_notice'))",
1
],
[
"mkb('Find', 'Find in this file')",
"mkb(tof('js.officerender.find'), tof('js.officerender.find_label'))",
1
],
[
"mkb('Copy', 'Copy text')",
"mkb(tof('js.officerender.copy'), tof('js.officerender.copy_label'))",
1
],
[
"mkb('Info', 'File information')",
"mkb(tof('js.officerender.info'), tof('js.officerender.info_label'))",
1
],
[
"mkb('Open with', 'Open with another app')",
"mkb(tof('js.officerender.open_with'), tof('js.officerender.open_with_label'))",
1
],
[
"mkb('PDF copy', 'Save the slides as a PDF copy')",
"mkb(tof('js.officerender.pdf_copy'), tof('js.officerender.pdf_copy_label'))",
1
],
[
"inp.placeholder = 'Find'; inp.setAttribute('aria-label', 'Find text');",
"inp.placeholder = tof('js.officerender.find'); inp.setAttribute('aria-label', tof('js.officerender.find_input_label'));",
1
],
[
"fb('\\u2039', 'Previous match')",
"fb('\\u2039', tof('js.officerender.prev_match'))",
1
],
[
"fb('\\u203a', 'Next match')",
"fb('\\u203a', tof('js.officerender.next_match'))",
1
],
[
"fb('\\u00d7', 'Close find')",
"fb('\\u00d7', tof('js.officerender.close_find'))",
1
],
[
"gi.placeholder = 'Go to #'; gi.setAttribute('aria-label', 'Go to slide number');",
"gi.placeholder = tof('js.officerender.go_placeholder'); gi.setAttribute('aria-label', tof('js.officerender.go_label'));",
1
],
[
"`1/${n}` : 'No match'",
"`1/${n}` : tof('js.officerender.no_match')",
1
],
[
"bCopy.textContent = ok ? 'Copied' : 'Not copied';",
"bCopy.textContent = ok ? tof('js.officerender.copied') : tof('js.officerender.not_copied');",
1
],
[
"bCopy.textContent = 'Copy';",
"bCopy.textContent = tof('js.officerender.copy');",
1
],
[
"const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;",
"const plural = (key, n) => tn(key, n, { n: n.toLocaleString() });",
1
],
[
"` \\u00b7 Fonts: ${[...usedFonts].slice(0, 6).join(', ')}`",
"` \\u00b7 ${tof('js.officerender.fonts', { fonts: [...usedFonts].slice(0, 6).join(', ') })}`",
1
],
[
"`${plural(wordCount(t), 'word')} \\u00b7 ${plural(t.replace(/\\s/g, '').length, 'character')}${fontList()}${loadNote(doc)}`",
"`${plural('js.officerender.words', wordCount(t))} \\u00b7 ${plural('js.officerender.characters', t.replace(/\\s/g, '').length)}${fontList()}${loadNote(doc)}`",
1
],
[
"`${model.names.length} sheet${model.names.length === 1 ? '' : 's'} \\u00b7 this sheet: ${s.rows.length.toLocaleString()} rows \\u00d7 ${s.ncols} columns${fontList()}`",
"`${tn('js.officerender.sheets', model.names.length)} \\u00b7 ${tof('js.officerender.sheet_size', { rows: s.rows.length.toLocaleString(), columns: s.ncols })}${fontList()}`",
1
],
[
"`${plural(model.count, 'slide')} \\u00b7 slide ${pp.cur() + 1}: ${plural(wordCount(slideParas(s).join(' ')), 'word')}${fontList()}`",
"`${plural('js.officerender.slides', model.count)} \\u00b7 ${tof('js.officerender.slide_words', { number: pp.cur() + 1, words: plural('js.officerender.words', wordCount(slideParas(s).join(' '))) })}${fontList()}`",
1
],
[
"label: 'Outline', title: 'Headings outline',",
"label: tof('js.officerender.outline'), title: tof('js.officerender.outline_title'),",
1
],
[
"el('div', 'eo-ohint', 'This document has no headings.')",
"el('div', 'eo-ohint', tof('js.officerender.no_headings'))",
1
],
[
"['', 'Notes', s.notes]",
"['', tof('js.officerender.notes'), s.notes]",
1
],
[
"label: 'Slides', title: 'Slide thumbnails', strip: true,",
"label: tof('js.officerender.slides_label'), title: tof('js.officerender.slides_title'), strip: true,",
1
],
[
"`Slide ${i + 1}`",
"tof('js.officerender.slide_n', { n: i + 1 })",
1
],
[
"el('div', 'eo-notes-h', 'Notes')",
"el('div', 'eo-notes-h', tof('js.officerender.notes'))",
1
],
[
"[['system', 'Auto', 'Follow the system theme'], ['light', 'Light', 'Light theme'], ['dark', 'Dark', 'Dark theme']]",
"[['system', tof('js.officerender.theme_auto'), tof('js.officerender.theme_system')], ['light', tof('js.officerender.theme_light'), tof('js.officerender.theme_light_label')], ['dark', tof('js.officerender.theme_dark'), tof('js.officerender.theme_dark_label')]]",
1
],
[
"zin.setAttribute('aria-label', 'Zoom in'); zout.setAttribute('aria-label', 'Zoom out');",
"zin.setAttribute('aria-label', tof('js.officerender.zoom_in')); zout.setAttribute('aria-label', tof('js.officerender.zoom_out'));",
1
],
[
"[['page', 'Page', 'Page view'], ['reflow', 'Reflow', 'Reflow view']]",
"[['page', tof('js.officerender.view_page'), tof('js.officerender.view_page_label')], ['reflow', tof('js.officerender.view_reflow'), tof('js.officerender.view_reflow_label')]]",
1
],
[
"banner(`Showing the first ${DOC_BLOCK_MAX.toLocaleString()} paragraphs. Use Open with app for the rest.`)",
"banner(tof('js.officerender.doc_truncated', { max: DOC_BLOCK_MAX.toLocaleString() }))",
2
],
[
"banner('Laying out pages\\u2026')",
"banner(tof('js.officerender.laying_out'))",
1
],
[
"banner('Pages could not be laid out for this file. Shown as one sheet.')",
"banner(tof('js.officerender.pages_failed'))",
1
],
[
"notes.push(`Showing the first ${SHEET_ROW_MAX.toLocaleString()} rows and ${SHEET_COL_MAX} columns. Use Open with app for the rest.`)",
"notes.push(tof('js.officerender.sheet_truncated', { rows: SHEET_ROW_MAX.toLocaleString(), columns: SHEET_COL_MAX }))",
1
],
[
"notes.push('Shapes and other drawings in this sheet are not shown.')",
"notes.push(tof('js.officerender.sheet_drawings'))",
1
],
[
"pill.setAttribute('aria-label', 'All slides')",
"pill.setAttribute('aria-label', tof('js.officerender.all_slides'))",
1
],
[
"fsB.setAttribute('aria-label', 'Full screen'); fsB.appendChild(icon('full'));",
"fsB.setAttribute('aria-label', tof('js.officerender.full_screen')); fsB.appendChild(icon('full'));",
1
],
[
"mk('First slide', 'first'); const prev = mk('Previous slide', 'prev'); const play = mk('Play', 'play'); const next = mk('Next slide', 'next'); const last = mk('Last slide', 'last');",
"mk(tof('js.officerender.first_slide'), 'first'); const prev = mk(tof('js.officerender.prev_slide'), 'prev'); const play = mk(tof('js.officerender.play'), 'play'); const next = mk(tof('js.officerender.next_slide'), 'next'); const last = mk(tof('js.officerender.last_slide'), 'last');",
1
],
[
"play.setAttribute('aria-label', on ? 'Pause' : 'Play');",
"play.setAttribute('aria-label', on ? tof('js.officerender.pause') : tof('js.officerender.play'));",
1
],
[
"fsB.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');",
"fsB.setAttribute('aria-label', on ? tof('js.officerender.exit_full_screen') : tof('js.officerender.full_screen'));",
1
],
[
"el('button', 'eo-pdfprog', 'PDF 0/' + model.count)",
"el('button', 'eo-pdfprog', tof('js.officerender.pdf_start', { count: model.count }))",
1
],
[
"prog.textContent = 'Cancelling';",
"prog.textContent = tof('js.officerender.pdf_cancelling');",
1
],
[
"prog.textContent = `PDF ${n}/${c} \\u00b7 tap to cancel`;",
"prog.textContent = tof('js.officerender.pdf_progress', { n, count: c });",
1
],
[
"toast(e && e.cancelled ? 'PDF copy cancelled' : e && e.code === 'limit' ? 'Too many slides for a PDF copy.' : 'The PDF copy could not be made.')",
"toast(e && e.cancelled ? tof('js.officerender.pdf_cancelled') : e && e.code === 'limit' ? tof('js.officerender.pdf_too_many') : tof('js.officerender.pdf_failed'))",
1
],
[
"const NAME = { docx: 'Word', xlsx: 'Excel', pptx: 'PowerPoint' };",
"const NAME = { docx: tof('js.officerender.format_word'), xlsx: tof('js.officerender.format_excel'), pptx: tof('js.officerender.format_powerpoint') };",
1
],
[
"`This is an older ${NAME[type]} file and cannot be changed as it is. Arkly will save a copy as .${edit.convert.ext} and open it for editing; your changes go to the copy and the original stays as it is. ${r.warnings.join(' ')}`",
"tof('js.officerender.old_file', { format: NAME[type], ext: edit.convert.ext, warnings: r.warnings.join(' ') })",
1
],
[
"throw new Error('This file cannot be edited here.')",
"throw new Error(tof('js.officerender.edit_cannot'))",
1
],
[
"{ title: `Edit as .${edit.convert.ext}?`, text, yes: 'Make the copy', no: 'Cancel' }",
"{ title: tof('js.officerender.edit_as', { ext: edit.convert.ext }), text, yes: tof('js.officerender.make_copy'), no: tof('js.officerender.cancel') }",
1
],
[
"toast(e && e.message ? e.message : 'The copy could not be made.')",
"toast(e && e.message ? e.message : tof('js.officerender.copy_failed'))",
1
],
[
"toast(`Could not save the file${e && e.message ? `: ${e.message}` : '.'}`)",
"toast(e && e.message ? tof('js.officerender.save_failed_message', { message: e.message }) : tof('js.officerender.save_failed'))",
1
],
[
"toast('Nothing in this file can be edited here.')",
"toast(tof('js.officerender.nothing_editable'))",
2
],
[
"toast(e && e.office ? e.message : 'This file cannot be edited here.')",
"toast(e && e.office ? e.message : tof('js.officerender.edit_cannot'))",
1
]
];
let s = fs.readFileSync(prev, 'utf8');
for (const [o, w, c] of EDITS) { const k = s.split(o).length - 1; same(`edit found ${c}x: ${o.slice(0, 50)}`, String(c), String(k)); s = s.split(o).join(w); }
s = s.replace("import { t as tof } from './i18n.js';", "import { t as tof, tn } from './i18n.js';");
same('previous source with the edits equals the new source', s, fs.readFileSync('src/js/office-render.js', 'utf8'));

const strip = (x) => { let out = '', d = 0, q = ''; for (let i = 0; i < x.length; i++) { if (d === 0 && x[i] === '$' && x[i + 1] === '{') { d = 1; i++; continue; } if (d > 0) { if (q) { if (x[i] === q) q = ''; else if (x[i] === '$' && x[i + 1] === '{' ) { i++; d++; } else if (q !== '`' || x[i] !== '}') out += x[i]; continue; } if (x[i] === '`' || x[i] === "'") { q = x[i]; continue; } if (x[i] === '{') d++; else if (x[i] === '}') d--; continue; } out += x[i]; } return out; };
const unesc = (x) => x.replace(/\\u([0-9a-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const PIECES = { 'js.officerender.fonts_missing': ['Fonts not on this phone, shown in a similar one: ', '.'], 'js.officerender.fonts_missing_more': ['Fonts not on this phone, shown in a similar one: ', ' and ', ' more', '.'], 'js.officerender.save_failed': ['Could not save the file', '.'] };
const keyOf = (m) => m.replace(/\.(one|other)$/, '');
for (const [o, w] of EDITS) {
  const keys = new Set([...w.matchAll(/'(js\.officerender\.[a-z_]+)'/g)].map((m) => m[1]));
  const oldText = unesc(strip(o));
  for (const k of keys) for (const form of Object.keys(EN).filter((e) => keyOf(e) === k)) {
    if (/\.(one|other)$/.test(form)) continue; // the plural forms are proven by behaviour below
    const pieces = PIECES[form] || [unesc(EN[form].replace(/\{\w+\}/g, '')).trim()]; // two texts are written in pieces around a condition
    same(`${form}: its text is written by the old fragment`, 'true', String(pieces.every((p) => oldText.includes(p))));
  }
}
for (const [key, word] of [['words', 'word'], ['characters', 'character'], ['slides', 'slide']]) for (const v of [0, 1, 2, 11, 1234, 1234567]) same(`${key} ${v}`, `${v.toLocaleString()} ${word}${v === 1 ? '' : 's'}`, tn(`js.officerender.${key}`, v, { n: v.toLocaleString() }));
for (const v of [0, 1, 2, 12]) same(`sheets ${v}`, `${v} sheet${v === 1 ? '' : 's'}`, tn('js.officerender.sheets', v));
same('sheet size', 'this sheet: 1,234 rows \u00d7 5 columns'.replace('\\u00d7', '\u00d7'), t('js.officerender.sheet_size', { rows: '1,234', columns: 5 }));
same('slide words', 'slide 3: 20 words', t('js.officerender.slide_words', { number: 3, words: '20 words' }));
same('fonts notice', 'Fonts not on this phone, shown in a similar one: A, B, C, D and 2 more.', t('js.officerender.fonts_missing_more', { fonts: 'A, B, C, D', more: 2 }));
const src = fs.readFileSync('src/js/office-render.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.officerender\.[a-z_]+)'/g)].map((m) => m[1]));
const defined = new Set(Object.keys(EN).filter((k) => k.startsWith('js.officerender.')).map(keyOf));
same('every table key used', '', [...defined].filter((k) => !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => !defined.has(k)).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
