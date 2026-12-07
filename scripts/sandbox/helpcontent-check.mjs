// helpcontent-check.mjs: the Help text read from the string table (Decision 704) equals the previous hard-coded data (HELP), section by section and topic by topic,
// and follows the language in force (a test language prefixes every word). Needs esbuild and jsdom.
// Usage, from the repo root: node scripts/sandbox/helpcontent-check.mjs <previous help-content.js>
import fs from 'fs'; import os from 'os'; import path from 'path';
import { build } from 'esbuild'; import { JSDOM } from 'jsdom';
const prev = process.argv[2];
if (!prev) { console.log('usage: node scripts/sandbox/helpcontent-check.mjs <previous help-content.js>'); process.exit(2); }
const w = new JSDOM('').window; globalThis.document = w.document; globalThis.window = w;
const o = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-'));
fs.writeFileSync('src/js/_entry_help.js', "export { helpData } from './help-content.js';\nexport { LANGS, setLanguage } from './i18n.js';\n");
await build({ entryPoints: ['src/js/_entry_help.js'], bundle: true, format: 'esm', platform: 'node', outfile: `${o}/new.mjs`, logLevel: 'error' });
fs.unlinkSync('src/js/_entry_help.js');
const old = (await import(path.resolve(prev))).HELP;
const m = await import(`${o}/new.mjs`);
let bad = 0; const chk = (l, ok) => { if (!ok) { bad++; console.log('FAIL', l); } else console.log('ok  ', l); };
const a = JSON.stringify(old), b = JSON.stringify(m.helpData());
chk(`English equals the previous data (${old.length} sections, ${old.reduce((n, s) => n + s.topics.length, 0)} topics, ${a.length} characters)`, a === b);
const strings = (d) => JSON.stringify(d).match(/"(?:[^"\\]|\\.)*"/g).length;
chk('a call makes a new list each time', m.helpData() !== m.helpData());
const en = m.LANGS.en.table, xx = {};
for (const [k, v] of Object.entries(en)) xx[k] = k.startsWith('js.helpcontent.') ? `«${v}»` : v;
m.LANGS.xx = { name: 'Test', dir: 'ltr', table: xx }; m.setLanguage('xx');
const d = m.helpData();
chk('a test language is followed in every title, keyword and paragraph', d.every((s) => s.title.startsWith('«') && s.blurb.startsWith('«') && s.topics.every((t) => t.t.startsWith('«') && (t.k === undefined || t.k.startsWith('«')) && ['p', 'steps', 'good', 'limit'].every((f) => !t[f] || t[f].every((x) => x.startsWith('«'))))));
chk('ids and icons are not translated', d.every((s, i) => s.id === old[i].id && s.icon === old[i].icon));
m.setLanguage('en');
chk('back to English equals the previous data', JSON.stringify(m.helpData()) === a);
console.log(bad ? 'FAIL' : 'all checks pass'); process.exit(bad ? 1 : 0);
