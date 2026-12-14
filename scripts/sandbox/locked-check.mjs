// Locked statement files (Decision 787). Made-up data. Needs: pip msoffcrypto-tool openpyxl pyzipper, zip.
import { readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const dir = mkdtempSync('/tmp/lock-');
execFileSync('python3', ['-c', `
import openpyxl,pyzipper
from msoffcrypto.format.ooxml import OOXMLFile
w=openpyxl.Workbook(); w.active.append(['Date','Amount'])
for i in range(900): w.active.append(['02/01/2026',i*7919%10007])
w.save('plain.xlsx')
with open('locked.xlsx','wb') as o: OOXMLFile(open('plain.xlsx','rb')).encrypt('pw1',o)
open('s.csv','w').write('Date,Amount\\n'+'02/01/2026,-30\\n'*40)
with pyzipper.AESZipFile('aes.zip','w',compression=pyzipper.ZIP_DEFLATED,encryption=pyzipper.WZ_AES) as z: z.setpassword(b'pw1'); z.write('s.csv')
`], { cwd: dir });
execFileSync('zip', ['-q', '-P', 'pw1', 'old.zip', 's.csv'], { cwd: dir });
execFileSync('npx', ['esbuild', '/home/claude/repo/src/js/lockedfile.js', '--bundle', '--format=esm', '--platform=node', `--outfile=${dir}/l.mjs`, '--log-level=error']);
const { unlockXlsx, zipEntry } = await import(`${dir}/l.mjs`);
const read = (n) => new Uint8Array(readFileSync(`${dir}/${n}`));
let bad = 0;
const is = async (what, run, want) => {
  let ok; try { ok = Buffer.from(await run('pw1')).equals(Buffer.from(want)); } catch (e) { ok = false; console.log(e.message); }
  const code = await run('no').then(() => 'opened', (e) => e.code);
  if (!ok || code !== 'wrong') { bad++; console.log('FAIL', what, ok, code); }
};
await is('xlsx', (p) => unlockXlsx(read('locked.xlsx'), p), read('plain.xlsx'));
for (const z of ['aes.zip', 'old.zip']) await is(z, (p) => zipEntry(read(z)).open(p), read('s.csv'));
if (bad) process.exit(1);
console.log('locked-check passed');
