// Runs BackupReader on the JVM against backup-fixtures.mjs output. Argument: the fixture folder.
import com.arkly.next.backup.*
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File

fun main(args: Array<String>) {
    val pass = "pässkey ₹ 123"
    var failed = 0
    fun check(name: String, ok: Boolean) { println("${if (ok) "ok  " else "FAIL"} $name"); if (!ok) failed++ }
    fun file(n: String) = File(args[0], n)
    for (name in listOf("v2.dz", "v1.dz")) {
        val bytes = ByteArrayOutputStream()
        val entries = mutableListOf<JSONObject>()
        val start = System.currentTimeMillis()
        val count = BackupReader.read({ file(name).inputStream() }, pass, object : BackupSink {
            override fun entry(entry: JSONObject, hasFile: Boolean) = if (hasFile) bytes else null
            override fun entryDone(entry: JSONObject) { entries.add(entry) }
        })
        println("$name read in ${System.currentTimeMillis() - start} ms")
        val data = bytes.toByteArray()
        check("$name entries", count == 2 && entries.map { it.getString("id") } == listOf("a", "b"))
        check("$name text", entries[0].getString("label") == "Note ₹" && entries[0].getString("body_text") == "line\nnext")
        check("$name file bytes", data.size == 3 * 1024 * 1024 + 5 && data.indices.all { data[it] == (it % 251).toByte() })
        if (name == "v2.dz") check("v2 long body", entries[0].getString("encrypted_body").length == 2 * 1024 * 1024 + 7)
        check("$name hint", BackupReader.hint { file(name).inputStream() } == "h")
    }
    fun fails(name: String, key: String, reason: BackupError.Reason) = check("$name -> $reason",
        try { BackupReader.read({ file(name).inputStream() }, key, object : BackupSink {}); false }
        catch (e: BackupError) { e.reason == reason })
    fails("v2.dz", "wrong", BackupError.Reason.WRONG_PASSKEY)
    fails("v1.dz", "wrong", BackupError.Reason.WRONG_PASSKEY)
    fails("v2-cut.dz", pass, BackupError.Reason.DAMAGED)
    fails("v2-swapped.dz", pass, BackupError.Reason.DAMAGED)
    file("junk.dz").writeText("not a backup")
    fails("junk.dz", pass, BackupError.Reason.NOT_A_BACKUP)
    if (failed > 0) kotlin.system.exitProcess(1)
}
