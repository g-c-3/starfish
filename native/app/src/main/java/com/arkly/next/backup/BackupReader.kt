package com.arkly.next.backup

import org.bouncycastle.crypto.PBEParametersGenerator
import org.bouncycastle.crypto.digests.SHA256Digest
import org.bouncycastle.crypto.generators.PKCS5S2ParametersGenerator
import org.bouncycastle.crypto.params.KeyParameter
import org.bouncycastle.util.encoders.Base64
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

// Reads the current app's .dz backups (src/js/backup.js, crypto.js). Pure JVM: no Android types, nothing written by itself.
// The caller commits nothing until read() returns: a damaged or cut file can fail after entries were delivered.

class BackupError(val reason: Reason, cause: Throwable? = null) : Exception(reason.name, cause) {
    enum class Reason { NOT_A_BACKUP, WRONG_PASSKEY, DAMAGED }
}

interface BackupSink {
    fun head(head: JSONObject) {} // categories, tags, settings, createdAt, privateVaultWrap
    /** Where the entry's file bytes go; null discards them. A Vault file's bytes stay Vault-encrypted. */
    fun entry(entry: JSONObject, hasFile: Boolean): OutputStream? = null
    fun entryDone(entry: JSONObject) {}
}

object BackupReader {
    private const val MAX_ITERATIONS = 10_000_000

    /** The unencrypted hint. */
    fun hint(open: () -> InputStream): String = guard { header(open).optString("hint", "") }

    /** Reads and authenticates the whole file; returns the number of entries. */
    fun read(open: () -> InputStream, passkey: String, sink: BackupSink): Int = guard {
        val head = header(open)
        val iterations = head.getInt("kdfIterations")
        if (iterations !in 1..MAX_ITERATIONS) throw BackupError(BackupError.Reason.NOT_A_BACKUP)
        val key = deriveKey(passkey, Base64.decode(head.getString("salt")), iterations)
        when (head.getInt("version")) {
            2 -> readV2(open, key, sink)
            1 -> readV1(head, key, sink)
            else -> throw BackupError(BackupError.Reason.NOT_A_BACKUP)
        }
    }

    // Format 2: the first line is the header. Format 1: the whole file is one object (held in memory).
    private fun header(open: () -> InputStream): JSONObject = BufferedInputStream(open()).use { input ->
        input.mark(1)
        if (input.read() != '{'.code) throw BackupError(BackupError.Reason.NOT_A_BACKUP)
        input.reset()
        val o = JSONObject(String(Lines(input).next()!!, Charsets.UTF_8))
        if (!o.has("salt") || !o.has("kdfIterations")) throw BackupError(BackupError.Reason.NOT_A_BACKUP)
        o
    }

    // Reads by blocks: byte-by-byte calls took most of the time on a large backup (Decision 826).
    private class Lines(private val input: InputStream) {
        private val buf = ByteArray(1 shl 16)
        private var from = 0
        private var to = 0

        fun next(): ByteArray? {
            val line = ByteArrayOutputStream()
            while (true) {
                if (from == to) {
                    to = input.read(buf).coerceAtLeast(0)
                    from = 0
                    if (to == 0) return if (line.size() == 0) null else line.toByteArray()
                }
                var i = from
                while (i < to && buf[i] != '\n'.code.toByte()) i++
                line.write(buf, from, i - from)
                from = i
                if (i < to) {
                    from++
                    return line.toByteArray()
                }
            }
        }
    }

    private fun deriveKey(passkey: String, salt: ByteArray, iterations: Int): SecretKeySpec {
        val gen = PKCS5S2ParametersGenerator(SHA256Digest())
        gen.init(PBEParametersGenerator.PKCS5PasswordToUTF8Bytes(passkey.toCharArray()), salt, iterations)
        return SecretKeySpec((gen.generateDerivedParameters(256) as KeyParameter).key, "AES")
    }

    private fun decrypt(key: SecretKeySpec, iv: String, data: String, aad: String?): ByteArray {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, Base64.decode(iv)))
        if (aad != null) c.updateAAD(aad.toByteArray(Charsets.UTF_8))
        return c.doFinal(Base64.decode(data))
    }

    private fun readV2(open: () -> InputStream, key: SecretKeySpec, sink: BackupSink): Int =
        open().use { input ->
            val lines = Lines(input)
            lines.next() // header
            var n = 0 // line number after the header; it is the additional data of that line
            fun next(): ByteArray {
                val raw = lines.next() ?: throw BackupError(BackupError.Reason.DAMAGED)
                val o = JSONObject(String(raw, Charsets.UTF_8))
                n += 1
                return try {
                    decrypt(key, o.getString("iv"), o.getString("c"), n.toString())
                } catch (e: AEADBadTagException) {
                    throw BackupError(if (n == 1) BackupError.Reason.WRONG_PASSKEY else BackupError.Reason.DAMAGED, e)
                }
            }
            fun record() = JSONObject(String(next(), Charsets.UTF_8))

            val head = record()
            if (head.getString("t") != "head") throw BackupError(BackupError.Reason.DAMAGED)
            sink.head(head)
            var seen = 0
            while (true) {
                val rec = record()
                if (rec.getString("t") == "end") {
                    if (rec.getInt("entries") != seen) throw BackupError(BackupError.Reason.DAMAGED)
                    return@use seen
                }
                if (rec.getString("t") != "entry") throw BackupError(BackupError.Reason.DAMAGED)
                val entry = rec.getJSONObject("entry")
                val nBody = rec.getInt("nBody")
                if (nBody > 0) { // an oversized stored body travels as its own lines
                    val body = StringBuilder()
                    repeat(nBody) { body.append(String(next(), Charsets.UTF_8)) }
                    entry.put("encrypted_body", body.toString())
                }
                val out = sink.entry(entry, rec.getBoolean("hasFile"))
                out.use { o -> repeat(rec.getInt("nFile")) { val bytes = next(); o?.write(bytes) } }
                sink.entryDone(entry)
                seen += 1
            }
            @Suppress("UNREACHABLE_CODE") seen
        }

    private fun readV1(file: JSONObject, key: SecretKeySpec, sink: BackupSink): Int {
        val plain = try {
            decrypt(key, file.getString("iv"), file.getString("cipher"), null)
        } catch (e: AEADBadTagException) {
            throw BackupError(BackupError.Reason.WRONG_PASSKEY, e)
        }
        val payload = JSONObject(String(plain, Charsets.UTF_8))
        val entries = payload.getJSONArray("entries")
        payload.remove("entries")
        sink.head(payload)
        for (i in 0 until entries.length()) {
            val entry = entries.getJSONObject(i)
            val data = entry.remove("fileData") as? String
            val out = sink.entry(entry, data != null)
            out.use { o -> if (data != null) o?.write(Base64.decode(data)) }
            sink.entryDone(entry)
        }
        return entries.length()
    }

    private inline fun <T> guard(block: () -> T): T = try {
        block()
    } catch (e: BackupError) {
        throw e
    } catch (e: IOException) {
        throw e // storage trouble is not a bad backup
    } catch (e: Exception) {
        throw BackupError(BackupError.Reason.DAMAGED, e)
    }
}
