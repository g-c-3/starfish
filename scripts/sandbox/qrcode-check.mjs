// Every version of qrcode.js read back by a separate decoder (jsqr, installed apart and reached through NODE_PATH).
import { createRequire } from 'node:module';
import { qrMatrix } from '../../src/js/qrcode.js';
const jsQR = createRequire(import.meta.url)('jsqr');
let bad = 0;
const read = (text) => {
  const m = qrMatrix(text), s = 4, n = (m.length + 8) * s, px = new Uint8ClampedArray(n * n * 4).fill(255);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[Math.floor(y / s) - 4]?.[Math.floor(x / s) - 4]) px.fill(0, (y * n + x) * 4, (y * n + x) * 4 + 3);
  return jsQR(px, n, n)?.data;
};
for (let len = 1; len <= 62; len++) for (let k = 0; k < 20; k++) {
  const text = Array.from({ length: len }, () => 'geo:-.,0123456789'[Math.floor(Math.random() * 17)]).join('');
  if (read(text) !== text) bad++;
}
if (qrMatrix('x'.repeat(63)) !== null) bad++;
console.log(bad ? `FAIL ${bad}` : 'ok: 1240 codes read back, too-long text refused');
process.exit(bad ? 1 : 0);
