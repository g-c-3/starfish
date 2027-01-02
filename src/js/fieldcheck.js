// Required fields (Decision 719): when a dialog cannot be saved, every box that is missing or wrong is marked at once, each with its own message,
// the first one is brought into view, and a line says how many are left. A mark goes as soon as the box is changed. DOM only; no animation.
import { t as tfc } from './i18n.js';

const armed = new WeakSet();
let seq = 0;
const reduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const isGroup = (el) => el.getAttribute('role') === 'group' || el.classList.contains('tag-chips');
// A password box sits in a wrapper with its eye (passeye.js): the message goes after the wrapper, or the eye would centre on both.
const anchorOf = (el) => (el.parentElement?.classList.contains('pw-field') ? el.parentElement : el);
const noteOf = (el) => { const n = anchorOf(el).nextElementSibling; return n && n.classList.contains('field-error') ? n : null; };

export function unflag(el) {
  el.classList.remove('invalid');
  el.removeAttribute('aria-invalid');
  el.removeAttribute('aria-describedby');
  const n = noteOf(el);
  if (n) n.remove();
  const box = el.closest('.modal-box');
  if (box && !box.querySelector('.invalid')) box.querySelectorAll('[data-fieldsummary]').forEach((s) => { s.textContent = ''; });
}

export function flag(el, message) {
  el.classList.add('invalid');
  if (!isGroup(el)) el.setAttribute('aria-invalid', 'true');
  let n = noteOf(el);
  if (!n) {
    if (!el.id) el.id = `fld${++seq}`;
    n = document.createElement('p');
    n.className = 'field-error';
    n.id = `${el.id}-err`;
    anchorOf(el).after(n);
  }
  n.textContent = message;
  el.setAttribute('aria-describedby', n.id);
  if (!armed.has(el)) {
    armed.add(el);
    const clear = () => unflag(el);
    el.addEventListener(isGroup(el) ? 'click' : 'input', clear);
    el.addEventListener('change', clear);
  }
}

// items: [{ el, ok, msg }] in the order they are on the screen. Marks the ones that are not ok, clears the rest. summary: the line that counts them.
// Returns true when every box is fine.
export function check(items, { summary = null } = {}) {
  let first = null, left = 0;
  for (const it of items) {
    if (it.ok) { unflag(it.el); continue; }
    left++;
    flag(it.el, it.msg);
    if (!first) first = it.el;
  }
  if (summary) {
    summary.setAttribute('data-fieldsummary', '');
    summary.textContent = !left ? '' : left === 1 ? tfc('js.field.one_left') : tfc('js.field.n_left', { n: String(left) });
  }
  if (first) {
    const target = first.matches('input, textarea, select') ? first : first.querySelector('button') || first;
    if (target.focus) target.focus({ preventScroll: true });
    if (first.scrollIntoView) first.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
  }
  return left === 0;
}
