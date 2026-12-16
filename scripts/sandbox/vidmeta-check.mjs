// vidmeta.js on videos made with ffmpeg, both box orders: tags readable, frames and sound unchanged.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
registerHooks({ resolve: (s, c, next) => (s === './i18n.js' ? { url: 'data:text/javascript,export const t=(k)=>k', shortCircuit: true } : next(s, c)) });
const { writeVideoMeta } = await import('../../src/js/vidmeta.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-'));
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8' });
const hashes = (f) => run('ffmpeg', ['-v', 'error', '-i', f, '-f', 'framemd5', '-']).replace(/^#.*\n/gm, '');
let bad = 0;
for (const [name, extra] of [['end.mp4', []], ['start.mp4', ['-movflags', '+faststart']], ['cam.mov', []], ['cam.3gp', ['-movflags', '+faststart']], ['frag.mp4', ['-movflags', 'frag_keyframe+empty_moov+default_base_moof']]]) {
  const src = path.join(dir, name), out = path.join(dir, `out-${name}`);
  run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x240:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-c:v', 'mpeg4', '-c:a', 'aac', ...extra, src]);
  const all = new Uint8Array(fs.readFileSync(src)), parts = [];
  for (let o = 0; o < all.length; o += 1000) parts.push(all.subarray(o, o + 1000));
  const meta = { lat: -33.86882, lng: 151.2093, alt: 12, when: new Date('2025-03-04T05:06:07Z') };
  let made = writeVideoMeta(parts, meta);
  made = writeVideoMeta(made, meta); // a second write replaces the first
  fs.writeFileSync(out, Buffer.concat(made));
  const tags = JSON.parse(run('ffprobe', ['-v', 'error', '-show_entries', 'format_tags', '-of', 'json', out])).format.tags;
  const ok = tags.location === '-33.868820+151.209300+12.0/' && tags.creation_time.startsWith('2025-03-04T05:06:07') && hashes(src) === hashes(out);
  console.log(name, ok ? 'ok' : `FAIL ${JSON.stringify(tags)}`); if (!ok) bad++;
}
process.exit(bad ? 1 : 0);
