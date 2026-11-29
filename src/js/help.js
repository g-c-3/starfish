// help.js — Settings > Help (Decision 603): a page over Settings with a guide in sections, topic chips and a search that fades in on
// the magnifier and fades out on any touch outside it. The page is a layer (motion.js LAYERS); the search box is a fade-only panel
// (help.css, the tokens of motion.css). Results are drawn again on every change, in one container.
import '../css/help.css';
import { HELP } from './help-content.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FADE_OUT_MS = 190;

for (const s of HELP) for (const t of s.topics) { // one lowercase blob per topic, built once
  t.blob = norm([s.title, t.t, t.k || '', ...(t.p || []), ...(t.steps || []), ...(t.good || []), ...(t.limit || [])].join(' '));
}

let page = null;
export const helpPageOpen = () => !!page;
export function closeHelpPage() { if (page) page.finish(); } // leaves the page at once (a lock)
export function backFromHelp() { if (page) page.back(); } // Back: the search box first, then the page

const tokensOf = (q) => norm(q).split(/[^a-z0-9]+/).filter(Boolean);

function markup(text, re) { // escape every piece; wrap only the matched pieces
  if (!re) return esc(text);
  return String(text).split(re).map((part, i) => (i % 2 ? `<mark>${esc(part)}</mark>` : esc(part))).join('');
}

function topicHtml(sec, t, re) {
  const m = (x) => markup(x, re);
  let h = `<article class="hp-topic" id="hp-${sec.id}-${t.t.toLowerCase().replace(/[^a-z0-9]+/g, '-')}"><h3>${m(t.t)}</h3>`;
  for (const p of t.p || []) h += `<p>${m(p)}</p>`;
  if (t.steps) h += `<div class="hp-tag hp-how">How to</div><ol class="hp-steps">${t.steps.map((x) => `<li>${m(x)}</li>`).join('')}</ol>`;
  if (t.good) h += `<div class="hp-tag hp-good">Good to know</div><ul class="hp-list">${t.good.map((x) => `<li>${m(x)}</li>`).join('')}</ul>`;
  if (t.limit) h += `<div class="hp-tag hp-limit">Limits</div><ul class="hp-list">${t.limit.map((x) => `<li>${m(x)}</li>`).join('')}</ul>`;
  return h + '</article>';
}

export function openHelpPage(ctx = {}) {
  if (page) return;
  const screen = $('help-screen'), body = $('hp-body'), box = $('hp-search'), input = $('hp-input');
  const searchBtn = $('hp-search-btn'), clearBtn = $('hp-clear'), head = screen.querySelector('.editor-bar');
  let query = '', timer = null, leaving = null;

  const render = () => {
    const tokens = tokensOf(query);
    const re = tokens.length ? new RegExp('(' + tokens.map(escRe).join('|') + ')', 'gi') : null;
    let shown = 0, html = '';
    if (!tokens.length) {
      html += `<p class="hp-intro">Everything Arkly does, how to use it, and where it stops. Tap a topic to jump, or use the magnifier to search.</p>`;
      html += `<nav class="hp-chips" aria-label="Topics">${HELP.map((s) => `<button type="button" data-go="${s.id}">${esc(s.short)}</button>`).join('')}</nav>`;
    }
    for (const s of HELP) {
      const list = tokens.length ? s.topics.filter((t) => tokens.every((k) => t.blob.includes(k))) : s.topics;
      if (!list.length) continue;
      shown += list.length;
      html += `<details class="hp-sec" id="hp-sec-${s.id}"${tokens.length || s.id === 'start' ? ' open' : ''}>
        <summary><span class="hp-ico"><svg class="ic" aria-hidden="true"><use href="#${s.icon}"/></svg></span>
        <span class="hp-sec-t"><b>${esc(s.title)}</b><small>${esc(s.blurb)}</small></span>
        <span class="hp-count">${list.length}</span><svg class="ic hp-chev" aria-hidden="true"><use href="#i-chevron"/></svg></summary>
        <div class="hp-sec-b">${list.map((t) => topicHtml(s, t, re)).join('')}</div></details>`;
    }
    if (tokens.length) {
      const bar = shown
        ? `<div class="hp-found"><span>${shown} ${shown === 1 ? 'topic matches' : 'topics match'} <b>${esc(query.trim())}</b></span><button type="button" data-clear>Clear</button></div>`
        : `<div class="hp-none"><b>Nothing matches “${esc(query.trim())}”.</b><p>Try fewer or simpler words, or a word like vault, reminder, tag, backup or search.</p><button type="button" data-clear>Show everything</button></div>`;
      html = bar + html;
    }
    body.innerHTML = html;
    searchBtn.classList.toggle('hp-active', tokens.length > 0);
    clearBtn.classList.toggle('hidden', !input.value);
  };

  const place = () => { box.style.top = (head.offsetHeight + head.offsetTop + 8) + 'px'; };
  const showBox = () => {
    if (leaving) { clearTimeout(leaving); leaving = null; box.classList.remove('hp-leaving'); }
    place();
    box.classList.remove('hidden');
    input.value = query;
    clearBtn.classList.toggle('hidden', !input.value);
    setTimeout(() => input.focus(), 30);
  };
  const hideBox = () => {
    if (box.classList.contains('hidden') || leaving) return;
    input.blur();
    if (reduced()) { box.classList.add('hidden'); return; }
    box.classList.add('hp-leaving');
    leaving = setTimeout(() => { leaving = null; box.classList.remove('hp-leaving'); box.classList.add('hidden'); }, FADE_OUT_MS);
  };
  const boxOpen = () => !box.classList.contains('hidden') && !leaving;

  // Any touch outside the search box fades it out; the results stay.
  const onDown = (e) => { if (boxOpen() && !box.contains(e.target) && !searchBtn.contains(e.target)) hideBox(); };
  screen.addEventListener('pointerdown', onDown, true);

  searchBtn.onclick = () => (boxOpen() ? hideBox() : showBox());
  input.oninput = () => { query = input.value; clearTimeout(timer); timer = setTimeout(render, 90); clearBtn.classList.toggle('hidden', !input.value); };
  input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } };
  clearBtn.onclick = () => { query = ''; input.value = ''; render(); input.focus(); };
  body.onclick = (e) => {
    const go = e.target.closest('[data-go]'), clr = e.target.closest('[data-clear]');
    if (clr) { query = ''; input.value = ''; render(); return; }
    if (go) {
      const sec = $('hp-sec-' + go.dataset.go);
      if (!sec) return;
      sec.open = true;
      sec.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
    }
  };

  const finish = () => {
    if (!page) return;
    clearTimeout(timer); clearTimeout(leaving); leaving = null;
    screen.removeEventListener('pointerdown', onDown, true);
    box.classList.add('hidden'); box.classList.remove('hp-leaving');
    input.blur();
    page = null;
    screen.classList.add('hidden');
    document.activeElement?.blur?.();
    if (ctx.onState) ctx.onState();
  };
  const back = () => { if (boxOpen()) hideBox(); else finish(); }; // Back closes the search first, then the page
  $('hp-back-btn').onclick = finish;

  page = { finish, back };
  query = '';
  render();
  body.scrollTop = 0;
  screen.classList.remove('hidden');
  if (ctx.onState) ctx.onState();
}
