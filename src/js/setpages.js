// setpages.js — Settings and Vault Settings as pages instead of drop-downs (Decision 607). A tile (a section, a hub) opens a page
// (L1) that lists its cards; a card opens a second page (L2) with its content. A hub with one card opens that card at once. Each
// page has its own arrow; the system Back and the edge swipe run `backFromSetPage`. The pages are layers (motion.js LAYERS, the
// one recipe); a card is the real <details> element, moved into the page while it is open and put back after the page has left,
// so every id, handler and field stays as it was. Nothing is stored or sent.
import { t } from './i18n.js';
import '../css/setpages.css';

const $ = (id) => document.getElementById(id);
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const LEAVE_MS = 260; // the page stays painted while it leaves (motion.css); its card goes back after that
const ROOTS = ['settings-tab', 'vault-settings-view'];
const DIRECT = { 'help-settings': 'help-open-btn', 'tags-settings': 'tags-manage-open-btn' }; // cards that are only a button to another page
// the line under a card's name in a section page (the section pages' own line is the section's description in the markup); keys, worded when drawn
const CARD_SUB = {
  'app-lock-settings': 'js.setpages.sub.app_lock',
  'vault-pin-app-settings': 'js.setpages.sub.vault_pin',
  'vault-level-card': 'js.setpages.sub.vault_level',
  'privacy-screen-settings': 'js.setpages.sub.privacy_screen',
  'db-enc-settings': 'js.setpages.sub.db_enc',
  'privacy-summary-settings': 'js.setpages.sub.privacy_summary',
  'backup-settings': 'js.setpages.sub.backup',
  'drive-settings': 'js.setpages.sub.drive',
  'appearance-settings': 'js.setpages.sub.appearance',
  'tags-settings': 'js.setpages.sub.tags',
  'currency-settings': 'js.setpages.sub.currency',
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

let ctx = {};
let coverTimer = null;
function cover(on) { // the screen under the pages stays painted, and shows through while a page fades; hide it once the first page has arrived
  clearTimeout(coverTimer);
  const root = document.documentElement;
  if (!on) { root.classList.remove('sp-on'); return; }
  coverTimer = setTimeout(() => { if (stack.length) root.classList.add('sp-on'); }, 220);
}
const HUBS = {}; // hub id -> { title, cards: [id] }
const CARDS = {}; // card id -> { id, label, icon, tone, direct }
const stack = []; // open pages, shallowest first: { level, card }
const PAGES = {}; // 1, 2 -> { el, titleEl, subEl, body, card, home, timer }

export const setPageOpen = () => stack.length > 0;

function scan() { // what the pages list, read once from the markup in its order
  for (const rootId of ROOTS) {
    for (const hub of document.querySelectorAll(`#${rootId} .hub`)) {
      const cards = [...hub.children].filter((c) => c.tagName === 'DETAILS' && c.id);
      HUBS[hub.id] = { vault: rootId === 'vault-settings-view', title: (hub.querySelector('.hub-txt h3')?.textContent || '').trim(), sub: (hub.querySelector('.hub-txt p')?.textContent || '').trim(), tone: hub.dataset.tone || '', cards: cards.map((c) => c.id) };
      for (const c of cards) {
        CARDS[c.id] = {
          id: c.id, hub: hub.id, vault: rootId === 'vault-settings-view', tone: c.dataset.tone || hub.dataset.tone || '',
          label: (c.querySelector('summary .tile-label')?.textContent || '').trim(),
          icon: c.querySelector('summary .tile-icon')?.outerHTML || '', direct: DIRECT[c.id] || '',
        };
      }
    }
  }
}

function group(card) { // once per card: each heading and what follows it become one block of the page; words before the first heading stay plain
  if (card.dataset.spGrouped) return;
  card.dataset.spGrouped = '1';
  let cur = null;
  for (const k of [...card.children].filter((c) => c.tagName !== 'SUMMARY')) {
    if (!cur || k.tagName === 'H4') { cur = document.createElement('section'); cur.className = 'sp-group'; card.insertBefore(cur, k); }
    cur.append(k);
  }
  for (const g of card.querySelectorAll(':scope > .sp-group')) if (g.firstElementChild?.tagName !== 'H4' && [...g.children].every((c) => c.tagName === 'P')) g.classList.add('sp-intro');
}

function mount(p, card) { // the card itself moves into the page, closed summary hidden by CSS, open
  group(card);
  p.card = card;
  p.home = { parent: card.parentNode, next: card.nextSibling };
  p.body.textContent = '';
  p.body.append(card);
  card.open = true;
}
function unmount(p) {
  clearTimeout(p.timer);
  if (p.card) {
    const c = p.card, h = p.home;
    h.parent.insertBefore(c, h.next && h.next.parentNode === h.parent ? h.next : null);
    c.open = false;
    p.card = null; p.home = null;
  }
  if (!p.el.classList.contains('hidden')) return; // still on view: leave its content
  p.body.textContent = '';
}

function show(level, title, card, rowsHtml, sub = '', tone = '') {
  const p = PAGES[level];
  unmount(p); // a page that is reused first lets go of what it held
  p.titleEl.textContent = title;
  p.subEl.textContent = sub;
  p.subEl.hidden = !sub;
  if (tone) p.el.dataset.tone = tone; else delete p.el.dataset.tone;
  p.el.setAttribute('aria-label', title);
  if (card) mount(p, card); else p.body.innerHTML = rowsHtml;
  p.body.scrollTop = 0;
  p.el.classList.remove('hidden');
  return p;
}
function hide(p, atOnce) {
  p.el.classList.add('hidden');
  if (atOnce || reduced()) unmount(p);
  else p.timer = setTimeout(() => unmount(p), LEAVE_MS);
}

function openCard(id, title, sub = '', tone = '') {
  const c = CARDS[id];
  if (!c) return false;
  if (c.direct) { $(c.direct)?.click(); return true; } // Help and Tags open their own pages
  if (stack.some((s) => s.card === id)) return true;
  const level = stack.length + 1;
  if (level > 2) return false;
  const node = $(id);
  if (!node) return false;
  show(level, title || c.label, node, null, sub, tone || c.tone);
  stack.push({ level, card: id, vault: c.vault });
  if (level === 1) cover(true);
  return true;
}

function openHub(id) {
  const h = HUBS[id];
  if (!h || stack.length) return false;
  const cards = h.cards.map((k) => CARDS[k]);
  if (cards.length === 1 && !cards[0].direct) return openCard(cards[0].id, h.title, h.sub, h.tone || cards[0].tone); // one card: no list in between
  const rows = cards.map((c) => `<button type="button" class="sp-row" data-card="${esc(c.id)}"${c.tone ? ` data-tone="${esc(c.tone)}"` : ''}>${c.icon}<span class="sp-row-t"><b>${esc(c.label)}</b>${CARD_SUB[c.id] ? `<small>${esc(t(CARD_SUB[c.id]))}</small>` : ''}</span></button>`).join('');
  show(1, h.title, null, rows, h.sub, h.tone);
  stack.push({ level: 1, card: null, vault: h.vault });
  cover(true);
  return true;
}

/** Opens a hub (its list) or a card by element id; from an open page a card opens one level deeper. */
export function openSetTarget(id) {
  if (!Object.keys(HUBS).length) scan();
  return HUBS[id] ? openHub(id) : openCard(id);
}

let leaving = false;
export async function backFromSetPage() { // the arrow, the system Back and the edge swipe
  const top = stack[stack.length - 1];
  if (!top || leaving) return;
  leaving = true;
  try {
    if (top.card && ctx.leaveIfClean && !(await ctx.leaveIfClean(ctx.pending || []))) return; // typed passkeys or PINs ask first
    stack.pop();
    if (!stack.length) cover(false); // the screen comes back with the last page's exit
    hide(PAGES[top.level], false);
    ctx.afterClose?.();
  } finally { leaving = false; }
}

export function closeSetPages(vaultOnly = false) { // a lock: every page goes at once; nothing typed stays. A Vault lock leaves Home pages alone
  if (vaultOnly && !stack.some((e) => e.vault)) return;
  for (const level of [2, 1]) {
    const p = PAGES[level];
    if (!p) continue;
    p.body.querySelectorAll('input[type="password"]').forEach((i) => { i.value = ''; });
    p.el.classList.add('hidden');
    unmount(p);
  }
  stack.length = 0;
  cover(false);
}

export function initSetPages(c = {}) {
  ctx = c;
  for (const level of [1, 2]) {
    const el = $(`sp-l${level}`);
    PAGES[level] = { el, titleEl: el.querySelector('.sp-title'), subEl: el.querySelector('.sp-sub'), body: el.querySelector('.sp-body'), card: null, home: null, timer: null };
    el.querySelector('.sp-back').addEventListener('click', () => backFromSetPage());
    el.addEventListener('click', (e) => { const r = e.target.closest('.sp-row'); if (r) openCard(r.dataset.card, '', '', r.dataset.tone || ''); });
  }
  scan();
}
