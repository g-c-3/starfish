// Autosave of Reminder, Location and Money forms (Decisions 189, 190) and of the details edit of Voice, Image, PDF and File (Decision 268). Pure: no DOM, no database.
// A draft is { v, kind, parts, entry? }; parts hold the raw fields of each dialog the form passed through; entry
// ({ id, label }) marks the edit of an existing entry. resolveFormDraft turns a draft into a complete entry (or, for an
// edit, the fields to write onto the entry) when its required fields are valid, else into an Autosave note listing what
// was filled in.
import { parseAmount, normalize, KIND_LABELS } from './money.js';
import { parseCoordinates } from './geoparse.js';
import { t as tau } from './i18n.js';

const MAX_TAGS = 3; // Decisions 90, 587 — a file holds at most three tags
const str = (v) => String(v ?? '').trim();

export function parseFormDraft(raw) {
  try {
    const d = JSON.parse(raw);
    return d && d.v === 1 && d.parts && typeof d.parts === 'object' ? d : null;
  } catch { return null; }
}

// Fields of the Save dialog shared by all three kinds.
function common(save) {
  const s = save || {};
  const tags = [];
  for (const t of [...(Array.isArray(s.tags) ? s.tags : []), s.newTag]) {
    const name = str(t);
    if (name && !tags.some((x) => x.toLowerCase() === name.toLowerCase())) tags.push(name);
  }
  return { name: str(s.name), description: str(s.description), tags: tags.slice(0, MAX_TAGS) };
}

function listText(title, rows, entryLabel = '') {
  const lines = [];
  if (str(entryLabel)) lines.push(tau('js.autosave.entry_row', { name: str(entryLabel) }));
  for (const [k, v] of rows) if (str(v)) lines.push(tau('js.autosave.row', { name: k, value: str(v) }));
  return lines.length && (lines.length > 1 || !str(entryLabel)) ? `${title}\n${lines.join('\n')}` : null;
}
const commonRows = (c) => [[tau('js.autosave.name'), c.name], [tau('js.autosave.note'), c.description], [tau('js.autosave.tags'), c.tags.join(', ')]];

// The filled-in fields of a draft as listed rows. Only fields the person filled in appear.
function rowsOf(kind, parts, c, edit) {
  if (DETAIL_KINDS[kind]) return commonRows(c);
  if (kind === 'reminder') return [...commonRows(c), [tau('js.autosave.when'), parts.save && parts.save.when], [tau('js.autosave.repeat'), parts.save && parts.save.repeat]];
  if (kind === 'location') return [...(edit ? [] : [[tau('js.autosave.pasted'), parts.coords && parts.coords.text]]), ...commonRows(c)];
  const f = parts.form || {};
  const reps = Array.isArray(f.reps) ? f.reps.length : 0;
  return [[tau('js.autosave.kind'), KIND_LABELS[f.kind] || f.kind], [tau('js.autosave.amount'), f.amount], [tau('js.autosave.category'), f.category], [tau('js.autosave.method'), f.method],
    [tau('js.autosave.when'), f.when], [tau('js.autosave.person'), f.person], [tau('js.autosave.due'), f.due], [tau('js.autosave.repayments'), reps ? String(reps) : ''], ...commonRows(c)];
}
// Voice, Image, PDF and File have no form of their own: only the details dialog of an edit (name, note, tags).
const DETAIL_KINDS = { voice: true, image: true, pdf: true, file: true };
// The title of an Autosave note, one whole key per kind and case: a new entry not finished, an edit not finished, an edit whose entry is gone.
const TITLES = {
  reminder: { fresh: 'js.autosave.reminder_title', edit: 'js.autosave.reminder_edit_title', missing: 'js.autosave.reminder_missing_title' },
  location: { fresh: 'js.autosave.location_title', edit: 'js.autosave.location_edit_title', missing: 'js.autosave.location_missing_title' },
  money: { fresh: 'js.autosave.money_title', edit: 'js.autosave.money_edit_title', missing: 'js.autosave.money_missing_title' },
  voice: { fresh: 'js.autosave.voice_title', edit: 'js.autosave.voice_edit_title', missing: 'js.autosave.voice_missing_title' },
  image: { fresh: 'js.autosave.image_title', edit: 'js.autosave.image_edit_title', missing: 'js.autosave.image_missing_title' },
  pdf: { fresh: 'js.autosave.pdf_title', edit: 'js.autosave.pdf_edit_title', missing: 'js.autosave.pdf_missing_title' },
  file: { fresh: 'js.autosave.file_title', edit: 'js.autosave.file_edit_title', missing: 'js.autosave.file_missing_title' },
};
function noteOf(kind, parts, o, missing) {
  const c = common(parts.save);
  const title = tau(TITLES[kind][missing ? 'missing' : o.edit ? 'edit' : 'fresh']);
  const text = listText(title, rowsOf(kind, parts, c, o.edit), o.edit ? o.entryLabel : '');
  return text ? { type: 'note', label: o.noteName, description: '', tags: [], text } : null;
}

function reminder(parts, o) {
  const s = parts.save;
  if (!s) return null;
  const c = common(s);
  const at = new Date(s.when).getTime();
  if (Number.isFinite(at)) {
    return { type: 'reminder', edit: !!o.edit, label: c.name || o.fallbackName, description: c.description, tags: c.tags, fire_at: at, repeat_rule: s.repeat || null };
  }
  return noteOf('reminder', parts, o, false);
}

function location(parts, o) {
  const c = common(parts.save);
  if (o.edit) { // coordinates are not editable: the details dialog is the whole form
    return parts.save ? { type: 'location', edit: true, label: c.name || o.fallbackName, description: c.description, tags: c.tags } : null;
  }
  const fix = parts.fix;
  let lat = null, lng = null;
  if (fix && Number.isFinite(fix.lat) && Number.isFinite(fix.lng)) ({ lat, lng } = { lat: fix.lat, lng: fix.lng });
  else {
    const pasted = parts.coords && str(parts.coords.text) ? parseCoordinates(parts.coords.text) : null;
    if (pasted && pasted.ok) ({ lat, lng } = { lat: pasted.lat, lng: pasted.lng });
  }
  if (lat !== null) {
    return { type: 'location', edit: false, label: c.name || o.fallbackName, description: c.description, tags: c.tags, latitude: lat, longitude: lng };
  }
  return noteOf('location', parts, o, false);
}

function details(kind, parts, o) {
  if (!o.edit || !parts.save) return null;
  const c = common(parts.save);
  return { type: kind, edit: true, label: c.name || o.fallbackName, description: c.description, tags: c.tags };
}

function money(parts, o) {
  const f = parts.form;
  if (!f) return null;
  const c = common(parts.save);
  const a = parseAmount(f.amount);
  const at = new Date(f.when).getTime();
  if (f.kind === 'opening' && Number.isFinite(at)) {
    const z = String(f.amount ?? '').trim() ? parseAmount(f.amount) : { ok: true, minor: 0 };
    const r = z.ok ? normalize({ kind: 'opening', amount: z.minor, account: f.bal === 'cash' ? 'Cash in hand' : f.acctName, acctType: f.bal, at }) : { ok: false };
    if (r.ok) return { type: 'money', edit: !!o.edit, label: c.name || o.fallbackName, description: c.description, tags: c.tags, details: r.value };
  }
  if (a.ok && Number.isFinite(at)) {
    const input = { kind: f.kind, amount: a.minor, category: f.category, method: f.method, at, via: f.via };
    if (f.account && String(f.account).trim()) input.account = String(f.account).trim(); // Decision 711
    if (f.counter) input.counter = f.counter;
    // Split amounts: used only when every part reads; otherwise the entry keeps its joined method without parts.
    if (Array.isArray(f.splits) && f.splits.length > 1) {
      const parts = f.splits.map((p) => { const x = parseAmount(p.text); return x.ok ? { method: p.method, amount: x.minor, ...(p.account ? { account: p.account } : {}) } : null; });
      if (parts.every(Boolean)) input.splits = parts;
    }
    if (f.kind === 'lent' || f.kind === 'borrowed' || f.kind === 'topay' || f.kind === 'toreceive') {
      input.person = f.person;
      input.due = f.due ? new Date(`${f.due}T00:00:00`).getTime() : null;
      input.doneAt = f.doneAt;
    }
    if (f.kind === 'lent' || f.kind === 'borrowed') input.repayments = Array.isArray(f.reps) ? f.reps : [];
    const r = normalize(input);
    if (r.ok) return { type: 'money', edit: !!o.edit, label: c.name || o.fallbackName, description: c.description, tags: c.tags, details: r.value };
  }
  return noteOf('money', parts, o, false);
}

// New entry (default): { type: 'reminder' | 'location' | 'money', label, description, tags, ... } for a complete form,
// { type: 'note', label, description, tags, text } for an incomplete one, null when nothing was filled in.
// fallbackName names an entry the person had not named; noteName names an Autosave note (default fallbackName).
// edit: true is the edit of an existing entry; a complete form returns the fields to write onto it (edit: true, label ''
// when the name was cleared, so the entry keeps its own). forceNote: true keeps even a complete form as a note, for an
// entry that no longer exists. entryLabel names the entry in a note.
export function resolveFormDraft(kind, parts, { fallbackName = tau('js.autosave.default_name'), noteName, edit = false, forceNote = false, entryLabel = '' } = {}) {
  if (!parts) return null;
  const o = { fallbackName, noteName: noteName ?? fallbackName, edit, entryLabel };
  if (forceNote) return TITLES[kind] ? noteOf(kind, parts, o, edit) : null;
  if (kind === 'reminder') return reminder(parts, o);
  if (kind === 'location') return location(parts, o);
  if (kind === 'money') return money(parts, o);
  if (DETAIL_KINDS[kind]) return details(kind, parts, o);
  return null;
}
