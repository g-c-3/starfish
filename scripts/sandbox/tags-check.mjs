// tags-check.mjs: `tags.js` after its texts moved to the table (Decision 696): the tag control (markup, limit state, the limit toast), the saved-tags dialog (both empty lines), and the Tags Management
// page (rows with 0, 1 and many files, the rename and delete questions and toasts) compared with the previous module, with a stub database and a simulated page. Needs esbuild and jsdom.
// Usage, from the repo root: node scripts/sandbox/tags-check.mjs <previous tags.js>
import { execFileSync } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path';
import { JSDOM } from 'jsdom';
const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/tags-check.mjs <previous tags.js>'); process.exit(2); }
const o = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-'));
fs.copyFileSync(prev, 'src/js/_old_tags.js');
for (const [f, n] of [['_old_tags.js', 'old'], ['tags.js', 'new']]) execFileSync('npx', ['esbuild', `src/js/${f}`, '--bundle', '--format=esm', '--platform=node', `--outfile=${o}/${n}.mjs`, '--log-level=error', '--packages=external']);
fs.unlinkSync('src/js/_old_tags.js');
const PAGE = `<div id="host"></div><div id="tag-picker-dialog" class="hidden"><input id="tpk-search"><div id="tpk-list"></div><p id="tpk-empty"></p><button id="tpk-close-btn"></button></div>
<div id="tags-screen" class="hidden"><div id="tg-list"></div><p id="tg-empty"></p><input type="checkbox" id="tg-suggest-toggle"><button id="tg-add-btn"></button><button id="tg-back-btn"></button></div>`;
async function run(name) {
  const dom = new JSDOM(`<body>${PAGE}</body>`); globalThis.window = dom.window; globalThis.document = dom.window.document;
  const log = [];
  const m = await import(`${o}/${name}.mjs?${Math.random()}`);
  for (const sel of [[], ['a', 'b'], ['a', 'b', 'c']]) {
    const host = document.getElementById('host'); const toasts = [];
    const c = m.createTagControl(host, { selected: sel, getKnown: () => ['Alpha', 'Beta'], toast: (t) => toasts.push(t) });
    log.push(host.innerHTML, document.querySelector('.tc-input').placeholder);
    document.querySelector('.tc-input').value = 'zz'; if (sel.length < 3) { document.querySelector('.tc-plus').onclick(); } else c.commitTyped();
    log.push(toasts.join('|'), host.innerHTML);
  }
  for (const known of [[], ['Alpha']]) { m.openTagPicker({ known, chosen: [] }); const s = document.getElementById('tpk-search'); s.value = 'zzz'; s.oninput(); log.push(document.getElementById('tpk-empty').textContent); document.getElementById('tpk-close-btn').onclick(); }
  const rowsBy = [[{ id: 1, name: 'One', n: 1 }], [{ id: 2, name: 'Many', n: 5 }], []];
  for (const rows of rowsBy) {
    const asked = []; const toasts = [];
    const db = { query: async (q) => ({ values: /FROM tags t JOIN/.test(q) ? rows : [{ id: 1 }] }), run: async () => {} };
    let meta = '[]';
    await m.initTags({ getDb: () => db, metaGet: async () => meta, metaSet: async (k, v) => { meta = v; }, toast: (t) => toasts.push(t), askText: async (o2) => { asked.push(JSON.stringify(o2)); return 'Newname'; }, askYesNo: async (o2) => { asked.push(JSON.stringify(o2)); return true; }, onState() {}, refresh: async () => {} });
    await m.openTagsPage(); const list = document.getElementById('tg-list'); log.push(list.innerHTML);
    document.getElementById('tg-add-btn').onclick(); await new Promise((r) => setTimeout(r, 5));
    for (const cls of ['tg-edit', 'tg-del']) { const b = list.querySelector('.' + cls); if (b) { list.onclick({ target: { closest: () => b } }); await new Promise((r) => setTimeout(r, 5)); } }
    log.push(asked.join('\n'), toasts.join('|')); m.closeTagsPage();
  }
  return log.join('\n#\n');
}
const a = await run('old'), b = await run('new');
console.log(a === b ? `identical (${a.length} chars compared)` : 'DIFFERENT');
if (a !== b) { const x = a.split('\n#\n'), y = b.split('\n#\n'); x.forEach((p, i) => { if (p !== y[i]) console.log('part', i, '\n', p.slice(0, 500), '\n', (y[i] || '').slice(0, 500)); }); process.exit(1); }
