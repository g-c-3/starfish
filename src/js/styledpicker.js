// styledpicker.js — the app's own pickers for every date, time and selection (Decision 760). Nothing opens the phone's native
// calendar, clock or drop-down. A native <select> or date/time <input> stays in the page, hidden, as the store of the value; the
// code that reads or sets `.value` and listens for `input` and `change` is unchanged. A styled button shows the value and opens
// a sheet (sheet.js: an overlay that enters and leaves with the one motion recipe). Controls added later are picked up by one observer.
import { openSheet } from './sheet.js';
import { t as tsp } from './i18n.js';
import * as lf from './fmt.js';
import '../css/picker.css';

const pad = (n) => String(n).padStart(2, '0');
const TYPES = new Set(['date', 'time', 'datetime-local', 'month']);
// Every sheet the app opens for a choice is tracked here, so the system Back closes the top one first (sheets can be nested).
const stack = [];
export const pickerOpen = () => stack.some((h) => !h.closed);
export const closePicker = () => { for (let i = stack.length - 1; i >= 0; i--) if (!stack[i].closed) { stack[i].close(null); return; } };
export function openManaged(opts = {}) {
  const h = openSheet({ ...opts, onClose: (v) => { const i = stack.indexOf(h); if (i >= 0) stack.splice(i, 1); if (opts.onClose) opts.onClose(v); } });
  stack.push(h);
  return h;
}

// ---- values
const parse = (type, v) => {
  const m = String(v || '').match(/^(\d{4})-(\d{2})(?:-(\d{2}))?(?:T(\d{2}):(\d{2}))?$/) || (type === 'time' ? String(v || '').match(/^()()()(\d{2}):(\d{2})/) : null);
  if (!m) return null;
  return { y: m[1] ? +m[1] : 0, mo: m[2] ? +m[2] : 0, d: m[3] ? +m[3] : 1, h: m[4] !== undefined ? +m[4] : 0, mi: m[5] !== undefined ? +m[5] : 0 };
};
const fmtDate = (o) => `${o.y}-${pad(o.mo)}-${pad(o.d)}`;
const fmtTime = (o) => `${pad(o.h)}:${pad(o.mi)}`;
const compose = (type, o) => (type === 'date' ? fmtDate(o) : type === 'time' ? fmtTime(o) : type === 'month' ? `${o.y}-${pad(o.mo)}` : `${fmtDate(o)}T${fmtTime(o)}`);

function label(el) {
  const given = el.getAttribute('aria-label');
  if (given) return given;
  const l = (el.labels && el.labels[0]) || el.closest('label') || (el.id && document.querySelector(`label[for="${el.id}"]`)); // a wrapping label now labels our button, not the control
  if (l) { const c = l.cloneNode(true); c.querySelectorAll('input, select, button').forEach((x) => x.remove()); const text = c.textContent.trim(); if (text) return text; }
  return tsp(el.tagName === 'SELECT' ? 'js.picker.choose' : 'js.picker.choose_date');
}

function shown(el) {
  if (el.tagName === 'SELECT') { const o = el.selectedOptions && el.selectedOptions[0]; return o ? o.textContent : ''; }
  const type = el.dataset.spType, p = parse(type, el.value);
  if (!p) return '';
  if (type === 'time') return lf.time(new Date(2000, 0, 1, p.h, p.mi), { hour: 'numeric', minute: '2-digit' });
  if (type === 'month') return lf.date(new Date(p.y, p.mo - 1, 1), { month: 'long', year: 'numeric' });
  const day = new Date(p.y, p.mo - 1, p.d, p.h, p.mi);
  return type === 'date' ? lf.date(day, { day: 'numeric', month: 'short', year: 'numeric' }) : lf.dateTime(day, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function commit(el, value) {
  el.value = value; // the instance setter refreshes the button
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

const btn = (cls, text, onclick, attrs = {}) => {
  const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = text; b.onclick = onclick;
  for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
  return b;
};

// ---- the selection list
function openList(el) {
  openManaged({
    title: label(el), className: 'sp-overlay',
    build: (host, close) => {
      const list = document.createElement('div'); list.className = 'sp-list'; list.setAttribute('role', 'listbox');
      for (const o of el.options) {
        if (o.disabled) continue;
        const b = btn(`sp-opt${o.value === el.value ? ' on' : ''}`, o.textContent, () => { close(null); commit(el, o.value); }, { role: 'option', 'aria-selected': String(o.value === el.value) });
        list.appendChild(b);
      }
      host.appendChild(list);
      const on = list.querySelector('.on'); if (on) setTimeout(() => on.scrollIntoView({ block: 'center' }), 0);
    },
  });
}

// ---- the calendar
const weekdayNames = () => Array.from({ length: 7 }, (_, i) => new Date(2023, 0, 1 + i).toLocaleDateString(undefined, { weekday: 'short' })); // Sunday first, as the app's weeks
const monthNames = () => Array.from({ length: 12 }, (_, i) => new Date(2023, i, 1).toLocaleDateString(undefined, { month: 'short' }));

function calendar(host, state, el, onPick) {
  let view = el.dataset.spType === 'month' ? 'months' : 'days';
  const wrap = document.createElement('div'); wrap.className = 'sp-cal'; host.appendChild(wrap);
  const inRange = (str) => !((el.min && str < el.min.slice(0, str.length)) || (el.max && str > el.max.slice(0, str.length)));
  const draw = () => {
    wrap.innerHTML = '';
    const head = document.createElement('div'); head.className = 'sp-cal-head';
    const step = (n) => { if (view === 'days') { const d = new Date(state.y, state.mo - 1 + n, 1); state.y = d.getFullYear(); state.mo = d.getMonth() + 1; } else state.y += n; draw(); };
    const title = btn('sp-cal-title', view === 'days' ? new Date(state.y, state.mo - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : String(state.y), () => { if (el.dataset.spType !== 'month') { view = view === 'days' ? 'months' : 'days'; draw(); } }, { 'aria-live': 'polite' });
    head.append(btn('sp-nav', '‹', () => step(-1), { 'aria-label': tsp('js.picker.previous') }), title, btn('sp-nav', '›', () => step(1), { 'aria-label': tsp('js.picker.next') }));
    wrap.appendChild(head);
    if (view === 'months') {
      const grid = document.createElement('div'); grid.className = 'sp-months';
      monthNames().forEach((name, i) => grid.appendChild(btn(`sp-cell${state.mo === i + 1 ? ' on' : ''}`, name, () => {
        state.mo = i + 1;
        if (el.dataset.spType === 'month') { onPick({ ...state, d: 1 }); return; }
        view = 'days'; draw();
      })));
      wrap.appendChild(grid); return;
    }
    const wk = document.createElement('div'); wk.className = 'sp-week'; weekdayNames().forEach((n) => { const s = document.createElement('span'); s.textContent = n; wk.appendChild(s); }); wrap.appendChild(wk);
    const grid = document.createElement('div'); grid.className = 'sp-days';
    const first = new Date(state.y, state.mo - 1, 1).getDay(), count = new Date(state.y, state.mo, 0).getDate();
    for (let i = 0; i < first; i++) grid.appendChild(document.createElement('span'));
    const now = new Date();
    for (let d = 1; d <= count; d++) {
      const str = `${state.y}-${pad(state.mo)}-${pad(d)}`;
      const b = btn(`sp-day${state.d === d ? ' on' : ''}${now.getFullYear() === state.y && now.getMonth() + 1 === state.mo && now.getDate() === d ? ' today' : ''}`, String(d), () => { state.d = d; onPick({ ...state }); });
      if (!inRange(str)) b.disabled = true;
      grid.appendChild(b);
    }
    wrap.appendChild(grid);
  };
  draw();
  return { goto: (y, mo) => { state.y = y; state.mo = mo; view = 'days'; draw(); }, redraw: draw };
}

// ---- the time columns
const dayPeriods = () => {
  const f = new Intl.DateTimeFormat(undefined, { hour: 'numeric', hour12: true });
  const part = (h) => (f.formatToParts(new Date(2000, 0, 1, h)).find((p) => p.type === 'dayPeriod') || { value: h < 12 ? 'AM' : 'PM' }).value;
  return [part(9), part(21)];
};
const is12 = () => !/(^|\D)15(\D|$)/.test(lf.time(new Date(2000, 0, 1, 15, 0), { hour: 'numeric', minute: '2-digit' })); // the app's clock setting decides

function timeColumns(host, state) {
  const twelve = is12(), [am, pm] = dayPeriods();
  const wrap = document.createElement('div'); wrap.className = 'sp-time'; host.appendChild(wrap);
  const col = (cls, items, isOn, set) => {
    const c = document.createElement('div'); c.className = `sp-col ${cls}`; c.setAttribute('role', 'listbox');
    items.forEach(([text, v]) => c.appendChild(btn(`sp-cell${isOn(v) ? ' on' : ''}`, text, () => { set(v); draw(); }, { role: 'option' })));
    return c;
  };
  const draw = () => {
    wrap.innerHTML = '';
    const hours = twelve ? Array.from({ length: 12 }, (_, i) => [String(i + 1), i + 1]) : Array.from({ length: 24 }, (_, i) => [pad(i), i]);
    const h12 = state.h % 12 === 0 ? 12 : state.h % 12;
    wrap.appendChild(col('sp-hours', hours, (v) => (twelve ? v === h12 : v === state.h), (v) => { state.h = twelve ? (v % 12) + (state.h >= 12 ? 12 : 0) : v; }));
    wrap.appendChild(col('sp-mins', Array.from({ length: 60 }, (_, i) => [pad(i), i]), (v) => v === state.mi, (v) => { state.mi = v; }));
    if (twelve) wrap.appendChild(col('sp-ampm', [[am, 0], [pm, 12]], (v) => (state.h >= 12 ? 12 : 0) === v, (v) => { state.h = (state.h % 12) + v; }));
    wrap.querySelectorAll('.on').forEach((b) => setTimeout(() => b.scrollIntoView({ block: 'center' }), 0));
  };
  draw();
  return { redraw: draw };
}

// ---- the date and time sheet
function openDateTime(el, after = null) {
  const type = el.dataset.spType;
  const now = new Date();
  const p = parse(type, el.value) || { y: now.getFullYear(), mo: now.getMonth() + 1, d: now.getDate(), h: now.getHours(), mi: now.getMinutes() };
  const state = { ...p };
  openManaged({
    title: label(el), className: 'sp-overlay',
    onClose: () => { if (after) after(); },
    build: (host, close) => {
      const done = (value) => { close(null); commit(el, value); };
      let cal = null, clock = null;
      if (type !== 'time') cal = calendar(host, state, el, (o) => { Object.assign(state, o); if (type === 'datetime-local') cal.redraw(); else done(compose(type, state)); });
      if (type === 'time' || type === 'datetime-local') clock = timeColumns(host, state);
      const actions = document.createElement('div'); actions.className = 'sp-actions';
      actions.appendChild(btn('secondary-btn sp-today', tsp(type === 'time' ? 'js.picker.now' : 'js.picker.today'), () => {
        const n = new Date(); Object.assign(state, { y: n.getFullYear(), mo: n.getMonth() + 1, d: n.getDate(), h: n.getHours(), mi: n.getMinutes() });
        if (type === 'date' || type === 'month') { done(compose(type, state)); return; }
        if (cal) cal.goto(state.y, state.mo);
        if (clock) clock.redraw();
      }));
      if (el.value && !el.required && el.dataset.spClear !== '0') actions.appendChild(btn('secondary-btn sp-clear', tsp('js.picker.clear'), () => done('')));
      if (type === 'time' || type === 'datetime-local') actions.appendChild(btn('primary-btn sp-done', tsp('js.picker.done'), () => done(compose(type, state))));
      host.appendChild(actions);
    },
  });
}

// A date or time chosen from code: the same sheet without a control in the page. Resolves the value ('YYYY-MM-DD', 'HH:MM',
// 'YYYY-MM-DDTHH:MM') or null when it is closed without a choice.
export function pickValue({ type = 'date', value = '', title = '', min = '', max = '' } = {}) {
  return new Promise((resolve) => {
    const el = document.createElement('input');
    el.type = type; el.dataset.spType = type; el.value = value; el.required = true;
    if (min) el.min = min; if (max) el.max = max; if (title) el.setAttribute('aria-label', title);
    let settled = false;
    const fin = (v) => { if (!settled) { settled = true; resolve(v); } };
    el.addEventListener('change', () => fin(el.value));
    openDateTime(el, () => setTimeout(() => fin(null), 0)); // a chosen value fires `change` right after the sheet closes
  });
}

// ---- enhancing a control
function enhance(el) {
  if (el.dataset.sp) return;
  const isSelect = el.tagName === 'SELECT';
  if (!isSelect && !TYPES.has(el.type)) return;
  el.dataset.sp = '1';
  if (!isSelect) el.dataset.spType = el.type;
  const proto = isSelect ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, 'value');
  const b = document.createElement('button'); b.type = 'button'; b.className = `sp-btn ${isSelect ? 'sp-select' : 'sp-date'}`;
  const refresh = () => {
    const text = shown(el);
    b.textContent = text || (isSelect ? '' : tsp(el.dataset.spType === 'time' ? 'js.picker.choose_time' : el.dataset.spType === 'month' ? 'js.picker.choose_month' : 'js.picker.choose_date'));
    b.classList.toggle('empty', !text);
    b.disabled = el.disabled;
    b.classList.toggle('hidden', el.classList.contains('hidden') || el.hidden);
    const name = el.getAttribute('aria-label'); if (name) b.setAttribute('aria-label', name); else b.removeAttribute('aria-label');
  };
  Object.defineProperty(el, 'value', { configurable: true, get() { return desc.get.call(el); }, set(v) { desc.set.call(el, v); refresh(); } });
  if (isSelect) Object.defineProperty(el, 'selectedIndex', { configurable: true, get() { return Object.getOwnPropertyDescriptor(proto, 'selectedIndex').get.call(el); }, set(v) { Object.getOwnPropertyDescriptor(proto, 'selectedIndex').set.call(el, v); refresh(); } });
  b.onclick = () => { if (el.disabled || pickerOpen()) return; if (isSelect) openList(el); else openDateTime(el); };
  el.classList.add('sp-native');
  el.parentNode.insertBefore(b, el);
  new MutationObserver(refresh).observe(el, { attributes: true, attributeFilter: ['class', 'disabled', 'hidden', 'aria-label'], childList: isSelect, subtree: isSelect, characterData: isSelect });
  el.addEventListener('change', refresh);
  refresh();
}

const SEL = 'select, input[type="date"], input[type="time"], input[type="datetime-local"], input[type="month"]';
export function enhanceAll(root = document) {
  if (root.nodeType !== 1 && root.nodeType !== 9) return;
  if (root.nodeType === 1 && root.matches(SEL)) enhance(root);
  root.querySelectorAll(SEL).forEach(enhance);
}

let started = false;
export function initPickers() {
  if (started) return; started = true;
  enhanceAll(document);
  new MutationObserver((list) => { for (const m of list) m.addedNodes.forEach((n) => enhanceAll(n)); }).observe(document.body, { childList: true, subtree: true });
}
