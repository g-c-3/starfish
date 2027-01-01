// kotlin-fake-core.mjs — window.ArklyCore backed by Harness.kt, over a Map of stored files.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function fakeCore(files, diskFull = () => false) {
const dir = mkdtempSync(join(tmpdir(), 'kt-'));
let runs = 0;
const java = (...args) => { runs++; return execFileSync('java', ['-XX:TieredStopAtLevel=1', '-cp', process.env.KT_CP, 't.HarnessKt', ...args.map(String)]).toString(); };
const hex = (text) => (text ? Buffer.from(text, 'base64').toString('hex') : '-');
const disk = (name) => join(dir, name);
const put = (name, bytes) => { rmSync(disk(name), { force: true }); if (bytes) writeFileSync(disk(name), bytes); return disk(name); };
const take = (p, name) => { if (existsSync(disk(name))) files.set(p, readFileSync(disk(name))); };

// window.ArklyCore as ArklyCoreBridge.kt gives it.
const open = new Map(), jobs = new Map();
let ids = 0, failWrite = false;
const core = {
  begin(path, level, key, chunk) { open.set(++ids, { path, level, key, chunk, parts: [] }); return `ok:${ids}`; },
  append(id, data) { if (failWrite || diskFull()) return 'err:disk full'; open.get(id).parts.push(Buffer.from(data, 'base64')); return 'ok:'; },
  finish(id) {
    const w = open.get(id);
    const out = java('write', w.level, hex(w.key), w.chunk, put('in', Buffer.concat(w.parts)), put('out'), 50);
    if (out !== 'ok') return `err:${out}`;
    take(w.path, 'out'); open.delete(id); return 'ok:';
  },
  abort(id) { open.delete(id); },
  rewrite(from, fromKey, to, level, toKey, chunk) {
    let out = 'write:disk full';
    if (!failWrite && !diskFull()) {
      out = java('rewrite', put('in', files.get(from)), hex(fromKey), put('out'), level, hex(toKey), chunk);
      take(to, 'out');
    }
    jobs.set(++ids, { out, steps: [0.3, 0.6, 0.9] }); return ids;
  },
  state(id) { // a few steps before the end, as a long file gives
    const { out, steps } = jobs.get(id);
    if (steps.length) return JSON.stringify({ p: steps.shift(), done: false, error: null, source: false });
    return JSON.stringify({ p: 1, done: true, error: out === 'ok' ? null : out, source: out.startsWith('source') });
  }
};

return { core, dir, java, hex, put, take, runs: () => runs, fail: (v) => { failWrite = v; } };
}
