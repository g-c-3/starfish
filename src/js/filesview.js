// filesview.js — Arkly's own viewers for a stored file in the Files folder (Decision 333): text (read only), audio, and docx, xlsx
// and pptx (view only). The bytes come from the encrypted store in memory; nothing is written to the phone. Each function draws into
// the body of the entry viewer and returns { destroy }. Images, video and PDF use the viewers they already had.
import { kindOf } from './explorer.js';
import { inspectText, TEXT_MAX, OFFICE_MAX } from './explorer-view.js';
import { attachTextPinch } from './textpinch.js';
import { t as tfv } from './i18n.js';

const ARKLY_KINDS = new Set(['text', 'image', 'video', 'pdf', 'audio', 'docx', 'xlsx', 'pptx', 'archive']);
// The viewer for a file's extension, or null: it goes to the phone's apps (old Office formats, unknown types). 'archive' is the File explorer's archive view (Decision 447).
export function arklyKind(extension) {
  const ext = String(extension || '').replace(/^\./, '').toLowerCase();
  if (!ext) return null;
  const kind = kindOf(`x.${ext}`);
  return ARKLY_KINDS.has(kind) ? kind : null;
}
export const FILE_LIMIT = { text: TEXT_MAX, docx: OFFICE_MAX, xlsx: OFFICE_MAX, pptx: OFFICE_MAX, bytes: 64 * 1024 * 1024 };

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

// bytes -> a read-only code view with Find, Go to and Wrap; the text size is by pinch (no A- / A+ buttons). Throws { notText: true } for
// binary data. chrome: { add(icon, title, fn) -> button } puts the three tools as icons in the title bar (Decision 443); without it they
// are chips above the text.
export async function mountTextFile(body, bytes, name, ui, chrome = null) {
  const text = new TextDecoder('utf-8').decode(bytes);
  const info = inspectText(text);
  if (info.binary) throw Object.assign(new Error(tfv('js.filesview.not_text')), { notText: true });
  body.replaceChildren();
  const wrap = el('div', 'ev-text-wrap');
  if (info.lossy) wrap.appendChild(el('div', 'ev-banner', tfv('js.filesview.garbled')));
  const bar = el('div', 'ev-tools'), host = el('div', 'ev-code');
  if (chrome) wrap.append(host); else wrap.append(bar, host);
  body.appendChild(wrap);
  const { createCodeEditor } = await import('./codeeditor.js');
  const ed = createCodeEditor({ parent: host, text, name, editable: false, ui, onChange: () => ui.onActivity() });
  if (ed.setEditing) ed.setEditing(false, false);
  const tool = (icon, label, title, fn) => {
    let b;
    if (chrome) b = chrome.add(icon, title, (x) => { ui.onActivity(); fn(x); });
    else { b = el('button', 'ev-tool', label); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.onclick = () => { ui.onActivity(); fn(b); }; bar.appendChild(b); }
    return b;
  };
  const fb = tool('search', tfv('js.filesview.find'), tfv('js.filesview.find'), (b) => b.classList.toggle('on', ed.find()));
  const gb = tool('goto', tfv('js.filesview.goto'), tfv('js.filesview.goto_title'), () => ed.goTo());
  const w = tool('wrap', tfv('js.filesview.wrap'), tfv('js.filesview.wrap_title'), (b) => b.classList.toggle('on', ed.toggleWrap()));
  w.classList.toggle('on', ed.isWrapped());
  const unpinch = attachTextPinch(host, ed);
  // Markdown and HTML also open rendered, behind a switch (Decision 466); the source tools are hidden while it shows
  let rnd = null;
  if (/\.(md|markdown|mdown|html?|xhtml|rtf)$/i.test(name)) {
    try {
      const { mountRender } = await import('./textrender.js');
      rnd = mountRender({ wrap, host, name, ui, getText: () => text, addTool: (icon, title, fn) => tool(icon, tfv('js.filesview.rendered'), title, () => fn()), onSwap: (on) => { for (const b of [fb, gb, w]) b.classList.toggle('hidden', on); } });
    } catch { /* the source view stays */ }
  }
  return { destroy() { if (rnd) rnd.destroy(); unpinch(); ed.destroy(); } };
}

// bytes -> the byte view: size, a guess at the type from the first bytes, a hex dump of the start (Decision 467). For a file with no viewer or one that is not text.
export async function mountBytesFile(body, bytes, name, ui) {
  const { mountBytes, HEAD_MAX } = await import('./bytesview.js');
  return mountBytes(body, { name, size: bytes.length, head: bytes.subarray(0, HEAD_MAX), ui });
}

// A blob URL of the decrypted audio, played with the phone's own controls; paused when the app is not in front.
export function mountAudioFile(body, url, name, ui) {
  body.replaceChildren();
  const box = el('div', 'ev-media ev-audio');
  box.appendChild(el('div', 'ev-audio-name', name));
  const m = el('audio'); m.controls = true; m.preload = 'metadata';
  box.appendChild(m); body.appendChild(box);
  let last = 0;
  m.addEventListener('timeupdate', () => { const now = Date.now(); if (now - last > 20000) { last = now; ui.onActivity(); } }); // keeps the auto-lock timer from firing mid-play
  m.addEventListener('error', () => { box.replaceChildren(el('p', 'ev-media-msg', tfv('js.filesview.cannot_play'))); });
  const onVisible = () => { if (document.hidden) m.pause(); };
  document.addEventListener('visibilitychange', onVisible);
  m.src = url;
  return { destroy() { document.removeEventListener('visibilitychange', onVisible); m.pause(); m.removeAttribute('src'); m.load(); } };
}

// docx, xlsx or pptx bytes -> the Office view. The toolbar sits behind a menu: toggleMenu() shows and hides it.
// ctx: { ui, toast, edit ({ save, saveCopy, reload } for a docx or odt that can be edited), setCount(text), openWith() }. Throws an OfficeError (message fit to show) or any other error.
export async function mountOfficeFile(body, kind, bytes, ctx) {
  // an EPUB arrives under the Document kind and has its own reader (Decision 472)
  const book = kind === 'docx' ? await import('./epubview.js') : null;
  const epub = book && book.isEpub(bytes);
  const { mountOffice } = epub ? { mountOffice: null } : await import('./office-render.js');
  body.replaceChildren();
  const host = el('div', 'eo-host');
  body.appendChild(host);
  if (epub) { const r = book.mountEpub(host, bytes, { ui: ctx.ui, openWith: ctx.openWith }); return { toggleMenu: r.toggleMenu, destroy: r.destroy }; }
  host.addEventListener('pointerdown', (e) => { if (host.classList.contains('eo-menu-open') && !e.target.closest('.eo-bar')) host.classList.remove('eo-menu-open'); });
  const mounted = mountOffice(kind, bytes, host, { ui: ctx.ui, toast: ctx.toast, edit: ctx.edit || null, startEdit: !!ctx.startEdit, setCount: ctx.setCount, onChrome: () => {}, openWith: ctx.openWith, pdfCopy: ctx.pdfCopy });
  // dirty, confirmLeave and saveNow are the editor's (Decision 484); with no editor they report no changes
  return { toggleMenu: () => host.classList.toggle('eo-menu-open'), closeTop: () => !!(mounted.closeTop && mounted.closeTop()), dirty: () => !!(mounted.dirty && mounted.dirty()), confirmLeave: () => mounted.confirmLeave(), saveNow: () => mounted.saveNow(), destroy() { mounted.destroy(); } };
}
