// update-check.js — manual check against GitHub Releases, run only when the person taps "Check
// for updates" in Settings (Decision 72). No background/daily check: the once-a-day gate and its
// on/off setting from Decision 71 are gone — a check now happens only on that explicit tap, so
// there's nothing left to gate.
//
// One unauthenticated GET to GitHub's REST API for the public repo's recent releases (Decision 214). No token, no stored
// credential: nothing is sent but the request itself, to api.github.com only, only on this tap.

const REPO = 'g-c-3/starfish';
const FETCH_TIMEOUT_MS = 5000;

// build-android.yml tags every release "v<version>" and scripts/patch-version.js stamps the same <version>
// onto the installed app. <version> is the CI run number N in base ten, "<N div 100>.<N div 10 mod 10>.<N mod 10>"
// (Decision 478): 9 is 0.0.9, 10 is 0.1.0, 100 is 1.0.0, 1000 is 10.0.0. Two older forms are still read: the three-digit
// patch "<1 + N div 10000>.<N div 1000 mod 10>.<N mod 1000>" (1.0.674, Decision 282) and "<x.y.z>+<N>" (builds up to run 674).
// The patch has one digit in the new form and three in the old, so the forms never overlap. All give back N, a strictly
// increasing integer, so comparing it directly is exact and skips semver parsing — a higher N is a newer build, full stop.
function extractRunNumber(versionOrTag) {
  const text = versionOrTag || '';
  const old = /\+(\d+)$/.exec(text);
  if (old) return parseInt(old[1], 10);
  const now = /^v?(\d+)\.(\d)\.(\d)$/.exec(text);
  if (now) { const n = parseInt(now[1], 10) * 100 + parseInt(now[2], 10) * 10 + parseInt(now[3], 10); return n < 1 ? null : n; }
  const mid = /^v?(\d+)\.(\d)\.(\d{3})$/.exec(text);
  if (!mid) return null;
  const major = parseInt(mid[1], 10);
  return major < 1 ? null : (major - 1) * 10000 + parseInt(mid[2], 10) * 1000 + parseInt(mid[3], 10);
}

// Returns one of:
//   { status: 'up_to_date', version }
//   { status: 'update_available', version, downloadUrl, patchUrl }   — patchUrl is null when no patch fits
//   { status: 'error', reason }  — 'rate_limited' | 'offline' | 'network_error' | 'http_<code>'
//                                   | 'unparseable_version' | 'no_apk'
//
// downloadUrl is the .apk asset's browser_download_url (update-install.js). build-android.yml attaches the signed APK, named
// "Arkly-<version>.apk", and up to three patches "Arkly-patch-<from>-to-<to>.arkp" (Decision 620); both numbers are CI run numbers.
// patchUrl is the patch from the installed build to the newest one, or null: then the whole APK is the download.
async function checkForUpdate({ currentVersion, fetchImpl = fetch } = {}) {
  if (!navigator.onLine) return { status: 'error', reason: 'offline' };

  // Not /releases/latest (Decision 80): that endpoint ranks by commit date and is cached for 60s,
  // so builds pushed minutes apart can report an older one. The list is scanned for the highest
  // run number instead. The timestamp param and no-store keep a cached copy from being served.
  let release;
  try {
    const res = await Promise.race([
      fetchImpl(`https://api.github.com/repos/${REPO}/releases?per_page=15&_=${Date.now()}`, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store'
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), FETCH_TIMEOUT_MS))
    ]);
    if (res.status === 403 || res.status === 429) return { status: 'error', reason: 'rate_limited' }; // 60 requests an hour per address, unauthenticated
    if (!res.ok) return { status: 'error', reason: `http_${res.status}` };
    const releases = await res.json();
    release = (Array.isArray(releases) ? releases : [])
      .filter((r) => !r.draft && !r.prerelease && extractRunNumber(r.tag_name) != null)
      .sort((a, b) => extractRunNumber(b.tag_name) - extractRunNumber(a.tag_name))[0];
  } catch (e) {
    return { status: 'error', reason: 'network_error' };
  }
  if (!release) return { status: 'error', reason: 'unparseable_version' };

  const latestRun = extractRunNumber(release.tag_name);
  const currentRun = extractRunNumber(currentVersion);
  if (latestRun == null || currentRun == null) {
    return { status: 'error', reason: 'unparseable_version' };
  }
  if (latestRun <= currentRun) {
    return { status: 'up_to_date', version: currentVersion };
  }
  const apkAsset = (release.assets || []).find((a) => a.name && a.name.endsWith('.apk'));
  if (!apkAsset) return { status: 'error', reason: 'no_apk' };
  const patchName = `Arkly-patch-${currentRun}-to-${latestRun}.arkp`;
  const patchAsset = (release.assets || []).find((a) => a.name === patchName && a.browser_download_url);
  return {
    status: 'update_available', version: release.tag_name, downloadUrl: apkAsset.browser_download_url,
    patchUrl: patchAsset ? patchAsset.browser_download_url : null
  };
}

export { checkForUpdate };
