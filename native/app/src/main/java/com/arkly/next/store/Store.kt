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
import java.io.OutputStream
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

// The Shelf's storage (Decision 827). Each entry is its whole JSON, sealed, so no field is lost or left readable.
// Only the random id is in the clear. File calls block: use a background thread.
class Store(context: Context) : SQLiteOpenHelper(context.applicationContext, "shelf.db", null, 1) {
    private val app = context.applicationContext
    private val files = File(app.filesDir, "shelf").apply { mkdirs() }
    private val prefs = app.getSharedPreferences("keys", Context.MODE_PRIVATE)
    private var cached: Seal? = null

    /** The Shelf's level (Decision 818): 0 Off, 1 Good, 2 Super, 3 Supreme. */
    val level: Int get() = prefs.getInt("level", 1)
    private val moving: Boolean get() = prefs.getBoolean("moving", false)
    /** A change of level has not finished converting what is stored. */
    val unfinished: Boolean get() = moving

    // Unsealed data is accepted while the level is Off or a change of level is unfinished.
    private fun seal(): Seal = cached ?: synchronized(Store::class.java) {
        val second = if (level >= 2 || prefs.contains("shelf2")) dataKey("shelf2") else null
        Seal(dataKey("shelf"), second, level, level == 0 || moving).also { cached = it }
    }

    /** Held by anything that writes or reads across the whole store, so a change of level cannot run beside it. */
    fun <T> alone(work: () -> T): T = lock.withLock(work)

    // The target is recorded first: entries and files of mixed levels all open, and an interrupted change is finished later.
    fun changeLevel(to: Int, report: (Long, Long) -> Unit = { _, _ -> }): Unit = alone {
        require(to in 0..3)
        if (to >= 2) dataKey("shelf2") // made and saved before anything depends on it
        check(prefs.edit().putInt("level", to).putBoolean("moving", true).commit()) { "could not save the level" }
        cached = null
        finishChange(report)
    }

    fun finishChange(report: (Long, Long) -> Unit = { _, _ -> }): Unit = alone {
        if (moving) {
            // Only files still at another level count towards the progress.
            val todo = files.listFiles().orEmpty().filter { f -> !f.name.endsWith(".part") && f.inputStream().use { it.read(); it.read() } != level }
            val total = todo.sumOf { it.length() }
            var done = 0L
            todo.forEach { f -> seal().reseal(f, f.name) { done += it; report(done, total) } }
            transaction {
                val ids = mutableListOf<String>()
                readableDatabase.rawQuery("SELECT id FROM entries", null).use { while (it.moveToNext()) ids.add(it.getString(0)) }
                ids.forEach { id ->
                    val old = readableDatabase.rawQuery("SELECT data FROM entries WHERE id = ?", arrayOf(id)).use { it.moveToFirst(); it.getBlob(0) }
                    val values = ContentValues()
                    values.put("data", seal().reseal(old, id))
                    writableDatabase.update("entries", values, "id = ?", arrayOf(id))
                }
            }
            check(prefs.edit().putBoolean("moving", false).commit()) { "could not save the level" }
            cached = null
        }
    }

    override fun onCreate(db: SQLiteDatabase) = db.execSQL("CREATE TABLE entries (id TEXT PRIMARY KEY, data BLOB NOT NULL)")
    override fun onUpgrade(db: SQLiteDatabase, from: Int, to: Int) = Unit

    fun put(id: String, entry: JSONObject): Unit = alone {
        val values = ContentValues()
        values.put("id", id)
        values.put("data", seal().seal(entry.toString().toByteArray(Charsets.UTF_8), id))
        writableDatabase.insertWithOnConflict("entries", null, values, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun each(action: (String, JSONObject) -> Unit): Unit = alone {
        readableDatabase.rawQuery("SELECT id, data FROM entries", null).use {
            while (it.moveToNext()) {
                val id = it.getString(0)
                action(id, JSONObject(String(seal().open(it.getBlob(1), id), Charsets.UTF_8)))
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
    fun openFile(name: String): OutputStream = seal().sealingFile(File(files, "$name.part"), name)

    fun keepFile(name: String) = check(File(files, "$name.part").renameTo(File(files, name))) { "could not keep the file" }

    fun get(id: String): JSONObject? = readableDatabase.rawQuery("SELECT data FROM entries WHERE id = ?", arrayOf(id)).use {
        if (it.moveToFirst()) JSONObject(String(seal().open(it.getBlob(0), id), Charsets.UTF_8)) else null
    }

    /** The row only; see forever() in Edit.kt. */
    fun remove(id: String) { writableDatabase.delete("entries", "id = ?", arrayOf(id)) }

    fun has(id: String) = DatabaseUtils.queryNumEntries(readableDatabase, "entries", "id = ?", arrayOf(id)) > 0

    fun readFile(name: String, target: OutputStream) = File(files, name).inputStream().buffered().use { seal().openStream(it, name, target) }

    fun hasFile(name: String) = File(files, name).isFile

    /** The kept files whose names start with [prefix]. */
    fun fileNames(prefix: String) = files.listFiles().orEmpty().map { it.name }.filter { it.startsWith(prefix) && !it.endsWith(".part") }

    fun deleteFile(name: String) {
        File(files, "$name.part").delete()
        File(files, name).delete()
    }

    // A random data key, stored wrapped by a key that stays in the phone's keystore.
    // A key that cannot be read is an error, never replaced: a new one would orphan what is stored.
    private fun dataKey(name: String): ByteArray = synchronized(Store::class.java) {
        val keystore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        val stored = prefs.getString(name, null)
        if (stored != null) {
            val raw = Base64.decode(stored, Base64.NO_WRAP)
            val wrapper = keystore.getKey(ALIAS, null) as SecretKey? ?: error("the Shelf key is missing")
            cipher.init(Cipher.DECRYPT_MODE, wrapper, GCMParameterSpec(128, raw, 0, 12))
            return@synchronized cipher.doFinal(raw, 12, raw.size - 12)
        }
        // With entries stored, a missing key is a loss to report. The second key may be new while nothing uses it.
        val needed = if (name == "shelf") DatabaseUtils.queryNumEntries(readableDatabase, "entries") > 0 else level >= 2
        check(!needed) { "a Shelf key is missing" }
        val wrapper = (keystore.getKey(ALIAS, null) as SecretKey?) ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build())
            generateKey()
        }
        val key = ByteArray(32).also(SecureRandom()::nextBytes)
        cipher.init(Cipher.ENCRYPT_MODE, wrapper)
        val wrapped = Base64.encodeToString(cipher.iv + cipher.doFinal(key), Base64.NO_WRAP)
        check(prefs.edit().putString(name, wrapped).commit()) { "could not save the Shelf key" }
        key
    }

    private companion object {
        const val ALIAS = "arkly.shelf"
        val lock = ReentrantLock()
    }
}
