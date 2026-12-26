// Expected outputs from the current app's mapprov.js for MapCheck.kt. Usage: node native/sandbox/map-fixtures.mjs <out.json>
// The module imports styles and the database, so its pure functions are cut from the source and run as they are.
import { readFileSync, writeFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../../src/js/${f}`, import.meta.url), 'utf8');
const src = read('mapprov.js');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); if (a < 0 || b < 0) throw new Error(from); return src.slice(a, b); };
const words = JSON.parse(read('strings-en.js').match(/"js\.mapprov\.err_[\s\S]*?(?=\n\s*"js\.mapprov\.key")/)[0].replace(/^/, '{').replace(/,\s*$/, '') + '}');
const t = (k, p = {}) => words[k].replace(/\{(\w+)\}/g, (all, n) => (n in p ? p[n] : all));
const body = [cut('const PRESETS', '\n// The providers that are set'), cut('export function validateTemplate', '\n// Provider dialog')].join('\n').replaceAll('export function', 'function');
const api = new Function('t', `const TILE = 256;\n${body}\nreturn { PRESETS, validateTemplate, tileUrl, tilePos };`)(t);
const num = (name, f) => Number(new RegExp(`${name} = (\\d+)`).exec(read(f))[1]);

const templates = ['', 'http://a/{z}/{x}/{y}', 'HTTPS://a/{z}/{x}/{y}', 'https://a/{x}/{y}', 'https://a/{z}/{y}', 'https://a/{z}/{x}', 'https://a/{z}/{x}/{y}?k={key}', 'https://a/{z}/{x}/{y}.png', ...api.PRESETS.map((p) => p.tpl)];
const problems = templates.flatMap((tpl) => ['', 'k'].map((key) => ({ tpl, key, out: api.validateTemplate(tpl, key) })));
const urls = api.PRESETS.flatMap((p) => ['abc123', "a b&c=d/e?f#g+h%i!j'k(l)m*n~o", 'é€'].map((key) => ({ tpl: p.tpl, key, out: api.tileUrl(p.tpl, key, 16, 46800, 30600) })));
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const points = [];
for (let i = 0; i < 500; i++) {
  const lat = i < 4 ? [90, -90, 0, 85.06][i] : rnd() * 178 - 89, lng = i < 4 ? [180, -180, 0, 0][i] : rnd() * 360 - 180, z = 3 + (i % 17);
  points.push({ lat, lng, z, ...api.tilePos(lat, lng, z) });
}
writeFileSync(process.argv[2], JSON.stringify({ presets: api.PRESETS, problems, urls, points,
  cap: num('TILE_CAP', 'maptiles.js'), days: num('TILE_DAYS', 'maptiles.js'), start: num('START_Z', 'mapprov.js') }));
