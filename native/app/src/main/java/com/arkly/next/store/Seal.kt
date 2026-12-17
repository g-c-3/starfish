package com.arkly.next.store

import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

// AES-256-GCM, the "Good" level (Decision 818). The first two bytes name the format and level, so others can be added.
// Pure JVM. `name` is authenticated: a record or file moved to another name does not open.
class Seal(key: ByteArray) {
    private val key = SecretKeySpec(key.copyOf(), "AES")
    private val random = SecureRandom()

    private fun cipher(mode: Int, iv: ByteArray, aad: String) = Cipher.getInstance("AES/GCM/NoPadding").apply {
        init(mode, this@Seal.key, GCMParameterSpec(128, iv))
        updateAAD(aad.toByteArray(Charsets.UTF_8))
    }

    private fun iv() = ByteArray(12).also(random::nextBytes)

    fun seal(plain: ByteArray, name: String): ByteArray {
        val iv = iv()
        return HEADER + iv + cipher(Cipher.ENCRYPT_MODE, iv, "record|$name").doFinal(plain)
    }

    fun open(sealed: ByteArray, name: String): ByteArray {
        if (sealed.size < 30 || sealed[0] != HEADER[0] || sealed[1] != HEADER[1]) throw IOException("unknown record")
        return cipher(Cipher.DECRYPT_MODE, sealed.copyOfRange(2, 14), "record|$name").doFinal(sealed, 14, sealed.size - 14)
    }

    /** Encrypts in 1 MB chunks. Each chunk is bound to its place and the last is marked, so a cut file does not open. */
    fun sealingStream(target: OutputStream, name: String): OutputStream = object : OutputStream() {
        private val out = DataOutputStream(target).apply { write(HEADER) }
        private val buf = ByteArray(CHUNK)
        private var used = 0
        private var index = 0
        private var closed = false

        private fun chunk(last: Boolean) {
            val iv = iv()
            val sealed = cipher(Cipher.ENCRYPT_MODE, iv, "file|$name|${index++}|$last").doFinal(buf, 0, used)
            out.writeBoolean(last)
            out.writeInt(sealed.size)
            out.write(iv)
            out.write(sealed)
            used = 0
        }

        override fun write(b: Int) = write(byteArrayOf(b.toByte()))
        override fun write(b: ByteArray, off: Int, len: Int) {
            var from = off
            while (from < off + len) {
                if (used == CHUNK) chunk(false) // only once more bytes follow, so the last chunk is known
                val n = minOf(CHUNK - used, off + len - from)
                b.copyInto(buf, used, from, from + n)
                used += n
                from += n
            }
        }
        override fun close() {
            if (closed) return
            closed = true
            out.use { chunk(true) }
        }
    }

    fun openStream(source: InputStream, name: String, target: OutputStream) {
        val input = DataInputStream(source)
        if (input.readByte() != HEADER[0] || input.readByte() != HEADER[1]) throw IOException("unknown file")
        var index = 0
        do {
            val last = input.readBoolean()
            val size = input.readInt()
            if (size !in 16..CHUNK + 16) throw IOException("damaged file")
            val iv = ByteArray(12).also(input::readFully)
            val sealed = ByteArray(size).also(input::readFully)
            target.write(cipher(Cipher.DECRYPT_MODE, iv, "file|$name|${index++}|$last").doFinal(sealed))
        } while (!last)
        if (input.read() != -1) throw IOException("damaged file")
    }

    private companion object {
        val HEADER = byteArrayOf(1, 1)
        const val CHUNK = 1 shl 20
    }
}
