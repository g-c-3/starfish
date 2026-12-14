// explorer.js — the File explorer screen (Decisions 206, 207, 211). Browses the phone's own storage, internal and removable
// (SD card, USB drive), like a file manager. Nothing here is encrypted or copied anywhere: it lists and opens what is on the
// phone. Needs "All files access", granted once in Android's own settings (native bridge: scripts/patch-explorer.js).

import { check } from './fieldcheck.js';
import { Filesystem, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { FileOpener } from '@capacitor-community/file-opener';
import { openFileViewer, VIEW_KINDS } from './explorer-view.js';
import * as manage from './explorer-manage.js';
import { startOps, destProblem, resultText, findConflicts, canReplace } from './explorer-ops.js';
import { isArchive, startExtract, openBrowse, listFolder, needsPassword, errorText, baseNameOf } from './explorer-archive.js';
import { attachScrollThumb } from './scrollthumb.js';
import { attachPullToRefresh } from './pulltorefresh.js';
import { FORMATS, LEVELS, startPack, packBaseName, packResultText } from './explorer-pack.js';
import { trackJob } from './floatdock.js';
import { openSheet } from './sheet.js';
import * as lf from './fmt.js';
import { t as tex, tn as tnex } from './i18n.js';

const KIND_EXT = {
  text: ['txt', 'md', 'log', 'csv', 'tsv', 'json', 'xml', 'html', 'htm', 'css', 'js', 'ts', 'yml', 'yaml', 'ini', 'cfg', 'conf', 'java', 'kt', 'py', 'sh', 'sql', 'rtf', 'srt', 'vcf', 'ics',
    'c', 'h', 'cpp', 'cc', 'cxx', 'hpp', 'hh', 'hxx', 'cs', 'go', 'rs', 'php', 'rb', 'swift', 'dart', 'lua', 'pl', 'r', 'scala', 'gradle', 'kts', 'properties', 'toml', 'bat', 'cmd', 'ps1', 'tex', 'bib', 'sass', 'bash', 'jsx', 'tsx', 'mjs', 'cjs', 'vue', 'svelte', 'scss', 'less', 'env', 'gitignore', 'lock', 'diff', 'patch', 'asm', 'mk', 'cmake'],
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'avif', 'heic'],
  pdf: ['pdf'],
  audio: ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus', 'flac', 'amr', 'mid', 'midi'],
  video: ['mp4', 'webm', 'mkv', '3gp', 'mov', 'avi', 'm4v'],
  docx: ['docx', 'odt', 'doc', 'epub'], xlsx: ['xlsx', 'ods', 'xls'], pptx: ['pptx', 'odp', 'ppt'],
  archive: ['zip', 'gz', 'tar', '7z', 'rar', 'tgz', 'tbz', 'tbz2', 'txz', 'bz2', 'xz', 'cbz', 'cbr', 'jar'],
};
const MIME = {
  txt: 'text/plain', md: 'text/plain', csv: 'text/csv', json: 'application/json', xml: 'text/xml', html: 'text/html', rtf: 'application/rtf', pdf: 'application/pdf',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet', odp: 'application/vnd.oasis.opendocument.presentation',
  zip: 'application/zip', gz: 'application/gzip', tar: 'application/x-tar', '7z': 'application/x-7z-compressed',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac',
  mp4: 'video/mp4', mkv: 'video/x-matroska', webm: 'video/webm', mov: 'video/quicktime', '3gp': 'video/3gpp',
  epub: 'application/epub+zip', apk: 'application/vnd.android.package-archive', vcf: 'text/x-vcard', ics: 'text/calendar',
};
const SHORTCUTS = ['Download', 'DCIM', 'Documents', 'Pictures', 'Music', 'Movies'];

export function extOf(name) {
  const i = name.lastIndexOf('.');
  return i > 0 && i < name.length - 1 ? name.slice(i + 1).toLowerCase() : '';
}
export function kindOf(name) {
  const e = extOf(name);
  for (const [kind, list] of Object.entries(KIND_EXT)) if (list.includes(e)) return kind;
  return 'other';
}
// Unknown: in no list of the viewer kinds and with no known type, so it may be text (Decision 293).
// No extension at all is not an unknown type here; `needsAsk` below asks for it as well (Decision 469).
export const isUnknownType = (name) => extOf(name) !== '' && kindOf(name) === 'other' && !MIME[extOf(name)];
export const mimeOf = (name) => MIME[extOf(name)] || '*/*'; // '*/*' lets Android list every app that takes a file

export function formatSize(n) {
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v >= 100 || i === 0 && v >= 10 ? Math.round(v) : lf.num(v, 1)} ${units[i]}`;
}
export function formatDate(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return lf.date(d, { day: 'numeric', month: 'short', year: 'numeric' });
}
export const joinPath = (dir, name) => (dir.endsWith('/') ? dir : dir + '/') + name;
export function parentOf(path) {
  const i = path.replace(/\/+$/, '').lastIndexOf('/');
  return i <= 0 ? '/' : path.slice(0, i);
}
// Percent-encoded per segment: the plugin decodes a file:// URI, so a name holding %, # or ? still resolves to itself.
export const toFileUri = (path) => 'file://' + path.split('/').map(encodeURIComponent).join('/');
// Longest matching volume root, so /storage/ABCD-1234/x belongs to that drive and not to /storage.
export function volumeOf(path, volumes) {
  let best = null;
  for (const v of volumes) if ((path === v.path || path.startsWith(v.path + '/')) && (!best || v.path.length > best.path.length)) best = v;
  return best;
}
export function crumbs(volume, cwd) {
  const out = [{ name: volume.name, path: volume.path }];
  const rest = cwd.slice(volume.path.length).split('/').filter(Boolean);
  let p = volume.path;
  for (const seg of rest) { p = joinPath(p, seg); out.push({ name: seg, path: p }); }
  return out;
}
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
// Folders first; then the chosen key; name breaks ties.
export function sortEntries(list, { key = 'name', dir = 1 } = {}) {
  const cmp = (a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    let r = 0;
    if (key === 'date') r = a.mtime - b.mtime;
    else if (key === 'size') r = a.size - b.size;
    if (r === 0) return collator.compare(a.name, b.name) * (key === 'name' ? dir : 1);
    return r * dir;
  };
  return [...list].sort(cmp);
}

const bridge = () => (typeof window !== 'undefined' ? window.ArklyExplorer : null);

// The filesystem as explorer-manage.js expects it: plain paths in, the plugin underneath.
const fsApi = {
  stat: async (p) => { const r = await Filesystem.stat({ path: toFileUri(p) }); return { isDir: r.type === 'directory', size: r.size || 0, mtime: r.mtime || 0 }; },
  readdir: async (p) => ((await Filesystem.readdir({ path: toFileUri(p) })).files || []).map((f) => ({ name: f.name, isDir: f.type === 'directory', size: f.size || 0, mtime: f.mtime || 0 })),
  // The plugin rejects "Directory exists" even with recursive set; for a recursive call an existing folder is success.
  mkdir: async (p, recursive = false) => {
    try { await Filesystem.mkdir({ path: toFileUri(p), recursive }); } catch (err) {
      if (recursive) { try { if ((await fsApi.stat(p)).isDir) return; } catch { /* not there: the original error stands */ } }
      throw err;
    }
  },
  rename: (a, b) => Filesystem.rename({ from: toFileUri(a), to: toFileUri(b) }),
  deleteFile: (p) => Filesystem.deleteFile({ path: toFileUri(p) }),
  rmdir: (p) => Filesystem.rmdir({ path: toFileUri(p), recursive: true }),
  readText: async (p) => (await Filesystem.readFile({ path: toFileUri(p), encoding: Encoding.UTF8 })).data,
  writeText: (p, data) => Filesystem.writeFile({ path: toFileUri(p), data, encoding: Encoding.UTF8 }),
};
const sizeText = (n) => (n >= 1024 ? tex('js.explorer.size_bytes', { size: formatSize(n), bytes: n.toLocaleString() }) : formatSize(n));
const plural = (n, word) => (word === 'item' ? tnex('js.explorer.items', n) : word === 'file' ? tnex('js.explorer.files', n) : tnex('js.explorer.folders', n));
// The first reason a batch gave, for the toast: ": <reason>" or nothing.
const why = (r) => (r.error ? tex('js.explorer.reason', { reason: String(r.error).replace(/\.$/, '') }) : '');
function errText(err) {
  if (err?.code === 'name' || err?.code === 'exists' || err?.code === 'protected') return err.message;
  return err?.message ? tex('js.explorer.failed_msg', { msg: err.message }) : tex('js.explorer.failed');
}

// leaving() runs just before the screen hands over to another app or to Android's settings, so the app's lock-on-background
// does not fire for that one pause (the same flag the file pickers set, Decision 73).
// ui carries the app's own dialogs, image zoom and auto-lock timer for the built-in viewers (explorer-view.js).
// archive: { path, name, cleanup } opens that archive at once, read only (Decision 447): a stored archive from the Files folder or the Trash, as a
// temporary decrypted copy in the app's cache. There is no drive list and no Extract; leaving the archive closes the screen, then `cleanup`
// removes the copy.
export function openExplorer({ isVault = false, toast = () => {}, onClose = () => {}, leaving = () => {}, ui = {}, archive: peek = null } = {}) {
  const $ = (id) => document.getElementById(id);
  const screen = $('explorer-screen'), body = $('explorer-body'), titleEl = $('explorer-title');
  const crumbsEl = $('explorer-crumbs'), toolsEl = $('explorer-tools'), filterEl = $('explorer-filter');
  const st = { view: 'gate', volumes: [], volume: null, cwd: null, entries: [], sort: { key: 'name', dir: 1 }, hidden: false, filter: '', gen: 0, sel: new Set(), trash: [], from: null, arc: null, pick: null, resolve: null, ask: null, arcStack: [] };
  let closed = false, viewer = null, purged = false, job = null, browse = null;

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const icon = (id) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); const u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#' + id); s.appendChild(u); return s; };
  const hasAccess = () => { try { return !!bridge()?.hasAllFilesAccess(); } catch { return false; } };
  const readVolumes = () => { try { return JSON.parse(bridge().volumes() || '[]'); } catch { return []; } };

  function chrome({ title, folder, archive = false }) {
    clearSel();
    titleEl.textContent = title;
    crumbsEl.classList.toggle('hidden', !(folder || archive));
    toolsEl.classList.toggle('hidden', !(folder || archive));
    $('explorer-extract-btn').classList.toggle('hidden', !archive || !!peek);
    document.querySelector('#explorer-tools [data-sort="date"]')?.classList.toggle('hidden', archive); // entries carry no date
    $('explorer-hidden-btn').classList.toggle('hidden', !folder);
    $('explorer-new-btn').classList.toggle('hidden', !folder);
    $('explorer-trash-btn').classList.toggle('hidden', !(folder || st.view === 'roots'));
  }

  // ---- Selection (long-press) ----
  const selecting = () => st.sel.size > 0;
  function syncSelUi() {
    const on = selecting() && (st.view === 'folder' || st.view === 'trash' || st.view === 'archive');
    screen.classList.toggle('selecting', on);
    $('explorer-selbar').classList.toggle('hidden', !on);
    $('explorer-head').classList.toggle('hidden', on);
    $('explorer-selbar2').classList.toggle('hidden', !(on && st.view === 'folder'));
    if (!on) return;
    const n = st.sel.size, trash = st.view === 'trash', arc = st.view === 'archive';
    $('explorer-sel-count').textContent = tex('js.explorer.selected', { n });
    const single = (st.view === 'folder' || arc) && n === 1 && !selectedEntries()[0]?.isDir; // Open with: one file only
    $('explorer-sel-openwith').classList.toggle('hidden', !single);
    $('explorer-sel-compress').classList.toggle('hidden', st.view !== 'folder' || n < 1); // Compress: any selection outside an archive
    for (const id of ['explorer-sel-rename', 'explorer-sel-info']) { $(id).classList.toggle('hidden', trash || arc); $(id).disabled = n !== 1; }
    $('explorer-sel-restore').classList.toggle('hidden', !trash);
    $('explorer-sel-delete').classList.toggle('hidden', arc); // an archive is read-only
    $('explorer-sel-share').disabled = arc || trash || selectedEntries().some((e) => e.isDir); // only files can be shared
    const one = n === 1 && !trash && !arc ? selectedEntries()[0] : null;
    $('explorer-sel-extract').classList.toggle('hidden', !!peek || !(arc || (one && !one.isDir && isArchive(one.name))));
    const del = $('explorer-sel-delete');
    del.setAttribute('aria-label', trash ? tex('js.explorer.delete_forever') : tex('js.explorer.delete')); del.title = trash ? tex('js.explorer.delete_forever') : tex('js.explorer.delete');
  }
  function markRows() {
    body.querySelectorAll('.explorer-row[data-key]').forEach((r) => r.classList.toggle('is-selected', st.sel.has(r.dataset.key)));
  }
  function clearSel() { if (st.sel.size) st.sel.clear(); syncSelUi(); markRows(); }
  function toggleSel(key) {
    if (st.sel.has(key)) st.sel.delete(key); else st.sel.add(key);
    ui.onActivity?.(); syncSelUi(); markRows();
  }
  // A tap opens (or toggles while selecting, or always in the trash); a long press starts or extends a selection.
  function bindRow(row, key, onTap) {
    row.dataset.key = key;
    let timer = null, x = 0, y = 0, fired = false;
    const stop = () => { clearTimeout(timer); timer = null; };
    row.addEventListener('pointerdown', (ev) => { fired = false; x = ev.clientX; y = ev.clientY; stop(); timer = setTimeout(() => { timer = null; fired = true; toggleSel(key); }, 450); });
    row.addEventListener('pointermove', (ev) => { if (timer && Math.hypot(ev.clientX - x, ev.clientY - y) > 10) stop(); });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) row.addEventListener(t, stop);
    row.addEventListener('contextmenu', (ev) => ev.preventDefault());
    row.addEventListener('click', () => { if (fired) { fired = false; return; } if (selecting() || st.view === 'trash') toggleSel(key); else onTap(); });
    if (st.sel.has(key)) row.classList.add('is-selected');
  }
  function rowIcon(name, isDir) {
    const ico = el('span', 'row-icon');
    const ext = isDir ? '' : extOf(name);
    if (!isDir && ext && ext.length <= 4) { ico.classList.add('ext-badge'); ico.dataset.len = String(ext.length); ico.textContent = ext; }
    else ico.appendChild(icon('i-file'));
    return ico;
  }
  function message(text, buttons = []) {
    body.replaceChildren();
    const box = el('div', 'explorer-note');
    box.appendChild(el('p', '', text));
    for (const [label, fn] of buttons) { const b = el('button', '', label); b.addEventListener('click', fn); box.appendChild(b); }
    body.appendChild(box);
  }

  function showGate() {
    st.view = 'gate';
    chrome({ title: tex('js.explorer.title'), folder: false });
    if (!bridge()) { message(tex('js.explorer.android_only')); return; }
    message(tex('js.explorer.gate_text'), [
      [tex('js.explorer.allow_access'), () => { try { leaving(); bridge().requestAllFilesAccess(); } catch { toast(tex('js.explorer.settings_failed')); } }],
    ]);
  }

  function showRoots() {
    if (!hasAccess()) { showGate(); return; }
    st.view = 'roots';
    st.volumes = readVolumes();
    chrome({ title: tex('js.explorer.title'), folder: false });
    body.replaceChildren();
    if (!st.volumes.length) { message(tex('js.explorer.no_storage'), [[tex('js.explorer.refresh'), showRoots]]); return; }
    const list = el('div', 'explorer-list');
    for (const v of st.volumes) {
      const row = el('button', 'explorer-row');
      row.appendChild(el('span', 'row-icon').appendChild(icon('i-storage')).parentNode);
      const text = el('span', 'explorer-text');
      text.appendChild(el('span', 'explorer-name', v.usb ? tex('js.explorer.usb', { name: v.name }) : v.name));
      text.appendChild(el('span', 'explorer-meta', v.total ? tex('js.explorer.free_of', { free: formatSize(v.free), total: formatSize(v.total) }) : v.path));
      row.appendChild(text);
      row.addEventListener('click', () => showFolder(v.path));
      list.appendChild(row);
    }
    const primary = st.volumes.find((v) => v.primary) || st.volumes[0];
    list.appendChild(el('div', 'explorer-section', tex('js.explorer.quick_access')));
    for (const name of SHORTCUTS) {
      const row = el('button', 'explorer-row');
      row.appendChild(el('span', 'row-icon').appendChild(icon('i-file')).parentNode);
      const text = el('span', 'explorer-text');
      text.appendChild(el('span', 'explorer-name', name));
      row.appendChild(text);
      row.addEventListener('click', () => showFolder(joinPath(primary.path, name)));
      list.appendChild(row);
    }
    body.appendChild(list);
    purgeExpired();
  }

  async function showFolder(path) {
    if (!hasAccess()) { showGate(); return; }
    if (!st.volumes.length) st.volumes = readVolumes();
    const volume = volumeOf(path, st.volumes);
    if (!volume) { toast(tex('js.explorer.unknown_storage')); return; }
    const gen = ++st.gen;
    st.view = 'folder'; st.volume = volume; st.cwd = path; st.filter = ''; filterEl.value = '';
    chrome({ title: path === volume.path ? volume.name : path.split('/').pop(), folder: true });
    renderCrumbs();
    message(tex('js.explorer.loading'));
    try {
      const r = await Filesystem.readdir({ path: toFileUri(path) });
      if (gen !== st.gen || closed) return;
      st.entries = (r.files || []).map((f) => ({ name: f.name, isDir: f.type === 'directory', size: f.size || 0, mtime: f.mtime || 0, path: joinPath(path, f.name) }));
      renderList();
    } catch (e) {
      if (gen !== st.gen || closed) return;
      st.entries = [];
      message(e?.message ? tex('js.explorer.cannot_open_why', { msg: e.message }) : tex('js.explorer.cannot_open'), [[tex('js.explorer.back_to_storage'), showRoots]]);
    }
  }

  function renderCrumbs() {
    crumbsEl.replaceChildren();
    const parts = crumbs(st.volume, st.cwd);
    parts.forEach((c, i) => {
      if (i) crumbsEl.appendChild(el('span', 'crumb-sep', '›'));
      const b = el('button', 'crumb' + (i === parts.length - 1 ? ' current' : ''), c.name);
      b.addEventListener('click', () => showFolder(c.path));
      crumbsEl.appendChild(b);
    });
    crumbsEl.scrollLeft = crumbsEl.scrollWidth;
  }

  function renderArcCrumbs() {
    crumbsEl.replaceChildren();
    const segs = st.arc.prefix ? st.arc.prefix.split('/') : [];
    const parts = [{ name: st.arc.name, prefix: '' }, ...segs.map((n, i) => ({ name: n, prefix: segs.slice(0, i + 1).join('/') }))];
    parts.forEach((c, i) => {
      if (i) crumbsEl.appendChild(el('span', 'crumb-sep', '›'));
      const b = el('button', 'crumb' + (i === parts.length - 1 ? ' current' : ''), c.name);
      b.addEventListener('click', () => showArchiveDir(c.prefix));
      crumbsEl.appendChild(b);
    });
    crumbsEl.scrollLeft = crumbsEl.scrollWidth;
  }

  // What the list shows now: hidden-file toggle, name filter and sort applied.
  function shownItems() {
    let items = st.view === 'archive' ? st.arc.items : st.entries;
    if (!st.hidden && st.view !== 'archive') items = items.filter((e) => !e.name.startsWith('.'));
    const q = st.filter.trim().toLowerCase();
    if (q) items = items.filter((e) => e.name.toLowerCase().includes(q));
    return sortEntries(items, st.sort);
  }

  function renderList() {
    if (st.view !== 'folder' && st.view !== 'archive') return;
    const q = st.filter.trim().toLowerCase();
    const items = shownItems();
    document.querySelectorAll('#explorer-tools [data-sort]').forEach((b) => {
      const on = b.dataset.sort === st.sort.key;
      b.classList.toggle('active', on);
      b.textContent = b.dataset.label + (on ? (st.sort.dir === 1 ? ' ↑' : ' ↓') : '');
    });
    body.replaceChildren();
    if (!items.length) { message(q ? tex('js.explorer.no_match') : st.view === 'archive' ? tex('js.explorer.archive_empty') : tex('js.explorer.folder_empty')); return; }
    const list = el('div', 'explorer-list');
    for (const e of items) {
      const row = el('button', 'explorer-row');
      row.appendChild(rowIcon(e.name, e.isDir));
      const text = el('span', 'explorer-text');
      text.appendChild(el('span', 'explorer-name', e.name));
      text.appendChild(el('span', 'explorer-meta', e.isDir ? (e.mtime ? tex('js.explorer.folder_dated', { date: formatDate(e.mtime) }) : tex('js.explorer.folder')) : [formatSize(e.size), formatDate(e.mtime)].filter(Boolean).join(' · ')));
      row.appendChild(text);
      bindRow(row, e.path, () => (st.view === 'archive' ? (e.isDir ? showArchiveDir(e.path) : openArcEntry(e)) : (e.isDir ? showFolder(e.path) : openFile(e))));
      list.appendChild(row);
    }
    body.appendChild(list);
    syncSelUi();
  }

  const selectedEntries = () => (st.view === 'archive' ? st.arc.items : st.entries).filter((e) => st.sel.has(e.path));
  function returnToFolder() {
    st.view = 'folder';
    chrome({ title: st.cwd === st.volume.path ? st.volume.name : st.cwd.split('/').pop(), folder: true });
    renderCrumbs(); renderList();
  }
  // Runs a change in the current folder, then lists it again. A navigation during the dialog drops the follow-up.
  async function afterChange(cwd) { if (!closed && st.view === 'folder' && st.cwd === cwd) await showFolder(cwd); }

  async function actNewFolder() {
    const cwd = st.cwd;
    const raw = await ui.askText?.({ title: tex('js.explorer.new_folder'), placeholder: tex('js.explorer.folder_name'), ok: tex('js.explorer.create'), isVault, validate: needName });
    if (raw === null || raw === undefined) return;
    try { await manage.makeFolder(fsApi, cwd, raw); toast(tex('js.explorer.folder_created')); } catch (err) { toast(errText(err)); }
    await afterChange(cwd);
  }
  async function actRename() {
    const items = selectedEntries();
    if (items.length !== 1) return;
    const [e] = items, cwd = st.cwd, volume = st.volume;
    const raw = await ui.askText?.({ title: e.isDir ? tex('js.explorer.rename_folder') : tex('js.explorer.rename_file'), initial: e.name, ok: tex('js.explorer.rename'), isVault, validate: needName });
    if (raw === null || raw === undefined) return;
    try { await manage.renameEntry(fsApi, e, raw, volume); toast(tex('js.explorer.renamed')); } catch (err) { toast(errText(err)); }
    st.sel.clear();
    await afterChange(cwd);
  }
  async function actDelete() {
    const items = selectedEntries();
    if (!items.length) return;
    const cwd = st.cwd, volume = st.volume, n = items.length;
    const yes = await ui.askYesNo?.({
      title: n === 1 ? tex('js.explorer.trash_q_one') : tex('js.explorer.trash_q_many', { n }),
      text: n === 1 ? tex('js.explorer.trash_text_one', { name: items[0].name, days: manage.TRASH_DAYS }) : tex('js.explorer.trash_text_many', { days: manage.TRASH_DAYS }),
      yes: tex('js.explorer.move_to_trash'), no: tex('js.explorer.cancel'),
    });
    if (!yes) return;
    const r = await manage.trashEntries(fsApi, items, volume);
    st.sel.clear();
    const what = plural(r.done, 'item');
    toast(r.failed ? tex('js.explorer.moved_failed', { what, failed: r.failed, why: why(r) }) : tex('js.explorer.moved', { what }));
    await afterChange(cwd);
  }
  // Properties is a dashboard dialog over the list (Decision 450): Close, a tap outside and Back end it.
  async function showProps(e) {
    let live = true;
    const stamp = (ms) => (ms ? lf.dateTime(new Date(ms)) : '—');
    let size, mod, cont;
    sheet({
      title: tex('js.explorer.properties'), onClose: () => { live = false; },
      build: (host) => {
        const hero = el('div', 'sheet-hero'), ic = el('div', 'sheet-hero-ic'), txt = el('div', '');
        ic.innerHTML = e.isDir ? '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/></svg>'
          : '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/></svg>';
        txt.append(el('div', 'sheet-hero-name', e.name), el('div', 'sheet-hero-type', e.isDir ? tex('js.explorer.folder') : (extOf(e.name) ? tex('js.explorer.ext_file', { ext: extOf(e.name).toUpperCase() }) : tex('js.explorer.file'))));
        hero.append(ic, txt);
        const grid = el('div', 'sheet-grid');
        const card = (k, v, cls = '') => { const c = el('div', `sheet-card ${cls}`); c.append(el('div', 'k', k)); const val = el('div', 'v', v); c.append(val); grid.append(c); return val; };
        size = card(tex('js.explorer.size'), e.isDir ? tex('js.explorer.calculating') : sizeText(e.size), 'big');
        mod = card(tex('js.explorer.modified'), stamp(e.mtime));
        if (e.isDir) cont = card(tex('js.explorer.contains_label'), tex('js.explorer.calculating'), 'wide');
        card(tex('js.explorer.location'), parentOf(e.path), 'wide');
        host.append(hero, grid);
      },
    });
    try {
      const p = await manage.propertiesOf(fsApi, e);
      if (!live || closed) return;
      size.textContent = p.partial ? tex('js.explorer.size_more', { size: sizeText(p.size) }) : sizeText(p.size);
      mod.textContent = stamp(p.mtime || e.mtime);
      if (cont) cont.textContent = p.partial ? tex('js.explorer.contains_partial', { files: plural(p.files, 'file'), folders: plural(p.folders, 'folder') }) : tex('js.explorer.contains', { files: plural(p.files, 'file'), folders: plural(p.folders, 'folder') });
    } catch {
      if (!live || closed) return;
      size.textContent = tex('js.explorer.not_available');
      if (cont) cont.textContent = tex('js.explorer.not_available');
    }
  }
  function actInfo() { const items = selectedEntries(); if (items.length === 1) showProps(items[0]); }

  // ---- Trash (Decision 213): one list for every storage, the same from the Home and the Vault card ----
  async function purgeExpired() {
    if (purged || !hasAccess()) return;
    purged = true;
    try {
      const old = manage.expired(await manage.listTrash(fsApi, st.volumes));
      if (old.length) await manage.purgeItems(fsApi, old);
    } catch { /* best effort; tried again at the next open */ }
  }
  async function showTrash() {
    if (!hasAccess()) { showGate(); return; }
    if (!st.volumes.length) st.volumes = readVolumes();
    const gen = ++st.gen;
    st.from = st.view === 'folder' ? { cwd: st.cwd } : st.view === 'trash' ? st.from : null;
    st.view = 'trash';
    chrome({ title: tex('js.explorer.trash'), folder: false });
    message(tex('js.explorer.loading'));
    try { st.trash = await manage.listTrash(fsApi, st.volumes); } catch { st.trash = []; }
    if (gen !== st.gen || closed) return;
    renderTrash();
  }
  function renderTrash() {
    if (st.view !== 'trash') return;
    for (const k of [...st.sel]) if (!st.trash.some((t) => t.id === k)) st.sel.delete(k);
    syncSelUi();
    if (!st.trash.length) { message(tex('js.explorer.trash_empty')); return; }
    body.replaceChildren();
    const banner = el('div', 'explorer-banner');
    banner.appendChild(el('div', '', tex('js.explorer.trash_banner', { days: manage.TRASH_DAYS })));
    const empty = el('button', '', tex('js.explorer.empty_trash'));
    empty.addEventListener('click', actEmpty);
    banner.appendChild(empty);
    body.appendChild(banner);
    const list = el('div', 'explorer-list');
    for (const t of st.trash) {
      const row = el('button', 'explorer-row');
      row.appendChild(rowIcon(t.name, t.isDir));
      const text = el('span', 'explorer-text');
      text.appendChild(el('span', 'explorer-name', t.name));
      text.appendChild(el('span', 'explorer-meta', [t.isDir ? tex('js.explorer.folder') : formatSize(t.size), tex('js.explorer.deleted_on', { date: formatDate(t.deleted) }), tex('js.explorer.from_path', { path: parentOf(t.from) })].filter(Boolean).join(' · ')));
      row.appendChild(text);
      bindRow(row, t.id, () => {});
      list.appendChild(row);
    }
    body.appendChild(list);
  }
  const selectedTrash = () => st.trash.filter((t) => st.sel.has(t.id));
  async function actRestore() {
    const items = selectedTrash();
    if (!items.length) return;
    const r = await manage.restoreItems(fsApi, items);
    st.sel.clear();
    toast(r.failed ? tex('js.explorer.restored_failed', { done: r.done, failed: r.failed, why: why(r) }) : tex('js.explorer.restored', { items: plural(r.done, 'item') }));
    await showTrash();
  }
  async function actDeleteForever() {
    const items = selectedTrash();
    if (!items.length) return;
    const yes = await ui.askYesNo?.({ title: tex('js.explorer.del_q'), text: items.length === 1 ? tex('js.explorer.del_text_one', { name: items[0].name }) : tex('js.explorer.del_text_many', { items: plural(items.length, 'item') }), yes: tex('js.explorer.del_yes'), no: tex('js.explorer.cancel') });
    if (!yes) return;
    const r = await manage.purgeItems(fsApi, items);
    st.sel.clear();
    toast(r.failed ? tex('js.explorer.deleted_failed', { done: r.done, failed: r.failed, why: why(r) }) : tex('js.explorer.deleted', { items: plural(r.done, 'item') }));
    await showTrash();
  }
  async function actEmpty() {
    const n = st.trash.length;
    if (!n) return;
    const yes = await ui.askYesNo?.({ title: tex('js.explorer.empty_q'), text: tex('js.explorer.empty_text', { items: plural(n, 'item') }), yes: tex('js.explorer.empty_trash'), no: tex('js.explorer.cancel') });
    if (!yes) return;
    const r = await manage.purgeItems(fsApi, st.trash);
    st.sel.clear();
    toast(r.failed ? tex('js.explorer.deleted_failed', { done: r.done, failed: r.failed, why: why(r) }) : tex('js.explorer.trash_emptied'));
    await showTrash();
  }

  // ---- Copy, move and share (Decision 222) ----
  const volumeOf = (path) => st.volumes.filter((v) => path === v.path || path.startsWith(`${v.path}/`)).sort((a, b) => b.path.length - a.path.length)[0] || null;

  function startPick(op) {
    const items = selectedEntries();
    if (!items.length) return;
    st.pick = { op, sources: items.map((e) => ({ path: e.path, name: e.name, isDir: e.isDir, size: e.size || 0, mtime: e.mtime || 0 })), dir: null };
    if (!st.volumes.length) st.volumes = readVolumes();
    st.sel.clear(); syncSelUi();
    showPick(st.cwd);
  }

  // The destination picker: folders only, from the current folder; the storages are the top.
  async function showPick(dir) {
    const pick = st.pick;
    if (!pick) return;
    const gen = ++st.gen;
    st.view = 'pick'; pick.dir = dir;
    const isCopy = pick.op === 'copy';
    chrome({ title: isCopy ? tex('js.explorer.title_copy') : tex('js.explorer.title_move'), folder: false });
    crumbsEl.classList.remove('hidden');
    crumbsEl.replaceChildren();
    const vol = dir ? volumeOf(dir) : null;
    const crumb = (label, target, current) => {
      if (crumbsEl.childNodes.length) crumbsEl.appendChild(el('span', 'crumb-sep', '›'));
      const b = el('button', `crumb${current ? ' current' : ''}`, label);
      b.addEventListener('click', () => showPick(target));
      crumbsEl.appendChild(b);
    };
    crumb(tex('js.explorer.storage'), null, dir === null);
    if (vol) {
      crumb(vol.name, vol.path, dir === vol.path);
      const segs = dir.slice(vol.path.length).split('/').filter(Boolean);
      segs.forEach((n, i) => crumb(n, `${vol.path}/${segs.slice(0, i + 1).join('/')}`, i === segs.length - 1));
    }
    crumbsEl.scrollLeft = crumbsEl.scrollWidth;
    body.replaceChildren();
    const list = el('div', 'explorer-list');
    if (dir === null) {
      const top = el('div', 'explorer-banner');
      top.appendChild(el('div', '', tex(isCopy ? 'js.explorer.choose_copy' : 'js.explorer.choose_move', { items: plural(pick.sources.length, 'item') })));
      const topActions = el('div', 'banner-actions');
      const topCancel = el('button', 'secondary-btn', tex('js.explorer.cancel'));
      topCancel.addEventListener('click', cancelPick);
      topActions.appendChild(topCancel);
      top.appendChild(topActions);
      body.appendChild(top);
      for (const v of st.volumes) {
        const row = el('button', 'explorer-row');
        row.appendChild(rowIcon(v.name, true));
        const text = el('span', 'explorer-text');
        text.appendChild(el('span', 'explorer-name', v.name));
        row.appendChild(text);
        row.addEventListener('click', () => showPick(v.path));
        list.appendChild(row);
      }
      body.appendChild(list);
      return;
    }
    const problem = destProblem(pick.op, dir, pick.sources);
    const banner = el('div', 'explorer-banner');
    const note = el('div', '', problem || tex(isCopy ? 'js.explorer.into_copy' : 'js.explorer.into_move', { items: plural(pick.sources.length, 'item') }));
    banner.appendChild(note);
    const actions = el('div', 'banner-actions');
    const go = el('button', '', isCopy ? tex('js.explorer.here_copy') : tex('js.explorer.here_move'));
    go.disabled = !!problem;
    go.addEventListener('click', () => runOps(dir));
    const mk = el('button', 'secondary-btn', tex('js.explorer.new_folder'));
    mk.addEventListener('click', async () => {
      const raw = await ui.askText?.({ title: tex('js.explorer.new_folder'), placeholder: tex('js.explorer.folder_name'), ok: tex('js.explorer.create'), isVault, validate: needName });
      if (raw === null || raw === undefined) return;
      try { await manage.makeFolder(fsApi, dir, raw); toast(tex('js.explorer.folder_created')); } catch (err) { toast(errText(err)); }
      if (st.view === 'pick' && st.pick === pick && pick.dir === dir) await showPick(dir);
    });
    const cancel = el('button', 'secondary-btn', tex('js.explorer.cancel'));
    cancel.addEventListener('click', cancelPick);
    actions.appendChild(go); actions.appendChild(mk); actions.appendChild(cancel);
    banner.appendChild(actions);
    body.appendChild(banner);
    let entries = [];
    try { entries = await fsApi.readdir(dir); } catch { entries = []; }
    if (gen !== st.gen || closed) return;
    // Folders first, then files. Files are shown for reference only: they show what already exists here. A name that matches an
    // item being copied or moved is marked, with the name the new one would get.
    const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    const taken = new Set(entries.map((e) => e.name.toLowerCase()));
    const incoming = new Map(pick.sources.map((x) => [x.name.toLowerCase(), x]));
    const shown = entries.filter((e) => e.name !== '.arkly-trash' && (!e.name.startsWith('.') || incoming.has(e.name.toLowerCase())));
    const folders = shown.filter((e) => e.isDir).sort(byName);
    const files = shown.filter((e) => !e.isDir).sort(byName);
    let clashes = 0;
    const markClash = (row, text, e) => {
      const src = incoming.get(e.name.toLowerCase());
      if (!src || (pick.op === 'move' && problem)) return;
      clashes++;
      row.classList.add('is-conflict');
      text.appendChild(el('span', 'explorer-tag', tex('js.explorer.same_name_tag')));
    };
    if (!shown.length) list.appendChild(el('div', 'explorer-meta', tex('js.explorer.folder_empty')));
    for (const f of folders) {
      const row = el('button', 'explorer-row');
      row.appendChild(rowIcon(f.name, true));
      const text = el('span', 'explorer-text');
      text.appendChild(el('span', 'explorer-name', f.name));
      markClash(row, text, f);
      row.appendChild(text);
      row.addEventListener('click', () => showPick(`${dir === '/' ? '' : dir}/${f.name}`));
      list.appendChild(row);
    }
    for (const f of files) {
      const row = el('div', 'explorer-row is-info');
      row.appendChild(rowIcon(f.name, false));
      const text = el('span', 'explorer-text');
      text.appendChild(el('span', 'explorer-name', f.name));
      text.appendChild(el('span', 'explorer-meta', [formatSize(f.size), f.mtime ? formatDate(f.mtime) : ''].filter(Boolean).join(' · ')));
      markClash(row, text, f);
      row.appendChild(text);
      list.appendChild(row);
    }
    if (clashes) note.textContent = tnex('js.explorer.clash_note', clashes, { head: problem || tex(isCopy ? 'js.explorer.into_short_copy' : 'js.explorer.into_short_move', { items: plural(pick.sources.length, 'item') }), items: plural(clashes, 'item') });
    body.appendChild(list);
  }
  function cancelPick() { st.pick = null; returnToFolder(); }
  // The name a copy would get if `name` is taken: name (1).ext, skipping every name in `taken` (lower case); adds it to `taken`.
  function numbered(name, isDir, taken) {
    const dot = name.lastIndexOf('.');
    const stem = !isDir && dot > 0 ? name.slice(0, dot) : name;
    const ext = !isDir && dot > 0 ? name.slice(dot) : '';
    let n = 1, c = `${stem} (${n})${ext}`;
    while (taken.has(c.toLowerCase())) { n++; c = `${stem} (${n})${ext}`; }
    taken.add(c.toLowerCase());
    return c;
  }
  function pickBack() {
    const pick = st.pick;
    const dir = pick?.dir;
    if (!pick || dir === null || dir === undefined) { st.pick = null; returnToFolder(); return; }
    const vol = volumeOf(dir);
    if (!vol || dir === vol.path) showPick(null); else showPick(parentOf(dir));
  }

  const opsApi = () => (typeof window !== 'undefined' ? window.ArklyFileOps : null);

  // Copy or move into `dest`. Items whose name is free go straight through; for the others the user chooses, item by item or for all
  // of them, between Replace, Skip and Rename (Decision 225).
  async function runOps(dest) {
    const api = opsApi();
    if (!api) { toast(tex('js.explorer.copy_move_android')); return; }
    if (job) return;
    const { op, sources } = st.pick, cwd = st.cwd;
    let entries = [];
    try { entries = await fsApi.readdir(dest); } catch { entries = []; }
    st.pick = null;
    const { clashes, clean } = findConflicts(op, dest, sources, entries);
    const copying = op === 'copy';
    if (!clashes.length || clean.length) {
      st.view = 'extract'; st.gen++; // Back cancels, as for an extraction
      chrome({ title: verb, folder: false });
      const batch = clean.length ? clean : sources;
      const line = panel(tex(copying ? 'js.explorer.copying' : 'js.explorer.moving', { items: plural(batch.length, 'item') }), tex('js.explorer.starting'), () => job?.cancel());
      job = startOps(api, op, dest, batch.map((x) => x.path), {
        onProgress: (p) => { ui.onActivity?.(); line.textContent = `${tex('js.explorer.n_of_total', { n: p.items, total: p.total })} · ${p.bytesTotal ? tex('js.explorer.of_total', { bytes: formatSize(p.bytes), total: formatSize(p.bytesTotal) }) : formatSize(p.bytes)}${p.current ? ` · ${p.current}` : ''}`; },
      });
      const res = await job.done;
      job = null;
      if (closed) return;
      if (!clashes.length || res.state !== 'done') { toast(resultText(op, res)); if (st.view === 'extract') await showFolder(cwd); return; }
      toast(resultText(op, res));
    }
    if (closed || !clashes.length) return;
    st.resolve = { op, dest, cwd, busy: false, stop: false, names: new Set(entries.map((e) => e.name.toLowerCase())), tally: { replaced: 0, renamed: 0, skipped: 0 }, items: clashes.map((c) => ({ ...c, busy: false, error: '', lineEl: null })) };
    showResolve();
  }

  // ---- Name clashes: Replace, Skip or Rename, per item or for all (Decision 225) ----
  const descOf = (e) => (e.isDir ? tex('js.explorer.folder') : `${sizeText(e.size || 0)}${e.mtime ? ` · ${formatDate(e.mtime)}` : ''}`);
  function showResolve() {
    st.view = 'resolve'; st.gen++;
    chrome({ title: tex('js.explorer.clashes'), folder: false });
    renderResolve();
  }
  function renderResolve() {
    const R = st.resolve;
    if (!R || st.view !== 'resolve') return;
    if (!R.items.length) { endResolve(); return; }
    body.replaceChildren();
    const n = R.items.length;
    const folderName = R.dest.split('/').filter(Boolean).pop() || R.dest;
    const banner = el('div', 'explorer-banner');
    banner.appendChild(el('div', '', tnex('js.explorer.clash_banner', n, { items: plural(n, 'item'), folder: folderName })));
    const bulk = el('div', 'banner-actions');
    const mkBtn = (label, cls, fn, disabled) => { const b = el('button', cls, label); b.disabled = !!disabled; b.addEventListener('click', fn); return b; };
    const anyReplace = R.items.some((i) => canReplace(i.src, i.existing));
    bulk.appendChild(mkBtn(tex('js.explorer.replace_all'), 'danger-btn', () => bulkResolve('replace'), R.busy || !anyReplace));
    bulk.appendChild(mkBtn(tex('js.explorer.skip_all'), 'secondary-btn', () => bulkResolve('skip'), R.busy));
    bulk.appendChild(mkBtn(tex('js.explorer.rename_all'), 'secondary-btn', () => bulkResolve('rename'), R.busy));
    banner.appendChild(bulk);
    body.appendChild(banner);
    const list = el('div', 'explorer-list');
    const preview = new Set(R.names);
    for (const item of R.items) {
      const row = el('div', 'explorer-row resolve-row');
      row.appendChild(el('span', 'explorer-name', item.src.name));
      row.appendChild(el('span', 'explorer-meta', tex('js.explorer.existing', { desc: descOf(item.existing) })));
      row.appendChild(el('span', 'explorer-meta', tex('js.explorer.new_one', { desc: descOf(item.src) })));
      if (item.error) row.appendChild(el('span', 'explorer-tag error', item.error));
      if (item.busy) {
        item.lineEl = el('span', 'explorer-meta', tex('js.explorer.working'));
        row.appendChild(item.lineEl);
      } else {
        const acts = el('div', 'banner-actions');
        if (canReplace(item.src, item.existing)) acts.appendChild(mkBtn(tex('js.explorer.replace'), 'danger-btn', () => resolveItem(item, 'replace'), R.busy));
        acts.appendChild(mkBtn(tex('js.explorer.skip'), 'secondary-btn', () => resolveItem(item, 'skip'), R.busy));
        acts.appendChild(mkBtn(tex('js.explorer.rename'), 'secondary-btn', () => resolveItem(item, 'rename'), R.busy));
        row.appendChild(acts);
        row.appendChild(el('span', 'explorer-meta', tex('js.explorer.rename_saves', { name: numbered(item.src.name, item.src.isDir, preview) })));
      }
      list.appendChild(row);
    }
    body.appendChild(list);
  }
  const dropItem = (item) => { const R = st.resolve; R.items = R.items.filter((i) => i !== item); };

  async function resolveItem(item, action) {
    const R = st.resolve;
    if (!R || R.busy) return;
    if (action === 'skip') { R.tally.skipped++; dropItem(item); renderResolve(); return; }
    await runResolve([item], action);
  }
  async function bulkResolve(action) {
    const R = st.resolve;
    if (!R || R.busy) return;
    if (action === 'skip') { R.tally.skipped += R.items.length; R.items = []; renderResolve(); return; }
    const items = action === 'replace' ? R.items.filter((i) => canReplace(i.src, i.existing)) : [...R.items];
    if (!items.length) return;
    if (action === 'replace') {
      const yes = await ui.askYesNo?.({
        title: items.length === 1 ? tex('js.explorer.replace_q_one') : tex('js.explorer.replace_q_many', { n: items.length }),
        text: items.length === 1 ? tex('js.explorer.replace_text_one') : tex('js.explorer.replace_text_many'),
        yes: tex('js.explorer.replace'), no: tex('js.explorer.cancel'),
      });
      if (!yes || st.resolve !== R) return;
    }
    await runResolve(items, action);
  }
  // One native job per item, in order, so each leaves the list as soon as it is done.
  async function runResolve(items, action) {
    const R = st.resolve, api = opsApi();
    if (!api) { toast(tex('js.explorer.copy_move_android')); return; }
    R.busy = true; R.stop = false;
    for (const item of items) {
      if (closed || st.resolve !== R || R.stop) break;
      item.busy = true; item.error = '';
      renderResolve();
      job = startOps(api, R.op, R.dest, [item.src.path], {
        policy: action === 'replace' ? 'replace' : 'rename',
        onProgress: (p) => { ui.onActivity?.(); if (item.lineEl) item.lineEl.textContent = `${formatSize(p.bytes)}${p.bytesTotal ? ` of ${formatSize(p.bytesTotal)}` : ''}`; },
      });
      const res = await job.done;
      job = null;
      if (closed || st.resolve !== R) return;
      item.busy = false;
      if (res.state === 'done' && !res.failed) { R.tally[action === 'replace' ? 'replaced' : 'renamed']++; dropItem(item); }
      else if (res.state === 'cancelled') R.stop = true;
      else item.error = res.state === 'error' ? resultText(R.op, res) : (res.message || tex('js.explorer.could_not'));
    }
    R.busy = false;
    if (!closed && st.resolve === R) renderResolve();
  }
  function endResolve(left = 0) {
    const R = st.resolve;
    st.resolve = null;
    if (!R) return;
    const t = R.tally, parts = [];
    if (t.replaced) parts.push(tex('js.explorer.tally_replaced', { n: t.replaced }));
    if (t.renamed) parts.push(tex('js.explorer.tally_renamed', { n: t.renamed }));
    if (t.skipped) parts.push(tex('js.explorer.tally_skipped', { n: t.skipped }));
    if (left) parts.push(tex('js.explorer.tally_left', { n: left }));
    toast(parts.length ? tex('js.explorer.tally_done', { parts: parts.join(tex('js.explorer.tally_sep')) }) : tex('js.explorer.done'));
    showFolder(R.cwd);
  }
  function resolveBack() {
    const R = st.resolve;
    if (!R) return;
    if (R.busy) { R.stop = true; job?.cancel(); return; }
    endResolve(R.items.length);
  }

  async function actShare() {
    const items = selectedEntries();
    if (!items.length) return;
    if (items.some((e) => e.isDir)) { toast(tex('js.explorer.share_folders')); return; }
    if (items.length > 100) { toast(tex('js.explorer.share_max')); return; }
    ui.onActivity?.();
    try {
      await Share.share({ files: items.map((e) => toFileUri(e.path)), title: items.length === 1 ? items[0].name : plural(items.length, 'file') });
    } catch (err) {
      if (!/cancel|dismiss/i.test(err?.message || '')) toast(err?.message ? tex('js.explorer.share_failed', { msg: err.message }) : tex('js.explorer.share_failed_storage'));
    }
  }

  // ---- Archives (Decisions 220, 221): an archive opens like a folder; extracting writes a new folder beside it ----
  const archiveApi = () => (typeof window !== 'undefined' ? window.ArklyArchive : null);
  const panel = (title, lineText, onCancel) => {
    body.replaceChildren();
    const box = el('div', 'explorer-note');
    box.appendChild(el('p', '', title));
    const line = el('p', 'explorer-meta', lineText);
    box.appendChild(line);
    const cancel = el('button', '', tex('js.explorer.cancel'));
    cancel.addEventListener('click', onCancel);
    box.appendChild(cancel);
    body.appendChild(box);
    return line;
  };
  // One dashboard dialog at a time; Back and finish close it (Decision 450).
  let activeSheet = null;
  const sheet = (opts) => {
    activeSheet?.close(null);
    const sh = openSheet({ ...opts, onClose: (v) => { if (activeSheet === sh) activeSheet = null; opts.onClose?.(v); } });
    activeSheet = sh; return sh;
  };
  // A question in a dashboard dialog: resolves with its answer, or null for Close, a tap outside and Back.
  const askSheet = (title, build) => new Promise((resolve) => {
    const ask = { done: (v) => sh.close(v), cancel: () => sh.close(null) };
    const sh = sheet({ title, build: (host, close) => build(host, close), onClose: (v) => { if (st.ask === ask) st.ask = null; resolve(v ?? null); } });
    st.ask = ask;
  });
  // A running job shows as a floating card (Decision 449): Pause, Cancel, Minimise. Minimise gives the page back and the job goes on, even
  // when the screen is left; it reports with a toast when it ends.
  const jobCard = (title, minimise) => trackJob({
    title, onPause: () => job?.pause?.(), onResume: () => job?.resume?.(), onCancel: () => job?.cancel(),
    onMinimise: () => { if (job) job.detached = true; minimise(); },
  });
  const jobNote = (text) => { body.replaceChildren(); const box = el('div', 'explorer-note'); box.appendChild(el('p', 'explorer-meta', text)); body.appendChild(box); };
  // Puts a question into the body and resolves with its answer; Back resolves null (Decision 295).
  function askBody(build) {
    return new Promise((resolve) => {
      const done = (v) => { if (st.ask && st.ask.done === done) st.ask = null; resolve(v); };
      st.ask = { done, cancel: () => done(null) };
      body.replaceChildren();
      build(done);
    });
  }
  const btn = (label, cls, fn) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const checkRow = (label) => {
    const row = el('label', 'explorer-check'), box = document.createElement('input');
    box.type = 'checkbox';
    row.appendChild(box); row.appendChild(el('span', '', label));
    return { row, box };
  };
  // The folder named after the archive is already there: Overwrite (then all at once, or file by file), or a new folder.
  // Resolves 'replace' | 'merge' | 'new', or null.
  const askExtractClash = (folder) => askBody((done) => {
    const box = el('div', 'explorer-banner');
    const stepOne = () => {
      box.replaceChildren(el('div', '', tex('js.explorer.folder_exists', { folder })));
      const a = el('div', 'banner-actions');
      a.append(btn(tex('js.explorer.overwrite'), 'danger-btn', stepTwo), btn(tex('js.explorer.create_new_folder'), 'secondary-btn', () => done('new')), btn(tex('js.explorer.cancel'), 'secondary-btn', () => done(null)));
      box.appendChild(a);
    };
    const stepTwo = () => {
      box.replaceChildren(el('div', '', tex('js.explorer.extract_into', { folder })));
      const { row, box: cb } = checkRow(tex('js.explorer.overwrite_all'));
      box.appendChild(row);
      box.appendChild(el('div', 'explorer-meta', tex('js.explorer.unchecked_note')));
      const a = el('div', 'banner-actions');
      a.append(btn(tex('js.explorer.overwrite'), 'danger-btn', () => done(cb.checked ? 'replace' : 'merge')), btn(tex('js.explorer.back'), 'secondary-btn', stepOne));
      box.appendChild(a);
    };
    stepOne();
    body.appendChild(box);
  });
  // One file of the archive already exists. Resolves 'replace' | 'skip' | 'replaceAll' | 'skipAll', or null.
  const askFileClash = (rel) => askBody((done) => {
    const box = el('div', 'explorer-banner');
    box.appendChild(el('div', '', tex('js.explorer.file_exists', { rel })));
    const { row, box: cb } = checkRow(tex('js.explorer.do_all'));
    box.appendChild(row);
    const a = el('div', 'banner-actions');
    a.append(btn(tex('js.explorer.replace'), 'danger-btn', () => done(cb.checked ? 'replaceAll' : 'replace')), btn(tex('js.explorer.skip'), 'secondary-btn', () => done(cb.checked ? 'skipAll' : 'skip')), btn(tex('js.explorer.stop'), 'secondary-btn', () => { job?.cancel(); done(null); }));
    box.appendChild(a);
    body.appendChild(box);
  });

  const leaveArchive = () => {
    const api = archiveApi();
    for (const a of [...st.arcStack, st.arc]) { if (a) { try { api?.closeArchive(a.id); } catch { /* already closed */ } } }
    if (st.arc || st.arcStack.length) { try { api?.clearCache(); } catch { /* nothing to clear */ } }
    st.arc = null; st.arcStack = [];
  };

  async function openArchive(e, password = '') {
    const api = archiveApi();
    if (!api) { toast(tex('js.explorer.open_archives_android')); return; }
    if (job || browse || st.arc) return;
    st.view = 'arcopen'; st.gen++;
    chrome({ title: e.name, folder: false });
    const line = panel(tex('js.explorer.reading', { name: e.name }), tex('js.explorer.starting'), () => browse?.cancel());
    browse = openBrowse(api, e.path, { password, onProgress: (p) => { ui.onActivity?.(); line.textContent = tex('js.explorer.found', { items: plural(p.count, 'item') }); } });
    const res = await browse.done;
    browse = null;
    if (closed) { if (res.id) try { api.closeArchive(res.id); } catch { /* closed anyway */ } return; }
    if (res.state === 'ready') { st.arc = { path: e.path, name: e.name, password, id: res.id, prefix: '', items: [] }; await showArchiveDir(''); return; }
    if (needsPassword(res)) {
      const pw = await ui.askText?.({ title: tex('js.explorer.password_needed'), text: errorText(res, !!password), placeholder: tex('js.explorer.password'), password: true, ok: tex('js.explorer.open'), isVault });
      if (pw) { await openArchive(e, pw); return; }
    } else if (res.state !== 'cancelled') {
      toast(errorText(res, !!password));
    }
    if (!closed && st.view === 'arcopen') { if (peek) finish(); else returnToFolder(); }
  }
  async function showArchiveDir(prefix) {
    if (!st.arc) return;
    st.view = 'archive'; st.gen++;
    st.arc.prefix = prefix; st.filter = ''; filterEl.value = '';
    chrome({ title: prefix ? prefix.split('/').pop() : st.arc.name, folder: false, archive: true });
    renderArcCrumbs();
    st.arc.items = listFolder(archiveApi(), st.arc.id, prefix);
    renderList();
  }
  function closeArchiveView() {
    if (st.arcStack.length) { // inside an archive that was opened from another: back to the outer one
      try { archiveApi()?.closeArchive(st.arc.id); } catch { /* already closed */ }
      st.arc = st.arcStack.pop();
      showArchiveDir(st.arc.prefix);
      return;
    }
    leaveArchive();
    if (peek) { finish(); return; }
    returnToFolder();
  }
  // An archive inside the open archive (Decision 296): copied to the cache like any entry, then listed on top of the outer one.
  async function openNestedArchive(file, password = '') {
    const api = archiveApi(), outer = st.arc;
    if (!api || !outer || browse) return;
    st.view = 'arcopen'; st.gen++;
    chrome({ title: file.name, folder: false });
    const line = panel(tex('js.explorer.reading', { name: file.name }), tex('js.explorer.starting'), () => browse?.cancel());
    browse = openBrowse(api, file.path, { password, onProgress: (p) => { ui.onActivity?.(); line.textContent = tex('js.explorer.found', { items: plural(p.count, 'item') }); } });
    const res = await browse.done;
    browse = null;
    if (closed) { if (res.id) try { api.closeArchive(res.id); } catch { /* closed anyway */ } return; }
    if (res.state === 'ready') {
      st.arcStack.push(outer);
      st.arc = { path: file.path, name: file.name, password, id: res.id, prefix: '', items: [], nested: true };
      await showArchiveDir('');
      return;
    }
    if (needsPassword(res)) {
      const pw = await ui.askText?.({ title: tex('js.explorer.password_needed'), text: errorText(res, !!password), placeholder: tex('js.explorer.password'), password: true, ok: tex('js.explorer.open'), isVault });
      if (pw) { await openNestedArchive(file, pw); return; }
    } else if (res.state !== 'cancelled') {
      toast(errorText(res, !!password));
    }
    if (!closed && st.view === 'arcopen' && st.arc === outer) await showArchiveDir(outer.prefix);
  }
  function arcBack() {
    if (st.filter) { st.filter = ''; filterEl.value = ''; renderList(); return; }
    if (st.arc.prefix) showArchiveDir(st.arc.prefix.includes('/') ? st.arc.prefix.slice(0, st.arc.prefix.lastIndexOf('/')) : '');
    else closeArchiveView();
  }

  // One file of the archive: copied to the app's cache, shown in the built-in viewer, read-only, removed when the archive closes.
  async function openArcEntry(e, how = 'auto') { // how: 'auto' | 'viewer' | 'apps' (Open with)
    const arc = st.arc, api = archiveApi();
    if (!arc || job) return;
    const prefix = arc.prefix;
    st.view = 'extract'; st.gen++;
    chrome({ title: tex('js.explorer.opening'), folder: false });
    const line = panel(tex('js.explorer.opening_name', { name: e.name }), tex('js.explorer.starting'), () => job?.cancel());
    job = startExtract(api, arc.path, { password: arc.password, entry: e.path, onProgress: (p) => { ui.onActivity?.(); line.textContent = formatSize(p.bytes); } });
    const res = await job.done;
    job = null;
    if (closed || st.arc !== arc) return;
    if (res.state === 'done' && res.files) {
      const file = { name: e.name, path: `${res.dest}/${e.path}`, size: e.size, mtime: 0, isDir: false };
      if (isArchive(e.name) && how !== 'apps') { await openNestedArchive(file); return; }
      await showArchiveDir(prefix);
      openCached(file, how);
      return;
    }
    if (needsPassword(res)) {
      const pw = await ui.askText?.({ title: tex('js.explorer.password_needed'), text: errorText(res, !!arc.password), placeholder: tex('js.explorer.password'), password: true, ok: tex('js.explorer.open'), isVault });
      if (pw) { arc.password = pw; await openArcEntry(e, how); return; }
    } else if (res.state === 'done') {
      toast(tex('js.explorer.not_in_archive'));
    } else if (res.state === 'error') {
      toast(errorText(res, !!arc.password));
    }
    if (!closed && st.arc === arc) await showArchiveDir(prefix);
  }
  // A file with no extension, or of a type Arkly does not know, asks how to open: the phone's apps or one of Arkly's viewers (Decision 469).
  // Resolves 'apps', a viewer kind, or null (dismissed).
  const needsAsk = (name) => (extOf(name) === '' ? kindOf(name) === 'other' : isUnknownType(name));
  const openAs = () => [[tex('js.explorer.as_text'), 'text'], [tex('js.explorer.as_image'), 'image'], [tex('js.explorer.as_audio'), 'audio'], [tex('js.explorer.as_video'), 'video'], [tex('js.explorer.as_pdf'), 'pdf'], [tex('js.explorer.as_document'), 'docx'], [tex('js.explorer.as_spreadsheet'), 'xlsx'], [tex('js.explorer.as_presentation'), 'pptx'], [tex('js.explorer.as_bytes'), 'bytes']];
  function askUnknown(f) {
    return new Promise((resolve) => {
      let value = null;
      openSheet({
        title: f.name,
        build: (h, close) => {
          const p = document.createElement('p'); p.className = 'tp-note';
          p.textContent = extOf(f.name) === '' ? tex('js.explorer.no_extension') : tex('js.explorer.unknown_type');
          h.appendChild(p);
          const mk = (label, v) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'secondary-btn'; b.textContent = label; b.onclick = () => { value = v; close(v); }; h.appendChild(b); };
          mk(tex('js.explorer.phone_apps'), 'apps');
          for (const [label, kind] of openAs()) mk(tex('js.explorer.arkly_as', { label }), kind);
        },
        onClose: () => resolve(value)
      });
    });
  }
  async function openCached(file, how = 'auto') {
    if (how === 'apps') { openExternal(file, true); return; }
    let kind = kindOf(file.name);
    if (how === 'viewer') kind = openWithKind(file.name);
    else if (needsAsk(file.name)) {
      if (!viewer && ui.onActivity) { const c = await askUnknown(file); if (c === null) return; if (c !== 'apps') kind = c; }
      else if (extOf(file.name) === '') kind = 'text';
    }
    if (viewer || !VIEW_KINDS.includes(kind) || !ui.onActivity) { openExternal(file); return; }
    viewer = openFileViewer(file, {
      kind, siblings: [], toUri: toFileUri, ui, toast, isVault, readOnly: true, external: openExternal, leaving,
      onClose: () => { viewer = null; },
    });
  }

  // Extract everything, or only `entries` (paths inside the archive), into the folder named after the archive, beside it. When that
  // folder exists, the person chooses Overwrite or a new numbered folder (Decision 295). `mode`: null on the first call.
  async function actExtract(e, password = '', entries = null, mode = null, intoDir = '') { // intoDir: for an archive taken out of another
    const api = archiveApi();
    if (!api) { toast(tex('js.explorer.extract_android')); return; }
    if (job || st.ask) return;
    const cwd = st.cwd, arc = st.arc, prefix = arc ? arc.prefix : '';
    const returnView = async () => { if (closed) return; if (arc && st.arc === arc) await showArchiveDir(prefix); else await showFolder(cwd); };
    if (mode === null) {
      mode = 'new';
      const folder = baseNameOf(e.name);
      let exists = false;
      try { exists = (await fsApi.readdir(intoDir || parentOf(e.path))).some((x) => x.isDir && x.name === folder); } catch { exists = false; }
      if (exists && api.startMode) { // the Overwrite question is the confirmation
        st.view = 'extract'; st.gen++;
        chrome({ title: tex('js.explorer.extracting'), folder: false });
        mode = await askExtractClash(folder);
        if (closed) return;
        if (mode === null) { await returnView(); return; }
      } else if (ui.askYesNo) { // Decision 298: nothing is extracted before the person agrees
        const what = entries ? tnex('js.explorer.selected_items', entries.length) : tex('js.explorer.everything');
        const yes = await ui.askYesNo({ title: tex('js.explorer.extract_q'), text: intoDir ? tex('js.explorer.extract_text_first', { what, name: e.name, folder }) : tex('js.explorer.extract_text_beside', { what, name: e.name, folder }), yes: tex('js.explorer.extract'), no: tex('js.explorer.cancel') });
        if (!yes || closed) return;
      }
    }
    st.view = 'extract'; st.gen++;
    chrome({ title: tex('js.explorer.extracting'), folder: false });
    jobNote(tex('js.explorer.job_extracting'));
    const card = jobCard(tex('js.explorer.extracting_name', { name: e.name }), () => { if (!closed && st.view === 'extract') returnView(); });
    job = startExtract(api, e.path, {
      password, entries, mode, destParent: intoDir,
      onConflict: async (rel) => { if (job?.detached) return 'skip'; /* the page is not here to ask; existing files are kept and counted */ const c = await askFileClash(rel); if (!closed) jobNote(tex('js.explorer.job_extracting')); return c; },
      onProgress: (p) => { ui.onActivity?.(); card.update({ pct: p.total > 0 ? Math.min(1, p.bytes / p.total) : null, size: p.total > 0 ? `${formatSize(p.bytes)} / ${formatSize(p.total)}` : formatSize(p.bytes), short: tex('js.explorer.card_short', { n: p.files, size: formatSize(p.bytes) }), detail: `${plural(p.files, 'file')}${p.current ? ` · ${p.current}` : ''}`, paused: !!p.paused }); },
    });
    const res = await job.done;
    job = null; card.close();
    if (closed && needsPassword(res)) return;
    if (res.state === 'done') {
      const name = res.dest ? res.dest.split('/').pop() : '';
      if (res.files || res.kept) {
        const extra = [];
        if (res.replaced) extra.push(tex('js.explorer.replaced_n', { items: plural(res.replaced, 'file') }));
        if (res.kept) extra.push(tex('js.explorer.kept_n', { items: tnex('js.explorer.existing_files', res.kept) }));
        if (res.skipped) extra.push(tex('js.explorer.skipped_n', { items: tnex('js.explorer.unsafe_entries', res.skipped) }));
        toast(extra.length ? tex('js.explorer.extracted_extra', { files: plural(res.files, 'file'), name, extra: extra.join(tex('js.explorer.extra_sep')) }) : tex('js.explorer.extracted', { files: plural(res.files, 'file'), name }));
      } else toast(tex('js.explorer.archive_empty_toast'));
    } else if (res.state === 'cancelled') {
      toast(res.merging ? tex('js.explorer.cancel_kept') : tex('js.explorer.cancel_nothing'));
    } else if (needsPassword(res)) {
      const pw = await ui.askText?.({ title: tex('js.explorer.password_needed'), text: errorText(res, !!password), placeholder: tex('js.explorer.password'), password: true, ok: tex('js.explorer.extract'), isVault });
      if (pw) { if (arc) arc.password = pw; await actExtract(e, pw, entries, mode, intoDir); return; }
    } else {
      const t = errorText(res, !!password);
      toast(res.merging ? t.replace(tex('js.explorer.nothing_kept'), tex('js.explorer.written_kept')) : t);
    }
    if (closed) return;
    if (st.view === 'extract' || (!arc && st.view === 'folder' && st.cwd === cwd)) await returnView();
  }

  // ---- Compress (Decision 295): the selection of a folder becomes one zip or 7z beside the originals ----
  const packApi = () => (typeof window !== 'undefined' ? window.ArklyPack : null);
  const radios = (name, options, value, onPick) => {
    const wrap = el('div', 'pack-options');
    for (const o of options) {
      const row = el('label', 'explorer-check'), r = document.createElement('input');
      r.type = 'radio'; r.name = name; r.checked = o.id === value;
      r.addEventListener('change', () => onPick(o));
      row.appendChild(r);
      const t = el('span', '', o.label);
      if (o.hint) t.appendChild(el('span', 'explorer-meta', ` · ${o.hint}`));
      row.appendChild(t);
      wrap.appendChild(row);
    }
    return wrap;
  };
  // Resolves { format, level, password } or null.
  const needName = (v) => (v.trim() ? null : tex('js.field.name_needed'));
  const askPack = (count) => askSheet(tex('js.explorer.compress_title', { items: plural(count, 'item') }), (host, done) => {
    const opt = { format: 'zip', level: 2 };
    const box = el('div', 'pack-form');
    const pwHint = el('div', 'explorer-meta', tex('js.explorer.pack_pw_hint'));
    const pw = document.createElement('input'), pw2 = document.createElement('input');
    for (const [i, ph] of [[pw, tex('js.explorer.pw_optional')], [pw2, tex('js.explorer.pw_repeat')]]) { i.type = 'password'; i.placeholder = ph; i.autocomplete = 'off'; i.setAttribute('autocapitalize', 'off'); i.spellcheck = false; }
    const show = checkRow(tex('js.explorer.show_password'));
    show.box.addEventListener('change', () => { pw.type = pw2.type = show.box.checked ? 'text' : 'password'; });
    const syncPw = () => {
      const zip = opt.format === 'zip';
      pw.disabled = pw2.disabled = show.box.disabled = !zip;
      if (!zip) { pw.value = pw2.value = ''; pwHint.textContent = tex('js.explorer.pack_7z_hint'); }
      else pwHint.textContent = tex('js.explorer.pack_pw_hint');
    };
    box.appendChild(el('div', 'explorer-meta', tex('js.explorer.format')));
    box.appendChild(radios('pack-format', FORMATS, 'zip', (o) => { opt.format = o.id; syncPw(); }));
    box.appendChild(el('div', 'explorer-meta', tex('js.explorer.compression')));
    box.appendChild(radios('pack-level', LEVELS, 2, (o) => { opt.level = o.id; }));
    box.appendChild(el('div', 'explorer-meta', tex('js.explorer.password')));
    box.append(pw, pw2, show.row, pwHint);
    const a = el('div', 'banner-actions');
    a.append(
      btn(tex('js.explorer.compress'), '', () => {
        if (!check([{ el: pw2, ok: opt.format !== 'zip' || pw.value === pw2.value, msg: tex('js.explorer.pw_mismatch') }])) return;
        done({ format: opt.format, level: opt.level, password: opt.format === 'zip' ? pw.value : '' });
      }),
      btn(tex('js.explorer.cancel'), 'secondary-btn', () => done(null)),
    );
    box.appendChild(a);
    host.appendChild(box);
    syncPw();
  });
  async function actCompress() {
    if (st.view !== 'folder' || !st.sel.size || job || st.ask) return;
    const api = packApi();
    if (!api) { toast(tex('js.explorer.compress_android')); return; }
    const items = selectedEntries(), cwd = st.cwd;
    if (!items.length) return;
    clearSel();
    const choice = await askPack(items.length); // a dashboard dialog over the list
    if (closed || !choice) return;
    st.view = 'extract'; st.gen++;
    chrome({ title: tex('js.explorer.compressing'), folder: false });
    jobNote(tex('js.explorer.job_compressing'));
    const card = jobCard(tex('js.explorer.compressing_n', { items: plural(items.length, 'item') }), () => { if (!closed && st.view === 'extract') showFolder(cwd); });
    const base = packBaseName(items, cwd === st.volume.path ? '' : cwd.split('/').pop());
    job = startPack(api, cwd, base, {
      ...choice, paths: items.map((i) => i.path),
      onProgress: (p) => { ui.onActivity?.(); card.update({ pct: p.bytesTotal ? p.bytes / p.bytesTotal : null, size: p.bytesTotal ? `${formatSize(p.bytes)} / ${formatSize(p.bytesTotal)}` : formatSize(p.bytes), short: `${p.files}/${p.total} · ${formatSize(p.bytes)}`, detail: `${tex('js.explorer.card_detail', { n: p.files, total: p.total })}${p.current ? ` · ${p.current}` : ''}`, paused: !!p.paused }); },
    });
    const res = await job.done;
    job = null; card.close();
    let size = '';
    if (res.state === 'done') { try { size = formatSize((await fsApi.stat(res.dest)).size); } catch { size = ''; } }
    toast(packResultText(res, size));
    if (closed) return;
    if ((st.view === 'extract' || st.view === 'folder') && st.cwd === cwd) await showFolder(cwd);
  }
  function actExtractSel() {
    if (st.view === 'archive') {
      const paths = [...st.sel];
      if (!paths.length) return;
      st.sel.clear(); syncSelUi();
      actExtract({ name: st.arc.name, path: st.arc.path }, st.arc.password, paths, null, st.arc.nested ? st.cwd : '');
      return;
    }
    const [e] = selectedEntries();
    if (selectedEntries().length === 1 && e && isArchive(e.name)) { st.sel.clear(); syncSelUi(); actExtract(e); }
  }

  // Text, image, PDF, audio and video open in the built-in viewer; anything else goes to another app (Decision 211).
  async function openFile(e) {
    if (isArchive(e.name)) { openArchive(e); return undefined; }
    let kind = kindOf(e.name);
    if (needsAsk(e.name)) {
      if (!viewer && ui.onActivity) { const c = await askUnknown(e); if (c === null || closed) return undefined; if (c !== 'apps') kind = c; }
      else if (extOf(e.name) === '') kind = 'text';
    }
    return openInViewer(e, kind);
  }
  function openInViewer(e, kind) {
    if (viewer || !VIEW_KINDS.includes(kind) || !ui.onActivity) return openExternal(e);
    const siblings = kind === 'image' ? shownItems().filter((x) => !x.isDir && kindOf(x.name) === 'image') : [];
    viewer = openFileViewer(e, {
      kind, siblings, toUri: toFileUri, ui, toast, isVault, external: openExternal, leaving,
      onClose: ({ changed }) => { viewer = null; if (changed && !closed && st.view === 'folder') showFolder(st.cwd); }
    });
    return undefined;
  }

  // Open with (Decision 294), one selected file: the Arkly viewer for its kind, or the phone's apps for its type.
  const viewerName = (k) => ({ text: tex('js.explorer.viewer_text'), image: tex('js.explorer.viewer_image'), pdf: tex('js.explorer.viewer_pdf'), audio: tex('js.explorer.viewer_player'), video: tex('js.explorer.viewer_player'),
    docx: tex('js.explorer.viewer_document'), xlsx: tex('js.explorer.viewer_sheet'), pptx: tex('js.explorer.viewer_slide'), archive: tex('js.explorer.viewer_archive'), bytes: tex('js.explorer.viewer_bytes') })[k];
  const openWithKind = (name) => { const k = kindOf(name); return k === 'other' ? (extOf(name) === '' || isUnknownType(name) ? 'text' : 'bytes') : k; }; // a type that may be text; else the byte view (Decision 467)
  async function actOpenWith() {
    const list = selectedEntries(), inArc = st.view === 'archive';
    if (list.length !== 1 || list[0].isDir || (st.view !== 'folder' && !inArc)) return;
    const e = list[0], kind = openWithKind(e.name), label = viewerName(kind);
    const apps = () => { clearSel(); if (inArc) openArcEntry(e, 'apps'); else openExternal(e, true); };
    if (!inArc && needsAsk(e.name) && ui.onActivity) { // no viewer for it: the same choice as a tap (Decision 469)
      const c = await askUnknown(e); if (closed || c === null) return;
      if (c === 'apps') apps(); else { clearSel(); openInViewer(e, c); }
      return;
    }
    if (!label || !ui.askYesNo || (kind !== 'archive' && !VIEW_KINDS.includes(kind))) { apps(); return; }
    const r = await ui.askYesNo({ title: tex('js.explorer.open_with'), text: `"${e.name}"`, yes: label, no: tex('js.explorer.phone_apps_btn'), explicitNo: true });
    if (closed || (r !== true && r !== 'no')) return;
    if (r === 'no') { apps(); return; }
    clearSel();
    if (inArc) openArcEntry(e, 'viewer');
    else if (kind === 'archive') openArchive(e);
    else openInViewer(e, kind);
  }

  async function openExternal(e, chooser = false) { // chooser: always list the apps that can open it
    try {
      leaving();
      await FileOpener.open({ filePath: toFileUri(e.path), contentType: mimeOf(e.name), openWithDefault: !chooser });
    } catch (err) {
      const code = String(err?.code ?? '');
      toast(code === '8' ? tex('js.explorer.no_app') : code === '9' ? tex('js.explorer.not_found') : tex('js.explorer.open_failed'));
    }
  }

  function finish() {
    if (closed) return;
    closed = true;
    activeSheet?.close(null);
    if (job && !job.detached) job.cancel(); // the native side removes what it wrote; a minimised job goes on and reports with a toast
    st.pick = null; st.resolve = null;
    if (browse) browse.cancel();
    thumbCtl.destroy(); ptrCtl.destroy();
    leaveArchive(); // closes the list and removes the copies taken out for viewing
    if (peek) { try { Promise.resolve(peek.cleanup?.()).catch(() => {}); } catch { /* the copy is swept at the next start */ } }
    if (viewer) viewer.destroy(); // closed is already set, so the folder is not listed again
    document.removeEventListener('visibilitychange', onVisible);
    screen.classList.add('hidden');
    body.replaceChildren(); crumbsEl.replaceChildren(); filterEl.value = '';
    st.entries = []; st.volumes = []; st.trash = []; st.sel.clear(); syncSelUi(); // the listing does not outlive the screen
    onClose();
  }
  function back() {
    if (activeSheet) { activeSheet.close(null); return; }
    if (viewer) { viewer.back(); return; }
    if (selecting()) { clearSel(); return; }
    if (st.view === 'extract') { st.ask?.cancel(); job?.cancel(); return; }
    if (st.view === 'arcopen') { browse?.cancel(); return; }
    if (st.view === 'pick') { pickBack(); return; }
    if (st.view === 'resolve') { resolveBack(); return; }
    if (st.view === 'archive') { arcBack(); return; }
    if (st.view === 'props') { returnToFolder(); return; }
    if (st.view === 'trash') { if (st.from) showFolder(st.from.cwd); else showRoots(); return; }
    if (st.view === 'folder') {
      if (st.filter) { st.filter = ''; filterEl.value = ''; renderList(); return; }
      if (st.cwd === st.volume.path) showRoots(); else showFolder(parentOf(st.cwd));
    } else finish();
  }
  function onVisible() {
    if (document.hidden || closed) return;
    if (st.view === 'gate' && hasAccess()) showRoots(); // returning from Android's settings screen
    else if (st.view === 'roots') showRoots(); // a drive may have been plugged in or removed
  }

  $('explorer-back-btn').onclick = back;
  $('explorer-refresh-btn').onclick = () => { if (st.view === 'folder') showFolder(st.cwd); else if (st.view === 'trash') showTrash(); else if (st.view === 'props' || st.view === 'extract' || st.view === 'archive' || st.view === 'arcopen' || st.view === 'pick' || st.view === 'resolve') return; else if (st.view === 'roots') showRoots(); else if (hasAccess()) showRoots(); };
  $('explorer-hidden-btn').onclick = () => {
    st.hidden = !st.hidden;
    clearSel();
    $('explorer-hidden-btn').setAttribute('aria-pressed', String(st.hidden));
    $('explorer-hidden-btn').querySelector('use').setAttribute('href', st.hidden ? '#i-eyeoff' : '#i-eye');
    renderList();
  };
  filterEl.oninput = () => { st.filter = filterEl.value; clearSel(); renderList(); };
  document.querySelectorAll('#explorer-tools [data-sort]').forEach((b) => {
    b.onclick = () => { st.sort = st.sort.key === b.dataset.sort ? { key: st.sort.key, dir: -st.sort.dir } : { key: b.dataset.sort, dir: b.dataset.sort === 'name' ? 1 : -1 }; renderList(); };
  });
  $('explorer-new-btn').onclick = actNewFolder;
  $('explorer-trash-btn').onclick = showTrash;
  $('explorer-sel-cancel').onclick = clearSel;
  $('explorer-sel-all').onclick = () => {
    const keys = st.view === 'trash' ? st.trash.map((t) => t.id) : shownItems().map((e) => e.path);
    if (keys.every((k) => st.sel.has(k))) st.sel.clear(); else keys.forEach((k) => st.sel.add(k));
    syncSelUi(); markRows();
  };
  // A scroll handle for every list, and pull down to refresh everywhere except inside an archive (Decision 296).
  const thumbCtl = attachScrollThumb(body);
  const ptrCtl = attachPullToRefresh(body, {
    enabled: () => !closed && !viewer && !selecting() && !job && !st.ask && ['folder', 'trash', 'roots'].includes(st.view),
    onRefresh: () => $('explorer-refresh-btn').click(),
  });
  $('explorer-sel-openwith').onclick = actOpenWith;
  $('explorer-sel-compress').onclick = actCompress;
  $('explorer-sel-rename').onclick = actRename;
  $('explorer-sel-info').onclick = actInfo;
  $('explorer-sel-restore').onclick = actRestore;
  $('explorer-sel-extract').onclick = actExtractSel;
  $('explorer-sel-copy').onclick = () => startPick('copy');
  $('explorer-sel-move').onclick = () => startPick('move');
  $('explorer-sel-share').onclick = actShare;
  $('explorer-extract-btn').onclick = () => { if (st.arc) actExtract({ name: st.arc.name, path: st.arc.path }, st.arc.password, null, null, st.arc.nested ? st.cwd : ''); };
  $('explorer-sel-delete').onclick = () => (st.view === 'trash' ? actDeleteForever() : actDelete());
  document.addEventListener('visibilitychange', onVisible);

  $('explorer-hidden-btn').setAttribute('aria-pressed', 'false');
  $('explorer-hidden-btn').querySelector('use').setAttribute('href', '#i-eye');
  screen.classList.remove('hidden');
  if (peek) {
    if (!archiveApi()) { toast(tex('js.explorer.open_archives_android')); setTimeout(finish, 0); } // the copy is removed by finish
    else openArchive({ name: peek.name, path: peek.path });
  } else if (hasAccess()) showRoots(); else showGate();
  return { finish, back, isVault };
}
