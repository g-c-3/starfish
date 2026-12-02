// bytesview.js — the byte view for a file with no viewer, or one that is not text (Decision 467): its size, a guess at the type from the
// first bytes, and a hex dump of the start. Read only; nothing leaves the phone. Needs only the head of the file.
import * as lf from './fmt.js';
import { t } from './i18n.js';
import '../css/bytesview.css';

export const HEAD_MAX = 256 * 1024; // the most of the start that is read and shown
export const BYTES_MAX = 64 * 1024 * 1024; // a whole file read into memory (the Files viewer) stops here; the explorer reads only the head
const STEP = 4096;
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const ascii = (b, o, n) => { let s = ''; for (let i = 0; i < n && o + i < b.length; i++) s += String.fromCharCode(b[o + i]); return s; };
const startsWith = (b, sig, o = 0) => sig.every((v, i) => b[o + i] === v);
const size = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${lf.num(n / 1024, 1)} KB` : n < 1073741824 ? `${lf.num(n / 1048576, 1)} MB` : `${lf.num(n / 1073741824, 2)} GB`);

const SIGS = [ // [bytes, label, offset]
  [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'js.bytesview.type.png_image'], [[0xff, 0xd8, 0xff], 'js.bytesview.type.jpeg_image'], [[0x47, 0x49, 0x46, 0x38], 'js.bytesview.type.gif_image'],
  [[0x42, 0x4d], 'js.bytesview.type.bmp_image_maybe'], [[0x49, 0x49, 0x2a, 0x00], 'js.bytesview.type.tiff_image'], [[0x4d, 0x4d, 0x00, 0x2a], 'js.bytesview.type.tiff_image'], [[0x00, 0x00, 0x01, 0x00], 'js.bytesview.type.windows_icon'],
  [[0x25, 0x50, 0x44, 0x46], 'js.bytesview.type.pdf_document'], [[0x25, 0x21], 'js.bytesview.type.postscript'], [[0x7b, 0x5c, 0x72, 0x74, 0x66], 'js.bytesview.type.rich_text_rtf_document'],
  [[0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 'js.bytesview.type.old_office_file_doc_xls_ppt_or_installer_package'],
  [[0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c], 'js.bytesview.type.7_zip_archive'], [[0x52, 0x61, 0x72, 0x21, 0x1a, 0x07], 'js.bytesview.type.rar_archive'], [[0x1f, 0x8b], 'js.bytesview.type.gzip_compressed_data'],
  [[0x42, 0x5a, 0x68], 'js.bytesview.type.bzip2_compressed_data'], [[0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00], 'js.bytesview.type.xz_compressed_data'], [[0x28, 0xb5, 0x2f, 0xfd], 'js.bytesview.type.zstandard_compressed_data'],
  [[0x75, 0x73, 0x74, 0x61, 0x72], 'js.bytesview.type.tar_archive', 257],
  [[0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 0x20, 0x66, 0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33, 0x00], 'js.bytesview.type.sqlite_database'],
  [[0x49, 0x44, 0x33], 'js.bytesview.type.mp3_audio_with_tags'], [[0xff, 0xfb], 'js.bytesview.type.mp3_audio'], [[0x4f, 0x67, 0x67, 0x53], 'js.bytesview.type.ogg_audio_or_video'], [[0x66, 0x4c, 0x61, 0x43], 'js.bytesview.type.flac_audio'],
  [[0x4d, 0x54, 0x68, 0x64], 'js.bytesview.type.midi_music'], [[0x1a, 0x45, 0xdf, 0xa3], 'js.bytesview.type.matroska_or_webm_video'], [[0x46, 0x4c, 0x56, 0x01], 'js.bytesview.type.flash_video'],
  [[0x7f, 0x45, 0x4c, 0x46], 'js.bytesview.type.executable_elf'], [[0x4d, 0x5a], 'js.bytesview.type.windows_program_exe_or_dll'], [[0xca, 0xfe, 0xba, 0xbe], 'js.bytesview.type.java_class_or_universal_mac_program'],
  [[0x64, 0x65, 0x78, 0x0a], 'js.bytesview.type.android_program_code_dex'], [[0x77, 0x4f, 0x46, 0x46], 'js.bytesview.type.woff_font'], [[0x77, 0x4f, 0x46, 0x32], 'js.bytesview.type.woff2_font'],
  [[0x00, 0x01, 0x00, 0x00, 0x00], 'js.bytesview.type.truetype_font'], [[0x4f, 0x54, 0x54, 0x4f], 'js.bytesview.type.opentype_font'], [[0x3c, 0x3f, 0x78, 0x6d, 0x6c], 'js.bytesview.type.xml_text'],
  [[0x42, 0x45, 0x47, 0x49, 0x4e, 0x3a, 0x56, 0x43], 'js.bytesview.type.vcard_contact'], [[0x23, 0x21], 'js.bytesview.type.script_starts_with']
];
const BRANDS = { heic: 'js.bytesview.type.heic_image', heix: 'js.bytesview.type.heic_image', mif1: 'js.bytesview.type.heif_image', msf1: 'js.bytesview.type.heif_image', avif: 'js.bytesview.type.avif_image', 'M4A ': 'js.bytesview.type.m4a_audio', 'M4B ': 'js.bytesview.type.m4b_audiobook', 'qt  ': 'js.bytesview.type.quicktime_video', 'M4V ': 'js.bytesview.type.m4v_video', isom: 'js.bytesview.type.mp4_video', iso2: 'js.bytesview.type.mp4_video', mp41: 'js.bytesview.type.mp4_video', mp42: 'js.bytesview.type.mp4_video', avc1: 'js.bytesview.type.mp4_video' };

// the first entry of a zip says what it holds
function zipKind(b) {
  const n = b[26] | (b[27] << 8), x = b[28] | (b[29] << 8), name = ascii(b, 30, Math.min(n, 120));
  if (name === 'mimetype') {
    const mime = ascii(b, 30 + n + x, 80);
    if (mime.startsWith('application/epub+zip')) return 'js.bytesview.type.epub_book_zip';
    if (mime.startsWith('application/vnd.oasis.opendocument.text')) return 'js.bytesview.type.opendocument_text_odt';
    if (mime.startsWith('application/vnd.oasis.opendocument.spreadsheet')) return 'js.bytesview.type.opendocument_spreadsheet_ods';
    if (mime.startsWith('application/vnd.oasis.opendocument.presentation')) return 'js.bytesview.type.opendocument_presentation_odp';
    return 'js.bytesview.type.opendocument_file_zip';
  }
  if (name === '[Content_Types].xml') return 'js.bytesview.type.office_document_docx_xlsx_or_pptx_a_zip';
  if (name.startsWith('META-INF/')) return 'js.bytesview.type.java_archive_or_android_package_zip';
  if (name === 'AndroidManifest.xml') return 'js.bytesview.type.android_package_zip';
  return 'js.bytesview.type.zip_archive';
}
// the text check: valid UTF-8, almost all printable, or a UTF-16 mark
function textKind(b) {
  if (b.length >= 2 && ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff))) return 'js.bytesview.type.text_utf_16';
  const n = Math.min(b.length, 8192); if (!n) return null;
  let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(0, n)); } catch { if (n === b.length) return null; try { s = new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(0, n - 3)); } catch { return null; } }
  let bad = 0; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c < 32 && c !== 9 && c !== 10 && c !== 13 && c !== 12) bad++; }
  return bad / s.length < 0.02 ? 'js.bytesview.type.text_utf_8' : null;
}
// Returns a key, or [key, kindKey] for a text that may be JSON; guessType words it.
function guessKey(b) {
  if (!b || !b.length) return 'js.bytesview.type.empty_file';
  if (startsWith(b, [0x50, 0x4b, 0x03, 0x04])) return zipKind(b);
  if (startsWith(b, [0x50, 0x4b, 0x05, 0x06])) return 'js.bytesview.type.zip_archive_empty';
  if (b.length > 12 && ascii(b, 4, 4) === 'ftyp') return BRANDS[ascii(b, 8, 4)] || 'js.bytesview.type.3gpp_or_other_mp4_family_media';
  if (b.length > 12 && ascii(b, 0, 4) === 'RIFF') { const k = ascii(b, 8, 4); return k === 'WEBP' ? 'js.bytesview.type.webp_image' : k === 'WAVE' ? 'js.bytesview.type.wav_audio' : k === 'AVI ' ? 'js.bytesview.type.avi_video' : 'js.bytesview.type.riff_container'; }
  for (const [sig, label, off = 0] of SIGS) if (b.length >= off + sig.length && startsWith(b, sig, off)) return label;
  const t = textKind(b); if (t) { const h = ascii(b, 0, 64).trimStart().toLowerCase(); return h.startsWith('<!doctype html') || h.startsWith('<html') ? 'js.bytesview.type.html_text' : h.startsWith('{') || h.startsWith('[') ? ['js.bytesview.type.maybe_json', t] : t; }
  return 'js.bytesview.type.unknown_binary_data';
}
export function guessType(b) {
  const r = guessKey(b);
  return Array.isArray(r) ? t(r[0], { kind: t(r[1]) }) : t(r);
}
// 00000000  89 50 4e 47 0d 0a 1a 0a  00 00 00 0d 49 48 44 52  |.PNG........IHDR|
export function hexLines(b, from, to) {
  const out = []; to = Math.min(to, b.length);
  for (let o = from; o < to; o += 16) {
    const end = Math.min(o + 16, to); let hx = ''; let as = '';
    for (let i = o; i < o + 16; i++) {
      if (i === o + 8) hx += ' ';
      if (i < end) { const v = b[i]; hx += `${v.toString(16).padStart(2, '0')} `; as += v >= 32 && v < 127 ? String.fromCharCode(v) : '.'; } else hx += '   ';
    }
    out.push(`${o.toString(16).padStart(8, '0')}  ${hx} |${as}|`);
  }
  return out.join('\n');
}

// opts: { name, size (bytes of the whole file), head (Uint8Array: the start, at most HEAD_MAX), ui }
export function mountBytes(body, opts) {
  const { name, head, ui } = opts; const total = Number.isFinite(opts.size) ? opts.size : head.length;
  const shown = Math.min(head.length, HEAD_MAX);
  body.replaceChildren();
  const root = el('div', 'bv'); const guess = guessType(head.subarray(0, shown));
  const ext = (/\.([^./]+)$/.exec(name || '') || [])[1];
  const dl = el('dl', 'bv-info');
  const row = (k, v) => { dl.append(el('dt', '', k), el('dd', '', v)); };
  row(t('js.bytesview.name'), name || t('js.bytesview.file')); row(t('js.bytesview.size'), total < 1024 ? t('js.bytesview.bytes', { n: total }) : t('js.bytesview.size_full', { size: size(total), n: lf.num(total) })); row(t('js.bytesview.looks_like'), guess);
  if (ext) row(t('js.bytesview.extension'), `.${ext.toLowerCase()}`);
  root.appendChild(dl);
  root.appendChild(el('p', 'bv-note', t('js.bytesview.note')));
  const h = el('h4', 'bv-h', t('js.bytesview.first_bytes')); root.appendChild(h);
  const pre = el('pre', 'bv-hex'); root.appendChild(pre);
  const more = el('button', 'secondary-btn bv-more', t('js.bytesview.show_more')); more.type = 'button'; const cap = el('p', 'bv-note');
  root.append(more, cap); body.appendChild(root);
  let upto = 0;
  const draw = () => {
    const to = Math.min(upto + STEP, shown); pre.textContent += (upto ? '\n' : '') + hexLines(head, upto, to); upto = to;
    const all = upto >= total; const limit = upto >= shown;
    more.classList.toggle('hidden', limit); cap.textContent = total === 0 ? '' : all ? t('js.bytesview.whole') : t('js.bytesview.showing', { shown: size(upto), total: size(total) });
  };
  more.onclick = () => { if (ui && ui.onActivity) ui.onActivity(); draw(); };
  if (shown) draw(); else { pre.classList.add('hidden'); h.classList.add('hidden'); more.classList.add('hidden'); }
  return { destroy() { pre.textContent = ''; body.replaceChildren(); } };
}
