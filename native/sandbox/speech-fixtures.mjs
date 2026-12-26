// Expected outputs from the current app's speech.js and speechlangs.js for SpeechCheck.kt. Usage: node native/sandbox/speech-fixtures.mjs <out.json>
// The modules import the string table, so their code is cut from the source and run with stand-ins.
import { readFileSync, writeFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../../src/js/${f}`, import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '');
const langs = new Function('ts', 'currentLanguage', `${read('speechlangs.js')}\nreturn { SPEECH_LANGS, defaultLanguage };`)((k) => k, () => 'en');
const phones = [[], ['en-IN', 'ta-IN'], ['ta-LK'], ['xx-XX', 'fr-CA'], ['zh-HK'], ['de']];
const starts = [[], ['ta-IN'], ['xx-YY', 'hi-IN'], ['en-GB', 'ta-IN']].flatMap((recent) => phones.map((phone) => ({ recent, phone, out: langs.defaultLanguage(recent, phone) })));

// Rounds: the current app's dictate() with a stand-in recognizer and clock. Each round ends after `after` ms with `how`.
const code = read('speech.js');
const dictate = code.slice(code.indexOf('function dictate('));
let seed = 3;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const runs = [];
for (let n = 0; n < 400; n++) {
  const events = [];
  let now = 0, run = 'idle', error = '', tick = null, timers = [], finals = [], over = false, reported = '';
  const bridge = { start: () => { run = 'listening'; }, stop() {}, cancel() {}, poll: () => { const f = finals; finals = []; return JSON.stringify({ run, error, finals: f }); } };
  const d = new Function('B', 'J', 'Date', 'setInterval', 'clearInterval', 'setTimeout', `${dictate}\nreturn dictate;`)(() => bridge, JSON.parse, { now: () => now },
    (f) => { tick = f; return 1; }, () => {}, (f, ms) => { timers.push({ f, ms }); })({ language: 'en-US', onFinal() {}, onError: (r) => { reported = r; }, onEnd: () => { over = true; } });
  const mode = n % 4;
  let stopped = false;
  for (let i = 0; i < 40 && !over; i++) {
    const after = mode === 1 ? Math.floor(rnd() * 900) : 200 + Math.floor(rnd() * 3000);
    now += after;
    if (!stopped && rnd() < 0.06) { d.stop(); stopped = true; events.push({ e: 'stop' }); timers = []; }
    const r = rnd();
    const heard = rnd() < (mode === 2 ? 0.1 : 0.5);
    const how = mode === 2 && r < 0.7 ? 'network' : r < 0.04 ? 'busy' : r < 0.08 ? 'network' : 'ended';
    run = how === 'ended' ? 'ended' : 'error';
    error = how === 'ended' ? '' : how;
    if (heard && how === 'ended') finals = ['word'];
    const wasRun = run;
    tick();
    let next = over ? 'stop' : 'again';
    if (!over && wasRun === 'error') { next = 'later'; now += 600; const t = timers.pop(); t.f(); }
    events.push({ e: how, after, heard: heard && how === 'ended', next, reason: reported });
  }
  runs.push(events);
}
writeFileSync(process.argv[2], JSON.stringify({ langs: langs.SPEECH_LANGS, starts, runs }));
