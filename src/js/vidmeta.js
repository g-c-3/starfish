// Position and time written into an MP4 or MOV video (Decision 810), without re-encoding; a visible stamp re-encodes (vidburn.js, Decision 811).
import { t } from './i18n.js';

const u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const u64 = (b, o) => u32(b, o) * 2 ** 32 + u32(b, o + 4);
const put32 = (b, o, n) => { b[o] = n >>> 24; b[o + 1] = n >>> 16; b[o + 2] = n >>> 8; b[o + 3] = n; };
const put64 = (b, o, n) => { put32(b, o, Math.floor(n / 2 ** 32)); put32(b, o + 4, n >>> 0); };
const join = (list) => { const out = new Uint8Array(list.reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of list) { out.set(a, o); o += a.length; } return out; };
const box = (type, body) => { const out = new Uint8Array(8 + body.length); put32(out, 0, out.length); for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i); out.set(body, 8); return out; };
// The box at `o`: type, header length, whole length.
function head(b, o, end) {
  let size = u32(b, o), hl = 8;
  if (size === 1) { size = u64(b, o + 8); hl = 16; } else if (size === 0) size = end - o;
  if (size < hl) throw new Error('bad box');
  return { type: String.fromCharCode(...b.subarray(o + 4, o + 8)), hl, size };
}
const children = (body) => { const out = []; for (let o = 0; o + 8 <= body.length;) { const h = head(body, o, body.length); out.push({ type: h.type, all: body.subarray(o, o + h.size), body: body.subarray(o + h.hl, o + h.size) }); o += h.size; } return out; };

// True when a fragment header holds a file position (tfhd flag 1), which a longer moov would break.
const absolute = (moof) => children(moof).some((c) => c.type === 'traf' && children(c.body).some((d) => d.type === 'tfhd' && (d.body[3] & 1)));

const two = (v, whole) => `${v < 0 ? '-' : '+'}${Math.abs(v).toFixed(6).padStart(whole + 7, '0')}`;
function positionBox({ lat, lng, alt }) { // ISO 6709, as phone cameras write it
  const s = new TextEncoder().encode(`${two(lat, 2)}${two(lng, 3)}${alt == null ? '' : `${alt < 0 ? '-' : '+'}${Math.abs(alt).toFixed(1)}`}/`);
  return box('\u00a9xyz', join([new Uint8Array([s.length >> 8, s.length & 255, 0x15, 0xc7]), s]));
}

// parts: the file as a list of byte chunks. Returns a new list; the media data is shared with the old one, not copied.
export function writeVideoMeta(parts, meta) {
  const starts = []; let total = 0;
  for (const p of parts) { starts.push(total); total += p.length; }
  const slice = (from, to) => parts.map((p, i) => p.subarray(Math.max(0, from - starts[i]), Math.max(0, to - starts[i]))).filter((p) => p.length);
  let moov = null, end = total;
  for (let o = 0; o + 8 <= total;) {
    const h = head(join(slice(o, o + 16)), 0, total - o);
    if (h.type === 'moof' && absolute(join(slice(o + h.hl, o + h.size)))) throw new Error('fragmented video');
    if (h.type === 'mfra' && o + h.size === total) end = o;
    if (h.type === 'moov') moov = { at: o, hl: h.hl, size: h.size };
    o += h.size;
  }
  if (!moov) throw new Error('not an MP4 video');
  const body = join(slice(moov.at + moov.hl, moov.at + moov.size)); // a copy, patched in place
  const seconds = Math.floor(meta.when.getTime() / 1000) + 2082844800; // counted from 1904, UTC
  const tables = [];
  const walk = (b) => {
    for (const c of children(b)) {
      if (['trak', 'mdia', 'minf', 'stbl'].includes(c.type)) walk(c.body);
      else if (['mvhd', 'tkhd', 'mdhd'].includes(c.type)) {
        if (c.body[0] === 1) { put64(c.body, 4, seconds); put64(c.body, 12, seconds); } else { put32(c.body, 4, seconds); put32(c.body, 8, seconds); }
      } else if (c.type === 'stco' || c.type === 'co64') tables.push(c);
    }
  };
  walk(body);
  const kids = children(body), udta = kids.find((c) => c.type === 'udta');
  const kept = udta ? children(udta.body).filter((c) => c.type !== '\u00a9xyz').map((c) => c.all) : [];
  const fresh = box('udta', join([...kept, positionBox(meta)]));
  const length = () => 8 + kids.reduce((n, c) => n + (c === udta ? fresh.length : c.all.length), 0) + (udta ? 0 : fresh.length);
  // Media that sits after moov moves by the change in its size, so its offsets move with it.
  const delta = length() - moov.size, moved = moov.at + moov.size;
  for (const c of tables) {
    const wide = c.type === 'co64', n = u32(c.body, 4);
    for (let i = 0; i < n; i++) {
      const o = 8 + i * (wide ? 8 : 4), v = wide ? u64(c.body, o) : u32(c.body, o);
      if (v >= moved) (wide ? put64 : put32)(c.body, o, v + delta);
    }
  }
  const out = box('moov', join([...kids.map((c) => (c === udta ? fresh : c.all)), ...(udta ? [] : [fresh])]));
  return [...slice(0, moov.at), out, ...slice(moved, end)];
}

// register(handle) gives Back and the locks { leave, finish }. save(parts) stores the copy.
export function openVideoStamp({ isVault, load, save, toast, onActivity = () => {}, register, stampMap = null }) {
  const dlg = document.getElementById('vidmeta-dialog');
  const k = (n) => t(`js.imgedit.${n}`);
  const field = (cls, type, label, extra = '') => `<input class="${cls}" type="${type}" ${extra} placeholder="${label}" aria-label="${label}">`;
  dlg.innerHTML = `<div class="modal-box"><h3>${t('js.vidmeta.title')}</h3>
    <div class="ie-grid">${field('vm-lat', 'text', k('lat'), 'inputmode="decimal"')}${field('vm-lng', 'text', k('lng'), 'inputmode="decimal"')}${field('vm-alt', 'text', k('alt'), 'inputmode="decimal"')}${field('vm-date', 'date', k('date'))}${field('vm-time', 'time', k('time'), 'step="1"')}</div>
    <label class="vm-line"><input class="vm-burn" type="checkbox">${t('js.vidmeta.burn')}</label>
    <div class="vm-more hidden"><p class="vm-note">${t('js.vidmeta.slow')}</p><input class="vm-a1" type="text" maxlength="90" placeholder="${k('a1')}" aria-label="${k('a1')}"><input class="vm-a2" type="text" maxlength="90" placeholder="${k('a2')}" aria-label="${k('a2')}"><div class="ie-grid">${field('vm-acc', 'text', k('acc'), 'inputmode="decimal"')}${field('vm-dir', 'text', k('dir'), 'inputmode="numeric"')}</div><label class="vm-line"><input class="vm-qr" type="checkbox" checked>${k('qr')}</label>${stampMap ? `<label class="vm-line"><input class="vm-map" type="checkbox">${t('js.imgedit.map', { name: stampMap.name })}</label>` : ''}</div>
    <p class="vm-progress status-line" aria-live="polite"></p>
    <button type="button" class="secondary-btn" data-x="here">${k('here')}</button>
    <button type="button" data-x="save">${t('js.vidmeta.save')}</button>
    <button type="button" class="secondary-btn" data-x="close">${t('js.vidmeta.cancel')}</button></div>`;
  const q = (s) => dlg.querySelector(s);
  const pad = (n) => String(n).padStart(2, '0');
  const setNow = () => { const d = new Date(); q('.vm-date').value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; q('.vm-time').value = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  setNow();
  for (const s of ['.vm-lat', '.vm-lng']) q(s).addEventListener('input', () => { q('.vm-acc').value = ''; });
  q('.vm-burn').onchange = () => q('.vm-more').classList.toggle('hidden', !q('.vm-burn').checked);
  let busy = false, done, job = null;
  const finish = () => { job?.abort(); if (isVault) dlg.innerHTML = ''; dlg.classList.add('hidden'); register(null); done(); };
  const leave = async () => { if (job) job.abort(); else if (!busy) finish(); };
  dlg.onclick = async (e) => {
    onActivity();
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (x === 'close') { leave(); return; }
    if (!x || busy) return;
    if (x === 'here') {
      try {
        const { Geolocation } = await import('@capacitor/geolocation');
        try { await Geolocation.requestPermissions(); } catch { /* the position call reports it */ }
        const p = (await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 20000 })).coords;
        q('.vm-lat').value = p.latitude.toFixed(6); q('.vm-lng').value = p.longitude.toFixed(6); q('.vm-alt').value = p.altitude != null ? Math.round(p.altitude) : ''; q('.vm-acc').value = p.accuracy != null ? Math.round(p.accuracy) : ''; setNow();
      } catch { toast(k('noloc')); }
      return;
    }
    const num = (s) => (q(s).value.trim() === '' ? null : Number(q(s).value.replace(',', '.')));
    const lat = num('.vm-lat'), lng = num('.vm-lng'), alt = num('.vm-alt'), day = q('.vm-date').value, clock = q('.vm-time').value;
    const when = day ? new Date(`${day}T${clock.length === 5 ? `${clock}:00` : clock || '00:00:00'}`) : null;
    if (lat === null || lng === null || !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || !when || Number.isNaN(+when)) { toast(k('badpos')); return; }
    const meta = { lat, lng, alt: Number.isFinite(alt) ? alt : null, when };
    const burn = q('.vm-burn').checked, audio = burn ? new AudioContext() : null; // made inside the tap, or it stays silent
    busy = true;
    try {
      let parts = await load(), ext;
      if (burn) {
        job = new AbortController();
        let map = null;
        if (q('.vm-map')?.checked) {
          try { map = await stampMap.get(lat, lng); } catch { throw new Error(t('js.imgedit.nomap')); }
        }
        let seen = 0;
        const { burnStamp } = await import('./vidburn.js');
        ({ parts, ext } = await burnStamp(parts, { ...meta, lines: [q('.vm-a1').value.trim(), q('.vm-a2').value.trim()], qr: q('.vm-qr').checked, map, acc: num('.vm-acc'), dir: num('.vm-dir') }, {
          audio, signal: job.signal,
          onProgress: (f) => { q('.vm-progress').textContent = t('js.vidmeta.progress', { n: Math.round(f * 100) }); if (Date.now() - seen > 5000) { seen = Date.now(); onActivity(); } } // keeps the app from locking
        }));
        job = null;
      }
      if (ext !== 'webm') parts = writeVideoMeta(parts, meta); // a WebM copy carries the stamp on the picture only
      await save(parts, ext);
      busy = false; finish();
    } catch (err) {
      busy = false; job = null;
      if (q('.vm-progress')) q('.vm-progress').textContent = '';
      if (!err.cancelled) toast(`${t('js.vidmeta.failed')} ${err.message || err}`);
    }
  };
  return new Promise((resolve) => { done = resolve; register({ leave, finish, isVault }); dlg.classList.remove('hidden'); });
}
