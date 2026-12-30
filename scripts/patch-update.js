#!/usr/bin/env node
// Adds the update-by-patch bridge (Decision 620): window.ArklyPatch, a WebView JavaScript interface like patch-signature.js.
// android/ is never committed, so CI writes it here.
//
// Copies scripts/java/ArklyPatchCore.java and ArklyPatchBridge.java next to MainActivity.java (package filled in) and registers the
// bridge in onCreate(). No permission, no Gradle change. Runs before Gradle, after patch-screenlock.js. Idempotent.
const fs = require('fs');
const path = require('path');

function findMainActivity(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { const f = findMainActivity(full); if (f) return f; }
    else if (entry.name === 'MainActivity.java') return full;
  }
  return null;
}

const JAVA_ROOT = process.env.PATCH_JAVA_ROOT || path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'java');
const FILES = ['ArklyPatchCore.java', 'ArklyPatchBridge.java', 'ArklyInstallBridge.java', 'ArklyInstallReceiver.java'];

const die = (msg) => { console.error(`patch-update.js: ${msg}`); process.exit(1); };
if (!fs.existsSync(JAVA_ROOT)) die(`${JAVA_ROOT} not found — did "cap add android" run first?`);
const mainPath = findMainActivity(JAVA_ROOT);
if (!mainPath) die('no MainActivity.java found — aborting.');

let main = fs.readFileSync(mainPath, 'utf8');
const pkg = (main.match(/^package\s+([^;]+);/m) || [])[1];
if (!pkg) die('no package line in MainActivity.java — aborting.');
for (const name of FILES) {
  const template = path.join(__dirname, 'java', name);
  if (!fs.existsSync(template)) die(`${template} not found.`);
  const src = fs.readFileSync(template, 'utf8').split('__PACKAGE__').join(pkg);
  if (src.includes('__PACKAGE__')) die('a placeholder was not filled — aborting.');
  fs.writeFileSync(path.join(path.dirname(mainPath), name), src, 'utf8');
}

if (!main.includes('ArklyPatch"')) {
  const LINE = '        getBridge().getWebView().addJavascriptInterface(new ArklyPatchBridge(this), "ArklyPatch");\n';
  const re = /(public void onCreate\(Bundle savedInstanceState\)\s*\{\s*\n\s*super\.onCreate\(savedInstanceState\);\n)/;
  if (!re.test(main)) die('MainActivity.onCreate() not found — run patch-screenlock.js first. Aborting.');
  main = main.replace(re, `$1${LINE}`);
  if (!main.includes('ArklyPatch"')) die('registration did not apply — aborting.');
  fs.writeFileSync(mainPath, main, 'utf8');
}
// The install session (Decision 977): its bridge, and the receiver Android answers.
main = fs.readFileSync(mainPath, 'utf8');
if (!main.includes('ArklyInstall\"')) {
  const LINE = '        getBridge().getWebView().addJavascriptInterface(new ArklyInstallBridge(this), "ArklyInstall");\n';
  const re = /(public void onCreate\(Bundle savedInstanceState\)\s*\{\s*\n\s*super\.onCreate\(savedInstanceState\);\n)/;
  if (!re.test(main)) die('MainActivity.onCreate() not found. Aborting.');
  fs.writeFileSync(mainPath, main.replace(re, `$1${LINE}`), 'utf8');
}
const MANIFEST = path.join(JAVA_ROOT, '..', 'AndroidManifest.xml');
if (!fs.existsSync(MANIFEST)) die(`${MANIFEST} not found.`);
let xml = fs.readFileSync(MANIFEST, 'utf8');
if (!xml.includes('ArklyInstallReceiver')) {
  if (!xml.includes('</application>')) die('no </application> in AndroidManifest.xml.');
  xml = xml.replace('</application>', `    <receiver android:name="${pkg}.ArklyInstallReceiver" android:exported="false" />\n    </application>`);
  fs.writeFileSync(MANIFEST, xml, 'utf8');
}
console.log(`patch-update.js: wrote ${FILES.join(', ')}; registered ArklyPatch and ArklyInstall.`);
