// explorer-view.js — built-in viewers of the File explorer (Decision 211): text (view and edit, saved back to the file),
// image, PDF (reading tools only), audio, video, and docx, xlsx and pptx (view only, Decision 226). Files are read where they are; nothing is copied, stored or sent
// anywhere, and no database row is written. The screen's own lock rules apply: destroy() runs on an app or Vault lock.

import { chromeOnScroll } from './chrome-scroll.js';
import { attachTextPinch } from './textpinch.js';
import { Filesystem, Encoding } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';
import { t as tev } from './i18n.js';

export const VIEW_KINDS = ['text', 'image', 'pdf', 'audio', 'video', 'docx', 'xlsx', 'pptx', 'bytes'];
export const TEXT_MAX = 10 * 1024 * 1024; // larger text goes to another app; the whole file is read into memory
export const TEXT_EDIT_MAX = 2 * 1024 * 1024; // above this a text file opens for reading only: the saved copy would travel whole through the file plugin, untested at that size
export const PDF_MAX = 150 * 1024 * 1024; // the whole file is held in memory while it is open
export const OFFICE_MAX = 50 * 1024 * 1024; // same reason; docx, xlsx and pptx are unpacked in memory

// Binary data (a NUL) is not text. U+FFFD means invalid bytes were replaced on reading: saving would write the
// replacements back, so such a file opens read-only.
export function inspectText(text) {
  if (text.includes('\u0000')) return { binary: true, lossy: false, crlf: false };
  return { binary: false, lossy: text.includes('\uFFFD'), crlf: text.includes('\r\n') };
}
// A textarea reports every line break as LF; a file that used CRLF is written back with CRLF.
export const restoreEol = (value, crlf) => (crlf ? value.replace(/\r?\n/g, '\r\n') : value);
// Capacitor's local server streams a file:// path with range support, so large media is not read into memory.
export const mediaSrc = (uri) => Capacitor.convertFileSrc(uri);

const escv = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const errText = (e) => (e && e.message ? `: ${e.message}` : '.');

// file: { name, path, size }. ctx: { kind, siblings (images of the folder, in listing order), toUri(path),
// ui { askYesNo, askText, attachZoomPan, onActivity }, toast, external(file, chooser), isVault, onClose({ changed }) }.
// Returns { back, destroy }; back() asks before dropping unsaved text and closes an open PDF tool first.
// 'a.pdf' + 'marked' -> 'a (marked).pdf'
export const copyName = (name, suffix) => `${name.replace(/\.pdf$/i, '')} (${suffix}).pdf`;
const bytesToB64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };

export function openFileViewer(file, ctx) {
  const { siblings = [], toUri, ui, toast, external, leaving = () => {}, isVault = false, readOnly = false, onClose = () => {} } = ctx;
  const $ = (id) => document.getElementById(id);
  const root = $('explorer-viewer'), body = $('ev-body'), titleEl = $('ev-title'), countEl = $('ev-count');
  const saveBtn = $('ev-save-btn'), openBtn = $('ev-open-btn');
  let current = file, token = 0, closed = false, changed = false;
  let editNext = false; // a copy just made in the new format opens in the editor (Decision 506)
  let guard = async () => true; // resolves false when Back must not leave yet
  let cleanup = () => {};
  let textFull = false; let textBtns = []; let stopPinch = () => {};
  let fullOpen = false; let menuBtn = null; let chromeHidden = false; let stopScroll = () => {};
  const header = root.querySelector('.editor-bar');
  const closeMenus = () => { body.classList.remove('pdf-menu-open'); const h = body.querySelector('.eo-host'); if (h) h.classList.remove('eo-menu-open'); };
  // Office files and PDFs get the whole screen. The title bar floats over the file and the body's top margin makes room for it.
  // Folding changes that margin once and slides the body from where it was, so the file glides instead of resizing frame by frame.
  let glideTimer = 0;
  function glide(hidden) {
    const h = header.offsetHeight; clearTimeout(glideTimer);
    body.style.transition = 'none'; body.style.marginTop = hidden ? '0px' : `${h}px`; body.style.transform = `translateY(${hidden ? h : -h}px)`;
    void body.offsetHeight;
    body.style.transition = 'transform .22s ease'; body.style.transform = 'translateY(0)';
    // a transform left on the body would become the frame of full-screen children (the slide show), so it is cleared when the slide ends
    glideTimer = setTimeout(() => { body.style.transition = ''; body.style.transform = ''; }, 260);
  }
  function setChrome(hidden) {
    if (!header || !fullOpen || hidden === chromeHidden) return;
    chromeHidden = hidden; header.classList.toggle('ev-head-hidden', hidden); glide(hidden);
  }
  function enterFull(toggleMenu) {
    fullOpen = true; root.classList.add('ev-full'); document.body.classList.add('ev-full');
    body.style.marginTop = `${header.offsetHeight}px`;
    menuBtn = el('button', 'icon-btn ev-menu-btn'); menuBtn.type = 'button'; menuBtn.setAttribute('aria-label', tev('js.explorerview.menu')); menuBtn.title = tev('js.explorerview.menu');
    const ns = 'http://www.w3.org/2000/svg'; const dots = document.createElementNS(ns, 'svg'); dots.setAttribute('class', 'ic'); dots.setAttribute('viewBox', '0 0 24 24'); dots.setAttribute('aria-hidden', 'true');
    for (const cy of [5, 12, 19]) { const c = document.createElementNS(ns, 'circle'); c.setAttribute('cx', '12'); c.setAttribute('cy', String(cy)); c.setAttribute('r', '2'); c.setAttribute('fill', 'currentColor'); c.setAttribute('stroke', 'none'); dots.appendChild(c); }
    menuBtn.appendChild(dots); openBtn.before(menuBtn);
    menuBtn.onclick = () => { setChrome(false); toggleMenu(); };
  }
  function leaveFull() {
    if (!fullOpen) return;
    stopScroll(); stopScroll = () => {}; closeMenus(); clearTimeout(glideTimer);
    fullOpen = false; chromeHidden = false; header.classList.remove('ev-head-hidden');
    body.style.marginTop = ''; body.style.transform = ''; body.style.transition = ''; body.classList.remove('pdf-full');
    if (menuBtn) { menuBtn.remove(); menuBtn = null; }
    root.classList.remove('ev-full'); document.body.classList.remove('ev-full');
  }
  // The text view uses the slim see-through title bar of the other full views (Decision 445): its tools are icons in the bar and two fingers
  // change the text size. The text starts below the bar and scrolls under it (`--ev-text-top`, the bar's height).
  function enterText() {
    textFull = true; root.classList.add('ev-full', 'ev-text'); document.body.classList.add('ev-full');
    root.style.setProperty('--ev-text-top', `${header.offsetHeight}px`);
  }
  function leaveText() {
    if (!textFull) return;
    textFull = false; stopPinch(); stopPinch = () => {};
    textBtns.forEach((b) => b.remove()); textBtns = [];
    root.classList.remove('ev-full', 'ev-text'); document.body.classList.remove('ev-full'); root.style.removeProperty('--ev-text-top');
    openBtn.classList.remove('hidden');
  }
  const iconBtn = (icon, title, fn) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'icon-btn ev-ibtn'; b.title = title; b.setAttribute('aria-label', title);
    b.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-${icon}"/></svg>`;
    b.onclick = fn; saveBtn.before(b); textBtns.push(b); return b;
  };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const note = (text) => { body.replaceChildren(); const b = el('div', 'pdf-msg'); b.appendChild(el('p', '', text)); body.appendChild(b); };
  const reset = () => {
    try { cleanup(); } catch { /* a teardown must not block the next file */ }
    cleanup = () => {}; guard = async () => true;
    leaveFull(); leaveText();
    token++;
    saveBtn.classList.add('hidden'); saveBtn.disabled = true; saveBtn.onclick = null;
    countEl.textContent = '';
    body.replaceChildren();
  };

  // ---- Text ----
  // pre: the text already read, when a binary file is opened anyway (Decision 294)
  async function showText(f, mine, force = false, pre = null) {
    if (f.size > TEXT_MAX) { note(tev('js.explorerview.file_too_large')); return; }
    let data = pre;
    if (data === null) {
      note(tev('js.explorerview.loading'));
      try { ({ data } = await Filesystem.readFile({ path: toUri(f.path), encoding: Encoding.UTF8 })); }
      catch (e) { if (mine === token) note(tev('js.explorerview.read_failed', { detail: errText(e) })); return; }
      if (mine !== token || closed) return;
    }
    const text = typeof data === 'string' ? data : '';
    const info = inspectText(text);
    if (info.binary && !force) { // say so, then let the person choose
      note(tev('js.explorerview.not_text'));
      const row = el('div', 'ev-choice');
      const mk = (label, fn, on) => { const b = el('button', on ? 'ev-tool on' : 'ev-tool', label); b.type = 'button'; b.onclick = fn; row.appendChild(b); };
      mk(tev('js.explorerview.open_in_editor'), () => { if (mine === token && !closed) showText(f, mine, true, text); }, true);
      mk(tev('js.explorerview.view_bytes'), () => { if (mine === token && !closed) showBytes(f, mine); });
      mk(tev('js.explorerview.other_apps'), () => { if (!closed) external(f, true); });
      body.querySelector('.pdf-msg').appendChild(row);
      return;
    }
    body.replaceChildren();
    const wrap = el('div', 'ev-text-wrap');
    if (info.binary) wrap.appendChild(el('div', 'ev-banner', tev('js.explorerview.banner_binary')));
    else if (info.lossy) wrap.appendChild(el('div', 'ev-banner', tev('js.explorerview.banner_lossy')));
    const big = f.size > TEXT_EDIT_MAX;
    const editable = !info.binary && !info.lossy && !readOnly && !big; // readOnly: a copy taken out of an archive; saving would be lost
    if (readOnly && !info.lossy && !info.binary) wrap.appendChild(el('div', 'ev-banner', tev('js.explorerview.banner_archive')));
    else if (big && !info.lossy && !info.binary) wrap.appendChild(el('div', 'ev-banner', tev('js.explorerview.banner_big')));
    const host = el('div', 'ev-code');
    wrap.append(host); body.appendChild(wrap);
    let ed, make;
    try { ({ createCodeEditor: make } = await import('./codeeditor.js')); }
    catch (e) { if (mine === token) note(tev('js.explorerview.editor_not_loaded', { detail: errText(e) })); return; }
    if (mine !== token || closed) return;
    enterText();
    let saving = false;
    const sync = () => {
      const dirty = ed.isDirty();
      saveBtn.disabled = !dirty || saving; undoBtn.disabled = !ed.canUndo(); redoBtn.disabled = !ed.canRedo();
      ui.onActivity();
    };
    ed = make({ parent: host, text, name: f.name, editable, ui, onChange: sync });
    const undoBtn = iconBtn('undo', tev('js.explorerview.undo'), () => { ed.undo(); sync(); }); const redoBtn = iconBtn('redo', tev('js.explorerview.redo'), () => { ed.redo(); sync(); });
    const editBtn = editable ? iconBtn('edit', tev('js.explorerview.edit_file'), () => setEdit(!ed.isEditing())) : null;
    const findBtn = iconBtn('search', tev('js.explorerview.find_replace'), () => { ui.onActivity(); findBtn.classList.toggle('on', ed.find()); }); // a second tap closes it
    const gotoBtn = iconBtn('goto', tev('js.explorerview.go_to_line'), () => { ui.onActivity(); ed.goTo(); });
    const wrapBtn = iconBtn('wrap', tev('js.explorerview.wrap_lines'), () => { ui.onActivity(); wrapBtn.classList.toggle('on', ed.toggleWrap()); });
    wrapBtn.classList.toggle('on', ed.isWrapped());
    stopPinch = attachTextPinch(host, ed);
    // Markdown and HTML also open rendered, behind a switch (Decision 466); the source tools are hidden while it shows
    let rnd = null;
    if (/\.(md|markdown|mdown|html?|xhtml|rtf)$/i.test(f.name)) {
      try {
        const { mountRender } = await import('./textrender.js');
        if (mine !== token || closed) { ed.destroy(); return; }
        rnd = mountRender({ wrap, host, name: f.name, ui, getText: () => ed.getValue(), addTool: (icon, title, fn) => iconBtn(icon, title, fn),
          onSwap: (on) => {
            for (const b of [findBtn, gotoBtn, wrapBtn, editBtn]) if (b) b.classList.toggle('hidden', on);
            if (on) { undoBtn.classList.add('hidden'); redoBtn.classList.add('hidden'); } else setEdit(ed.isEditing());
          } });
      } catch { /* the source view stays */ }
    }
    function setEdit(v) {
      ed.setEditing(v);
      if (editBtn) {
        editBtn.title = v ? tev('js.explorerview.done_editing') : tev('js.explorerview.edit_file'); editBtn.setAttribute('aria-label', editBtn.title);
        editBtn.querySelector('use').setAttribute('href', v ? '#i-check' : '#i-edit'); editBtn.classList.toggle('on', v);
      }
      undoBtn.classList.toggle('hidden', !v); redoBtn.classList.toggle('hidden', !v);
      saveBtn.classList.toggle('hidden', !v); openBtn.classList.toggle('hidden', v); // room for the tools while editing
      sync();
    }
    setEdit(false);
    if (editable) {
      saveBtn.onclick = async () => {
        if (saving || !ed.isDirty()) return;
        saving = true; saveBtn.disabled = true;
        const value = ed.getValue();
        try {
          await Filesystem.writeFile({ path: toUri(f.path), data: restoreEol(value, info.crlf), encoding: Encoding.UTF8 });
          ed.markClean(); changed = true; toast(tev('js.explorerview.saved'));
        } catch (e) { toast(tev('js.explorerview.save_failed', { detail: errText(e) })); }
        saving = false; sync();
      };
      guard = async () => !ed.isDirty() || ui.askYesNo({ title: tev('js.explorerview.discard_title'), text: tev('js.explorerview.discard_text'), yes: tev('js.explorerview.discard_yes'), no: tev('js.explorerview.discard_no') });
    }
    cleanup = () => { if (rnd) rnd.destroy(); ed.destroy(); };
  }

  // ---- Image ----
  function showImage(f) {
    const list = siblings.length ? siblings : [f];
    let index = Math.max(0, list.findIndex((s) => s.path === f.path));
    body.innerHTML = `<div class="img-stage"><img class="img-full" alt="" draggable="false"><div class="img-loading">${escv(tev('js.explorerview.loading'))}</div></div>`;
    const stage = body.querySelector('.img-stage'), img = body.querySelector('.img-full'), loading = body.querySelector('.img-loading');
    if (list.length > 1) countEl.textContent = `${index + 1}/${list.length}`;
    img.alt = f.name;
    img.onload = () => loading.remove();
    img.onerror = () => { loading.textContent = tev('js.explorerview.image_failed'); };
    img.src = mediaSrc(toUri(f.path));
    const go = (step) => { const n = index + step; if (n < 0 || n >= list.length) { zoom.reset(); return; } ui.onActivity(); show(list[n]); };
    const zoom = ui.attachZoomPan(stage, img, { onSwipe: list.length > 1 ? go : null, onActivity: ui.onActivity });
    cleanup = () => { img.onload = img.onerror = null; img.removeAttribute('src'); zoom.destroy(); };
  }

  // ---- PDF ----
  async function showPdf(f, mine) {
    if (f.size > PDF_MAX) { note(tev('js.explorerview.pdf_too_large')); return; }
    body.innerHTML = `<div class="pdf-scroll"><div class="pdf-msg">${escv(tev('js.explorerview.loading'))}</div></div>`;
    const scroll = body.querySelector('.pdf-scroll');
    body.classList.add('pdf-full');
    enterFull(() => {});
    if (menuBtn) menuBtn.classList.add('hidden'); // the tools are always at hand: a tap on the page folds or brings them back, as in Home and Vault (Decision 362)
    let view = null, tools = null, chrome = null;
    cleanup = () => { if (tools) { tools.destroy(); tools = null; } if (chrome) { chrome.destroy(); chrome = null; } if (view) { view.destroy(); view = null; } };
    guard = async () => !(tools && await tools.closeTop());
    try {
      const res = await fetch(mediaSrc(toUri(f.path)));
      if (!res.ok) throw new Error(tev('js.explorerview.file_unreadable'));
      const bytes = new Uint8Array(await res.arrayBuffer());
      const { createPdfView } = await import('./pdfviewer.js');
      const next = await createPdfView(scroll, bytes, {
        onActivity: ui.onActivity,
        askPassword: (wasWrong) => ui.askText({ title: wasWrong ? tev('js.explorerview.wrong_password') : tev('js.explorerview.password_needed'), text: tev('js.explorerview.pdf_protected'), password: true, ok: tev('js.explorerview.open'), isVault }),
        onPage: (n) => { if (view) countEl.textContent = `${n}/${view.pageCount}`; }
      });
      if (mine !== token || closed) { next.destroy(); return; }
      view = next;
      countEl.textContent = `1/${view.pageCount}`;
      const { mountPdfChrome } = await import('./pdfchrome.js');
      if (mine !== token || closed) return;
      chrome = mountPdfChrome(body, scroll, { onActivity: ui.onActivity });
      const { mountPdfTools } = await import('./pdftools.js');
      if (mine !== token || closed) return;
      tools = mountPdfTools(body, view, { onActivity: ui.onActivity });
      // Edit and Edit pages (Decisions 166, 167, 362) save a new PDF next to this one, or write over it. Zoom is by pinch. Open with is the title bar's button.
      const dir = f.path.slice(0, f.path.lastIndexOf('/'));
      const pdfCtx = {
        isVault, onActivity: ui.onActivity, askText: ui.askText, askYesNo: ui.askYesNo, toast, saveButton: saveBtn,
        pickImage: () => new Promise((resolve) => {
          const input = document.createElement('input');
          input.type = 'file'; input.accept = 'image/*';
          input.onchange = async () => { const p = input.files && input.files[0]; resolve(p ? new Uint8Array(await p.arrayBuffer()) : null); };
          input.addEventListener('cancel', () => resolve(null));
          leaving(); input.click();
        }),
        closeViewer: () => { destroy(); },
        loadBytes: async () => { const r = await fetch(mediaSrc(toUri(f.path))); if (!r.ok) throw new Error(tev('js.explorerview.file_unreadable')); return new Uint8Array(await r.arrayBuffer()); },
        save: async (bytes, { replace = false, suffix = 'marked' } = {}) => {
          let name = f.name; let path = f.path;
          if (!replace) {
            name = copyName(f.name, suffix); path = `${dir}/${name}`;
            for (let n = 2; n < 100; n++) { // never over an existing file
              try { await Filesystem.stat({ path: toUri(path) }); } catch { break; }
              name = copyName(f.name, `${suffix} ${n}`); path = `${dir}/${name}`;
            }
          }
          await Filesystem.writeFile({ path: toUri(path), data: bytesToB64(bytes) });
          changed = true;
          return name;
        }
      };
      try { // mark-up is an extra: if it cannot load, the reading tools stay
        const base = tools; const { mountMarkup } = await import('./pdfmark-ui.js');
        if (mine !== token || closed) return;
        const mk = mountMarkup(body, view, pdfCtx);
        tools = { closeTop: async () => (await mk.closeTop()) || base.closeTop(), destroy: () => { mk.destroy(); base.destroy(); } };
      } catch { /* reading tools only */ }
      try { // page tools are an extra too
        const base = tools; const { mountPageTools } = await import('./pdfpages-ui.js');
        if (mine !== token || closed) return;
        const pg = mountPageTools(body, view, { ...pdfCtx, save: (bytes, { suffix }) => pdfCtx.save(bytes, { replace: false, suffix }) });
        tools = { closeTop: async () => (await pg.closeTop()) || base.closeTop(), destroy: () => { pg.destroy(); base.destroy(); } };
      } catch { /* tools so far only */ }
    } catch (err) {
      if (mine !== token) return;
      const msg = err && err.name === 'PasswordException' ? err.message : tev('js.explorerview.pdf_cannot_show');
      scroll.replaceChildren(); const b = el('div', 'pdf-msg'); b.appendChild(el('p', '', msg)); scroll.appendChild(b);
    }
  }

  // ---- Office documents (view only) ----
  async function showOffice(f, kind, mine) {
    if (f.size > OFFICE_MAX) { note(tev('js.explorerview.file_too_large')); return; }
    note(tev('js.explorerview.loading'));
    let mounted = null;
    cleanup = () => { if (mounted) { mounted.destroy(); mounted = null; } };
    try {
      const res = await fetch(mediaSrc(toUri(f.path)));
      if (!res.ok) throw new Error(tev('js.explorerview.file_unreadable'));
      const bytes = new Uint8Array(await res.arrayBuffer());
      // an EPUB arrives under the Document kind and has its own reader (Decision 472)
      const book = kind === 'docx' ? await import('./epubview.js') : null;
      if (book && book.isEpub(bytes)) {
        if (mine !== token || closed) return;
        body.replaceChildren();
        const host = el('div', 'eo-host');
        body.appendChild(host);
        mounted = book.mountEpub(host, bytes, { ui, openWith: () => { if (!closed) external(current, true); } });
        enterFull(() => mounted && mounted.toggleMenu());
        return;
      }
      const { mountOffice } = await import('./office-render.js');
      if (mine !== token || closed) return;
      body.replaceChildren();
      const host = el('div', 'eo-host');
      body.appendChild(host);
      enterFull(() => host.classList.toggle('eo-menu-open'));
      host.addEventListener('pointerdown', (e) => { if (host.classList.contains('eo-menu-open') && !e.target.closest('.eo-bar')) host.classList.remove('eo-menu-open'); });
      const dir = f.path.slice(0, f.path.lastIndexOf('/'));
      const canEdit = (kind === 'docx' || (kind === 'xlsx' && /\.(xlsx|ods)$/i.test(f.name)) || (kind === 'pptx' && /\.(pptx|odp)$/i.test(f.name))) && !readOnly && !isVault; // Decision 474: Save replaces the file, Save as copy is written beside it
      const NEW_EXT = { doc: 'docx', xls: 'xlsx', ppt: 'pptx' }; // an old binary file: Edit makes a copy beside it in the new format (Decisions 471 and 506)
      const convertExt = !readOnly && !isVault ? NEW_EXT[((f.name.match(/\.([^.]+)$/) || [])[1] || '').toLowerCase()] || null : null;
      const startEdit = editNext; editNext = false;
      const convert = !convertExt ? null : {
        ext: convertExt,
        save: async (out) => { // same name, new ending, a number when taken; never over an existing file
          const stem = f.name.replace(/\.[^.]+$/, ''); let name = `${stem}.${convertExt}`; let path = `${dir}/${name}`;
          for (let n = 2; n < 100; n++) { try { await Filesystem.stat({ path: toUri(path) }); } catch { break; } name = `${stem} (${n}).${convertExt}`; path = `${dir}/${name}`; }
          await Filesystem.writeFile({ path: toUri(path), data: bytesToB64(out) }); changed = true; toast(tev('js.explorerview.saved_as', { name }));
          if (closed) return;
          reset(); current = { ...f, name, path, size: out.length, officeKind: kind }; titleEl.textContent = name; editNext = true; showOffice(current, kind, token);
        }
      };
      mounted = mountOffice(kind, bytes, host, {
        toast, startEdit,
        edit: !canEdit && !convert ? null : {
          ...(convert ? { convert } : {}),
          save: async (out) => { await Filesystem.writeFile({ path: toUri(f.path), data: bytesToB64(out) }); changed = true; toast(tev('js.explorerview.saved')); },
          saveCopy: async (out) => {
            const ext = /\.odt$/i.test(f.name) ? 'odt' : /\.xlsx$/i.test(f.name) ? 'xlsx' : /\.ods$/i.test(f.name) ? 'ods' : /\.pptx$/i.test(f.name) ? 'pptx' : /\.odp$/i.test(f.name) ? 'odp' : 'docx'; const stem = f.name.replace(/\.(docx|odt|xlsx|ods|pptx|odp)$/i, ''); let name = `${stem} (copy).${ext}`; let path = `${dir}/${name}`;
            for (let n = 2; n < 100; n++) { try { await Filesystem.stat({ path: toUri(path) }); } catch { break; } name = `${stem} (copy ${n}).${ext}`; path = `${dir}/${name}`; } // never over an existing file
            await Filesystem.writeFile({ path: toUri(path), data: bytesToB64(out) }); changed = true; toast(tev('js.explorerview.saved_as', { name }));
          },
          reload: () => { if (!closed) show(current); }
        },
        ui, setCount: (t) => { if (mine === token) countEl.textContent = t; },
        onChrome: (h) => { if (h) closeMenus(); setChrome(h); },
        openWith: () => { if (!closed) external(current, true); }
      });
      if (canEdit) guard = async () => { // the leave check by the system Back
        if (!mounted || !mounted.dirty()) return true;
        const v = await mounted.confirmLeave();
        return v === 'discard' ? true : v === 'save' ? mounted.saveNow() : false;
      };
    } catch (err) {
      if (mine !== token) return;
      if (mounted) { mounted.destroy(); mounted = null; }
      note(err && err.office ? err.message : tev('js.explorerview.file_cannot_show'));
    }
  }

  // ---- Bytes (Decision 467) ----
  // Only the start is read: a range request, or the stream read up to the cap and then cancelled, so a large file is never held whole.
  async function showBytes(f, mine) {
    body.replaceChildren(); body.appendChild(el('div', 'pdf-msg', tev('js.explorerview.loading')));
    try {
      const { mountBytes, HEAD_MAX } = await import('./bytesview.js');
      const res = await fetch(mediaSrc(toUri(f.path)), { headers: { Range: `bytes=0-${HEAD_MAX - 1}` } });
      if (!res.ok) throw new Error(tev('js.explorerview.file_unreadable'));
      let head;
      if (res.body && res.body.getReader) {
        const rd = res.body.getReader(); const parts = []; let n = 0;
        while (n < HEAD_MAX) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; }
        try { await rd.cancel(); } catch { /* already done */ }
        head = new Uint8Array(Math.min(n, HEAD_MAX)); let o = 0;
        for (const p of parts) { const take = p.subarray(0, Math.min(p.length, head.length - o)); head.set(take, o); o += take.length; if (o >= head.length) break; }
      } else head = new Uint8Array(await res.arrayBuffer()).subarray(0, HEAD_MAX);
      if (mine !== token || closed) return;
      const m = mountBytes(body, { name: f.name, size: f.size, head, ui });
      cleanup = () => { m.destroy(); };
    } catch (e) { if (mine === token) note(tev('js.explorerview.read_failed', { detail: errText(e) })); }
  }

  // ---- Audio and video ----
  function showMedia(f, kind) {
    const box = el('div', kind === 'video' ? 'ev-media' : 'ev-media ev-audio');
    if (kind === 'audio') box.appendChild(el('div', 'ev-audio-name', f.name));
    const m = el(kind); // <audio> or <video>
    m.controls = true; m.preload = 'metadata';
    if (kind === 'video') m.setAttribute('playsinline', '');
    box.appendChild(m); body.appendChild(box);
    let last = 0;
    m.addEventListener('timeupdate', () => { const now = Date.now(); if (now - last > 20000) { last = now; ui.onActivity(); } }); // keeps the auto-lock timer from firing mid-play
    m.addEventListener('error', () => { box.replaceChildren(el('p', 'ev-media-msg', tev('js.explorerview.media_failed'))); });
    const onVisible = () => { if (document.hidden) m.pause(); }; // nothing keeps playing behind a lock
    document.addEventListener('visibilitychange', onVisible);
    m.src = mediaSrc(toUri(f.path));
    cleanup = () => { document.removeEventListener('visibilitychange', onVisible); m.pause(); m.removeAttribute('src'); m.load(); };
  }

  function show(f) {
    reset();
    current = f;
    titleEl.textContent = f.name;
    const kind = f === file ? ctx.kind : f.officeKind || 'image'; // only images are stepped through; a copy made from an old file keeps its own kind (Decision 506)
    const mine = token;
    if (kind === 'text') showText(f, mine);
    else if (kind === 'image') showImage(f);
    else if (kind === 'pdf') showPdf(f, mine);
    else if (kind === 'docx' || kind === 'xlsx' || kind === 'pptx') showOffice(f, kind, mine);
    else if (kind === 'bytes') showBytes(f, mine);
    else showMedia(f, kind);
  }

  function destroy() {
    if (closed) return;
    closed = true;
    reset();
    root.classList.add('hidden');
    $('ev-back-btn').onclick = null; openBtn.onclick = null;
    onClose({ changed });
  }
  async function back() {
    if (closed) return;
    if (!(await guard())) return;
    destroy();
  }

  $('ev-back-btn').onclick = back;
  openBtn.onclick = () => { if (!closed) external(current, fullOpen); }; // an office file or PDF: always the list of apps to choose from
  root.classList.remove('hidden');
  show(file);
  return { back, destroy };
}
