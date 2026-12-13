// The currency sheet (Decision 775): the symbols and, when an account is concerned, what the change applies to.
import { openManaged } from './sheet.js';
import { t } from './i18n.js';
import { CURRENCIES } from './money.js';

const make = (tag, props) => Object.assign(document.createElement(tag), props);

// scopes: ids out of 'entry' | 'keep' | 'switch'. onDone({ cur, scope }) runs on Done only.
export function openCurrencySheet({ value, scope, scopes = [], extra = [], onDone }) {
  const state = { cur: value, scope: scopes.includes(scope) ? scope : scopes[0] };
  openManaged({
    title: t('js.cur.title'), className: 'sp-overlay',
    build: (host, close) => {
      const list = (items, key) => {
        const box = make('div', { className: 'sp-list' });
        const paint = () => box.querySelectorAll('button').forEach((b) => { const on = b.dataset.v === state[key]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
        for (const [v, text] of items) {
          const b = make('button', { type: 'button', className: 'sp-opt', textContent: text, onclick: () => { state[key] = v; paint(); } });
          b.dataset.v = v; box.appendChild(b);
        }
        paint();
        return box;
      };
      const symbols = [...new Set([value, ...extra, ...CURRENCIES.map((c) => c.symbol)])];
      host.appendChild(list(symbols.map((s) => [s, [s, CURRENCIES.find((c) => c.symbol === s)?.name].filter(Boolean).join('  ')]), 'cur'));
      if (scopes.length) host.append(make('p', { className: 'field-label', textContent: t('js.cur.apply') }), list(scopes.map((s) => [s, t(`js.cur.${s}`)]), 'scope'));
      host.appendChild(make('button', { type: 'button', className: 'primary-btn sp-done', textContent: t('js.picker.done'), onclick: () => { close(null); onDone(state); } }));
    },
  });
}
