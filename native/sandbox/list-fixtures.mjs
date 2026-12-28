// Expected lists from the current app for ListCheck.kt. Needs @codemirror/state and view (npm, in a folder given as the first argument).
// Usage: node native/sandbox/list-fixtures.mjs <folder with node_modules> <out.json>
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
const src = new URL('../../src/js/', import.meta.url);
const [dir, out] = process.argv.slice(2);
copyFileSync(new URL('notestyle-cm.js', src), `${dir}/cm.mjs`);
const { noteStyle } = await import(`${dir}/cm.mjs`);
const { EditorState, EditorSelection } = await import(`${dir}/node_modules/@codemirror/state/dist/index.js`);
const { joinNoteStyle } = await import(new URL('notestyle.js', src));
const code = readFileSync(new URL('codeeditor.js', src), 'utf8');
const cut = (from, to) => { const a = code.indexOf(from), b = code.indexOf(to, a); if (a < 0 || b < 0) throw new Error(`not found: ${from}`); return code.slice(a, b); };
const make = new Function('view', `${cut('const LIST_MARK', 'const hanging')}
${cut('const TAB', 'const baseTheme')}
const api = {${cut('    // The non-blank lines of the selection', '    bumpSize(d)')}};
return api;`);

let seed = 7;
const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
const pick = (a) => a[rnd(a.length)];
const KINDS = ['dot', 'circle', 'square', 'arrow', 'dash', 'check', 'num', 'romanS', 'romanB', 'alphaS', 'alphaB', 'none'];
const INDENTS = ['origin', 'full', 'none'];
const LEADS = ['', '', ' ', '   ', '\t', '\u2002\u2002\u2002\u2002', '\u2003\u2003', '\u2003\u2003  ', '\u00a0'];
const SIGNS = ['', '', '\u2022 ', '\u2013 ', '\u2713 ', '1. ', '12. ', 'iv. ', 'XI. ', 'a. ', 'B. ', 'ab. ', '\u2022', '1.\u00a0', '- '];
const WORDS = ['', '', 'milk', 'tea and rice', 'x', 'note. more', '42'];
const line = () => pick(LEADS) + pick(SIGNS) + pick(WORDS);
const cases = [];
for (let k = 0; k < 1500; k++) {
  const text = Array.from({ length: 1 + rnd(k % 50 === 0 ? 45 : 6) }, line).join('\n');
  const ns = noteStyle();
  let state = EditorState.create({ doc: text, extensions: ns.extension });
  const view = { get state() { return state; }, dispatch: (t) => { state = state.update(t).state; } };
  const n = () => state.doc.length;
  for (let i = 0; i < 5 && n(); i++) {
    const from = rnd(n()), to = from + 1 + rnd(n() - from), kind = pick(['b', 'i', 'u', 'c']);
    view.dispatch({ selection: EditorSelection.range(from, to) });
    ns.toggle(view, kind, kind === 'c' ? pick([...'rgb']) : 1);
  }
  const raw = () => joinNoteStyle(state.doc.toString(), ns.spansOf(state), { title: '', named: false });
  // As after a save and reopen before each step: touching ranges of one style are one range.
  const reopen = () => { const again = noteStyle(ns.spansOf(state)); const sel = state.selection; state = EditorState.create({ doc: state.doc.toString(), selection: sel, extensions: again.extension }); Object.assign(ns, again); };
  const api = make(view);
  const steps = [];
  const at = rnd(n() + 1);
  view.dispatch({ selection: EditorSelection.range(at, rnd(3) ? at : rnd(n() + 1)) });
  const start = raw(), first = [state.selection.main.anchor, state.selection.main.head];
  if (rnd(3) === 0) view.dispatch({ selection: EditorSelection.range(0, n()) });
  const begin = [state.selection.main.anchor, state.selection.main.head];
  for (let i = 0; i < 4; i++) {
    const indent = pick(INDENTS), kind = i && rnd(3) === 0 ? (steps[i - 1].kind !== 'tab' && steps[i - 1].kind) || 'num' : pick(KINDS);
    const re = rnd(4) === 0, tab = rnd(5) === 0;
    reopen();
    const count = tab ? api.insertTab() : re ? api.applyIndent(indent) : api.applyList(kind, indent);
    const sel = state.selection.main;
    steps.push({ kind: tab ? 'tab' : re ? '' : kind, indent, changed: count > 0, raw: raw(), sel: [sel.anchor, sel.head] });
    if (sel.from > sel.to) break; // a selection wholly inside a marker comes out turned about; what follows it is not compared
  }
  cases.push({ start, sel: begin || first, steps });
}
writeFileSync(out, JSON.stringify({ cases }));
