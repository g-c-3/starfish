#!/usr/bin/env python3
# make-patch.py OLD.apk NEW.apk OUT.arkp — binary patch from one release APK to the next (Decision 620).
# bsdiff finds the difference; the three bsdiff blocks are re-packed with deflate so the phone needs only java.util.zip.
# Format ARKP1: magic "ARKP1\0\0\0", new size (8, big endian), old size (8), SHA-256 of the new file (32), then three
# sections (control, diff, extra), each: raw length (8), packed length (8), deflate bytes.
# The phone applies it with ArklyPatchCore.java. Needs: pip install bsdiff4. Prints sizes only.
import bz2, hashlib, struct, sys, zlib

import bsdiff4


def offtin(b):
    y = b[7] & 0x7F
    for i in range(6, -1, -1):
        y = y * 256 + b[i]
    return -y if b[7] & 0x80 else y


def split_bsdiff(patch):
    if patch[:8] != b"BSDIFF40":
        raise SystemExit("make-patch.py: unexpected bsdiff output")
    ctrl_len, diff_len, new_size = offtin(patch[8:16]), offtin(patch[16:24]), offtin(patch[24:32])
    a = 32
    b = a + ctrl_len
    c = b + diff_len
    return bz2.decompress(patch[a:b]), bz2.decompress(patch[b:c]), bz2.decompress(patch[c:]), new_size


def section(raw):
    packed = zlib.compress(raw, 9)
    return struct.pack(">QQ", len(raw), len(packed)) + packed


def main():
    if len(sys.argv) != 4:
        raise SystemExit("usage: make-patch.py OLD NEW OUT")
    old = open(sys.argv[1], "rb").read()
    new = open(sys.argv[2], "rb").read()
    ctrl, diff, extra, new_size = split_bsdiff(bsdiff4.diff(old, new))
    if new_size != len(new):
        raise SystemExit("make-patch.py: size mismatch")
    out = b"ARKP1\0\0\0" + struct.pack(">QQ", len(new), len(old)) + hashlib.sha256(new).digest()
    out += section(ctrl) + section(diff) + section(extra)
    open(sys.argv[3], "wb").write(out)
    print(f"patch {len(out)} bytes (old {len(old)}, new {len(new)})")


main()
