// Picture editor (Decision 795). All on this phone. Edits a canvas copy; the original is never changed.
import { t } from './i18n.js';
import { buildExif, withExif, drawStamp } from './stampexif.js';
const MAX = 4096; // long side kept, for memory
const k = (n) => t(`js.imgedit.${n}`);
const copy = (c) => { const n = document.createElement('canvas'); n.width = c.width; n.height = c.height; n.getContext('2d').drawImage(c, 0, 0); return n; };
const COLOURS = ['#e53935', '#ffb300', '#43a047', '#1e88e5', '#ffffff', '#000000'];
const PRESETS = [{}, { grayscale: 100, contrast: 110 }, { sepia: 35, saturate: 120 }, { 'hue-rotate': -12, saturate: 90, brightness: 104 }, { saturate: 150, contrast: 112 }, { contrast: 82, brightness: 110, saturate: 80 }];
const ICONS = {
  close: 'M6 6l12 12M18 6L6 18', disk: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6', undo: 'M9 7L4 12l5 5M4 12h11a5 5 0 010 10', reset: 'M4 12a8 8 0 108-8H7m0 0l3-3M7 4l3 3',
  crop: 'M6 2v16h16M2 6h16v16', ratio: 'M3 6h18v12H3z', left: 'M7 4L3 8l4 4M3 8h10a7 7 0 017 7v5', right: 'M17 4l4 4-4 4M21 8H11a7 7 0 00-7 7v5',
  fliph: 'M12 3v18M8 7l-5 10h5zM16 7l5 10h-5z', flipv: 'M3 12h18M7 8l10-5v5zM7 16l10 5v-5z', corners: 'M5 4l15 2-2 14-14-3z', half: 'M4 4h16v16H4zM4 12h8v8', zoom: 'M10 4a6 6 0 100 12 6 6 0 000-12zM15 15l6 6', resize: 'M4 20L20 4M13 4h7v7M11 20H4v-7',
  pen: 'M4 20l4-1L20 7l-3-3L5 16z', mark: 'M9 15l-3 3v2h5l2-2M8 12l8-9 5 5-9 8zM4 22h16', line: 'M5 19L19 5', arrow: 'M5 19L19 5M9 5h10v10', box: 'M4 5h16v14H4z', oval: 'M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7z', text: 'M5 6V4h14v2M12 4v16M9 20h6', hide: 'M4 8h16v8H4zM6 8l-2 3M11 8l-7 8M17 8l-8 8M20 11l-5 5', pixel: 'M4 4h5v5H4zM15 4h5v5h-5zM10 10h4v4h-4zM4 15h5v5H4zM15 15h5v5h-5z',
  tstamp: 'M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11zM12 7a3 3 0 100 6 3 3 0 000-6z',
  tcrop: 'M6 2v16h16M2 6h16v16', tadjust: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6', tfilter: 'M9 3a6 6 0 100 12 6 6 0 000-12zM15 9a6 6 0 100 12 6 6 0 000-12z', tdraw: 'M4 20l4-1L20 7l-3-3L5 16z', tsticker: 'M12 3a9 9 0 109 9h-6a3 3 0 01-3-9zM12 3l9 9'
};
const RATIOS = [0, 1, 4 / 3, 3 / 4, 16 / 9, 9 / 16];
const RNAMES = ['', '1:1', '4:3', '3:4', '16:9', '9:16'];
const STICKERS = ['⭐', '❤️', '✅', '❌', '⚠️', '😀', '👍', '📌'];
const ADJ = [['brightness', 0, 200, 100, '%'], ['contrast', 0, 200, 100, '%'], ['saturate', 0, 200, 100, '%'], ['grayscale', 0, 100, 0, '%'], ['sepia', 0, 100, 0, '%'], ['invert', 0, 100, 0, '%'], ['hue-rotate', -180, 180, 0, 'deg'], ['blur', 0, 10, 0, 'px']];

// Resolves when closed. save(bytes, ext) writes the new copy. register(handle) gives Back and the locks { leave, finish }.
export async function openImageEditor({ blob, ext, isVault, save, confirmLeave, toast, onActivity = () => {}, trace = async () => {}, register, stampMap = null }) {
  const bmp = await createImageBitmap(blob);
  const fit = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const dlg = document.getElementById('imgedit-dialog');
  const icon = (n) => (ICONS[n] ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>` : '');
  const btn = (a, n) => `<button type="button" ${a}="${n}">${icon(n)}<span>${k(n)}</span></button>`;
  const round = (a, n, i) => `<button type="button" class="ie-round" ${a}="${n}" aria-label="${k(n)}">${icon(i || n)}</button>`;
  const row = (html) => `<div class="ie-row">${html}</div>`;
  const panel = (n, html, on) => `<div id="ie-${n}" class="ie-panel${on ? '' : ' hidden'}">${html}</div>`;
  dlg.innerHTML = `<div class="ie-top">${round('data-x', 'close')}<span></span>${round('data-act', 'undo')}${round('data-act', 'reset')}<button type="button" class="ie-round ie-save" data-x="save" aria-label="${k('save')}">${icon('disk')}</button></div>
    <div class="ie-stage"><canvas></canvas></div>
    <div class="ie-panels">${panel('crop', row(btn('data-tool', 'crop') + `<button type="button" data-x="ratio">${icon('ratio')}<span>${k('ratio')}</span></button>` + ['left', 'right', 'fliph', 'flipv'].map((n) => btn('data-act', n)).join('') + btn('data-tool', 'corners') + btn('data-act', 'half') + `<button type="button" data-x="zoom">${icon('zoom')}<span>${k('zoom')} 1×</span></button>`)
      + `<label class="ie-line">${k('straighten')}<input type="range" class="ie-tilt" min="-45" max="45" value="0"></label><div class="ie-line"><input class="ie-wide" type="number" min="1" max="${MAX}" placeholder="${k('width')}" aria-label="${k('width')}">${btn('data-x', 'resize')}</div>`, true)}
    ${panel('adjust', ADJ.map(([n, a, b, d]) => `<label class="ie-line">${k(n)}<input type="range" data-adj="${n}" min="${a}" max="${b}" value="${d}"></label>`).join(''))}
    ${panel('filter', row(PRESETS.map((_, i) => `<button type="button" data-preset="${i}"><img alt=""><span>${k(`p${i}`)}</span></button>`).join('')))}
    ${panel('draw', row(['pen', 'mark', 'line', 'arrow', 'box', 'oval', 'text', 'hide', 'pixel'].map((n) => btn('data-tool', n)).join(''))
      + row(COLOURS.map((v, i) => `<button type="button" class="ie-dot${i ? '' : ' active'}" data-colour="${v}" style="--c:${v}" aria-label="${k('colour')} ${i + 1}"></button>`).join(''))
      + `<input class="ie-size" type="range" min="2" max="40" value="8" aria-label="${k('size')}"><input class="ie-text" type="text" placeholder="${k('text')}" aria-label="${k('text')}">`)}
    ${panel('stamp', `<div class="ie-grid"><input class="ie-lat" inputmode="decimal" placeholder="${k('lat')}" aria-label="${k('lat')}"><input class="ie-lng" inputmode="decimal" placeholder="${k('lng')}" aria-label="${k('lng')}"><input class="ie-alt" inputmode="decimal" placeholder="${k('alt')}" aria-label="${k('alt')}">
      <input class="ie-acc" inputmode="decimal" placeholder="${k('acc')}" aria-label="${k('acc')}"><input class="ie-dir" inputmode="numeric" placeholder="${k('dir')}" aria-label="${k('dir')}"><input class="ie-date" type="date" aria-label="${k('date')}"><input class="ie-time" type="time" step="1" aria-label="${k('time')}"><input class="ie-mb" inputmode="decimal" placeholder="${k('mb')}" aria-label="${k('mb')}"></div>
      <input class="ie-a1" type="text" placeholder="${k('a1')}" aria-label="${k('a1')}"><input class="ie-a2" type="text" placeholder="${k('a2')}" aria-label="${k('a2')}">
      <label class="ie-line"><input class="ie-qr" type="checkbox" checked>${k('qr')}</label>
      ${stampMap ? `<label class="ie-line"><input class="ie-map" type="checkbox">${t('js.imgedit.map', { name: stampMap.name })}</label>` : ''}
      <label class="ie-line"><input class="ie-exif" type="checkbox">${k('exif')}</label>${row(`<button type="button" data-x="here">${k('here')}</button><button type="button" data-x="now">${k('now')}</button><button type="button" data-x="place">${k('place')}</button>`)}`)}
    ${panel('sticker', row(STICKERS.map((v) => `<button type="button" data-sticker="${v}">${v}</button>`).join('')))}</div>
    <div class="ie-tabs">${['crop', 'adjust', 'filter', 'draw', 'sticker', 'stamp'].map((n, i) => `<button type="button" data-tab="${n}"${i ? '' : ' class="active"'}>${icon(`t${n}`)}<span>${k(`t_${n}`)}</span></button>`).join('')}</div>`;
  const q = (s) => dlg.querySelector(s);
  const c = q('canvas'), g = c.getContext('2d');
  c.width = Math.max(1, Math.round(bmp.width * fit)); c.height = Math.max(1, Math.round(bmp.height * fit));
  g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  const first = copy(c), undo = [];
  const pad2 = (n) => String(n).padStart(2, '0');
  const setNow = () => { const d = new Date(); q('.ie-date').value = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; q('.ie-time').value = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };
  setNow();
  // The stamp fields as numbers, or null when the position or time is missing.
  // A position typed by hand has no measured accuracy.
  for (const s of ['.ie-lat', '.ie-lng']) q(s).addEventListener('input', () => { q('.ie-acc').value = ''; });
  const stampValues = () => {
    const num = (s) => (q(s).value.trim() === '' ? null : Number(q(s).value.replace(',', '.')));
    const lat = num('.ie-lat'), lng = num('.ie-lng'), alt = num('.ie-alt'), day = q('.ie-date').value, clock = q('.ie-time').value;
    const place = [lat, lng].every((v) => v !== null && Number.isFinite(v)) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    const when = day ? new Date(`${day}T${clock.length === 5 ? `${clock}:00` : clock || '00:00:00'}`) : null;
    return { lat: place ? lat : null, lng: place ? lng : null, alt: Number.isFinite(alt) ? alt : null, acc: num('.ie-acc'), dir: num('.ie-dir'), when: when && !Number.isNaN(+when) ? when : null, lines: [q('.ie-a1').value.trim(), q('.ie-a2').value.trim()] };
  };
  let ratio = 0, zoom = 1, sticker = '', corners = [], mark = null, drag = null, tool = '', saved = false, busy = false, done;
  const filter = () => ADJ.filter(([n, , , d]) => +q(`[data-adj="${n}"]`).value !== d).map(([n, , , , u]) => `${n}(${q(`[data-adj="${n}"]`).value}${u})`).join(' ');
  const paint = (src, w = src.width, h = src.height) => { c.width = w; c.height = h; g.drawImage(src, 0, 0, w, h); };
  const push = (s = copy(c)) => { undo.push(s); if (undo.length > 4) undo.shift(); saved = false; }; // a step is a full copy of the picture, so few are kept
  const turn = (w, h, fn) => { const s = copy(c); push(s); c.width = w; c.height = h; g.save(); fn(s); g.drawImage(s, 0, 0); g.restore(); };
  const fitZoom = () => {
    const s = q('.ie-stage'); s.classList.toggle('zoomed', zoom > 1);
    c.style.width = zoom > 1 ? `${Math.min(s.clientWidth, s.clientHeight * c.width / c.height) * zoom}px` : '';
  };
  const dropCorners = () => { if (mark) paint(mark); mark = null; corners = []; settleTilt(); };
  // Straighten always turns the picture as it was when the slider was first moved, so moving it again never stacks turns.
  let tiltBase = null;
  const settleTilt = () => { if (!tiltBase) return; push(tiltBase); tiltBase = null; q('.ie-tilt').value = 0; };
  const tilt = (deg) => {
    tiltBase ||= copy(c);
    const r = deg * Math.PI / 180, W = c.width, H = c.height, scale = Math.cos(Math.abs(r)) + Math.sin(Math.abs(r)) * Math.max(W / H, H / W); // no empty corners
    g.save(); g.clearRect(0, 0, W, H); g.translate(W / 2, H / 2); g.rotate(r); g.scale(scale, scale); g.translate(-W / 2, -H / 2); g.drawImage(tiltBase, 0, 0); g.restore();
  };
  // Four taps (top left, top right, bottom right, bottom left) become a flat rectangle.
  const flatten = (src, p) => {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p, len = (i, j) => Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]);
    const w = Math.min(MAX, Math.max(1, Math.round((len(0, 1) + len(3, 2)) / 2))), h = Math.min(MAX, Math.max(1, Math.round((len(0, 3) + len(1, 2)) / 2)));
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1;
    if (!den) return;
    const m = (sx * dy2 - dx2 * sy) / den, n = (dx1 * sy - sx * dy1) / den;
    const a = x1 - x0 + m * x1, b = x3 - x0 + n * x3, d = y1 - y0 + m * y1, e = y3 - y0 + n * y3;
    const from = src.getContext('2d').getImageData(0, 0, src.width, src.height), to = g.createImageData(w, h);
    const s32 = new Uint32Array(from.data.buffer), t32 = new Uint32Array(to.data.buffer);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const u = (i + 0.5) / w, v = (j + 0.5) / h, z = m * u + n * v + 1;
      const X = Math.floor((a * u + b * v + x0) / z), Y = Math.floor((d * u + e * v + y0) / z);
      if (X >= 0 && Y >= 0 && X < src.width && Y < src.height) t32[j * w + i] = s32[Y * src.width + X];
    }
    c.width = w; c.height = h; g.putImageData(to, 0, 0);
  };
  const act = {
    left: () => turn(c.height, c.width, (s) => { g.translate(0, s.width); g.rotate(-Math.PI / 2); }),
    right: () => turn(c.height, c.width, (s) => { g.translate(s.height, 0); g.rotate(Math.PI / 2); }),
    fliph: () => turn(c.width, c.height, (s) => { g.translate(s.width, 0); g.scale(-1, 1); }),
    flipv: () => turn(c.width, c.height, (s) => { g.translate(0, s.height); g.scale(1, -1); }),
    half: () => { const s = copy(c); push(s); paint(s, Math.max(1, s.width >> 1), Math.max(1, s.height >> 1)); },
    undo: () => { const s = undo.pop(); if (s) paint(s); },
    reset: () => { if (!first.width) return; push(); paint(first); dlg.querySelectorAll('[data-adj]').forEach((i) => { i.value = ADJ.find((a) => a[0] === i.dataset.adj)[3]; }); c.style.filter = ''; }
  };
  const at = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  const style = () => {
    g.strokeStyle = g.fillStyle = q('.ie-dot.active').dataset.colour;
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
    if (tool !== 'corners') settleTilt();
    if (tool === 'corners') {
      const p = at(e); mark ||= copy(c); corners.push(p);
      style(); g.beginPath(); g.arc(p[0], p[1], Math.max(3, Math.max(c.width, c.height) / 150), 0, 7); g.fill();
      if (corners.length === 4) { const src = mark, pts = corners; dropCorners(); push(src); flatten(src, pts); fitZoom(); }
      return;
    }
    if (tool === 'sticker') { const p = at(e); push(); g.font = `${+q('.ie-size').value * Math.max(c.width, c.height) / 100}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(sticker, p[0], p[1]); g.textAlign = 'start'; g.textBaseline = 'alphabetic'; return; }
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
    if (tool === 'crop' && ratio) end[1] = p[1] + (Math.sign(end[1] - p[1]) || 1) * Math.abs(end[0] - p[0]) / ratio;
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
    fitZoom();
  };
  const finish = () => { if (isVault) dlg.innerHTML = ''; dlg.classList.add('hidden'); register(null); done(); };
  const leave = async () => { if (busy) return; if ((!undo.length && !filter()) || saved || await confirmLeave()) finish(); };
  dlg.oninput = (e) => { onActivity(); if (e.target.classList.contains('ie-tilt')) { tilt(+e.target.value); return; } c.style.filter = filter(); };
  dlg.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b || busy) return;
    onActivity();
    const { tool: tl, act: a, x, sticker: st, tab, preset, colour } = b.dataset;
    const only = (sel, on) => dlg.querySelectorAll(sel).forEach((n) => n.classList.toggle('active', n === on));
    if (tl || a || st || x === 'save') dropCorners();
    const lit = () => { dlg.querySelectorAll('[data-tool], [data-sticker]').forEach((n) => n.classList.toggle('active', n.dataset.tool === tool || (tool === 'sticker' && n.dataset.sticker === sticker))); c.style.touchAction = tool ? 'none' : 'auto'; };
    if (tab) {
      only('[data-tab]', b); dropCorners(); tool = ''; lit();
      dlg.querySelectorAll('.ie-panel').forEach((n) => n.classList.toggle('hidden', n.id !== `ie-${tab}`));
      if (tab === 'filter') {
        const s = document.createElement('canvas'); s.width = 96; s.height = Math.max(1, Math.round(96 * c.height / c.width)); s.getContext('2d').drawImage(c, 0, 0, s.width, s.height);
        const url = s.toDataURL('image/jpeg', 0.7);
        dlg.querySelectorAll('[data-preset] img').forEach((img, i) => { img.src = url; img.style.filter = ADJ.filter(([n]) => n in PRESETS[i]).map(([n, , , , u]) => `${n}(${PRESETS[i][n]}${u})`).join(' '); });
      }
    } else if (preset) {
      only('[data-preset]', b);
      ADJ.forEach(([n, , , d]) => { q(`[data-adj="${n}"]`).value = PRESETS[preset][n] ?? d; }); c.style.filter = filter();
    } else if (colour) only('[data-colour]', b);
    else if (st) { sticker = st; tool = 'sticker'; lit(); }
    else if (tl === 'corners' && tool !== 'corners') { tool = tl; lit(); toast(k('hint')); }
    else if (tl) { tool = tool === tl ? '' : tl; lit(); }
    else if (a) { act[a](); fitZoom(); }
    else if (x === 'now') setNow();
    else if (x === 'here') {
      try {
        const { Geolocation } = await import('@capacitor/geolocation');
        try { await Geolocation.requestPermissions(); } catch { /* the position call reports it */ }
        const p = (await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 20000 })).coords;
        q('.ie-lat').value = p.latitude.toFixed(6); q('.ie-lng').value = p.longitude.toFixed(6); q('.ie-alt').value = p.altitude != null ? Math.round(p.altitude) : ''; q('.ie-acc').value = p.accuracy != null ? Math.round(p.accuracy) : ''; setNow();
      } catch { toast(k('noloc')); }
    } else if (x === 'place') {
      const v = stampValues();
      if (v.lat === null || !v.when) { toast(k('badpos')); return; }
      let map = null;
      if (q('.ie-map')?.checked) {
        busy = true;
        try { map = await stampMap.get(v.lat, v.lng); } catch { toast(t('js.imgedit.nomap')); return; } finally { busy = false; }
        if (dlg.classList.contains('hidden')) return; // locked while waiting
      }
      push(); drawStamp(g, c.width, c.height, { ...v, qr: q('.ie-qr').checked, map });
    }
    else if (x === 'ratio') { const i = (RATIOS.indexOf(ratio) + 1) % RATIOS.length; ratio = RATIOS[i]; b.querySelector('span').textContent = RNAMES[i] || k('ratio'); }
    else if (x === 'zoom') { zoom = zoom === 4 ? 1 : zoom * 2; b.querySelector('span').textContent = `${k('zoom')} ${zoom}×`; fitZoom(); }
    else if (x === 'resize') { const w = Math.min(MAX, Math.round(+q('.ie-wide').value)); if (w > 0) { dropCorners(); const s = copy(c); push(s); paint(s, w, Math.max(1, Math.min(MAX, Math.round(s.height * w / s.width)))); fitZoom(); } }
    else if (x === 'close') leave();
    else if (x === 'save') {
      busy = true;
      try {
        await trace('start');
        const v = stampValues(), tint = filter(), out = tint ? document.createElement('canvas') : c; // no second full-size picture unless a filter must be applied
        const exif = q('.ie-exif').checked ? buildExif({ lat: v.lat, lng: v.lng, alt: v.alt, acc: v.acc, dir: v.dir, when: v.when && `${v.when.getFullYear()}:${pad2(v.when.getMonth() + 1)}:${pad2(v.when.getDate())} ${pad2(v.when.getHours())}:${pad2(v.when.getMinutes())}:${pad2(v.when.getSeconds())}` }) : null;
        const png = !exif && /^(png|gif|webp)$/i.test(ext || ''), mb = Number(q('.ie-mb').value.replace(',', '.')) || 0;
        if (tint) { out.width = c.width; out.height = c.height; const o = out.getContext('2d'); o.filter = tint; o.drawImage(c, 0, 0); }
        await trace('encode');
        const encode = (qual) => new Promise((r) => out.toBlob(r, png ? 'image/png' : 'image/jpeg', qual));
        let qual = 0.92, made = await encode(qual); // a size limit lowers the quality until the copy fits
        while (!png && mb > 0 && made.size > mb * 1048576 && qual > 0.25) { qual -= 0.1; made = await encode(qual); }
        if (!png && mb > 0 && made.size > mb * 1048576) toast(k('big'));
        await trace('bytes');
        const bytes = new Uint8Array(await made.arrayBuffer());
        undo.length = 0; first.width = 0; if (out !== c) out.width = 0; // memory back before the copy is stored
        await trace('store');
        const final = exif ? withExif(bytes, exif) : bytes;
        await save(final, png ? 'png' : 'jpg', exif ? t('js.imgedit.note_meta') : '');
        await trace('done');
        saved = true; busy = false; finish();
      } catch (err) { busy = false; toast(`${k('failed')} ${err.message || err}`); }
    }
  };
  return new Promise((resolve) => { done = resolve; register({ leave, finish, isVault }); dlg.classList.remove('hidden'); });
}
