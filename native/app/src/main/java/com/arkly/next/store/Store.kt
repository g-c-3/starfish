package com.arkly.next.store

import android.content.ContentValues
import android.content.Context
import android.database.DatabaseUtils
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.FilterOutputStream
import java.io.OutputStream
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

// The Shelf's storage (Decision 827). Each entry is its whole JSON, sealed, so no field is lost or left readable.
// Only the random id is in the clear. File calls block: use a background thread.
class Store(context: Context) : SQLiteOpenHelper(context.applicationContext, "shelf.db", null, 1) {
    private val app = context.applicationContext
    private val files = File(app.filesDir, "shelf").apply { mkdirs() }
    private val seal by lazy { Seal(dataKey()) }

    override fun onCreate(db: SQLiteDatabase) = db.execSQL("CREATE TABLE entries (id TEXT PRIMARY KEY, data BLOB NOT NULL)")
    override fun onUpgrade(db: SQLiteDatabase, from: Int, to: Int) = Unit

    fun put(id: String, entry: JSONObject) {
        val values = ContentValues()
        values.put("id", id)
        values.put("data", seal.seal(entry.toString().toByteArray(Charsets.UTF_8), id))
        writableDatabase.insertWithOnConflict("entries", null, values, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun each(action: (String, JSONObject) -> Unit) {
        readableDatabase.rawQuery("SELECT id, data FROM entries", null).use {
            while (it.moveToNext()) {
                val id = it.getString(0)
                action(id, JSONObject(String(seal.open(it.getBlob(1), id), Charsets.UTF_8)))
            }
        }
    }

    /** All writes inside happen, or none. */
    fun transaction(work: () -> Unit) {
        val db = writableDatabase
        db.beginTransaction()
        try { work(); db.setTransactionSuccessful() } finally { db.endTransaction() }
    }

    /** Writes under a temporary name. The file counts only after [keepFile]. */
    fun openFile(name: String): OutputStream {
        val disk = FileOutputStream(File(files, "$name.part"))
        return seal.sealingStream(object : FilterOutputStream(disk) {
            override fun write(b: ByteArray, off: Int, len: Int) = disk.write(b, off, len)
            override fun close() = disk.use { it.fd.sync() } // on disk before the rename
        }, name)
    }

    fun keepFile(name: String) = check(File(files, "$name.part").renameTo(File(files, name))) { "could not keep the file" }

    fun has(id: String) = DatabaseUtils.queryNumEntries(readableDatabase, "entries", "id = ?", arrayOf(id)) > 0

    fun readFile(name: String, target: OutputStream) = File(files, name).inputStream().buffered().use { seal.openStream(it, name, target) }

    fun deleteFile(name: String) {
        File(files, "$name.part").delete()
        File(files, name).delete()
    }

    // A random data key, stored wrapped by a key that stays in the phone's keystore.
    // A key that cannot be read is an error, never replaced: a new one would orphan what is stored.
    private fun dataKey(): ByteArray = synchronized(Store::class.java) {
        val prefs = app.getSharedPreferences("keys", Context.MODE_PRIVATE)
        val keystore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        val stored = prefs.getString("shelf", null)
        if (stored != null) {
            val raw = Base64.decode(stored, Base64.NO_WRAP)
            val wrapper = keystore.getKey(ALIAS, null) as SecretKey? ?: error("the Shelf key is missing")
            cipher.init(Cipher.DECRYPT_MODE, wrapper, GCMParameterSpec(128, raw, 0, 12))
            return@synchronized cipher.doFinal(raw, 12, raw.size - 12)
        }
        check(DatabaseUtils.queryNumEntries(readableDatabase, "entries") == 0L) { "the Shelf key is missing" }
        val wrapper = (keystore.getKey(ALIAS, null) as SecretKey?) ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build())
            generateKey()
        }
        val key = ByteArray(32).also(SecureRandom()::nextBytes)
        cipher.init(Cipher.ENCRYPT_MODE, wrapper)
        val wrapped = Base64.encodeToString(cipher.iv + cipher.doFinal(key), Base64.NO_WRAP)
        check(prefs.edit().putString("shelf", wrapped).commit()) { "could not save the Shelf key" }
        key
    }

    private companion object { const val ALIAS = "arkly.shelf" }
}
