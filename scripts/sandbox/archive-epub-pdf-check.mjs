// archive-epub-pdf-check.mjs — pdfpages.js, explorer-archive.js and epubview.js after their strings moved to the table (Decision 631):
// every message and label reads word for word as the previous hard-coded text. Needs esbuild, jsdom, pdf-lib and fflate (setup.sh).
// Run from the repo root: node scripts/sandbox/archive-epub-pdf-check.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { zipSync, strToU8 } from 'fflate';
import { PDFDocument } from 'pdf-lib';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aep-'));
const dom = new JSDOM('<body></body>', { pretendToBeVisual: true });
for (const k of ['document', 'window', 'HTMLElement', 'Node', 'DOMParser', 'MutationObserver']) globalThis[k] = dom.window[k];
const bundle = (name) => { execFileSync('npx', ['esbuild', `src/js/${name}.js`, '--bundle', '--format=esm', '--loader:.css=empty', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
const pp = await bundle('pdfpages'), ar = await bundle('explorer-archive'), ep = await bundle('epubview');
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.log(`FAIL ${label}\n  got  ${JSON.stringify(a)}\n  want ${JSON.stringify(b)}`); } };
const msg = async (p) => { try { await p; return 'no error'; } catch (e) { return e.message; } };

// ---- pdfpages
const doc = await PDFDocument.create(); doc.addPage(); doc.addPage(); const pdf = await doc.save();
same('plan empty', await msg(pp.applyPagePlan(pdf, [])), 'No pages left to save.');
same('plan too long', await msg(pp.applyPagePlan(pdf, Array.from({ length: pp.MAX_PAGES + 1 }, () => ({ src: 0, turn: 0 })))), `Too many pages (limit ${pp.MAX_PAGES}).`);
same('plan out of range', await msg(pp.applyPagePlan(pdf, [{ src: 9, turn: 0 }])), 'A page in the plan is not in the PDF.');
same('no ranges', await msg(pp.splitPdf(pdf, [])), 'No ranges given.');
same('merge one', await msg(pp.mergePdfs([pdf])), 'Pick at least two PDFs to merge.');
same('no images', await msg(pp.imagesToPdf([])), 'No images given.');
same('too many images', await msg(pp.imagesToPdf(Array.from({ length: pp.MAX_IMAGES + 1 }, () => ({ bytes: new Uint8Array(1), kind: 'png' })))), `Too many images (limit ${pp.MAX_IMAGES}).`);
const enc = strToU8('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 10 10]>>endobj\n4 0 obj<</Filter/Standard/V 1/R 2/O(aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa)/U(bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb)/P -4>>endobj\ntrailer<</Root 1 0 R/Size 5/Encrypt 4 0 R/ID[<00><00>]>>\n%%EOF');
same('encrypted pdf', await msg(pp.applyPagePlan(enc, [{ src: 0, turn: 0 }])), 'Page tools need a PDF without a password. This one opens for reading only.');

// ---- explorer-archive
const e = (code, message) => ({ state: 'error', code, message });
same('needs password', ar.errorText(e('password')), 'This archive needs a password.');
same('wrong password', ar.errorText(e('password'), true), 'That password did not work.');
same('rar5 and busy pass the native text', [ar.errorText(e('rar5', 'RAR 5 is not supported.')), ar.errorText(e('busy', 'Busy.'))], ['RAR 5 is not supported.', 'Busy.']);
same('format', ar.errorText(e('format')), 'This archive type is not supported.');
same('space', ar.errorText(e('space')), 'There is not enough free space on this storage. Nothing was kept.');
same('entries', ar.errorText(e('entries')), 'The archive holds too many files to extract. Nothing was kept.');
same('other with message', ar.errorText(e('io', 'Disk error.')), 'Could not extract: Disk error. Nothing was kept.');
same('other without message', ar.errorText(e('io')), 'Could not extract: the archive could not be read. Nothing was kept.');
same('no result', ar.errorText(undefined), 'Could not extract: the archive could not be read. Nothing was kept.');
const dead = { start() { return ''; }, openArchive() { return ''; }, status() { return 'x'; }, browseStatus() { return 'x'; }, closeArchive() {} };
same('extract busy', (await ar.startExtract(dead, '/a.zip', {}).done).message, 'Another extraction is still running, or the file is gone.');
same('browse not opened', (await ar.openBrowse(dead, '/a.zip').done).message, 'The archive could not be opened.');
const mute = { openArchive() { return 'id'; }, browseStatus() { return 'not json'; }, closeArchive() {} };
same('browse reader silent', (await ar.openBrowse(mute, '/a.zip', { pollMs: 0, wait: async () => {} }).done).message, 'The archive reader did not answer.');
const muteX = { start() { return 'id'; }, status() { return 'not json'; }, cancel() {}, release() {} };
same('extractor silent', (await ar.startExtract(muteX, '/a.zip', { pollMs: 0, wait: async () => {} }).done).message, 'The extractor did not answer.');

// ---- epubview
const container = '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>';
const opf = (chapters) => `<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>T</dc:title></metadata><manifest>${chapters.map((c) => `<item id="${c}" href="${c}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${chapters.map((c) => `<itemref idref="${c}"/>`).join('')}</spine></package>`;
const page = (t) => strToU8(`<html xmlns="http://www.w3.org/1999/xhtml"><body><p>${t}</p></body></html>`);
const epub = (files) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])));
const perr = (b) => { try { ep.parseEpub(b); return 'no error'; } catch (x) { return x.message; } };
same('epub: no container', perr(epub({ 'a.txt': 'x' })), 'This is not a readable EPUB.');
same('epub: no rootfile', perr(epub({ 'META-INF/container.xml': '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles/></container>' })), 'This is not a readable EPUB.');
same('epub: no opf', perr(epub({ 'META-INF/container.xml': container })), 'This is not a readable EPUB.');
same('epub: no chapters', perr(epub({ 'META-INF/container.xml': container, 'OEBPS/content.opf': opf([]) })), 'This book has no readable pages.');
const good = epub({ 'META-INF/container.xml': container, 'OEBPS/content.opf': opf(['c1', 'c2']), 'OEBPS/c1.xhtml': page('One'), 'OEBPS/c2.xhtml': page('Two') });
const book = ep.parseEpub(good);
same('epub: section titles', book.toc.map((x) => x.title), ['Section 1', 'Section 2']);
const host = document.createElement('div'); host.dataset.theme = 'light'; document.body.appendChild(host);
const view = ep.mountEpub(host, good, { openWith() {} });
const labels = [...host.querySelectorAll('.ep-bar button')].map((b) => b.getAttribute('aria-label'));
same('epub: bar labels', labels, ['Previous page', 'Smaller text', 'Larger text', 'Page colour', 'Contents', 'Next page']);
same('epub: page frame title', host.querySelector('iframe').title, 'Book page');
const tone = host.querySelector('.ep-tone'); same('epub: tone title', tone.title, 'Light page'); tone.click(); same('epub: tone title after click', host.querySelector('.ep-tone').title, 'Sepia page');
view.destroy();
// every key the three modules name exists
for (const f of ['pdfpages', 'explorer-archive', 'epubview']) {
  const src = fs.readFileSync(`src/js/${f}.js`, 'utf8');
  for (const m of src.matchAll(/'(js\.[a-z0-9_.]+)'/g)) { n++; const k = m[1]; if (!(k in EN) && !(`${k}.one` in EN && `${k}.other` in EN)) { fails++; console.log('FAIL missing key', k); } }
}
console.log(fails ? `FAILED (${fails} of ${n})` : `ALL PASSED (${n} checks)`);
process.exit(fails ? 1 : 0);
