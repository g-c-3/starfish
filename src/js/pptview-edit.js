// pptview-edit.js — the pptx and odp editor view (Phase 121 steps 2 and 3, Decisions 498 and 499). Registered in office-render.js, loaded on the first Edit.
// While editing, a tap on a text shape of the slide opens a sheet to change its text; the Tools list the shapes (an empty placeholder too),
// edit the notes, change the text of a table cell (Decision 501), add a text box (Decision 502), add a picture from the phone (Decision 503), move and resize a shape or picture by touch (Decision 504), and add, duplicate, move and delete slides. pptxedit.js writes the file; after each change the viewer reads the changed
// file again and draws the slide.
import { openPptx } from './pptxedit.js';
import { openOdp } from './odpedit.js';
import { openSheet } from './sheet.js';
import { pickFromPhone } from './docview-edit.js';
import { readPptx } from './office-read.js';
import { readOdp, odfKind } from './office-odf.js';
import { t as tpv } from './i18n.js';

const IC_TEXT = '<path d="M5 6h14M12 6v13M9 19h6"/>';
const IC_LIST = '<path d="M5 7h2M10 7h9M5 12h2M10 12h9M5 17h2M10 17h9"/>';
const IC_TABLE = '<path d="M4 5h16v14H4zM4 10h16M4 15h16M10 5v14M15 5v14"/>';
const IC_BOX = '<path d="M4 6h16v12H4zM9 11h6M12 11v4"/>';
const IC_PIC = '<path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01"/>';
const IC_MOVE = '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>';
const IC_NOTE = '<path d="M6 4h9l3 3v13H6zM9 11h6M9 15h6"/>';
const IC_ADD = '<path d="M5 5h14v14H5zM12 9v6M9 12h6"/>';
const IC_COPY = '<path d="M8 8h11v11H8zM5 16V5h11"/>';
const IC_UP = '<path d="M12 19V6M7 11l5-5 5 5"/>';
const IC_DOWN = '<path d="M12 5v13M7 13l5 5 5-5"/>';
const IC_DEL = '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const snippet = (t) => { const s = String(t).replace(/\s+/g, ' ').trim(); return s.length > 44 ? `${s.slice(0, 43)}…` : s || tpv('js.pptviewedit.empty'); };

// stage: the element that holds the drawn slide; model: the reader's presentation; cur(): the slide on view;
// setModel(model, index): the viewer draws the new model at a slide; onDirty(): the shell is told to refresh its buttons
export function mountEditor({ stage, host, model: model0, cur, setModel, bytes, toast = () => {}, onActivity = () => {}, onDirty = () => {}, pickImage = null }) {
  const pick = pickImage || pickFromPhone;
  let model = model0;
  const odp = odfKind(bytes) === 'presentation';
  const eng = odp ? openOdp(bytes) : openPptx(bytes); // throws an office error for a file that is not a valid presentation
  const read = odp ? readOdp : readPptx;
  let editing = false; let isDirty = false; let was = false; let dlg = null; let told = false;
  const dirty = () => { isDirty = true; was = true; onDirty(); };

  // a change is written to the file, then drawn from the file; next(result) is the slide to show
  const redraw = (fn, next) => {
    let out;
    try { out = fn(); } catch (e) { toast(e && e.message ? e.message : tpv('js.pptviewedit.change_failed')); return false; }
    dirty();
    try { model = read(eng.toBytes()); setModel(model, next(out)); } catch (e) { toast(tpv('js.pptviewedit.change_not_shown')); }
    return true;
  };

  const closeDlg = () => { if (dlg && !dlg.closed) dlg.close(); dlg = null; };
  const buttons = (h, list) => {
    const row = el('div', 'eo-leave-row');
    for (const [label, cls, fn] of list) { const b = el('button', `eo-sh-btn ${cls}`.trim(), label); b.type = 'button'; b.onclick = () => { onActivity(); fn(); }; row.appendChild(b); }
    h.appendChild(row);
  };
  const sheet = (title, build) => { if (dlg && !dlg.closed) return; dlg = openSheet({ title, build, onClose: () => { dlg = null; } }); };

  const editText = (si, id) => {
    let sh; try { sh = eng.shapes(si).find((x) => x.id === String(id)); } catch (e) { toast(e.message); return; }
    if (!sh) { toast(tpv('js.pptviewedit.shape_missing')); return; }
    sheet(sh.name || tpv('js.pptviewedit.text'), (h, close) => {
      const ta = el('textarea', 'eo-cell-in'); ta.rows = 6; ta.value = sh.text; ta.setAttribute('aria-label', tpv('js.pptviewedit.shape_text_label')); ta.spellcheck = true;
      h.appendChild(ta);
      buttons(h, [
        [tpv('js.pptviewedit.set'), 'eo-sh-primary', () => { if (ta.value === sh.text || redraw(() => eng.setText(si, id, ta.value), () => si)) close(); }],
        [tpv('js.pptviewedit.position_size'), '', () => { close(); editBox(si, id, sh.name); }],
        [tpv('js.pptviewedit.cancel'), '', () => close()]
      ]);
      setTimeout(() => { if (ta.isConnected) ta.focus(); }, 80);
    });
  };
  // numbers in slide pixels (96 per inch); the slide is model.size wide and high where the file says
  const editBox = (si, id, name) => {
    let b; try { b = eng.box(si, id); } catch (e) { toast(e.message); return; }
    if (!b) { toast(tpv('js.pptviewedit.no_box')); return; }
    sheet(name ? tpv('js.pptviewedit.box_title', { name }) : tpv('js.pptviewedit.place_size'), (h, close) => {
      if (model.size) h.appendChild(el('p', 'eo-cell-note', tpv('js.pptviewedit.slide_size', { width: Math.round(model.size.w), height: Math.round(model.size.h) })));
      const fields = {};
      for (const [k, label] of [['x', tpv('js.pptviewedit.left')], ['y', tpv('js.pptviewedit.top')], ['w', tpv('js.pptviewedit.width')], ['h', tpv('js.pptviewedit.height')]]) {
        const lb = el('label', 'eo-cell-note', label); const inp = el('input', 'eo-cell-in'); inp.type = 'number'; inp.inputMode = 'decimal'; inp.step = '1'; inp.value = String(Math.round(b[k])); inp.setAttribute('aria-label', label);
        lb.appendChild(inp); h.appendChild(lb); fields[k] = inp;
      }
      buttons(h, [
        [tpv('js.pptviewedit.set'), 'eo-sh-primary', () => {
          const nb = {}; for (const k of ['x', 'y', 'w', 'h']) { const n = Number(fields[k].value); nb[k] = n === Math.round(b[k]) ? b[k] : n; } // a field left alone keeps the exact value
          if (['x', 'y', 'w', 'h'].every((k) => nb[k] === Math.round(b[k]))) { close(); return; }
          if (redraw(() => eng.setBox(si, id, nb), () => si)) close();
        }],
        [tpv('js.pptviewedit.cancel'), '', () => close()]
      ]);
    });
  };
  const listShapes = () => {
    if (!editing) return;
    const si = cur(); let list; try { list = eng.shapes(si); } catch (e) { toast(e.message); return; }
    if (!list.length) { toast(tpv('js.pptviewedit.no_text_shape')); return; }
    sheet(tpv('js.pptviewedit.text_on_slide'), (h, close) => {
      const col = el('div', 'eo-pick');
      for (const sh of list) { const b = el('button', 'eo-sh-btn', tpv('js.pptviewedit.shape_item', { name: sh.name || tpv('js.pptviewedit.text'), text: snippet(sh.text) })); b.type = 'button'; b.onclick = () => { onActivity(); close(); editText(si, sh.id); }; col.appendChild(b); }
      h.appendChild(col);
    });
  };
  // a table cell: pick the table, then the cell (a grid of buttons), then change its text
  const editCell = (si, tid, tname, r, c, start) => {
    sheet(tpv('js.pptviewedit.cell_title', { table: tname || tpv('js.pptviewedit.table'), row: r + 1, column: c + 1 }), (h, close) => {
      const ta = el('textarea', 'eo-cell-in'); ta.rows = 4; ta.value = start; ta.setAttribute('aria-label', tpv('js.pptviewedit.cell_text_label')); ta.spellcheck = true;
      h.appendChild(ta);
      buttons(h, [
        [tpv('js.pptviewedit.set'), 'eo-sh-primary', () => { if (ta.value === start || redraw(() => eng.setCell(si, tid, r, c, ta.value), () => si)) close(); }],
        [tpv('js.pptviewedit.cancel'), '', () => close()]
      ]);
      setTimeout(() => { if (ta.isConnected) ta.focus(); }, 80);
    });
  };
  const pickCell = (si, t) => {
    sheet(t.name || tpv('js.pptviewedit.table'), (h, close) => {
      h.appendChild(el('p', 'eo-cell-note', tpv('js.pptviewedit.tap_cell')));
      const wrap = el('div', 'eo-pick');
      t.rows.forEach((row, r) => row.forEach((cell, c) => {
        if (cell.covered) return;
        const b = el('button', 'eo-sh-btn', tpv('js.pptviewedit.cell_item', { row: r + 1, column: c + 1, text: snippet(cell.text) })); b.type = 'button';
        b.onclick = () => { onActivity(); close(); editCell(si, t.id, t.name, r, c, cell.text); };
        wrap.appendChild(b);
      }));
      h.appendChild(wrap);
    });
  };
  const listTables = () => {
    if (!editing) return;
    const si = cur(); let list; try { list = eng.tables(si); } catch (e) { toast(e.message); return; }
    if (!list.length) { toast(tpv('js.pptviewedit.no_table')); return; }
    if (list.length === 1) { pickCell(si, list[0]); return; }
    sheet(tpv('js.pptviewedit.tables_on_slide'), (h, close) => {
      const col = el('div', 'eo-pick');
      list.forEach((t, i) => { const b = el('button', 'eo-sh-btn', tpv('js.pptviewedit.table_rows', { name: t.name || tpv('js.pptviewedit.table_n', { number: i + 1 }), count: t.rows.length })); b.type = 'button'; b.onclick = () => { onActivity(); close(); pickCell(si, t); }; col.appendChild(b); });
      h.appendChild(col);
    });
  };
  const addBox = () => {
    if (!editing) return;
    const si = cur();
    sheet(tpv('js.pptviewedit.add_text_box'), (h, close) => {
      h.appendChild(el('p', 'eo-cell-note', tpv('js.pptviewedit.box_note')));
      const ta = el('textarea', 'eo-cell-in'); ta.rows = 4; ta.setAttribute('aria-label', tpv('js.pptviewedit.new_box_label')); ta.spellcheck = true; h.appendChild(ta);
      buttons(h, [
        [tpv('js.pptviewedit.add'), 'eo-sh-primary', () => { if (ta.value.trim() === '') { toast(tpv('js.pptviewedit.type_text')); return; } if (redraw(() => eng.addTextBox(si, ta.value), () => si)) close(); }],
        [tpv('js.pptviewedit.cancel'), '', () => close()]
      ]);
      setTimeout(() => { if (ta.isConnected) ta.focus(); }, 80);
    });
  };
  const addPic = async () => {
    if (!editing) return;
    const si = cur(); let img;
    try { img = await pick(); } catch (e) { toast(e && e.message ? e.message : tpv('js.pptviewedit.picture_unreadable')); return; }
    if (!img || !editing) return;
    redraw(() => eng.addPicture(si, img), () => si);
  };
  const editNotes = () => {
    if (!editing) return;
    const si = cur(); let start; try { start = eng.notes(si); } catch (e) { toast(e.message); return; }
    sheet(tpv('js.pptviewedit.notes'), (h, close) => {
      const ta = el('textarea', 'eo-cell-in'); ta.rows = 6; ta.value = start; ta.setAttribute('aria-label', tpv('js.pptviewedit.notes_label')); ta.spellcheck = true;
      h.appendChild(ta);
      buttons(h, [
        [tpv('js.pptviewedit.set'), 'eo-sh-primary', () => { if (ta.value === start || redraw(() => eng.setNotes(si, ta.value), () => si)) close(); }],
        [tpv('js.pptviewedit.cancel'), '', () => close()]
      ]);
      setTimeout(() => { if (ta.isConnected) ta.focus(); }, 80);
    });
  };
  const addSlide = () => {
    if (!editing) return;
    const names = eng.layouts(); if (!names.length) { toast(odp ? tpv('js.pptviewedit.no_masters') : tpv('js.pptviewedit.no_layouts')); return; }
    const si = cur();
    sheet(tpv('js.pptviewedit.add_a_slide'), (h, close) => {
      h.appendChild(el('p', 'eo-cell-note', tpv('js.pptviewedit.slide_goes_after')));
      const col = el('div', 'eo-pick');
      names.forEach((nm, i) => { const b = el('button', 'eo-sh-btn', nm); b.type = 'button'; b.onclick = () => { onActivity(); close(); redraw(() => eng.addSlide(i, si + 1), (p) => p); }; col.appendChild(b); });
      h.appendChild(col);
    });
  };
  const duplicate = () => { if (editing) redraw(() => eng.duplicateSlide(cur()), (p) => p); };
  const move = (by) => { if (!editing) return; const si = cur(); redraw(() => eng.moveSlide(si, si + by), (p) => p); };
  const remove = () => {
    if (!editing) return;
    const si = cur(); if (model.count < 2) { toast(tpv('js.pptviewedit.one_slide_least')); return; }
    sheet(tpv('js.pptviewedit.delete_title'), (h, close) => {
      h.appendChild(el('p', 'eo-cell-note', tpv('js.pptviewedit.delete_text')));
      buttons(h, [
        [tpv('js.pptviewedit.delete'), 'eo-sh-primary', () => { close(); redraw(() => eng.deleteSlide(si), () => Math.min(si, model.count - 1)); }],
        [tpv('js.pptviewedit.cancel'), '', () => close()]
      ]);
    });
  };

  const isText = (si, id) => { try { return eng.shapes(si).some((x) => x.id === String(id)); } catch { return false; } };

  // ---- move and resize by touch (Decision 504): a frame with four corner handles over the shape; the change is written on release ----
  const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const frame = el('div', 'eo-sel hidden'); for (const h of ['nw', 'ne', 'sw', 'se']) { const d = el('div', 'eo-h'); d.dataset.h = h; frame.appendChild(d); }
  let arrange = false; let selId = null; let drag = null; let hideT = 0;
  const scaleOf = (n) => { const w = n.offsetWidth; return w ? n.getBoundingClientRect().width / w || 1 : 1; };
  const placeFrame = (b) => { const st = frame.style; st.left = `${b.x}px`; st.top = `${b.y}px`; st.width = `${b.w}px`; st.height = `${b.h}px`; };
  const showFrame = (par, k, fresh) => {
    clearTimeout(hideT); par.appendChild(frame); frame.style.setProperty('--eo-k', String(k)); frame.style.setProperty('--eo-hs', `${28 / k}px`);
    frame.classList.remove('hidden', 'eo-sel-out');
    if (fresh) { frame.classList.remove('eo-sel-in'); void frame.offsetWidth; frame.classList.add('eo-sel-in'); }
  };
  const hideFrame = () => {
    selId = null; if (frame.classList.contains('hidden')) return;
    frame.classList.remove('eo-sel-in'); frame.classList.add('eo-sel-out'); clearTimeout(hideT);
    hideT = setTimeout(() => { frame.classList.add('hidden'); frame.classList.remove('eo-sel-out'); }, reduceMotion() ? 0 : 180);
  };
  const select = (n) => {
    if (/rotate/.test(n.style.transform || '')) { toast(tpv('js.pptviewedit.rotated')); return; }
    const par = n.parentNode; const st = n.style;
    const fresh = !frame.isConnected || frame.classList.contains('hidden') || frame.classList.contains('eo-sel-out');
    placeFrame({ x: parseFloat(st.left) || 0, y: parseFloat(st.top) || 0, w: parseFloat(st.width) || 0, h: parseFloat(st.height) || 0 });
    frame.style.transform = st.transform || ''; selId = n.dataset.sid; showFrame(par, scaleOf(par), fresh);
  };
  const reselect = (id) => { const n = stage.querySelector(`[data-sid="${id}"]`); if (n) select(n); else hideFrame(); };
  const toggleArrange = () => {
    if (!editing) return;
    arrange = !arrange; stage.classList.toggle('eo-parr', arrange);
    if (arrange) toast(tpv('js.pptviewedit.arrange_hint')); else hideFrame();
    onDirty();
  };
  const nbOf = (d, dx, dy) => {
    const { x, y, w, h } = d.o; const m = 8;
    if (d.h === 'move') return { x: x + dx, y: y + dy, w, h };
    let nx = x; let ny = y; let nw = w; let nh = h;
    if (d.h.includes('e')) nw = Math.max(m, w + dx);
    if (d.h.includes('w')) { nw = Math.max(m, w - dx); nx = x + w - nw; }
    if (d.h.includes('s')) nh = Math.max(m, h + dy);
    if (d.h.includes('n')) { nh = Math.max(m, h - dy); ny = y + h - nh; }
    if (d.pic) { // a picture keeps its proportions: the larger change leads
      const sw = nw / w; const sh = nh / h; const k = Math.abs(sw - 1) >= Math.abs(sh - 1) ? sw : sh;
      nw = Math.max(m, w * k); nh = Math.max(m, nw * h / w);
      if (d.h.includes('w')) nx = x + w - nw; if (d.h.includes('n')) ny = y + h - nh;
    }
    return { x: nx, y: ny, w: nw, h: nh };
  };
  const r1 = (v) => Math.round(v * 10) / 10;
  frame.addEventListener('pointerdown', (e) => {
    if (!editing || !arrange || !selId || drag) return;
    const si = cur(); let o; try { o = eng.box(si, selId); } catch (er) { toast(er.message); return; }
    if (!o) { toast(tpv('js.pptviewedit.no_box')); return; }
    e.preventDefault(); try { frame.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    onActivity(); drag = { id: selId, si, o, h: (e.target.dataset && e.target.dataset.h) || 'move', k: scaleOf(frame.parentNode), x0: e.clientX, y0: e.clientY, moved: false, pic: !isText(si, selId) };
  });
  frame.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const sx = e.clientX - drag.x0; const sy = e.clientY - drag.y0;
    if (!drag.moved && Math.hypot(sx, sy) < 4) return;
    drag.moved = true; drag.nb = nbOf(drag, sx / drag.k, sy / drag.k); placeFrame(drag.nb);
  });
  const endDrag = (commit) => {
    const d = drag; drag = null; if (!d) return;
    if (!commit || !d.moved || !d.nb) { if (d.moved) placeFrame(d.o); return; }
    const nb = { x: r1(d.nb.x), y: r1(d.nb.y), w: r1(d.nb.w), h: r1(d.nb.h) };
    const ok = redraw(() => eng.setBox(d.si, d.id, nb), () => d.si);
    if (ok) reselect(d.id); else placeFrame(d.o);
  };
  frame.addEventListener('pointerup', () => endDrag(true));
  frame.addEventListener('pointercancel', () => endDrag(false));

  const onClick = (e) => {
    if (!editing || (dlg && !dlg.closed)) return;
    if (e.target.closest && e.target.closest('.eo-sel')) return;
    const n = e.target.closest ? e.target.closest('[data-sid]') : null;
    if (!n || !stage.contains(n)) { if (arrange) hideFrame(); return; }
    onActivity();
    if (arrange) { select(n); return; }
    const si = cur(); if (isText(si, n.dataset.sid)) editText(si, n.dataset.sid); else editBox(si, n.dataset.sid, ''); // a picture: its place
  };
  stage.addEventListener('click', onClick);

  const groups = [
    { id: 'text', title: tpv('js.pptviewedit.text'), tools: [
      { id: 'shapes', label: tpv('js.pptviewedit.edit_text'), icon: IC_LIST, run: listShapes },
      { id: 'box', label: tpv('js.pptviewedit.add_text_box_tool'), icon: IC_BOX, run: addBox },
      { id: 'pic', label: tpv('js.pptviewedit.add_picture'), icon: IC_PIC, run: addPic },
      { id: 'arrange', label: tpv('js.pptviewedit.move_resize'), icon: IC_MOVE, run: toggleArrange, on: () => arrange },
      { id: 'table', label: tpv('js.pptviewedit.table_cell'), icon: IC_TABLE, run: listTables },
      { id: 'notes', label: tpv('js.pptviewedit.notes'), icon: IC_NOTE, run: editNotes }
    ] },
    { id: 'slides', title: tpv('js.pptviewedit.group_slides'), tools: [
      { id: 'add', label: tpv('js.pptviewedit.add_slide'), icon: IC_ADD, run: addSlide },
      { id: 'dup', label: tpv('js.pptviewedit.duplicate_slide'), icon: IC_COPY, run: duplicate },
      { id: 'up', label: tpv('js.pptviewedit.move_earlier'), icon: IC_UP, run: () => move(-1), disabled: () => cur() === 0 },
      { id: 'down', label: tpv('js.pptviewedit.move_later'), icon: IC_DOWN, run: () => move(1), disabled: () => cur() >= model.count - 1 },
      { id: 'del', label: tpv('js.pptviewedit.delete_slide'), icon: IC_DEL, run: remove, disabled: () => model.count < 2 }
    ] }
  ];
  void IC_TEXT;

  return {
    groups,
    get count() { return model.count; },
    setEditable(on) {
      editing = on; stage.classList.toggle('eo-pedit', on);
      if (!on) { closeDlg(); arrange = false; stage.classList.remove('eo-parr'); hideFrame(); } else if (!told) { told = true; toast(tpv('js.pptviewedit.tap_text')); }
    },
    dirty: () => isDirty, touched: () => was,
    markClean() { isDirty = false; onDirty(); },
    bytes: () => eng.toBytes(),
    destroy() { stage.removeEventListener('click', onClick); clearTimeout(hideT); closeDlg(); stage.classList.remove('eo-pedit', 'eo-parr'); frame.remove(); }
  };
}
