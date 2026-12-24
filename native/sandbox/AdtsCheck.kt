// AdtsKit.kt against ffmpeg: a stream, whole or cut off anywhere, becomes an M4A that decodes to the same sound. Needs ffmpeg.
import com.arkly.next.store.AdtsKit
import java.io.File
import kotlin.random.Random

fun run(vararg cmd: String): Pair<Int, ByteArray> {
    val p = ProcessBuilder(*cmd).redirectError(ProcessBuilder.Redirect.DISCARD).start()
    val out = p.inputStream.readBytes()
    return p.waitFor() to out
}
// -flags2 skip_manual and -ignore_editlist keep the decoder's priming samples on both sides.
fun sound(f: File) = run("ffmpeg", "-v", "error", "-i", f.path, "-f", "s16le", "-").second

fun main() {
    val dir = File("/tmp/adts").apply { deleteRecursively(); mkdirs() }
    var failed = 0
    var cases = 0
    fun fail(text: String) { if (failed < 5) println("FAIL $text"); failed++ }
    val random = Random(902)
    for (rate in listOf(8000, 22050, 44100, 48000)) for (channels in listOf(1, 2)) {
        val whole = File(dir, "a$rate-$channels.aac")
        check(run("ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=$rate:duration=4", "-ac", "$channels", "-c:a", "aac", "-b:a", "96k", "-f", "adts", whole.path).first == 0)
        val data = whole.readBytes()
        // The whole stream, then cuts at random points, as a killed recording leaves it.
        for (length in listOf(data.size) + List(12) { 2000 + random.nextInt(data.size - 2000) }) {
            cases++
            val cut = File(dir, "cut.aac").apply { writeBytes(data.copyOf(length)) }
            val m4a = File(dir, "out.m4a")
            if (!AdtsKit.wrap(cut, m4a)) { fail("$rate/$channels/$length nothing"); continue }
            // The same whole frames, found independently, decoded from the stream.
            var at = 0
            var frames = 0
            while (at + 7 <= length) {
                val size = (data[at + 3].toInt() and 3 shl 11) or (data[at + 4].toInt() and 0xFF shl 3) or (data[at + 5].toInt() and 0xFF ushr 5)
                if (at + size > length) break
                at += size; frames++
            }
            val trimmed = File(dir, "whole.aac").apply { writeBytes(data.copyOf(at)) }
            val want = sound(trimmed)
            val got = sound(m4a)
            if (!got.contentEquals(want)) fail("$rate/$channels/$length sound ${got.size} want ${want.size}")
            val probe = run("ffprobe", "-v", "error", "-show_entries", "stream=codec_name,sample_rate,channels:format=duration", "-of", "csv=p=0", m4a.path).second.decodeToString().trim().lines()
            val seconds = frames * 1024.0 / rate
            if (probe[0] != "aac,$rate,$channels" || Math.abs(probe[1].toDouble() - seconds) > 0.01) fail("$rate/$channels/$length $probe want $seconds")
        }
    }
    for (bad in listOf(ByteArray(0), ByteArray(5) { -1 }, ByteArray(500), File(dir, "a44100-1.aac").readBytes().copyOf(20))) {
        cases++
        val source = File(dir, "bad.aac").apply { writeBytes(bad) }
        val target = File(dir, "bad.m4a")
        if (AdtsKit.wrap(source, target) || target.exists()) fail("${bad.size} bytes without a frame made a file")
    }
    println(if (failed == 0) "$cases streams passed" else "$failed of $cases failed")
    if (failed > 0) kotlin.system.exitProcess(1)
}
