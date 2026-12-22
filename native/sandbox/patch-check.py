#!/usr/bin/env python3
# The native update patch (Decision 891): scripts/make-patch.py makes patches, the app's own ArklyPatchCore.java applies them.
# Needs javac and pip bsdiff4. Run: python3 native/sandbox/patch-check.py [old.apk new.apk]
import os, random, subprocess, sys, tempfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
W = tempfile.mkdtemp(prefix="patchcheck-")
CORE = os.path.join(ROOT, "native", "app", "src", "main", "java", "com", "arkly", "next", "ArklyPatchCore.java")
failed = []


def check(name, ok):
    if not ok:
        failed.append(name)


# The copy differs from the current app's applier only by its package line.
strip = lambda p: [l for l in open(p).read().split("\n") if not l.startswith("package ")]
check("copy equals scripts/java", strip(CORE) == strip(os.path.join(ROOT, "scripts", "java", "ArklyPatchCore.java")))
run = os.path.join(W, "Run.java")
open(run, "w").write('package com.arkly.next; public class Run { public static void main(String[] a) { System.out.print(ArklyPatchCore.apply(new java.io.File(a[0]), new java.io.File(a[1]), new java.io.File(a[2]))); } }')
subprocess.run(["javac", "-d", W, CORE, run], check=True)


def write(name, data):
    path = os.path.join(W, name)
    open(path, "wb").write(data)
    return path


def apply(old, patch):
    out = os.path.join(W, "out.apk")
    if os.path.exists(out):
        os.remove(out)
    code = subprocess.run(["java", "-Xmx32m", "-cp", W, "com.arkly.next.Run", old, patch, out], capture_output=True, text=True, check=True).stdout
    check("no part file left", not os.path.exists(out + ".part"))
    return code, open(out, "rb").read() if os.path.exists(out) else None


def make(old, new):
    patch = os.path.join(W, "p.arkp")
    subprocess.run([sys.executable, os.path.join(ROOT, "scripts", "make-patch.py"), old, new, patch], check=True, capture_output=True)
    return patch


rnd = random.Random(891)
noise = lambda n: bytes(rnd.getrandbits(8) for _ in range(n))
base = noise(200_000)
cases = [(base, base), (base, base[:50_000] + noise(3000) + base[50_000:]), (base, base[70_000:] + base[:70_000]), (base, noise(150_000)), (base, b"x"), (noise(10), base)]
for i, (a, b) in enumerate(cases):
    old, new = write("old.apk", a), write("new.apk", b)
    code, got = apply(old, make(old, new))
    check(f"case {i} rebuilds exactly", code == "" and got == b)
old, new = write("old.apk", base), write("new.apk", base[:1000] + noise(500) + base[1000:])
good = open(make(old, new), "rb").read()
bad = {"wrong old size": (write("o2", base + b"x"), good), "other old bytes": (write("o3", noise(len(base))), good),
       "cut short": (old, good[:len(good) // 2]), "not a patch": (old, noise(500)), "empty": (old, b""),
       "flipped byte": (old, good[:-20] + bytes([good[-20] ^ 1]) + good[-19:]), "wrong hash": (old, good[:24] + noise(32) + good[56:])}
for name, (o, patch) in bad.items():
    code, got = apply(o, write("bad.arkp", patch))
    check(f"{name} is refused", code != "" and got is None)
if len(sys.argv) == 3:
    patch = make(sys.argv[1], sys.argv[2])
    code, got = apply(sys.argv[1], patch)
    check("real APKs rebuild exactly", code == "" and got == open(sys.argv[2], "rb").read())
    print(f"real patch {os.path.getsize(patch)} bytes for a {os.path.getsize(sys.argv[2])} byte APK")
print("FAIL " + "; ".join(failed) if failed else "native patch check passed")
sys.exit(1 if failed else 0)
