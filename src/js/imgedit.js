// Picture editor (Decision 795). All on this phone. Edits a canvas copy; the original is never changed.
import { t } from './i18n.js';
const MAX = 4096; // long side kept, for memory
const k = (n) => t(`js.imgedit.${n}`);
const copy = (c) => { const n = document.createElement('canvas'); n.width = c.width; n.height = c.height; n.getContext('2d').drawImage(c, 0, 0); return n; };
const TOOLS = ['crop', 'pen', 'mark', 'line', 'arrow', 'box', 'oval', 'text', 'hide', 'pixel'];
const ACTS = ['left', 'right', 'fliph', 'flipv', 'half', 'undo', 'reset'];
const ADJ = [['brightness', 0, 200, 100, '%'], ['contrast', 0, 200, 100, '%'], ['saturate', 0, 200, 100, '%'], ['grayscale', 0, 100, 0, '%'], ['sepia', 0, 100, 0, '%'], ['invert', 0, 100, 0, '%'], ['hue-rotate', -180, 180, 0, 'deg'], ['blur', 0, 10, 0, 'px']];

// Resolves when closed. save(bytes, ext) writes the new copy. register(handle) gives Back and the locks { leave, finish }.
export async function openImageEditor({ blob, ext, isVault, save, confirmLeave, toast, onActivity = () => {}, register }) {
  const bmp = await createImageBitmap(blob);
  const fit = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const dlg = document.getElementById('imgedit-dialog');
  const btn = (a, n) => `<button type="button" ${a}="${n}">${k(n)}</button>`;
  dlg.innerHTML = `<div class="ie-top">${btn('data-x', 'close')}${btn('data-x', 'save')}</div><div class="ie-stage"><canvas></canvas></div>
    <div class="ie-row">${TOOLS.map((n) => btn('data-tool', n)).join('')}</div>
    <div class="ie-row">${ACTS.map((n) => btn('data-act', n)).join('')}</div>
    <div class="ie-row"><input type="color" value="#e53935" aria-label="${k('colour')}"><input class="ie-size" type="range" min="2" max="40" value="8" aria-label="${k('size')}"><input class="ie-text" type="text" placeholder="${k('text')}" aria-label="${k('text')}"></div>
    <div class="ie-row">${ADJ.map(([n, a, b, d]) => `<label>${k(n)}<input type="range" data-adj="${n}" min="${a}" max="${b}" value="${d}"></label>`).join('')}</div>`;
  const q = (s) => dlg.querySelector(s);
  const c = q('canvas'), g = c.getContext('2d');
  c.width = Math.max(1, Math.round(bmp.width * fit)); c.height = Math.max(1, Math.round(bmp.height * fit));
  g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  const first = copy(c), undo = [];
  let tool = '', drag = null, saved = false, busy = false, done;
  const filter = () => ADJ.filter(([n, , , d]) => +q(`[data-adj="${n}"]`).value !== d).map(([n, , , , u]) => `${n}(${q(`[data-adj="${n}"]`).value}${u})`).join(' ');
  const paint = (src, w = src.width, h = src.height) => { c.width = w; c.height = h; g.drawImage(src, 0, 0, w, h); };
  const push = (s = copy(c)) => { undo.push(s); if (undo.length > 8) undo.shift(); saved = false; };
  const turn = (w, h, fn) => { const s = copy(c); push(s); c.width = w; c.height = h; g.save(); fn(s); g.drawImage(s, 0, 0); g.restore(); };
  const act = {
    left: () => turn(c.height, c.width, (s) => { g.translate(0, s.width); g.rotate(-Math.PI / 2); }),
    right: () => turn(c.height, c.width, (s) => { g.translate(s.height, 0); g.rotate(Math.PI / 2); }),
    fliph: () => turn(c.width, c.height, (s) => { g.translate(s.width, 0); g.scale(-1, 1); }),
    flipv: () => turn(c.width, c.height, (s) => { g.translate(0, s.height); g.scale(1, -1); }),
    half: () => { const s = copy(c); push(s); paint(s, Math.max(1, s.width >> 1), Math.max(1, s.height >> 1)); },
    undo: () => { const s = undo.pop(); if (s) paint(s); },
    reset: () => { push(); paint(first); dlg.querySelectorAll('[data-adj]').forEach((i) => { i.value = ADJ.find((a) => a[0] === i.dataset.adj)[3]; }); c.style.filter = ''; }
  };
  const at = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  const style = () => {
    g.strokeStyle = g.fillStyle = q('[type=color]').value;
    g.lineWidth = Math.max(1, +q('.ie-size').value * Math.max(c.width, c.height) / 1000);
    g.lineCap = g.lineJoin = 'round';
  };
  const shape = ([x, y], [a, b], preview) => {
    style(); g.beginPath();
    if (tool === 'line' || tool === 'arrow') {
      g.moveTo(x, y); g.lineTo(a, b);
      if (tool === 'arrow') { const r = Math.atan2(b - y, a - x), l = g.lineWidth * 4; for (const d of [-0.5, 0.5]) { g.moveTo(a, b); g.lineTo(a - l * Math.cos(r + d), b - l * Math.sin(r + d)); } }
    } else if (tool === 'oval') g.ellipse((x + a) / 2, (y + b) / 2, Math.abs(a - x) / 2, Math.abs(b - y) / 2, 0, 0, 7);
    else g.rect(Math.min(x, a), Math.min(y, b), Math.abs(a - x), Math.abs(b - y));
    if (tool === 'hide' && !preview) { g.fillStyle = '#000'; g.fill(); } else g.stroke();
  };
  c.onpointerdown = (e) => {
    onActivity();
    if (!tool || drag || !e.isPrimary) return;
    c.setPointerCapture?.(e.pointerId);
    const p = at(e); drag = { p, last: p, base: copy(c) };
    if (tool === 'text') {
      const words = q('.ie-text').value.trim();
      if (words) { push(drag.base); style(); g.font = `${g.lineWidth * 5}px sans-serif`; g.fillText(words, p[0], p[1]); }
      drag = null;
    }
  };
  c.onpointermove = (e) => {
    if (!drag) return;
    const p = at(e);
    if (tool === 'pen' || tool === 'mark') {
      style(); if (tool === 'mark') { g.globalAlpha = 0.25; g.lineWidth *= 4; g.lineCap = 'butt'; }
      g.beginPath(); g.moveTo(...drag.last); g.lineTo(...p); g.stroke(); g.globalAlpha = 1;
    } else { paint(drag.base); shape(drag.p, p, true); }
    drag.last = p;
  };
  c.onpointerup = c.onpointercancel = (e) => {
    if (!drag) return;
    const { p, base } = drag, end = at(e); drag = null;
    const x = Math.max(0, Math.round(Math.min(p[0], end[0]))), y = Math.max(0, Math.round(Math.min(p[1], end[1])));
    const w = Math.min(base.width - x, Math.round(Math.abs(end[0] - p[0]))), h = Math.min(base.height - y, Math.round(Math.abs(end[1] - p[1])));
    push(base);
    if (tool === 'pen' || tool === 'mark') return;
    paint(base);
    if (e.type === 'pointercancel' || (w < 4 && h < 4)) { undo.pop(); return; }
    if (tool === 'crop') { if (w < 1 || h < 1) return; c.width = w; c.height = h; g.drawImage(base, x, y, w, h, 0, 0, w, h); }
    else if (tool === 'pixel') {
      if (w < 1 || h < 1) return;
      const s = document.createElement('canvas'); s.width = Math.max(1, Math.round(w / 24)); s.height = Math.max(1, Math.round(h / 24));
      s.getContext('2d').drawImage(base, x, y, w, h, 0, 0, s.width, s.height);
      g.imageSmoothingEnabled = false; g.drawImage(s, x, y, w, h); g.imageSmoothingEnabled = true;
    } else shape(p, end, false);
  };
  const finish = () => { if (isVault) dlg.innerHTML = ''; dlg.classList.add('hidden'); register(null); done(); };
  const leave = async () => { if (busy) return; if ((!undo.length && !filter()) || saved || await confirmLeave()) finish(); };
  dlg.oninput = () => { onActivity(); c.style.filter = filter(); };
  dlg.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b || busy) return;
    onActivity();
    const { tool: tl, act: a, x } = b.dataset;
    if (tl) { tool = tool === tl ? '' : tl; dlg.querySelectorAll('[data-tool]').forEach((n) => n.classList.toggle('active', n.dataset.tool === tool)); }
    else if (a) act[a]();
    else if (x === 'close') leave();
    else if (x === 'save') {
      busy = true;
      try {
        const out = document.createElement('canvas'); out.width = c.width; out.height = c.height;
        const o = out.getContext('2d'), png = /^(png|gif|webp)$/i.test(ext || '');
        o.filter = filter() || 'none'; o.drawImage(c, 0, 0);
        const made = await new Promise((r) => out.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.92));
        await save(new Uint8Array(await made.arrayBuffer()), png ? 'png' : 'jpg');
        saved = true; busy = false; finish();
      } catch (err) { busy = false; toast(`${k('failed')} ${err.message || err}`); }
    }
  };
  return new Promise((resolve) => { done = resolve; register({ leave, finish, isVault }); dlg.classList.remove('hidden'); });
}
