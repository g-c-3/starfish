// mapprov.js — optional map providers (up to two) for saved Location entries (Decisions 345, 346, 348). Off until the person sets one.
// The only code that fetches map data. It fetches only after a tap of Show map (or Load more detail) in a Home location's detail,
// never on open and never in the background, and only the tiles in view. The provider sees those tile numbers (roughly the place) and
// the phone's address. Tiles viewed are saved with the location (maptiles.js) and shown later with no network. The template and key
// live in the app's settings on this phone; neither is in any backup.
import '../css/mapprov.css';
import { t } from './i18n.js';
import { cachedTile, storeTile, clearAllTiles, countTiles } from './maptiles.js';

// Slot 1 keeps the original keys. Slot 2 is optional. Neither is in any backup.
const KEYS = [{ tpl: 'map_provider_template', key: 'map_provider_key' }, { tpl: 'map_provider2_template', key: 'map_provider2_key' }];
export const START_Z = 16; // the zoom of a location never opened before
const TILE = 256, MIN_Z = 3, MAX_Z = 19;

// Prefill only. Templates and sign-up pages change; the person checks the provider's own documentation.
const PRESETS = [
  { id: 'maptiler', name: 'MapTiler', site: 'maptiler.com', where: 'Account > API keys', tpl: 'https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key={key}' },
  { id: 'stadia', name: 'Stadia Maps', site: 'stadiamaps.com', where: 'Dashboard > Manage properties > API key', tpl: 'https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}.png?api_key={key}' },
  { id: 'thunderforest', name: 'Thunderforest', site: 'thunderforest.com', where: 'Account > API keys', tpl: 'https://tile.thunderforest.com/atlas/{z}/{x}/{y}.png?apikey={key}' },
  { id: 'geoapify', name: 'Geoapify', site: 'geoapify.com', where: 'Projects > API keys', tpl: 'https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey={key}' },
  { id: 'mapbox', name: 'Mapbox', site: 'mapbox.com', where: 'Account > Tokens (public token)', tpl: 'https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256/{z}/{x}/{y}?access_token={key}' },
];

// The providers that are set, in slot order: [{ slot, tpl, key }].
export async function loadProviders(metaGet) {
  const out = [];
  for (let i = 0; i < KEYS.length; i++) {
    const tpl = (await metaGet(KEYS[i].tpl, '')) || '';
    const key = (await metaGet(KEYS[i].key, '')) || '';
    if (tpl) out.push({ slot: i + 1, tpl, key });
  }
  return out;
}

export function validateTemplate(tpl, key) {
  if (!/^https:\/\//i.test(tpl)) return t('js.mapprov.err_https');
  for (const ph of ['{z}', '{x}', '{y}']) if (!tpl.includes(ph)) return t('js.mapprov.err_needs', { ph });
  if (tpl.includes('{key}') && !key) return t('js.mapprov.err_key');
  return '';
}

export function tileUrl(tpl, key, z, x, y) {
  return tpl.split('{z}').join(String(z)).split('{x}').join(String(x)).split('{y}').join(String(y)).split('{key}').join(encodeURIComponent(key));
}

// Slippy-map position of a point at zoom z, in tile units.
export function tilePos(lat, lng, z) {
  const n = 2 ** z, r = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180;
  return { x: ((lng + 180) / 360) * n, y: ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n };
}

// Provider dialog: two providers, the second optional. register({ finish }) / register(null) lets a lock or Back close it.
// Resolves true when saved or removed.
export function openProviderDialog({ metaGet, metaSet, toast, register, db }) {
  return new Promise(async (resolve) => {
    const cur = await loadProviders(metaGet);
    const el = document.createElement('div');
    el.id = 'map-provider-dialog';
    el.className = 'modal-overlay';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    const section = (n) => `<section class="mp-sec">
      <h4 class="mp-h">${n === 1 ? t('js.mapprov.provider1') : t('js.mapprov.provider2')}</h4>
      <label class="mp-l">${t('js.mapprov.provider')}<select class="mp-preset"><option value="">${t('js.mapprov.custom')}</option>${PRESETS.map((p) => `<option value="${p.id}">${p.name}</option>`).join('')}</select></label>
      <p class="mp-reg"></p>
      <label class="mp-l">${t('js.mapprov.tile_url')}<input type="url" class="mp-tpl" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${n === 1 ? t('js.mapprov.ph_tpl1') : t('js.mapprov.ph_tpl2')}"></label>
      <label class="mp-l">${t('js.mapprov.key')}<input type="password" class="mp-key" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${t('js.mapprov.ph_key')}"></label>
    </section>`;
    el.innerHTML = `<div class="modal-box mp-box">
      <h3>${t('js.mapprov.title')}</h3>
      <p class="mp-note">${t('js.mapprov.note')}</p>
      ${section(1)}${section(2)}
      <p class="mp-err" aria-live="polite"></p>
      <button type="button" class="mp-save">${t('js.mapprov.save')}</button>
      <button type="button" class="secondary-btn mp-remove">${t('js.mapprov.remove_all')}</button>
      <button type="button" class="secondary-btn mp-clear">${t('js.mapprov.clear_maps')}</button>
      <button type="button" class="secondary-btn mp-cancel">${t('js.mapprov.cancel')}</button>
    </div>`;
    const q = (s) => el.querySelector(s);
    const err = q('.mp-err');
    const secs = [...el.querySelectorAll('.mp-sec')].map((s, i) => {
      const o = { preset: s.querySelector('.mp-preset'), reg: s.querySelector('.mp-reg'), tpl: s.querySelector('.mp-tpl'), key: s.querySelector('.mp-key') };
      const c = cur.find((p) => p.slot === i + 1);
      if (c) { o.tpl.value = c.tpl; o.key.value = c.key; const m = PRESETS.find((p) => p.tpl === c.tpl); if (m) o.preset.value = m.id; }
      const paintReg = () => {
        const p = PRESETS.find((x) => x.id === o.preset.value);
        o.reg.textContent = p ? t('js.mapprov.register', { site: p.site, where: p.where }) : t('js.mapprov.any');
      };
      o.preset.onchange = () => { const p = PRESETS.find((x) => x.id === o.preset.value); if (p) o.tpl.value = p.tpl; paintReg(); };
      paintReg();
      return o;
    });
    let done = false;
    const finish = (v) => { if (done) return; done = true; el.remove(); if (register) register(null); resolve(v); };
    q('.mp-cancel').onclick = () => finish(false);
    const clr = q('.mp-clear');
    let armed = false;
    countTiles(db).then((n) => { if (!n) clr.disabled = true; }).catch(() => {});
    clr.onclick = async () => {
      if (!armed) { armed = true; clr.textContent = t('js.mapprov.clear_confirm'); return; }
      try { await clearAllTiles(db); toast(t('js.mapprov.maps_deleted')); clr.disabled = true; } catch { toast(t('js.mapprov.maps_delete_fail')); }
      armed = false; clr.textContent = t('js.mapprov.clear_maps');
    };
    q('.mp-remove').onclick = async () => {
      for (const k of KEYS) { await metaSet(k.tpl, ''); await metaSet(k.key, ''); }
      if (db) await db.run(`DELETE FROM meta WHERE key LIKE 'map_last:%'`);
      toast(t('js.mapprov.removed')); finish(true);
    };
    q('.mp-save').onclick = async () => {
      const v = secs.map((o) => ({ tpl: o.tpl.value.trim(), key: o.key.value.trim() }));
      const filled = v.map((x) => !!(x.tpl || x.key)); // an empty provider is none
      if (!filled[0] && !filled[1]) { err.textContent = validateTemplate('', ''); return; }
      for (let i = 0; i < 2; i++) {
        if (!filled[i]) continue;
        const bad = validateTemplate(v[i].tpl, v[i].key);
        if (bad) { err.textContent = t('js.mapprov.err_provider', { n: i + 1, msg: bad }); return; }
      }
      const two = filled[0] && filled[1];
      const none = { tpl: '', key: '' };
      const first = filled[0] ? v[0] : v[1]; // only the second filled: it becomes the one provider (Decision 348)
      if (!filled[0] && db) {
        // its saved tiles move with it
        await db.run(`INSERT OR REPLACE INTO location_tiles (entry_id, z, x, y, lat, lng, data) SELECT entry_id, z, x, y, lat, lng, data FROM location_tiles2`);
        await db.run(`DELETE FROM location_tiles2`);
      }
      if (!two && db) await db.run(`DELETE FROM meta WHERE key LIKE 'map_last:%'`); // slot numbers changed or only one map is left
      const second = two ? v[1] : none;
      await metaSet(KEYS[0].tpl, first.tpl); await metaSet(KEYS[0].key, first.key);
      await metaSet(KEYS[1].tpl, second.tpl); await metaSet(KEYS[1].key, second.key);
      toast(t(two ? 'js.mapprov.saved_two' : 'js.mapprov.saved_one'));
      finish(true);
    };
    if (register) register({ finish: () => finish(false) });
    document.body.appendChild(el);
  });
}

// Map thumbnail for the stamp (Decision 812): only providers whose terms allow their map in a saved picture, asked after a tap, Home only.
const STAMP_Z = 15, STAMP_SIDE = 400;
const STAMPERS = [
  { host: 'maps.geoapify.com', name: 'Geoapify', credit: 'Powered by Geoapify | © OpenMapTiles © OpenStreetMap contributors' },
  { host: 'tile.thunderforest.com', name: 'Thunderforest', credit: 'Maps © www.thunderforest.com, Data © www.osm.org/copyright' },
];
// -> { name, get(lat, lng) -> { image, credit } }, or null when no set provider qualifies.
export function stampSource(providers) {
  for (const prov of providers) {
    const s = STAMPERS.find((x) => prov.tpl.startsWith(`https://${x.host}/`));
    if (s) return { name: s.name, get: async (lat, lng) => ({ image: await stampImage(s, prov, lat, lng), credit: s.credit }) };
  }
  return null;
}
async function picture(url) {
  const res = await fetch(url, { referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`http ${res.status}`);
  return createImageBitmap(await res.blob());
}
async function stampImage(s, prov, lat, lng) {
  const c = Object.assign(document.createElement('canvas'), { width: STAMP_SIDE, height: STAMP_SIDE }), g = c.getContext('2d');
  if (s.name === 'Geoapify') { // its static map service, the one its terms name for storing
    const style = prov.tpl.split('/v1/tile/')[1]?.split('/')[0] || 'osm-bright';
    g.drawImage(await picture(`https://maps.geoapify.com/v1/staticmap?style=${style}&width=${STAMP_SIDE}&height=${STAMP_SIDE}&center=lonlat:${lng},${lat}&zoom=${STAMP_Z - 1}&apiKey=${encodeURIComponent(prov.key)}`), 0, 0, STAMP_SIDE, STAMP_SIDE); // its zoom counts 512 px tiles
  } else {
    const n = 2 ** STAMP_Z, p = tilePos(lat, lng, STAMP_Z), left = p.x * TILE - STAMP_SIDE / 2, top = p.y * TILE - STAMP_SIDE / 2, jobs = [];
    for (let ty = Math.floor(top / TILE); ty * TILE < top + STAMP_SIDE; ty++) for (let tx = Math.floor(left / TILE); tx * TILE < left + STAMP_SIDE; tx++) {
      if (ty < 0 || ty >= n) continue;
      jobs.push(picture(tileUrl(prov.tpl, prov.key, STAMP_Z, ((tx % n) + n) % n, ty)).then((img) => g.drawImage(img, Math.round(tx * TILE - left), Math.round(ty * TILE - top), TILE, TILE)));
    }
    await Promise.all(jobs);
  }
  const mid = STAMP_SIDE / 2; // the pin's tip is on the position
  g.fillStyle = '#d93025'; g.strokeStyle = '#fff'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(mid, mid); g.bezierCurveTo(mid - 8, mid - 20, mid - 24, mid - 28, mid - 24, mid - 46); g.arc(mid, mid - 46, 24, Math.PI, 0); g.bezierCurveTo(mid + 24, mid - 28, mid + 8, mid - 20, mid, mid); g.fill(); g.stroke();
  return c;
}

async function fetchDataUrl(url) {
  const res = await fetch(url, { referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`http ${res.status}`); // an error image (wrong key) is shown, never saved
  const blob = await res.blob();
  if (!/^image\//.test(blob.type)) throw new Error('not an image');
  return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
}

// Fills `host` (a box sized by CSS; the zoom text goes to onZoom) with the map, centred on the point. Pinch zooms between 3 and 19, continuously.
// Tiles come from the saved copy first; the provider is asked only while `online` is true (after the person's tap); each tile fetched
// is saved with the location, in the table of `slot` (1 or 2, one per provider). Returns { goOnline(provider) }.
export function renderMap(host, { lat, lng }, { db, entryId, provider, online, onZoom, slot = 1, zoom, onZoomed }) {
  const st = { zf: Number.isFinite(zoom) ? Math.max(MIN_Z, Math.min(MAX_Z, zoom)) : START_Z, provider: provider || null, online: !!online, noStore: false, builtZ: null, token: 0 };
  host.textContent = '';
  host.classList.add('mp-host');
  const mosaic = document.createElement('div'); mosaic.className = 'mp-mosaic';
  const pin = document.createElement('div'); pin.className = 'mp-pin';
  host.append(mosaic, pin);

  function paintLabel() {
    if (onZoom) onZoom(t('js.mapprov.zoom', { z: st.zf.toFixed(1) }) + (st.noStore ? t('js.mapprov.not_saved') : '')); // shown by the caller, outside the map
  }

  async function loadTile(img, z, tx, ty, token) {
    const c = await cachedTile(db, entryId, z, tx, ty, slot).catch(() => null);
    if (c) { if (token === st.token) img.src = c; return; }
    if (!st.online || !st.provider) { img.classList.add('mp-blank'); return; }
    const url = tileUrl(st.provider.tpl, st.provider.key, z, tx, ty);
    try {
      const data = await fetchDataUrl(url);
      await storeTile(db, entryId, lat, lng, z, tx, ty, data, slot);
      if (token === st.token) img.src = data;
    } catch (e) {
      if (token !== st.token) return;
      img.src = url; // shown straight from the provider; saved only when the provider allows reading it
      if (e instanceof TypeError && !st.noStore) { st.noStore = true; paintLabel(); }
    }
  }

  function draw() {
    const w = host.clientWidth || 320, h = host.clientHeight || 160;
    const zi = Math.max(MIN_Z, Math.min(MAX_Z, Math.floor(st.zf + 1e-6)));
    const n = 2 ** zi, p = tilePos(lat, lng, zi), ix = Math.floor(p.x), iy = Math.floor(p.y);
    const px = (p.x - (ix - 2)) * TILE, py = (p.y - (iy - 1)) * TILE; // the point inside the 5 x 3 mosaic
    mosaic.style.left = `${w / 2 - px}px`; mosaic.style.top = `${h / 2 - py}px`;
    mosaic.style.transformOrigin = `${px}px ${py}px`;
    mosaic.style.transform = `scale(${2 ** (st.zf - zi)})`;
    if (st.builtZ !== zi) {
      st.builtZ = zi; st.token++;
      mosaic.textContent = '';
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const ty = iy + dy;
          if (ty < 0 || ty >= n) continue;
          const img = document.createElement('img');
          img.width = TILE; img.height = TILE; img.alt = ''; img.referrerPolicy = 'no-referrer'; img.draggable = false;
          img.style.left = `${(dx + 2) * TILE}px`; img.style.top = `${(dy + 1) * TILE}px`;
          mosaic.appendChild(img);
          loadTile(img, zi, (((ix + dx) % n) + n) % n, ty, st.token);
        }
      }
    }
    paintLabel();
  }

  // Two-finger pinch: the zoom follows the finger distance.
  const ptrs = new Map();
  let d0 = 0, z0 = 0;
  const dist = () => { const [a, b] = [...ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  host.addEventListener('pointerdown', (e) => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { host.setPointerCapture(e.pointerId); } catch { /* the gesture still works */ }
    if (ptrs.size === 2) { d0 = dist() || 1; z0 = st.zf; }
  });
  host.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size !== 2) return;
    st.zf = Math.max(MIN_Z, Math.min(MAX_Z, z0 + Math.log2(dist() / d0)));
    draw();
    if (onZoomed) onZoomed(st.zf, false); // the caller keeps the live zoom, so another provider opens at the same one
  });
  const up = (e) => {
    const pinching = ptrs.size === 2;
    ptrs.delete(e.pointerId);
    if (ptrs.size === 2) { d0 = dist() || 1; z0 = st.zf; }
    if (pinching && onZoomed) onZoomed(st.zf, true); // the pinch ended: the caller saves it
  };
  host.addEventListener('pointerup', up);
  host.addEventListener('pointercancel', up);

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (st.builtZ !== null) draw(); }).observe(host); // placed again if the box is sized after the first draw
  draw();
  return { goOnline(prov) { st.provider = prov; st.online = true; st.builtZ = null; draw(); } };
}
