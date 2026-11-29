// i18n.js — one string table per language (Decision 605). English is the only language so far and the fallback for
// every missing key. The markup keeps its English text; data-i18n="key" (the words of an element) and
// data-i18n-attr="attr:key;…" (placeholder, aria-label, title, alt) mark what the table owns. Applying English
// writes nothing, because the markup already says it. A text that script changed after it was applied is never
// overwritten.
import { EN } from './strings-en.js';

export const LANGS = { en: { name: 'English', dir: 'ltr', table: EN } };
const FALLBACK = 'en';
let lang = FALLBACK;

const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
const hasLetter = (s) => /\p{L}/u.test(s);
const last = new WeakMap(); // element -> what this module wrote last: { text, attrs: {name: value} }

export const language = () => lang;
export const languageNames = () => Object.entries(LANGS).map(([code, l]) => ({ code, name: l.name }));

/** Text for a key; `{name}` slots are filled from params. Missing in the language -> English -> the key itself. */
export function t(key, params) {
  const s = LANGS[lang].table[key] ?? LANGS[FALLBACK].table[key] ?? key;
  return params ? s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m)) : s;
}

/** Plural form by the language's own rules: keys `key.one`, `key.other` (and `.zero`, `.two`, `.few`, `.many` where a language has them). */
export function tn(key, n, params) {
  const form = new Intl.PluralRules(lang).select(n);
  const k = LANGS[lang].table[`${key}.${form}`] !== undefined || LANGS[FALLBACK].table[`${key}.${form}`] !== undefined ? `${key}.${form}` : `${key}.other`;
  return t(k, { n, ...params });
}

function wordsNode(el) { // the one text node that holds the words of an element with an icon or input beside it
  for (const n of el.childNodes) if (n.nodeType === 3 && hasLetter(n.data)) return n;
  return null;
}

function setWords(el, value) {
  const rec = last.get(el) || {};
  const node = el.children.length ? wordsNode(el) : null;
  const current = norm(node ? node.data : el.textContent);
  if (rec.text !== undefined && current !== rec.text) return; // script changed it: leave it
  if (current !== value) {
    if (node) { const lead = /^\s*/.exec(node.data)[0], trail = /\s*$/.exec(node.data)[0]; node.data = lead + value + trail; }
    else el.textContent = value;
  }
  last.set(el, { ...rec, text: value });
}

function setAttrs(el, spec) {
  const rec = last.get(el) || {};
  const attrs = rec.attrs || {};
  for (const pair of spec.split(';')) {
    const [name, key] = pair.split(':');
    if (!name || !key) continue;
    const value = norm(t(key)), current = norm(el.getAttribute(name) ?? '');
    if (attrs[name] !== undefined && current !== attrs[name]) continue; // script changed it
    if (current !== value) el.setAttribute(name, value);
    attrs[name] = value;
  }
  last.set(el, { ...rec, attrs });
}

/** Writes the current language into every marked element under `root`. Call again for markup added later. */
export function applyStatic(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) setWords(el, norm(t(el.getAttribute('data-i18n'))));
  for (const el of root.querySelectorAll('[data-i18n-attr]')) setAttrs(el, el.getAttribute('data-i18n-attr'));
  if (root.matches) { // root itself
    if (root.matches('[data-i18n]')) setWords(root, norm(t(root.getAttribute('data-i18n'))));
    if (root.matches('[data-i18n-attr]')) setAttrs(root, root.getAttribute('data-i18n-attr'));
  }
}

function setDocument() { // lang and dir of the page follow the language (right-to-left languages set dir 'rtl')
  const root = document.documentElement, l = LANGS[lang];
  if (root.lang !== lang) root.lang = lang;
  if ((root.getAttribute('dir') || 'ltr') !== l.dir) root.dir = l.dir; // no dir attribute counts as ltr
}

export function setLanguage(code) {
  if (!LANGS[code]) return false;
  lang = code;
  setDocument();
  applyStatic();
  return true;
}

if (typeof document !== 'undefined') { setDocument(); applyStatic(); } // module scripts run after the page is parsed
