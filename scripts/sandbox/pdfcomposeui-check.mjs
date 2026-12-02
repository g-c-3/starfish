// pdfcompose-ui.js — the order sheet and picture conversion after their texts moved to the table (Decision 643): the sheet's markup
// (with the default button name and with one given), after a move, and the answer to Cancel and to OK, read character for character as
// the previous module; the conversion's failure message too. Needs esbuild and jsdom (setup.sh).
// Usage, from the repo root: node scripts/sandbox/pdfcomposeui-check.mjs <previous pdfcompose-ui.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/pdfcomposeui-check.mjs <previous pdfcompose-ui.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pcu-'));
const dom = new JSDOM('<body></body>', { pretendToBeVisual: true });
for (const k of ['document', 'window', 'HTMLElement', 'Node', 'Event', 'MouseEvent']) globalThis[k] = dom.window[k];
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', '--loader:.css=empty', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prev, 'old'), B = await build('src/js/pdfcompose-ui.js', 'new');
const items = [{ id: 'a', label: 'First & <one>' }, { id: 'b', label: 'Second' }, { id: 'c', label: 'Third' }];
const tick = () => new Promise((r) => setTimeout(r, 10));
async function run(M, args, steps) {
  document.body.replaceChildren();
  const p = M.askCompose({ items, title: 'Merge', text: 'Order them', ...args, hooks: { open: (f) => { globalThis.__finish = f; } } });
  await tick();
  const out = [document.body.innerHTML];
  for (const s of steps) { s(); await tick(); out.push(document.body.innerHTML); }
  if (document.body.querySelector('.pdf-compose')) globalThis.__finish(null);
  out.push(JSON.stringify(await p));
  return out.join('\n--\n');
}
const q = (sel) => document.body.querySelector(sel);
const scenarios = {
  'default name': [{}, []],
  'given name and button': [{ name: 'Joined', ok: 'Save' }, []],
  'move down then up': [{}, [() => q('[data-i="0"][data-d="1"]').click(), () => q('[data-i="2"][data-d="-1"]').click()]],
  'ok with no name': [{}, [() => q('.pdf-cp-ok').click()]],
  'ok with a name': [{}, [() => { q('.pdf-cp-name').value = 'Out'; q('.pdf-cp-ok').click(); }]],
  'cancel': [{ name: 'Joined' }, [() => q('.pdf-cp-cancel').click()]],
};
for (const [label, [args, steps]] of Object.entries(scenarios)) same(label, await run(A, args, steps), await run(B, args, steps));
console.log('default sheet:', (await run(B, {}, [])).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100));
// the conversion's failure message: a bitmap and a canvas whose toBlob gives nothing
globalThis.createImageBitmap = async () => ({ width: 10, height: 10, close() {} });
const realCreate = document.createElement.bind(document);
document.createElement = (tag) => { if (tag !== 'canvas') return realCreate(tag); return { width: 0, height: 0, getContext: () => ({ fillRect() {}, drawImage() {} }), toBlob: (cb) => cb(null) }; };
const fail = async (M) => { try { await M.toJpegBytes(new Uint8Array([1])); return 'ok'; } catch (e) { return e.message; } };
same('conversion failure', await fail(A), await fail(B));
console.log('conversion failure reads:', await fail(B));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/pdfcompose-ui.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.pdfcomposeui\.[a-z_]+)'/g)].map((m) => m[1]));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.pdfcomposeui.') && !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
