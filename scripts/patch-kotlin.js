#!/usr/bin/env node
// Puts Kotlin in the build (Phase 173, Decision 988). android/ is never committed, so CI writes it here.
//
// Adds the Kotlin Gradle plugin and Tink (XChaCha20-Poly1305 for Super and Supreme), copies scripts/kotlin/*.kt next to
// MainActivity.java (package filled in) and registers window.ArklyCore in onCreate().
// Needs the onCreate() that patch-screenlock.js guarantees. Runs after the other patches that edit build.gradle. Idempotent.
// Kotlin 1.9: the newest line the R8 of Android Gradle plugin 8.2 reads.
const fs = require('fs');
const path = require('path');

const KOTLIN = '1.9.25';
const TINK = '1.15.0';
// The database plugin's own versions: ArklyDbCheck.kt opens the file it writes (Decision 993).
const SQLCIPHER = '4.5.3';
const CRYPTO = '1.1.0-alpha06';
const SQLITE = '2.4.0'; // SQLCipher's database class extends its interface, so the compiler needs it

const ANDROID = process.env.PATCH_ANDROID || path.join(__dirname, '..', 'android');
const SOURCES = path.join(__dirname, 'kotlin');
const die = (msg) => { console.error(`patch-kotlin.js: ${msg}`); process.exit(1); };

function findMainActivity(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { const f = findMainActivity(full); if (f) return f; }
    else if (entry.name === 'MainActivity.java') return full;
  }
  return null;
}

// Adds `line` once, next to the single match of `re`.
function edit(file, mark, re, line, what) {
  const text = fs.readFileSync(file, 'utf8');
  if (text.includes(mark)) return;
  if ((text.match(new RegExp(re.source, 'gm')) || []).length !== 1) die(`${what}: expected one match in ${file} — aborting.`);
  fs.writeFileSync(file, text.replace(re, (m) => m + line), 'utf8');
}

const rootGradle = path.join(ANDROID, 'build.gradle');
const appGradle = path.join(ANDROID, 'app', 'build.gradle');
const variables = path.join(ANDROID, 'variables.gradle');
const javaRoot = path.join(ANDROID, 'app', 'src', 'main', 'java');
for (const f of [rootGradle, appGradle, variables, javaRoot, SOURCES]) {
  if (!fs.existsSync(f)) die(`${f} not found — did "cap add android" run first?`);
}

edit(rootGradle, 'kotlin-gradle-plugin', /^[ \t]*classpath ['"]com\.android\.tools\.build:gradle:[^'"]+['"][ \t]*\n/m,
  `        classpath 'org.jetbrains.kotlin:kotlin-gradle-plugin:${KOTLIN}'\n`, 'plugin classpath');
// The Capacitor library reads this for its Kotlin standard library, so both use one version.
edit(variables, 'kotlin_version', /^ext \{[ \t]*\n/m, `    kotlin_version = '${KOTLIN}'\n`, 'version variable');
edit(appGradle, 'org.jetbrains.kotlin.android', /^apply plugin: ['"]com\.android\.application['"][ \t]*\n/m,
  `apply plugin: 'org.jetbrains.kotlin.android'\n`, 'plugin');
edit(appGradle, 'tink-android', /^dependencies \{[ \t]*\n/m,
  `    implementation 'com.google.crypto.tink:tink-android:${TINK}'\n`, 'Tink');
edit(appGradle, 'android-database-sqlcipher', /^dependencies \{[ \t]*\n/m,
  `    implementation 'net.zetetic:android-database-sqlcipher:${SQLCIPHER}'\n    implementation 'androidx.security:security-crypto:${CRYPTO}'\n    implementation 'androidx.sqlite:sqlite:${SQLITE}'\n`, 'database libraries');
// The same Java level as the Java sources (capacitor.build.gradle).
if (!fs.readFileSync(appGradle, 'utf8').includes('jvmTarget')) {
  fs.appendFileSync(appGradle, `\nandroid {\n    kotlinOptions {\n        jvmTarget = '17'\n    }\n}\n`, 'utf8');
}

const mainPath = findMainActivity(javaRoot);
if (!mainPath) die('no MainActivity.java found — aborting.');
let main = fs.readFileSync(mainPath, 'utf8');
const pkg = (main.match(/^package\s+([^;]+);/m) || [])[1];
if (!pkg) die('no package line in MainActivity.java — aborting.');
const sources = fs.readdirSync(SOURCES).filter((n) => n.endsWith('.kt'));
for (const name of sources) {
  const src = fs.readFileSync(path.join(SOURCES, name), 'utf8').split('__PACKAGE__').join(pkg);
  fs.writeFileSync(path.join(path.dirname(mainPath), name), src, 'utf8');
}

// The database plugin (Decision 994): Capacitor takes a plugin only before super.onCreate().
if (!main.includes('ArklyDbPlugin.class')) {
  const re = /^([ \t]*)super\.onCreate\(savedInstanceState\);\n/m;
  if (!re.test(main)) die('super.onCreate() not found in MainActivity. Aborting.');
  main = main.replace(re, `$1registerPlugin(ArklyDbPlugin.class);\n$&`);
  fs.writeFileSync(mainPath, main, 'utf8');
}

if (!main.includes('ArklyCore')) {
  const LINE = '        getBridge().getWebView().addJavascriptInterface(new ArklyCoreBridge(this), "ArklyCore");\n';
  const re = /([ \t]*super\.onCreate\(savedInstanceState\);\n)/;
  if (!re.test(main)) die('MainActivity.onCreate() not found — run patch-screenlock.js first. Aborting.');
  main = main.replace(re, `$1${LINE}`);
  fs.writeFileSync(mainPath, main, 'utf8');
}
console.log(`patch-kotlin.js: Kotlin ${KOTLIN}, Tink ${TINK}, ${sources.length} source file(s), ArklyCore registered.`);
