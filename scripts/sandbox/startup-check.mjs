// startup-check.mjs — start-up must not wait on the network or on a person (Decision 608). Reads src/js/app.js: the awaited steps of
// `onUnlocked` and the top level of the DOMContentLoaded handler may not await a network call or a prompt. Usage: node startup-check.mjs [src_dir]
import fs from 'fs';
const SRC = process.argv[2] || '/home/claude/repo/src';
const lines = fs.readFileSync(`${SRC}/js/app.js`, 'utf8').split('\n');
const DENY = /\b(refreshDriveConnectionView|renderDriveBackupList|checkAutoBackupOnOpen|backupToDrive|ensureSignedIn|listDriveBackups|libraryExists|enableLibrary|unlockLibrary|syncLibrary|browserAccessToken|fetch|askText|askYesNo|askAutoBackupPasskey)\s*\(/;
let fails = 0;
function scan(from, to, what) {
  for (let i = from; i < to; i++) {
    const l = lines[i], t = l.trim();
    if (t.startsWith('//')) continue;
    if (/\bawait\b/.test(l) && DENY.test(l.split('//')[0])) { fails++; console.log(`FAIL ${what}: line ${i + 1}: ${t.slice(0, 120)}`); }
  }
}
const at = (re, from = 0) => { for (let i = from; i < lines.length; i++) if (re.test(lines[i])) return i; return -1; };
const a = at(/^async function onUnlocked\(/), aEnd = at(/^}/, a);
const b = at(/^document\.addEventListener\('DOMContentLoaded'/);
let bEnd = b; for (let i = b + 1; i < lines.length; i++) if (/^}\);/.test(lines[i])) { bEnd = i; break; }
check: {
  if (a < 0 || b < 0) { fails++; console.log('FAIL: onUnlocked or the DOMContentLoaded handler not found'); break check; }
  scan(a, aEnd, 'onUnlocked');
  // the top level of the handler: lines indented by two spaces
  for (let i = b + 1; i < bEnd; i++) if (/^ {2}\S/.test(lines[i])) scan(i, i + 1, 'DOMContentLoaded');
}
console.log(fails ? `${fails} FAIL` : `all checks passed (onUnlocked ${aEnd - a} lines, handler ${bEnd - b} lines)`);
process.exit(fails ? 1 : 0);
