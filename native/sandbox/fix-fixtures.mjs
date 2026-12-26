// Expected outputs from the current app's locfix.js for FixCheck.kt. Usage: node native/sandbox/fix-fixtures.mjs <out.json>
// The module imports styles and plugins, so its functions are cut from the source and run as they are.
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync(new URL('../../src/js/locfix.js', import.meta.url), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a + 1); if (a < 0 || b < 0) throw new Error(from); return src.slice(a, b); };
const head = cut('const NICE', '\nexport async function ensureLocationServices');
const rest = cut('const meters =', '\nconst NS =').replace('export const accWords', 'const accWords').replace('export function fuse', 'function fuse');
const compass = cut('function compassHeading', '\n// Opens the sheet');
const ring = cut('let need = est.acc;', '      const px = 140 / R;');
const orient = cut('function onOrient(e)', "window.addEventListener('deviceorientationabsolute'");
const lf = { num: (n, d) => Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) };
const tnlf = (k, n) => `${n} meter${n === 1 ? '' : 's'}`;
const tlf = (k) => ({ 'js.locfix.quality_precise': 'Precise', 'js.locfix.quality_good': 'Good', 'js.locfix.quality_fair': 'Fair', 'js.locfix.quality_rough': 'Rough', 'js.locfix.quality_approximate': 'Approximate' })[k];
const api = new Function('lf', 'tnlf', 'tlf', `${head}\n${rest}\n${compass}
  const ringOf = (est, trail) => { ${ring} return R; };
  return { fuse, meters, accWords, quality, offset, compassHeading, ringOf };`)(lf, tnlf, tlf);

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Walks: fixes scattered round a place, sometimes moving off, sometimes after a long gap.
const walks = [];
for (let w = 0; w < 60; w++) {
  let lat = rnd() * 140 - 70, lng = rnd() * 340 - 170, now = 1000, est = null;
  const trail = [], steps = [];
  for (let i = 0; i < 40; i++) {
    if (rnd() < 0.08) { lat += (rnd() - 0.5) * 0.02; lng += (rnd() - 0.5) * 0.02; }
    const acc = [3, 8, 15, 40, 90, 400, 1500, 20000][Math.floor(rnd() * 8)] * (0.6 + rnd());
    const spread = (acc * (rnd() < 0.15 ? 8 : 1)) / 111000;
    const fix = { lat: lat + (rnd() - 0.5) * spread, lng: lng + (rnd() - 0.5) * spread, acc };
    now += rnd() < 0.05 ? 25000 : 1000;
    est = api.fuse(est, fix, now);
    trail.push(fix); if (trail.length > 24) trail.shift();
    steps.push({ fix, now, est: { ...est }, ring: api.ringOf(est, trail) });
  }
  walks.push(steps);
}
const words = [0.2, 1, 1.4, 1.5, 5, 5.1, 20, 20.5, 100, 101, 999, 999.6, 1000, 1001, 1050, 9999, 10000, 12345, 100000, 1234567]
  .map((m) => ({ m, meters: api.meters(m), acc: api.accWords(m), quality: api.quality(m)[1] }));
const headings = [];
for (let i = 0; i < 2000; i++) {
  const alpha = rnd() * 360, beta = rnd() * 360 - 180, gamma = rnd() * 180 - 90, angle = [0, 90, 180, 270][i % 4];
  const r = Math.PI / 180, a = alpha * r, b = beta * r, g = gamma * r;
  const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b), sg = Math.sin(g), cg = Math.cos(g);
  headings.push({ angle, h: api.compassHeading(alpha, beta, gamma, angle),
    x: [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg], y: [-sa * cb, ca * cb, sb], z: [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg] });
}
// Settling: the current app's own handler, fed headings through a stand-in compassHeading.
const settle = [];
for (let s = 0; s < 40; s++) {
  const out = { v: null }, state = { now: 0 };
  const feed = new Function('performance', 'out', `let done = false, haveHeading = false, frame = 0, hx = 0, hy = 0; const recent = []; const box = { classList: { remove() {} } };
    const compassHeading = (a) => a, screenAngle = () => 0, drawNorth = () => {}, requestAnimationFrame = () => 0;
    ${orient}
    return (h) => { onOrient({ type: 'x', alpha: h, beta: 0, gamma: 0 }); out.v = haveHeading ? Math.atan2(hx, hy) : null; };`)({ now: () => state.now }, out);
  const steps = [];
  let at = rnd() * 6.28 - 3.14, noise = s % 3 === 0 ? 1 : 0.08;
  for (let i = 0; i < 90; i++) {
    if (i === 30) noise = 0.05;
    state.now += 10 + rnd() * (s % 5 === 0 ? 300 : 60);
    at += (rnd() - 0.5) * 0.02;
    const h = at + (rnd() - 0.5) * noise;
    feed(h);
    steps.push({ now: state.now, h, out: out.v });
  }
  settle.push(steps);
}
writeFileSync(process.argv[2], JSON.stringify({ walks, words, headings, settle }));
