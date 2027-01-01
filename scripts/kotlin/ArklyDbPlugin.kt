package __PACKAGE__

import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import net.sqlcipher.Cursor
import net.sqlcipher.database.SQLiteDatabase
import org.json.JSONArray
import org.json.JSONObject

// The app's database (Decision 994): the same file and key as before, now opened only here. The page's SQL comes through
// src/js/dbkotlin.js. It behaves as the database plugin did: foreign keys on, every write in a transaction, values bound by
// their type. Capacitor runs these methods one at a time, off the screen's thread.
@CapacitorPlugin(name = "ArklyDb")
class ArklyDbPlugin : Plugin() {
    private var db: SQLiteDatabase? = null

    private fun open(): SQLiteDatabase = checkNotNull(db) { "database not open" }

    private fun answer(call: PluginCall, work: () -> JSObject) {
        try { call.resolve(work()) } catch (e: Throwable) { call.reject(e.message ?: e.javaClass.simpleName) }
    }

    private fun values(list: JSONArray?): Array<Any?> =
        Array(list?.length() ?: 0) { i -> list!!.get(i).takeUnless { it === JSONObject.NULL } }

    private fun inTransaction(work: (SQLiteDatabase) -> Unit) {
        val d = open()
        d.beginTransaction()
        try {
            work(d)
            d.setTransactionSuccessful()
        } finally {
            d.endTransaction()
        }
    }

    @PluginMethod
    fun open(call: PluginCall) = answer(call) {
        db?.close()
        db = null
        val file = context.getDatabasePath(ARKLY_DB_FILE)
        file.parentFile?.mkdirs()
        SQLiteDatabase.loadLibs(context)
        val key = if (call.getBoolean("encrypted", false) == true) arklyStoredKey(context) else ""
        val d = SQLiteDatabase.openOrCreateDatabase(file, key, null)
        try {
            d.setForeignKeyConstraintsEnabled(true)
            val version = call.getInt("version", 1) ?: 1
            if (d.version < version) d.version = version
        } catch (e: Throwable) {
            d.close()
            throw e
        }
        db = d
        JSObject()
    }

    @PluginMethod
    fun query(call: PluginCall) = answer(call) {
        val rows = JSArray()
        open().rawQuery(call.getString("statement")!!, values(call.getArray("values"))).use { c ->
            while (c.moveToNext()) {
                val row = JSObject()
                for (i in 0 until c.columnCount) {
                    val name = c.getColumnName(i)
                    if (row.has(name)) continue // the first of two columns with one name, as before
                    val value: Any = when (c.getType(i)) {
                        Cursor.FIELD_TYPE_STRING -> c.getString(i)
                        Cursor.FIELD_TYPE_INTEGER -> c.getLong(i)
                        Cursor.FIELD_TYPE_FLOAT -> c.getDouble(i)
                        Cursor.FIELD_TYPE_BLOB -> JSArray().also { a -> c.getBlob(i).forEach { a.put(it.toInt()) } }
                        else -> JSONObject.NULL
                    }
                    row.put(name, value)
                }
                rows.put(row)
            }
        }
        JSObject().put("values", rows)
    }

    @PluginMethod
    fun run(call: PluginCall) = answer(call) {
        val statement = call.getString("statement")!!
        val bound = values(call.getArray("values"))
        inTransaction { it.execSQL(statement, bound) }
        JSObject()
    }

    @PluginMethod
    fun execute(call: PluginCall) = answer(call) {
        val statements = call.getArray("statements")!!
        inTransaction { d -> for (i in 0 until statements.length()) d.execSQL(statements.getString(i)) }
        JSObject()
    }

    @PluginMethod
    fun close(call: PluginCall) = answer(call) {
        db?.close()
        db = null
        JSObject()
    }
}
