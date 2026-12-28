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
// The grid card's preview, read back from the current app's HTML.
const prev = app.slice(app.indexOf('  function noteRichPreviewHtml'), app.indexOf('  // One card per note'));
const preview = new Function('splitNoteStyle', 'escapeHtml', prev + 'return noteRichPreviewHtml;')(splitNoteStyle, (s) => s);
const read = (html) => {
  let text = '', on = '';
  const marks = [];
  for (const part of html.split(/(<span class="[^"]*">|<\/span>)/)) {
    if (part.startsWith('<span')) on = part.slice(13, -2);
    else if (part === '</span>') on = '';
    else for (const ch of part.split('')) {
      const c = /ns-c-(.)/.exec(on);
      text += ch;
      marks.push((on.includes('ns-bold') ? 1 : 0) | (on.includes('ns-ital') ? 2 : 0) | (on.includes('ns-und') ? 4 : 0) | ((c ? 'rgb'.indexOf(c[1]) + 1 : 0) << 3));
    }
  }
  const size = text.replace(/\s+$/, '').length; // a styled run keeps its trailing space in the HTML
  return { text: text.slice(0, size), marks: marks.slice(0, size) };
};
const peeks = [];
const BITS = ['', '', 'a', 'word ', 'two words', ' ', '    ', '\n', '\n\n', '\n\n\n\n', '\t', '\u00a0', '\u2002\u2002', 'x'.repeat(90)];
for (let k = 0; k < 1500; k++) {
  const text = Array.from({ length: rnd(24) }, () => BITS[rnd(BITS.length)]).join('');
  const spans = [];
  for (let i = rnd(5); i > 0 && text.length; i--) {
    const from = rnd(text.length), to = from + 1 + rnd(text.length - from), kind = ['b', 'i', 'u', 'c'][rnd(4)];
    spans.push(kind === 'c' ? [kind, from, to, 'rgb'[rnd(3)]] : [kind, from, to]);
  }
  const raw = joinNoteStyle(text, spans, { title: '', named: false });
  peeks.push({ raw, ...read(preview(raw)) });
}
writeFileSync(out, JSON.stringify({ peeks, cases, split: cases.map((c) => splitNoteStyle(c.steps.at(-1).raw)) }));
