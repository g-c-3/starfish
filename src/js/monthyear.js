// Month and year pickers for the Money summary (Decision 716): a grid of months and a list of years that scrolls without an end.
// DOM only. Both run in #mp-dialog and resolve the chosen number, or null on Close, Back or a lock.
import { t as tmp } from './i18n.js';
import * as lf from './fmt.js';

const $ = (id) => document.getElementById(id);
const range = (a, b) => { const out = []; for (let i = a; i <= b; i++) out.push(i); return out; };

function show({ title, hooks = {}, fill }) {
  return new Promise((resolve) => {
    const dlg = $('mp-dialog');
    let done = false;
    const finish = (v = null) => {
      if (done) return;
      done = true;
      dlg.classList.add('hidden');
      document.activeElement?.blur?.();
      if (hooks.close) hooks.close();
      resolve(v);
    };
    $('mp-title').textContent = title;
    fill($('mp-body'), finish);
    $('mp-close-btn').onclick = () => (hooks.leave ? hooks.leave() : finish());
    dlg.classList.remove('hidden');
    if (hooks.open) hooks.open(finish);
  });
}

// current: the month of today when the shown year is this year, else -1 (it gets a ring).
export function pickMonth({ month, current = -1, hooks } = {}) {
  return show({
    title: tmp('js.mp.month_title'), hooks,
    fill: (body, finish) => {
      body.innerHTML = `<div class="mp-grid" role="group">${range(0, 11).map((i) => {
        const name = lf.date(new Date(2000, i, 1), { month: 'long' });
        return `<button type="button" class="mp-chip${i === month ? ' selected' : ''}${i === current ? ' now' : ''}" data-m="${i}" aria-pressed="${i === month}">${name}</button>`;
      }).join('')}</div>`;
      body.querySelectorAll('button[data-m]').forEach((b) => { b.onclick = () => finish(Number(b.dataset.m)); });
    }
  });
}

// The list holds a window of years around the shown one and grows at either end while it is scrolled, so no year is out of reach (1900 to 9999).
export function pickYear({ year, current = -1, hooks, min = 1900, max = 9999, span = 40 } = {}) {
  return show({
    title: tmp('js.mp.year_title'), hooks,
    fill: (body, finish) => {
      body.innerHTML = '<div class="mp-years" role="listbox"></div>';
      const list = body.firstChild;
      let lo = Math.max(min, year - span), hi = Math.min(max, year + span);
      const row = (y) => `<button type="button" role="option" class="mp-year${y === year ? ' selected' : ''}${y === current ? ' now' : ''}" data-y="${y}" aria-selected="${y === year}">${y}</button>`;
      list.innerHTML = range(lo, hi).map(row).join('');
      list.onclick = (e) => { const b = e.target.closest('button[data-y]'); if (b) finish(Number(b.dataset.y)); };
      list.onscroll = () => {
        if (list.scrollTop < 160 && lo > min) {
          const n = Math.max(min, lo - span), before = list.scrollHeight;
          list.insertAdjacentHTML('afterbegin', range(n, lo - 1).map(row).join(''));
          lo = n;
          list.scrollTop += list.scrollHeight - before; // the rows already shown stay where they are
        }
        if (list.scrollHeight - list.scrollTop - list.clientHeight < 160 && hi < max) {
          const n = Math.min(max, hi + span);
          list.insertAdjacentHTML('beforeend', range(hi + 1, n).map(row).join(''));
          hi = n;
        }
      };
      requestAnimationFrame(() => {
        const sel = list.querySelector('.selected');
        if (sel) list.scrollTop = sel.offsetTop - (list.clientHeight - sel.offsetHeight) / 2;
      });
    }
  });
}
