// QR code (Decision 809): byte mode, error level M, versions 1 to 4 (up to 62 bytes). Returns rows of booleans, or null if too long.
const VERSIONS = [[16, 10, 1], [28, 16, 1], [44, 26, 1], [64, 18, 2]]; // data bytes, check bytes per block, blocks
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = (x << 1) ^ (x & 128 ? 0x11d : 0); }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

// Reed-Solomon check bytes.
function check(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) gen = [...gen, 0].map((v, j) => v ^ (j ? mul(gen[j - 1], EXP[i]) : 0));
  const rem = new Array(n).fill(0);
  for (const byte of data) { const f = byte ^ rem.shift(); rem.push(0); for (let j = 0; j < n; j++) rem[j] ^= mul(gen[j + 1], f); }
  return rem;
}

function codewords(bytes, [size, n, blocks]) {
  let bits = '0100' + bytes.length.toString(2).padStart(8, '0') + [...bytes].map((b) => b.toString(2).padStart(8, '0')).join('');
  bits += '0'.repeat(Math.min(4, size * 8 - bits.length));
  const data = (bits.match(/.{1,8}/g) || []).map((s) => parseInt(s.padEnd(8, '0'), 2));
  for (let pad = 0xec; data.length < size; pad ^= 0xfd) data.push(pad);
  const split = Array.from({ length: blocks }, (_, i) => data.slice((i * size) / blocks, ((i + 1) * size) / blocks));
  const weave = (list) => list[0].flatMap((_, i) => list.map((b) => b[i]));
  return [...weave(split), ...weave(split.map((b) => check(b, n)))];
}

// Penalty of a finished symbol; the mask with the lowest is used.
function penalty(m) {
  const size = m.length, lines = [...m, ...m.map((_, x) => m.map((r) => r[x]))].map((l) => l.map(Number).join(''));
  let p = 0, dark = 0;
  for (const l of lines) {
    for (const run of l.match(/0{5,}|1{5,}/g) || []) p += run.length - 2;
    p += 40 * (l.match(/(?=10111010000|00001011101)/g) || []).length;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    dark += m[y][x];
    if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3;
  }
  return p + 10 * Math.floor(Math.abs((dark * 20) / (size * size) - 10));
}

export function qrMatrix(text) {
  const bytes = new TextEncoder().encode(text), v = VERSIONS.findIndex(([size]) => bytes.length <= size - 2);
  if (v < 0) return null;
  const size = 21 + 4 * v, m = Array.from({ length: size }, () => new Array(size).fill(null));
  const set = (x, y, on) => { m[y][x] = !!on; };
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) // finders with their white border
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
      const d = Math.max(Math.abs(x), Math.abs(y));
      if (cx + x >= 0 && cx + x < size && cy + y >= 0 && cy + y < size) set(cx + x, cy + y, d !== 2 && d !== 4);
    }
  for (let i = 8; i < size - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  if (v) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(size - 7 + x, size - 7 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  const format = (grid, mask) => { // level M is 00
    let r = mask; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 0x537);
    const f = ((mask << 10) | r) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const on = !!((f >> i) & 1);
      const [x, y] = i < 6 ? [8, i] : i < 8 ? [8, i + 1] : i === 8 ? [7, 8] : [14 - i, 8];
      grid[y][x] = on;
      if (i < 8) grid[8][size - 1 - i] = on; else grid[size - 15 + i][8] = on;
    }
    grid[size - 8][8] = true;
  };
  format(m, 0); // reserves the format cells before the data goes in
  const free = [], words = codewords(bytes, VERSIONS[v]);
  for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) for (const x of [right, right - 1]) { const y = up ? size - 1 - i : i; if (m[y][x] === null) free.push([x, y]); }
  }
  free.forEach(([x, y], i) => set(x, y, ((words[i >> 3] || 0) >> (7 - (i & 7))) & 1));
  const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => ((y >> 1) + Math.floor(x / 3)) % 2,
    (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];
  return MASKS.map((fn, mask) => {
    const grid = m.map((r) => [...r]);
    for (const [x, y] of free) if (fn(x, y) === 0) grid[y][x] = !grid[y][x];
    format(grid, mask);
    return { grid, score: penalty(grid) };
  }).reduce((a, b) => (b.score < a.score ? b : a)).grid;
}
