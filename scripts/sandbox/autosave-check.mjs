// autosave.js — the texts of an Autosave note after they moved to the table (Decision 651): parseFormDraft and resolveFormDraft over many drafts of every
// kind, new and edit, complete and unfinished, with and without forceNote, an entry label and a fallback or note name, read as the previous module.
// Needs esbuild (setup.sh).
// Usage, from the repo root: node scripts/sandbox/autosave-check.mjs <previous autosave.js>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/autosave-check.mjs <previous autosave.js>'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'as-'));
const build = (file, name) => { const entry = path.join(process.cwd(), 'src/js', `_${name}.js`); fs.copyFileSync(file, entry);
  try { execFileSync('npx', ['esbuild', entry, '--bundle', '--format=esm', `--outfile=${tmp}/${name}.mjs`, '--log-level=error']); } finally { fs.unlinkSync(entry); }
  return import(pathToFileURL(`${tmp}/${name}.mjs`)); };
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (a !== b) { fails++; console.log(`FAIL ${label}\n  got  ${b}\n  want ${a}`); } };
const A = await build(prev, 'old'), B = await build('src/js/autosave.js', 'new');
const j = (v) => JSON.stringify(v);
const run = (M, f) => { try { return j(f(M)); } catch (e) { return `throw ${e.message}`; } };
const W = '2026-06-15T10:30';
const parts = {
  reminder: [{}, { save: { name: 'Call', when: '', repeat: 'daily' } }, { save: { name: 'Call', description: 'd', tags: ['a', 'b'], newTag: 'c', when: W, repeat: '' } }, { save: { when: 'x' } }, { save: { name: ' ', when: '' } }, { save: { name: 'Q', tags: ['a', 'A', 'b', 'c', 'd'], newTag: 'e', when: W, repeat: 'weekly' } }],
  location: [{}, { coords: { text: 'abc' } }, { coords: { text: '11.2416, 76.9632' }, save: { name: 'Home' } }, { fix: { lat: 1, lng: 2 }, save: { name: 'x', tags: ['t'] } }, { save: { description: 'only note' } }, { coords: { text: '' } }, { coords: { text: '95, 10' }, save: { name: 'bad' } }],
  money: [{}, { form: { kind: 'spent', amount: 'abc', when: '' } }, { form: { kind: 'spent', amount: '12.50', category: 'Food', method: 'Cash', when: W }, save: { name: 'Lunch' } },
    { form: { kind: 'lent', amount: '100', person: 'Sam', due: '2026-07-01', when: W, reps: [{ amount: 1000, at: 1 }] } }, { form: { kind: 'bogus', amount: '5', when: W } }, { form: { kind: 'borrowed', amount: '0', when: '' }, save: { name: 'z' } },
    { form: { kind: 'lent', amount: 'x', reps: [1, 2], person: 'P', due: 'd' } }, { form: { kind: 'received', amount: '5', when: W, category: 'Gift' }, save: { description: 'n', tags: ['x'] } }],
};
for (const k of ['voice', 'image', 'pdf', 'file']) parts[k] = [{}, { save: { name: 'n', description: 'd', tags: ['a'] } }, { save: {} }, { save: { name: ' ' } }];
const optionSets = [{}, { fallbackName: 'Reminder' }, { fallbackName: '', noteName: 'Autosave 7' }, { noteName: 'Named' }];
let notes = new Set();
for (const [kind, list] of Object.entries(parts)) for (const p of list) for (const edit of [false, true]) for (const forceNote of [false, true]) for (const entryLabel of ['', 'Lunch', '  ']) for (const o of optionSets) {
  const opts = { ...o, edit, forceNote, entryLabel };
  const a = run(A, (M) => M.resolveFormDraft(kind, p, opts)), b = run(B, (M) => M.resolveFormDraft(kind, p, opts));
  same(`${kind} ${j(p)} ${j(opts)}`, a, b);
  const r = JSON.parse(b); if (r && r.type === 'note') notes.add(r.text.split('\n')[0]);
}
for (const kind of ['bogus', '', undefined]) for (const forceNote of [false, true]) same(`unknown kind ${kind} ${forceNote}`, run(A, (M) => M.resolveFormDraft(kind, {}, { forceNote })), run(B, (M) => M.resolveFormDraft(kind, {}, { forceNote })));
same('null parts', j(A.resolveFormDraft('money', null)), j(B.resolveFormDraft('money', null)));
same('no options', run(A, (M) => M.resolveFormDraft('reminder', { save: { name: 'x', when: '' } })), run(B, (M) => M.resolveFormDraft('reminder', { save: { name: 'x', when: '' } })));
for (const raw of ['', 'x', '{}', '{"v":1}', '{"v":1,"parts":{}}', '{"v":2,"parts":{}}', '{"v":1,"parts":5}', 'null', '{"v":1,"parts":{"save":{}},"kind":"money"}']) same(`parse ${raw}`, j(A.parseFormDraft(raw)), j(B.parseFormDraft(raw)));
console.log(`note titles reached (${notes.size}):\n ${[...notes].sort().join('\n ')}`);
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const src = fs.readFileSync('src/js/autosave.js', 'utf8');
const used = new Set([...src.matchAll(/'(js\.autosave\.[a-z_]+)'/g)].map((m) => m[1]));
same('every table key used', '', Object.keys(EN).filter((k) => k.startsWith('js.autosave.') && !used.has(k)).join(','));
same('every key used exists', '', [...used].filter((k) => EN[k] === undefined).join(','));
console.log(fails ? `${fails} FAIL of ${n}` : `all ${n} checks pass`);
process.exit(fails ? 1 : 0);
