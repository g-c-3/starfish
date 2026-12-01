#!/usr/bin/env python3
# patch-check.py — tests the update patch (Decision 620): scripts/make-patch.py makes patches from sample APK-like files,
# scripts/java/ArklyPatchCore.java applies them under a small heap, and the result is compared byte for byte.
# Also compiles ArklyPatchBridge.java against stub Android classes. Needs: javac, pip bsdiff4. Run: python3 scripts/sandbox/patch-check.py
import hashlib, os, random, subprocess, sys, tempfile, zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
W = tempfile.mkdtemp(prefix="patchcheck-")
SRC = os.path.join(W, "src", "t")
os.makedirs(SRC)
os.makedirs(os.path.join(W, "stub", "android", "content", "pm"))
os.makedirs(os.path.join(W, "stub", "android", "webkit"))
os.makedirs(os.path.join(W, "cls"))


def sh(*a, **k):
    return subprocess.run(a, capture_output=True, text=True, **k)


for name in ("ArklyPatchCore", "ArklyPatchBridge"):
    t = open(os.path.join(ROOT, "scripts", "java", name + ".java")).read().replace("__PACKAGE__", "t")
    open(os.path.join(SRC, name + ".java"), "w").write(t)
open(os.path.join(W, "stub", "android", "webkit", "JavascriptInterface.java"), "w").write(
    "package android.webkit; import java.lang.annotation.*; @Retention(RetentionPolicy.RUNTIME) public @interface JavascriptInterface {}")
open(os.path.join(W, "stub", "android", "content", "pm", "ApplicationInfo.java"), "w").write(
    "package android.content.pm; public class ApplicationInfo { public String sourceDir; public String[] splitSourceDirs; }")
open(os.path.join(W, "stub", "android", "content", "Context.java"), "w").write(
    "package android.content; import java.io.File; public abstract class Context { public abstract android.content.pm.ApplicationInfo getApplicationInfo(); public abstract File getCacheDir(); }")
open(os.path.join(SRC, "Run.java"), "w").write("""package t;
import java.io.File;
public class Run { public static void main(String[] a) { System.out.println(ArklyPatchCore.apply(new File(a[0]), new File(a[1]), new File(a[2]))); } }
""")
r = sh("javac", "-Xlint:all", "-d", os.path.join(W, "cls"), *[os.path.join(dp, f) for dp, _, fs in os.walk(os.path.join(W, "src")) for f in fs if f.endswith(".java")],
       *[os.path.join(dp, f) for dp, _, fs in os.walk(os.path.join(W, "stub")) for f in fs if f.endswith(".java")])
print("compile core + bridge:", "ok" if r.returncode == 0 else "FAIL\n" + r.stderr)
if r.returncode:
    sys.exit(1)

rnd = random.Random(7)


def blob(n):
    # compressible-looking binary: repeated records with noise
    base = bytes(rnd.getrandbits(8) for _ in range(4096))
    return b"".join(base[: rnd.randint(512, 4096)] + bytes(rnd.getrandbits(8) for _ in range(64)) for _ in range(n // 2200 + 1))[:n]


def make_zip(path, parts):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for n, d in parts:
            z.writestr(n, d)


fails = 0


def case(label, old, new, mutate=None, expect="", heap="48m"):
    global fails
    po, pn, pp, pr = (os.path.join(W, label + s) for s in (".old", ".new", ".arkp", ".res"))
    open(po, "wb").write(old)
    open(pn, "wb").write(new)
    m = sh(sys.executable, os.path.join(ROOT, "scripts", "make-patch.py"), po, pn, pp)
    if m.returncode:
        print(label, "make-patch FAIL", m.stderr)
        fails += 1
        return
    if mutate:
        mutate(pp, po)
    a = sh("java", f"-Xmx{heap}", "-cp", os.path.join(W, "cls"), "t.Run", po, pp, pr)
    got = a.stdout.strip() if a.returncode == 0 else "java error: " + a.stderr[-200:]
    same = os.path.exists(pr) and open(pr, "rb").read() == new
    fail_ok = expect == "fail" and got in ("bad_patch", "bad_checksum", "io")
    ok = (got == expect or fail_ok) and (same if expect == "" else not os.path.exists(pr))
    leftovers = [f for f in os.listdir(W) if f.endswith(".part")]
    ok = ok and not leftovers
    print(f"{'PASS' if ok else 'FAIL'}  {label}: result '{got}' ({m.stdout.strip()})")
    fails += 0 if ok else 1


# zips: a changed asset, a new asset, a removed one
old_parts = [("classes.dex", blob(3_000_000)), ("res/a.png", blob(400_000)), ("assets/app.js", blob(900_000)), ("lib/x.so", blob(1_200_000))]
new_parts = [("classes.dex", old_parts[0][1][:1_500_000] + b"CHANGED" * 50 + old_parts[0][1][1_500_000:]), ("res/a.png", old_parts[1][1]),
             ("assets/app.js", old_parts[2][1][:-10] + b"new tail!!!"), ("assets/new.txt", blob(80_000))]
pz = [os.path.join(W, "o.zip"), os.path.join(W, "n.zip")]
make_zip(pz[0], old_parts)
make_zip(pz[1], new_parts)
oz, nz = open(pz[0], "rb").read(), open(pz[1], "rb").read()
case("zip-change", oz, nz)
case("identical", oz, oz)
case("empty-to-small", b"", b"hello world" * 50)
case("small-to-empty", b"hello world" * 50, b"")
big_old = blob(14_000_000)
big_new = big_old[:6_000_000] + blob(120_000) + big_old[6_000_000:9_000_000] + big_old[9_100_000:]
case("big-14mb-small-heap", big_old, big_new, heap="32m")


def flip(pp, po):
    d = bytearray(open(pp, "rb").read())
    d[len(d) // 2] ^= 0x55
    open(pp, "wb").write(d)


def trunc(pp, po):
    open(pp, "wb").write(open(pp, "rb").read()[:-40])


def bad_magic(pp, po):
    d = bytearray(open(pp, "rb").read())
    d[0] = ord("X")
    open(pp, "wb").write(d)


def other_old(pp, po):
    open(po, "ab").write(b"x")


def other_old_same_size(pp, po):
    d = bytearray(open(po, "rb").read())
    d[100] ^= 1
    open(po, "wb").write(d)


case("flipped-byte", oz, nz, flip, expect="fail")
case("truncated", oz, nz, trunc, expect="fail")
case("bad-magic", oz, nz, bad_magic, expect="bad_patch")
case("old-size-differs", oz, nz, other_old, expect="old_mismatch")
case("old-content-differs", oz, nz, other_old_same_size, expect="fail")
print("FAILED" if fails else "ALL PASSED")
sys.exit(1 if fails else 0)
