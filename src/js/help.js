// help.js — Settings > Help (Decisions 603, 612): a page over Settings with a guide in sections, each a card that opens its topics as
// cards, and a search that fades in on the magnifier and fades out on any touch outside it. The page is a layer (motion.js LAYERS); the search box is a fade-only panel
// (help.css, the tokens of motion.css). Results are drawn again on every change, in one container.
import '../css/help.css';
import { helpData } from './help-content.js';
import { t as thp, tn as thn, language } from './i18n.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const FADE_OUT_MS = 190;

// The guide in the language in force, with one lowercase blob per topic; built again only when the language changes (Decision 704).
let helpCache = null, helpLang = null;
function helpList() {
  if (helpCache && helpLang === language()) return helpCache;
  helpCache = helpData(); helpLang = language();
  for (const s of helpCache) for (const t of s.topics) {
    t.blob = norm([s.title, t.t, t.k || '', ...(t.p || []), ...(t.steps || []), ...(t.good || []), ...(t.limit || [])].join(' '));
  }
  return helpCache;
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

function sectionCard(s) {
  return `<button type="button" class="hp-sec-card" data-sec="${s.id}"><span class="hp-ico"><svg class="ic" aria-hidden="true"><use href="#${s.icon}"/></svg></span>
    <span class="hp-sec-t"><b>${esc(s.title)}</b><small>${esc(s.blurb)}</small></span><span class="hp-count">${s.topics.length}</span></button>`;
}

function topicHtml(sec, t, re) {
  const m = (x) => markup(x, re);
  let h = `<article class="hp-topic" id="hp-${sec.id}-${t.t.toLowerCase().replace(/[^a-z0-9]+/g, '-')}"><h3>${m(t.t)}</h3>`;
  for (const p of t.p || []) h += `<p>${m(p)}</p>`;
  if (t.steps) h += `<div class="hp-tag hp-how">${thp('js.help.how_to')}</div><ol class="hp-steps">${t.steps.map((x) => `<li>${m(x)}</li>`).join('')}</ol>`;
  if (t.good) h += `<div class="hp-tag hp-good">${thp('js.help.good_to_know')}</div><ul class="hp-list">${t.good.map((x) => `<li>${m(x)}</li>`).join('')}</ul>`;
  if (t.limit) h += `<div class="hp-tag hp-limit">${thp('js.help.limits')}</div><ul class="hp-list">${t.limit.map((x) => `<li>${m(x)}</li>`).join('')}</ul>`;
  return h + '</article>';
}

export function openHelpPage(ctx = {}) {
  if (page) return;
  const screen = $('help-screen'), body = $('hp-body'), box = $('hp-search'), input = $('hp-input');
  const searchBtn = $('hp-search-btn'), clearBtn = $('hp-clear'), head = screen.querySelector('.sp-head');
  const secBody = $('hp-sec'), titleEl = screen.querySelector('.hp-title'), homeTitle = titleEl.textContent;
  const subEl = screen.querySelector('.hp-sub'), homeSub = subEl.textContent;
  let query = '', timer = null, leaving = null, view = 'home', homeScroll = 0;

  const render = () => { // the home view: the section cards, or the topics that match the search
    const tokens = tokensOf(query);
    const re = tokens.length ? new RegExp('(' + tokens.map(escRe).join('|') + ')', 'gi') : null;
    let shown = 0, html = '';
    if (!tokens.length) {
      html += helpList().map(sectionCard).join('');
    } else {
      for (const s of helpList()) {
        const list = s.topics.filter((t) => tokens.every((k) => t.blob.includes(k)));
        if (!list.length) continue;
        shown += list.length;
        html += `<h4 class="hp-sec-label">${esc(s.title)}</h4>${list.map((t) => topicHtml(s, t, re)).join('')}`;
      }
      const bar = shown
        ? `<div class="hp-found"><span>${thn('js.help.matches', shown)} <b>${esc(query.trim())}</b></span><button type="button" data-clear>${thp('js.help.clear')}</button></div>`
        : `<div class="hp-none"><b>${thp('js.help.nothing', { query: esc(query.trim()) })}</b><p>${thp('js.help.try_words')}</p><button type="button" data-clear>${thp('js.help.show_everything')}</button></div>`;
      html = bar + html;
    }
    body.innerHTML = html;
    searchBtn.classList.toggle('hp-active', tokens.length > 0);
    clearBtn.classList.toggle('hidden', !input.value);
  };

  // A section opens as a second view of the page (motion.js DEPTH: hp-body 0, hp-sec 1); its topics are cards.
  const openSection = (id) => {
    const sec = helpList().find((x) => x.id === id);
    if (!sec || view !== 'home') return;
    homeScroll = body.scrollTop;
    secBody.innerHTML = `${sec.topics.map((t) => topicHtml(sec, t, null)).join('')}`;
    secBody.scrollTop = 0;
    titleEl.textContent = sec.title;
    subEl.textContent = sec.blurb;
    view = 'sec';
    secBody.classList.remove('hidden');
    body.classList.add('hidden');
  };
  const closeSection = () => {
    if (view !== 'sec') return;
    view = 'home';
    titleEl.textContent = homeTitle;
    subEl.textContent = homeSub;
    body.classList.remove('hidden');
    secBody.classList.add('hidden');
    body.scrollTop = homeScroll;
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
  input.oninput = () => { query = input.value; if (view === 'sec' && query.trim()) closeSection(); clearTimeout(timer); timer = setTimeout(render, 90); clearBtn.classList.toggle('hidden', !input.value); };
  input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } };
  clearBtn.onclick = () => { query = ''; input.value = ''; render(); input.focus(); };
  body.onclick = (e) => {
    const card = e.target.closest('[data-sec]'), clr = e.target.closest('[data-clear]');
    if (clr) { query = ''; input.value = ''; render(); return; }
    if (card) openSection(card.dataset.sec);
  };

  const finish = () => {
    if (!page) return;
    clearTimeout(timer); clearTimeout(leaving); leaving = null;
    screen.removeEventListener('pointerdown', onDown, true);
    box.classList.add('hidden'); box.classList.remove('hp-leaving');
    input.blur();
    page = null;
    screen.classList.add('hidden');
    if (view === 'sec') { view = 'home'; titleEl.textContent = homeTitle; subEl.textContent = homeSub; body.classList.remove('hidden'); secBody.classList.add('hidden'); secBody.innerHTML = ''; } // the page is hidden: no motion
    document.activeElement?.blur?.();
    if (ctx.onState) ctx.onState();
  };
  const back = () => { if (boxOpen()) hideBox(); else if (view === 'sec') closeSection(); else finish(); }; // Back closes the search, then a section, then the page
  $('hp-back-btn').onclick = () => (view === 'sec' ? closeSection() : finish());

  page = { finish, back };
  query = '';
  secBody.classList.add('hidden'); body.classList.remove('hidden');
  render();
  body.scrollTop = 0;
  screen.classList.remove('hidden');
  if (ctx.onState) ctx.onState();
}
