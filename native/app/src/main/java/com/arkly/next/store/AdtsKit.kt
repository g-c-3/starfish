package com.arkly.next.store

import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.File

// An AAC stream (ADTS) put into an M4A file without re-encoding (Decision 902), pure JVM. A recording is made as a stream because
// whatever reached storage of one still plays; an M4A cut off before its end does not.
object AdtsKit {
    private val RATES = intArrayOf(96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350)

    private class Frames(val rate: Int, val index: Int, val type: Int, val channels: Int, val heads: ByteArray, val sizes: IntArray)

    /** The whole frames of [source], up to the first cut off or foreign one; null without any. */
    private fun scan(source: File): Frames? {
        val sizes = ArrayList<Int>()
        val heads = ByteArrayOutputStream()
        var shape = -1
        var left = source.length()
        BufferedInputStream(source.inputStream()).use { input ->
            val h = ByteArray(7)
            while (left >= 7) {
                if (!fill(input, h, 7)) break
                if (h[0].toInt() and 0xFF != 0xFF || h[1].toInt() and 0xF6 != 0xF0 || h[6].toInt() and 3 != 0) break
                val head = if (h[1].toInt() and 1 == 1) 7 else 9 // with a checksum
                val frame = (h[3].toInt() and 3 shl 11) or (h[4].toInt() and 0xFF shl 3) or (h[5].toInt() and 0xFF ushr 5)
                val kind = (h[2].toInt() and 0xFD shl 2) or (h[3].toInt() and 0xC0 ushr 6) // type, rate and channels
                if (frame <= head || frame > left || (shape >= 0 && kind != shape) || !skip(input, (frame - 7).toLong())) break
                shape = kind
                left -= frame
                sizes.add(frame - head)
                heads.write(head)
            }
        }
        if (shape < 0) return null
        val index = shape ushr 4 and 15
        val channels = shape and 7
        if (index >= RATES.size || channels == 0) return null
        return Frames(RATES[index], index, (shape ushr 8 and 3) + 1, channels, heads.toByteArray(), sizes.toIntArray())
    }

    private fun fill(input: BufferedInputStream, into: ByteArray, count: Int): Boolean {
        var at = 0
        while (at < count) { val n = input.read(into, at, count - at); if (n < 0) return false; at += n }
        return true
    }

    private fun skip(input: BufferedInputStream, count: Long): Boolean {
        var left = count
        while (left > 0) { val n = input.skip(left); if (n <= 0) return false; left -= n }
        return true
    }

    private fun box(name: String, vararg parts: ByteArray): ByteArray {
        val out = ByteArrayOutputStream()
        val d = DataOutputStream(out)
        d.writeInt(8 + parts.sumOf { it.size })
        d.writeBytes(name)
        parts.forEach { d.write(it) }
        return out.toByteArray()
    }

    private fun bytes(write: DataOutputStream.() -> Unit) = ByteArrayOutputStream().also { DataOutputStream(it).write() }.toByteArray()
    private fun DataOutputStream.ints(vararg values: Int) = values.forEach { writeInt(it) }
    private fun tag(id: Int, body: ByteArray) = byteArrayOf(id.toByte(), body.size.toByte()) + body
    private val MATRIX = bytes { ints(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000) }

    private fun moov(f: Frames, start: Int): ByteArray {
        val count = f.sizes.size
        val duration = count * 1024
        val config = (f.type shl 11) or (f.index shl 7) or (f.channels shl 3)
        val decoder = bytes { write(0x40); write(0x15); write(0); writeShort(0); ints(0, 0) } + tag(5, byteArrayOf((config ushr 8).toByte(), config.toByte()))
        val esds = box("esds", bytes { writeInt(0) }, tag(3, byteArrayOf(0, 0, 0) + tag(4, decoder) + tag(6, byteArrayOf(2))))
        val mp4a = box("mp4a", bytes { ints(0, 1, 0, 0); writeShort(f.channels); writeShort(16); writeInt(0); writeInt(f.rate shl 16) }, esds)
        val table = box("stbl",
            box("stsd", bytes { ints(0, 1) }, mp4a),
            box("stts", bytes { ints(0, 1, count, 1024) }),
            box("stsc", bytes { ints(0, 1, 1, count, 1) }),
            box("stsz", bytes { ints(0, 0, count); f.sizes.forEach { writeInt(it) } }),
            box("stco", bytes { ints(0, 1, start) }))
        val media = box("minf",
            box("smhd", bytes { ints(0, 0) }),
            box("dinf", box("dref", bytes { ints(0, 1) }, box("url ", bytes { writeInt(1) }))),
            table)
        val mdia = box("mdia",
            box("mdhd", bytes { ints(0, 0, 0, f.rate, duration); writeShort(0x55C4); writeShort(0) }),
            box("hdlr", bytes { ints(0, 0); writeBytes("soun"); ints(0, 0, 0); write(0) }),
            media)
        val tkhd = box("tkhd", bytes { ints(7, 0, 0, 1, 0, duration, 0, 0); writeShort(0); writeShort(0); writeShort(0x100); writeShort(0); write(MATRIX); ints(0, 0) })
        val mvhd = box("mvhd", bytes { ints(0, 0, 0, f.rate, duration, 0x10000); writeShort(0x100); writeShort(0); ints(0, 0); write(MATRIX); ints(0, 0, 0, 0, 0, 0, 2) })
        return box("moov", mvhd, box("trak", tkhd, mdia))
    }

    /** Writes [target] from the stream in [source]. False, writing nothing, when there is not one whole frame. */
    fun wrap(source: File, target: File): Boolean {
        val f = scan(source) ?: return false
        val ftyp = box("ftyp", bytes { writeBytes("M4A "); writeInt(0); writeBytes("M4A mp42isom") })
        val data = f.sizes.sumOf { it.toLong() }
        require(data < Int.MAX_VALUE - 8) { "too long" }
        val start = ftyp.size + moov(f, 0).size + 8
        BufferedInputStream(source.inputStream()).use { input ->
            target.outputStream().use { file ->
                val out = file.buffered()
                out.write(ftyp)
                out.write(moov(f, start))
                out.write(bytes { writeInt(data.toInt() + 8); writeBytes("mdat") })
                val buffer = ByteArray(8192)
                for (i in f.sizes.indices) {
                    check(skip(input, f.heads[i].toLong()) && fill(input, buffer, f.sizes[i])) { "the recording changed" }
                    out.write(buffer, 0, f.sizes[i])
                }
                out.flush()
                file.fd.sync()
            }
        }
        return true
    }
}
