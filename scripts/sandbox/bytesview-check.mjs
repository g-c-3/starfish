// bytesview-check.mjs — guessType and mountBytes of bytesview.js after their strings moved to the table (Decision 630): every label the
// previous code could answer is still answered, word for word, and the panel's own texts are unchanged. The cases were taken from the
// previous code's tables. Needs esbuild and jsdom (setup.sh). Run from the repo root: node scripts/sandbox/bytesview-check.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bv-'));
execFileSync('npx', ['esbuild', 'src/js/bytesview.js', '--bundle', '--format=esm', '--loader:.css=empty', `--outfile=${tmp}/bv.mjs`, '--log-level=error']);
const dom = new JSDOM('<body></body>');
for (const k of ['document', 'window', 'HTMLElement', 'Node']) globalThis[k] = dom.window[k];
const { guessType, mountBytes } = await import(pathToFileURL(`${tmp}/bv.mjs`));
const { EN } = await import(pathToFileURL(path.join(process.cwd(), 'src/js/strings-en.js')));
const CASES = [
[
"89504e470d0a1a0a",
"PNG image"
],
[
"ffd8ff",
"JPEG image"
],
[
"47494638",
"GIF image"
],
[
"424d",
"BMP image (maybe)"
],
[
"49492a00",
"TIFF image"
],
[
"4d4d002a",
"TIFF image"
],
[
"00000100",
"Windows icon"
],
[
"25504446",
"PDF document"
],
[
"2521",
"PostScript"
],
[
"7b5c727466",
"Rich Text (RTF) document"
],
[
"d0cf11e0a1b11ae1",
"Old Office file (doc, xls, ppt) or installer package"
],
[
"377abcaf271c",
"7-Zip archive"
],
[
"526172211a07",
"RAR archive"
],
[
"1f8b",
"Gzip compressed data"
],
[
"425a68",
"Bzip2 compressed data"
],
[
"fd377a585a00",
"XZ compressed data"
],
[
"28b52ffd",
"Zstandard compressed data"
],
[
"00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000007573746172",
"Tar archive"
],
[
"53514c69746520666f726d6174203300",
"SQLite database"
],
[
"494433",
"MP3 audio (with tags)"
],
[
"fffb",
"MP3 audio"
],
[
"4f676753",
"Ogg audio or video"
],
[
"664c6143",
"FLAC audio"
],
[
"4d546864",
"MIDI music"
],
[
"1a45dfa3",
"Matroska or WebM video"
],
[
"464c5601",
"Flash video"
],
[
"7f454c46",
"Executable (ELF)"
],
[
"4d5a",
"Windows program (EXE or DLL)"
],
[
"cafebabe",
"Java class or universal Mac program"
],
[
"6465780a",
"Android program code (DEX)"
],
[
"774f4646",
"WOFF font"
],
[
"774f4632",
"WOFF2 font"
],
[
"0001000000",
"TrueType font"
],
[
"4f54544f",
"OpenType font"
],
[
"3c3f786d6c",
"XML text"
],
[
"424547494e3a5643",
"vCard contact"
],
[
"2321",
"Script (starts with #!)"
],
[
"0000001866747970686569630000000000000000",
"HEIC image"
],
[
"0000001866747970686569780000000000000000",
"HEIC image"
],
[
"00000018667479706d6966310000000000000000",
"HEIF image"
],
[
"00000018667479706d7366310000000000000000",
"HEIF image"
],
[
"0000001866747970617669660000000000000000",
"AVIF image"
],
[
"00000018667479704d3441200000000000000000",
"M4A audio"
],
[
"00000018667479704d3442200000000000000000",
"M4B audiobook"
],
[
"0000001866747970717420200000000000000000",
"QuickTime video"
],
[
"00000018667479704d3456200000000000000000",
"M4V video"
],
[
"000000186674797069736f6d0000000000000000",
"MP4 video"
],
[
"000000186674797069736f320000000000000000",
"MP4 video"
],
[
"00000018667479706d7034310000000000000000",
"MP4 video"
],
[
"00000018667479706d7034320000000000000000",
"MP4 video"
],
[
"0000001866747970617663310000000000000000",
"MP4 video"
],
[
"00000018667479707a7a7a7a0000000000000000",
"3GPP or other MP4-family media"
],
[
"5249464600000000574542500000000000000000",
"WebP image"
],
[
"5249464600000000574156450000000000000000",
"WAV audio"
],
[
"5249464600000000415649200000000000000000",
"AVI video"
],
[
"5249464600000000585858580000000000000000",
"RIFF container"
],
[
"504b030400000000000000000000000000000000000000000000080000006d696d65747970656170706c69636174696f6e2f657075622b7a697000000000",
"EPUB book (zip)"
],
[
"504b030400000000000000000000000000000000000000000000080000006d696d65747970656170706c69636174696f6e2f766e642e6f617369732e6f70656e646f63756d656e742e7465787400000000",
"OpenDocument text (odt)"
],
[
"504b030400000000000000000000000000000000000000000000080000006d696d65747970656170706c69636174696f6e2f766e642e6f617369732e6f70656e646f63756d656e742e737072656164736865657400000000",
"OpenDocument spreadsheet (ods)"
],
[
"504b030400000000000000000000000000000000000000000000080000006d696d65747970656170706c69636174696f6e2f766e642e6f617369732e6f70656e646f63756d656e742e70726573656e746174696f6e00000000",
"OpenDocument presentation (odp)"
],
[
"504b030400000000000000000000000000000000000000000000080000006d696d65747970656170706c69636174696f6e2f782d6f7468657200000000",
"OpenDocument file (zip)"
],
[
"504b030400000000000000000000000000000000000000000000130000005b436f6e74656e745f54797065735d2e786d6c00000000",
"Office document (docx, xlsx or pptx; a zip)"
],
[
"504b030400000000000000000000000000000000000000000000140000004d4554412d494e462f4d414e49464553542e4d4600000000",
"Java archive or Android package (zip)"
],
[
"504b03040000000000000000000000000000000000000000000013000000416e64726f69644d616e69666573742e786d6c00000000",
"Android package (zip)"
],
[
"504b03040000000000000000000000000000000000000000000005000000612e74787400000000",
"Zip archive"
],
[
"504b0506000000000000000000000000000000000000",
"Zip archive (empty)"
],
[
"fffe4100",
"Text (UTF-16)"
],
[
"feff0041",
"Text (UTF-16)"
],
[
"68656c6c6f20776f726c642c20706c61696e2074657874",
"Text (UTF-8)"
],
[
"3c21444f43545950452068746d6c3e3c703e783c2f703e",
"HTML text"
],
[
"3c68746d6c3e3c626f64793e",
"HTML text"
],
[
"7b2261223a20317d",
"Text (UTF-8), maybe JSON"
],
[
"5b312c20322c20335d",
"Text (UTF-8), maybe JSON"
],
[
"808182838485",
"Unknown binary data"
],
[
"0102030405060708",
"Unknown binary data"
],
[
"",
"Empty file"
]
];
const bytes = (hex) => Uint8Array.from(hex.match(/../g) || [], (h) => parseInt(h, 16));
let fails = 0, n = 0;
const same = (label, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { fails++; console.log(`FAIL ${label}\n  got  ${JSON.stringify(a)}\n  want ${JSON.stringify(b)}`); } };
for (const [hex, want] of CASES) same(`guessType ${hex.slice(0, 24)}`, guessType(bytes(hex)), want);
// every type key in the table is reached by some case (no key is left unused or misspelled)
const reached = new Set(CASES.map((c) => c[1]));
for (const [k, v] of Object.entries(EN)) if (k.startsWith('js.bytesview.type.') && k !== 'js.bytesview.type.maybe_json') same(`table label reached: ${k}`, reached.has(v), true);
// the panel
const body = document.createElement('div');
const view = (opts) => { mountBytes(body, opts); return body.textContent; };
const head = bytes('89504e470d0a1a0a0000000d49484452');
same('panel small', view({ name: 'a.png', size: 16, head }), 'Namea.pngSize16 bytesLooks likePNG imageExtension.pngGuessed from the first bytes only: a guide, not a promise.First bytes' + '00000000  89 50 4e 47 0d 0a 1a 0a  00 00 00 0d 49 48 44 52  |.PNG........IHDR|' + 'Show more' + 'The whole file is shown.');
const dd = (opts) => { mountBytes(body, opts); return [...body.querySelectorAll('dd')].map((e) => e.textContent); };
same('rows small file', dd({ name: 'a.png', size: 16, head }), ['a.png', '16 bytes', 'PNG image', '.png']);
same('rows no name', dd({ size: 1, head: bytes('41') })[0], 'file');
same('rows big file', dd({ name: 'b.bin', size: 3 * 1048576, head }).slice(0, 2), ['b.bin', `3.0 MB (${(3 * 1048576).toLocaleString()} bytes)`]);
same('caption partial', (mountBytes(body, { name: 'c', size: 5000, head: new Uint8Array(5000).fill(65) }), body.querySelector('.bv-note:last-of-type').textContent), 'Showing the first 4.0 KB of 4.9 KB.');
console.log(fails ? `FAILED (${fails} of ${n})` : `ALL PASSED (${n} checks)`);
process.exit(fails ? 1 : 0);
