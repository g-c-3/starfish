package com.arkly.next;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.DataInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.nio.MappedByteBuffer;
import java.nio.channels.FileChannel;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.zip.InflaterInputStream;

// Applies an ARKP1 patch (scripts/make-patch.py, Decision 620) to the installed APK: bspatch with deflate sections.
// The old file is mapped, the new one is streamed to disk and hashed as it goes; nothing large is held in memory.
// The result stays only if its SHA-256 equals the one in the patch header. Plain Java, no Android classes.
final class ArklyPatchCore {
    static final String OK = "";
    private static final byte[] MAGIC = {'A', 'R', 'K', 'P', '1', 0, 0, 0};
    private static final int CHUNK = 65536;
    private static final long MAX_FILE = 1L << 30;

    private ArklyPatchCore() {}

    // Returns OK, or a code: "bad_patch", "old_mismatch", "bad_checksum", "io".
    static String apply(File oldFile, File patchFile, File outFile) {
        File tmp = new File(outFile.getPath() + ".part");
        try {
            String r = run(oldFile, patchFile, tmp);
            if (!OK.equals(r)) {
                tmp.delete();
                return r;
            }
            outFile.delete();
            if (!tmp.renameTo(outFile)) {
                tmp.delete();
                return "io";
            }
            return OK;
        } catch (BadPatch e) {
            tmp.delete();
            return "bad_patch";
        } catch (java.util.zip.ZipException e) {
            tmp.delete();
            return "bad_patch";
        } catch (IOException e) {
            tmp.delete();
            return "io";
        } catch (Exception e) {
            tmp.delete();
            return "bad_patch";
        }
    }

    private static final class BadPatch extends Exception {}

    private static String run(File oldFile, File patchFile, File out) throws Exception {
        long[] off = new long[3];
        long[] raw = new long[3];
        long[] packed = new long[3];
        long newSize;
        long oldSize;
        byte[] want = new byte[32];
        try (DataInputStream in = new DataInputStream(new BufferedInputStream(new FileInputStream(patchFile)))) {
            byte[] magic = new byte[8];
            in.readFully(magic);
            if (!Arrays.equals(magic, MAGIC)) throw new BadPatch();
            newSize = in.readLong();
            oldSize = in.readLong();
            in.readFully(want);
            long pos = 8 + 8 + 8 + 32;
            for (int i = 0; i < 3; i++) {
                raw[i] = in.readLong();
                packed[i] = in.readLong();
                pos += 16;
                if (raw[i] < 0 || packed[i] < 0 || newSize < 0 || oldSize < 0) throw new BadPatch();
                off[i] = pos;
                long skipped = 0;
                while (skipped < packed[i]) {
                    long s = in.skip(packed[i] - skipped);
                    if (s <= 0) throw new BadPatch();
                    skipped += s;
                }
                pos += packed[i];
            }
        }
        if (newSize > MAX_FILE || oldSize > MAX_FILE || raw[0] % 24 != 0) throw new BadPatch();
        if (oldFile.length() != oldSize) return "old_mismatch";

        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (RandomAccessFile oldRaf = new RandomAccessFile(oldFile, "r");
             InputStream ctrl = open(patchFile, off[0]);
             InputStream diff = open(patchFile, off[1]);
             InputStream extra = open(patchFile, off[2]);
             BufferedOutputStream os = new BufferedOutputStream(new FileOutputStream(out), CHUNK)) {
            MappedByteBuffer old = oldSize == 0 ? null : oldRaf.getChannel().map(FileChannel.MapMode.READ_ONLY, 0, oldSize);
            byte[] buf = new byte[CHUNK];
            byte[] dbuf = new byte[CHUNK];
            byte[] c = new byte[24];
            long newPos = 0;
            long oldPos = 0;
            long ctrlLeft = raw[0];
            long diffLeft = raw[1];
            long extraLeft = raw[2];
            while (newPos < newSize) {
                if (ctrlLeft < 24) throw new BadPatch();
                readFully(ctrl, c, 24);
                ctrlLeft -= 24;
                long x = offtin(c, 0);
                long y = offtin(c, 8);
                long z = offtin(c, 16);
                if (x < 0 || y < 0 || newPos + x > newSize || x > diffLeft) throw new BadPatch();
                long left = x;
                while (left > 0) {
                    int n = (int) Math.min(left, CHUNK);
                    readFully(diff, dbuf, n);
                    for (int i = 0; i < n; i++) {
                        long p = oldPos + i;
                        int b = dbuf[i];
                        if (old != null && p >= 0 && p < oldSize) b += old.get((int) p);
                        buf[i] = (byte) b;
                    }
                    os.write(buf, 0, n);
                    md.update(buf, 0, n);
                    oldPos += n;
                    left -= n;
                }
                diffLeft -= x;
                newPos += x;
                if (newPos + y > newSize || y > extraLeft) throw new BadPatch();
                left = y;
                while (left > 0) {
                    int n = (int) Math.min(left, CHUNK);
                    readFully(extra, buf, n);
                    os.write(buf, 0, n);
                    md.update(buf, 0, n);
                    left -= n;
                }
                extraLeft -= y;
                newPos += y;
                oldPos += z;
            }
            os.flush();
        }
        if (out.length() != newSize) return "bad_checksum";
        return MessageDigest.isEqual(md.digest(), want) ? OK : "bad_checksum";
    }

    private static InputStream open(File f, long offset) throws IOException {
        FileInputStream fis = new FileInputStream(f);
        fis.getChannel().position(offset);
        return new InflaterInputStream(new BufferedInputStream(fis, CHUNK));
    }

    private static void readFully(InputStream in, byte[] b, int n) throws Exception {
        int got = 0;
        while (got < n) {
            int r = in.read(b, got, n - got);
            if (r < 0) throw new BadPatch();
            got += r;
        }
    }

    // bsdiff's sign-and-magnitude little-endian 64-bit integer.
    private static long offtin(byte[] b, int at) {
        long y = b[at + 7] & 0x7F;
        for (int i = 6; i >= 0; i--) y = y * 256 + (b[at + i] & 0xFF);
        return (b[at + 7] & 0x80) != 0 ? -y : y;
    }
}
