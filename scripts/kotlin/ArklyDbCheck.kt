package __PACKAGE__

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import net.sqlcipher.database.SQLiteDatabase
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream

// Kotlin's first look at the database (Phase 173 step 2, Decision 993): opened read-only beside the plugin, which stays its only
// writer. Same file and same stored key as the plugin uses. The page compares the report with its own (src/js/dbcheck.js).
// The plugin drops ".db" from the page's name (db.js DB_NAME) and adds "SQLite.db".
internal const val ARKLY_DB_FILE = "arklySQLite.db"

private fun encrypted(file: File): Boolean {
    val head = ByteArray(16)
    FileInputStream(file).use { check(it.read(head) == 16) { "the database file is too short" } }
    return String(head, Charsets.US_ASCII) != "SQLite format 3\u0000"
}

internal fun arklyStoredKey(context: Context): String {
    val master = MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build()
    val prefs = EncryptedSharedPreferences.create(
        context, "sqlite_encrypted_shared_prefs", master,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )
    return prefs.getString("secret", "").orEmpty().also { check(it.isNotEmpty()) { "no stored key" } }
}

private fun SQLiteDatabase.number(sql: String): Long =
    rawQuery(sql, emptyArray<String>()).use { check(it.moveToFirst()); it.getLong(0) }

/** {"encrypted":…,"tables":{name: rows},"fts":rows,"text":characters} */
fun arklyDbReport(context: Context): String {
    val file = context.getDatabasePath(ARKLY_DB_FILE)
    check(file.exists()) { "no database file" }
    val locked = encrypted(file)
    SQLiteDatabase.loadLibs(context)
    val db = SQLiteDatabase.openDatabase(file.absolutePath, if (locked) arklyStoredKey(context) else "", null, SQLiteDatabase.OPEN_READONLY)
    try {
        val names = ArrayList<String>()
        db.rawQuery("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'entries_fts%'", emptyArray<String>())
            .use { while (it.moveToNext()) names.add(it.getString(0)) }
        val tables = JSONObject()
        for (name in names) tables.put(name, db.number("SELECT COUNT(*) FROM \"$name\""))
        return JSONObject()
            .put("encrypted", locked)
            .put("tables", tables)
            .put("fts", db.number("SELECT COUNT(*) FROM entries_fts"))
            .put("text", db.number("SELECT COALESCE(SUM(LENGTH(COALESCE(label,'')) + LENGTH(COALESCE(body_text,''))), 0) FROM entries"))
            .toString()
    } finally {
        db.close()
    }
}
