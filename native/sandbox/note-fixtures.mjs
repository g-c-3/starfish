// Expected styles and names from the current app for NoteStyleCheck.kt. Needs @codemirror/state, view and commands (npm, in any folder
// given as NODE_PATH's parent). Usage: node native/sandbox/note-fixtures.mjs <folder with node_modules> <out.json>
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
const src = new URL('../../src/js/', import.meta.url);
const [dir, out] = process.argv.slice(2);
copyFileSync(new URL('notestyle-cm.js', src), `${dir}/cm.mjs`);
const { noteStyle } = await import(`${dir}/cm.mjs`);
const { EditorState, EditorSelection } = await import(`${dir}/node_modules/@codemirror/state/dist/index.js`);
const { splitNoteStyle, joinNoteStyle } = await import(new URL('notestyle.js', src));
const app = readFileSync(new URL('app.js', src), 'utf8');
const names = app.slice(app.indexOf('const firstWords ='), app.indexOf('// One session for every note editor'));
const { noteName } = new Function(names + 'return { noteName };')();

let seed = 11;
const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
// Every typed piece is unlike any other, so where an edit happened is never in doubt.
let made = 0x4e00;
const word = () => Array.from({ length: 1 + rnd(3) }, () => String.fromCharCode(made++)).join('');
const cases = [];
for (let k = 0; k < 400; k++) {
  const ns = noteStyle();
  let state = EditorState.create({ doc: Array.from({ length: rnd(12) }, word).join(''), extensions: ns.extension });
  const view = { get state() { return state; }, dispatch: (t) => { state = state.update(t).state; } };
  const start = state.doc.toString(), steps = [];
  for (let i = 0; i < 25; i++) {
    const n = state.doc.length;
    if (rnd(2) && n) {
      const from = rnd(n), to = from + 1 + rnd(n - from), kind = ['b', 'i', 'u', 'c'][rnd(4)], value = kind === 'c' ? 'rgb'[rnd(3)] : 1;
      view.dispatch({ selection: EditorSelection.range(from, to) });
      ns.toggle(view, kind, value);
      steps.push({ toggle: [from, to, kind, value] });
    } else {
      const from = rnd(n + 1), to = rnd(3) ? from : from + rnd(n - from + 1), insert = rnd(4) === 0 && to > from ? '' : word();
      view.dispatch({ changes: { from, to, insert } });
      steps.push({ text: state.doc.toString(), cursor: from + insert.length });
    }
    // As after a save and reopen: touching ranges of one style are one range.
    const again = noteStyle(ns.spansOf(state));
    state = EditorState.create({ doc: state.doc.toString(), extensions: again.extension });
    Object.assign(ns, again);
    steps[steps.length - 1].raw = joinNoteStyle(state.doc.toString(), ns.spansOf(state), { title: k % 3 ? '' : 'T "1"', named: k % 5 === 0 });
  }
  const text = state.doc.toString();
  cases.push({ start, steps, name: noteName({ title: '', text }) });
}
writeFileSync(out, JSON.stringify({ cases, split: cases.map((c) => splitNoteStyle(c.steps.at(-1).raw)) }));
