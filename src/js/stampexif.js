// GPS stamp and file metadata (Decision 799). Pure functions; the picture editor calls them.
import { qrMatrix } from './qrcode.js';
const u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const rats = (list) => list.flatMap(([a, b]) => [...u32(a), ...u32(b)]);
const ascii = (s) => [...s].map((ch) => ch.charCodeAt(0)).concat(0);
const dms = (v) => { const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60); return [[d, 1], [m, 1], [Math.round(((a - d) * 60 - m) * 60 * 1e4), 1e4]]; };

// One TIFF directory: entries are [tag, type, count, bytes]; values over 4 bytes go after it.
function ifd(entries, at) {
  entries.sort((a, b) => a[0] - b[0]);
  const head = 2 + 12 * entries.length + 4, out = new Uint8Array(head), dv = new DataView(out.buffer), extra = [];
  dv.setUint16(0, entries.length, true);
  entries.forEach(([tag, type, count, raw], i) => {
    const o = 2 + 12 * i; dv.setUint16(o, tag, true); dv.setUint16(o + 2, type, true); dv.setUint32(o + 4, count, true);
    if (raw.length <= 4) out.set(raw, o + 8);
    else { dv.setUint32(o + 8, at + head + extra.length, true); extra.push(...raw); if (raw.length % 2) extra.push(0); }
  });
  const all = new Uint8Array(head + extra.length); all.set(out); all.set(extra, head);
  return all;
}

// Accuracy in metres and direction in degrees clockwise from north (Decision 813); null or out of range is left out.
const valid = (acc, dir) => [Number.isFinite(acc) && acc >= 0 && acc <= 1e6 ? acc : null, Number.isFinite(dir) && dir >= 0 && dir < 360 ? dir : null];

// { lat, lng, alt, acc, dir, when: 'YYYY:MM:DD HH:MM:SS' } with any part null: the EXIF block (APP1) for a JPEG.
export function buildExif({ lat = null, lng = null, alt = null, acc = null, dir = null, when = null }) {
  [acc, dir] = valid(acc, dir);
  const main = [], exif = [], gps = [];
  if (when) { main.push([0x0132, 2, 20, ascii(when)]); exif.push([0x9003, 2, 20, ascii(when)], [0x9004, 2, 20, ascii(when)]); }
  if (exif.length) exif.push([0x9000, 7, 4, [48, 50, 51, 48]]);
  if (lat != null && lng != null) {
    gps.push([0, 1, 4, [2, 3, 0, 0]], [1, 2, 2, ascii(lat < 0 ? 'S' : 'N')], [2, 5, 3, rats(dms(lat))], [3, 2, 2, ascii(lng < 0 ? 'W' : 'E')], [4, 5, 3, rats(dms(lng))]);
    if (alt != null) gps.push([5, 1, 1, [alt < 0 ? 1 : 0]], [6, 5, 1, rats([[Math.round(Math.abs(alt) * 100), 100]])]);
    if (dir != null) gps.push([16, 2, 2, ascii('T')], [17, 5, 1, rats([[Math.round(dir * 100), 100]])]);
    if (acc != null) gps.push([31, 5, 1, rats([[Math.round(acc * 100), 100]])]);
  }
  if (!main.length && !gps.length) return null;
  const withPtr = (p1, p2) => [...main, ...(exif.length ? [[0x8769, 4, 1, u32(p1)]] : []), ...(gps.length ? [[0x8825, 4, 1, u32(p2)]] : [])];
  const s0 = ifd(withPtr(0, 0), 8).length, s1 = exif.length ? ifd(exif, 0).length : 0;
  const at1 = 8 + s0, at2 = at1 + s1;
  const parts = [ifd(withPtr(at1, at2), 8), exif.length ? ifd(exif, at1) : new Uint8Array(0), gps.length ? ifd(gps, at2) : new Uint8Array(0)];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 0x2a, 0, 8, 0, 0, 0];
  const len = 2 + body.length + parts.reduce((n, p) => n + p.length, 0), out = new Uint8Array(2 + len);
  out.set([0xff, 0xe1, len >> 8, len & 255, ...body]);
  let o = 2 + 2 + body.length; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

// Puts the block in a JPEG after JFIF and drops any EXIF block the encoder already wrote, so readers meet only this one.
export function withExif(jpeg, block) {
  if (!block || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return jpeg;
  const parts = [jpeg.subarray(0, 2)];
  let i = 2, put = false;
  const add = () => { if (!put) { parts.push(block); put = true; } };
  while (i + 4 <= jpeg.length && jpeg[i] === 0xff && jpeg[i + 1] !== 0xda) {
    const len = 2 + ((jpeg[i + 2] << 8) | jpeg[i + 3]), seg = jpeg.subarray(i, i + len);
    if (jpeg[i + 1] !== 0xe0) add();
    if (!(jpeg[i + 1] === 0xe1 && seg[4] === 0x45 && seg[5] === 0x78 && seg[6] === 0x69 && seg[7] === 0x66)) parts.push(seg);
    i += len;
  }
  add(); parts.push(jpeg.subarray(i));
  const out = new Uint8Array(parts.reduce((n, a) => n + a.length, 0));
  let o = 0; for (const a of parts) { out.set(a, o); o += a.length; }
  return out;
}

// The stamp: address lines on top, then coordinates and date; `qr` adds a geo link on the right (Decision 809). `when` is a Date.
export function drawStamp(g, W, H, { lat, lng, when, lines, qr, map, acc = null, dir = null }) { // map: { image, credit } (Decision 812)
  const u = W / 1920, mono = (px) => `${px * u}px ui-monospace, Menlo, Consolas, monospace`;
  const c = `${Math.abs(lat).toFixed(6)}° ${lat < 0 ? 'S' : 'N'}   ${Math.abs(lng).toFixed(6)}° ${lng < 0 ? 'W' : 'E'}`;
  const d = `${when.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}  ${when.toLocaleDateString('en-GB', { weekday: 'short' })}  ${when.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;
  [acc, dir] = valid(acc, dir);
  const extra = [acc != null ? `± ${Math.round(acc)} m` : '', dir != null ? `${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(dir / 45) % 8]} ${Math.round(dir) % 360}°` : ''].filter(Boolean).join('   ');
  const wide = (s, px) => { g.font = mono(px); return g.measureText(s).width; };
  const pad = 24 * u, addr = lines.filter(Boolean);
  const w = Math.max(...addr.map((s) => wide(s, 17)), wide(c, 30), wide(d, 28), wide(extra, 28)) + 2 * pad;
  const textH = pad + addr.length * 26 * u + (addr.length ? 16 * u : 0) + 46 * u + 42 * u + (extra ? 40 * u : 0) + pad * 0.6;
  const code = qr ? qrMatrix(`geo:${lat.toFixed(6)},${lng.toFixed(6)}`) : null;
  const n = code ? code.length + 8 : 0; // 4 white modules on every side
  const m = code ? Math.max(2, Math.round(Math.max(textH - pad, 190 * u) / n)) : 0; // whole pixels per module
  const side = n * m, ms = map ? Math.round(Math.max(textH - pad, 260 * u)) : 0, mw = map ? ms + pad / 2 : 0;
  const bodyH = Math.max(textH, side ? side + pad : 0, ms ? ms + pad : 0), px = Math.max(10, 15 * u), creditH = map ? px + pad / 2 : 0;
  g.font = `${px}px sans-serif`;
  const h = bodyH + creditH, full = Math.max(mw + w + (side ? side + pad / 2 : 0), map ? g.measureText(map.credit).width + pad : 0);
  const left0 = Math.round((W - full) / 2), x = left0 + mw, y = Math.round(H - h - 42 * u);
  g.save();
  g.fillStyle = 'rgba(22,17,14,0.88)'; g.beginPath(); g.roundRect(left0, y, full, h, 10 * u); g.fill();
  g.fillStyle = '#f2a93b'; g.fillRect(left0, y, 4 * u, h);
  if (map) {
    g.drawImage(map.image, left0 + pad / 2, y + Math.round((bodyH - ms) / 2), ms, ms);
    g.fillStyle = '#d9d4cc'; g.font = `${px}px sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(map.credit, left0 + pad / 2, y + bodyH + creditH / 2 - pad / 6);
  }
  let t = y + (bodyH - textH) / 2 + pad; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = mono(17);
  for (const s of addr) { g.fillText(s, x + w / 2, t + 13 * u); t += 26 * u; }
  if (addr.length) { g.fillStyle = 'rgba(242,169,59,0.3)'; g.fillRect(x + pad * 0.5, t + 4 * u, w - pad, 2 * u); t += 16 * u; }
  g.textAlign = 'left'; g.fillStyle = '#f2b23c'; g.font = mono(30); g.fillText(c, x + pad, t + 23 * u);
  g.fillStyle = '#d9d4cc'; g.font = mono(28); g.fillText(d, x + pad, t + 23 * u + 44 * u);
  if (extra) g.fillText(extra, x + pad, t + 23 * u + 84 * u);
  if (code) {
    const left = x + w, top = y + Math.round((bodyH - side) / 2);
    g.fillStyle = '#fff'; g.fillRect(left, top, side, side);
    g.fillStyle = '#000';
    code.forEach((r, j) => r.forEach((on, i) => { if (on) g.fillRect(left + (i + 4) * m, top + (j + 4) * m, m, m); }));
  }
  g.restore();
}

// Whether the first EXIF block of a JPEG holds a GPS directory and a DateTime (read back to confirm a save).
export function readExif(jpeg) {
  let i = 2;
  while (i + 4 <= jpeg.length && jpeg[i] === 0xff && jpeg[i + 1] !== 0xda) {
    const len = 2 + ((jpeg[i + 2] << 8) | jpeg[i + 3]);
    if (jpeg[i + 1] === 0xe1 && jpeg[i + 4] === 0x45 && jpeg[i + 5] === 0x78) {
      const dv = new DataView(jpeg.buffer, jpeg.byteOffset + i + 10, len - 8), le = dv.getUint8(0) === 0x49, tags = [];
      const at = dv.getUint32(4, le), n = dv.getUint16(at, le);
      for (let k = 0; k < n; k++) tags.push(dv.getUint16(at + 2 + 12 * k, le));
      return { gps: tags.includes(0x8825), time: tags.includes(0x0132) };
    }
    i += len;
  }
  return { gps: false, time: false };
}
