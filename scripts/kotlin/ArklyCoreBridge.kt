package __PACKAGE__

import android.content.Context
import android.os.Environment
import android.util.Base64
import android.webkit.JavascriptInterface
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.Semaphore
import java.util.concurrent.atomic.AtomicInteger

// window.ArklyCore: the app's Kotlin part (Phase 173). The file engine (Decision 989), called by src/js/nativefiles.js.
// It is given one file's key at a time, never the master or Vault key, and writes only into files/.
// Calls that write answer "ok:<value>" or "err:<reason>". A rewrite runs on its own thread and is polled.
class ArklyCoreBridge(private val context: Context) {
    private val root: File = context.filesDir
    private val ids = AtomicInteger()
    private val writers = ConcurrentHashMap<Int, Writing>()
    // Encrypts and writes what append() is given while the page prepares the next piece.
    private val pen = Executors.newSingleThreadExecutor()
    private val jobs = ConcurrentHashMap<Int, Job>()
    private val worker = Executors.newSingleThreadExecutor()
    private val stored = Regex("files/[0-9a-f]{32}")

    private class Writing(val file: ArklyFileWriter) {
        val room = Semaphore(3) // pieces waiting: a fast page is held here, not filling memory
        @Volatile var failed: String? = null
    }

    private fun open(id: Int) = checkNotNull(writers[id]) { "no such file" }.also { w -> w.failed?.let { error(it) } }

    // After this, everything queued has been written.
    private fun drain() { pen.submit {}.get() }

    private class Job {
        @Volatile var part = 0.0
        @Volatile var done = false
        @Volatile var error: String? = null
        @Volatile var source = false
        @Volatile var result: String? = null
    }

    private fun target(path: String): File {
        require(stored.matches(path)) { "not a stored file" }
        return File(root, path)
    }

    // A source may be an older plain file with another name; never outside the app's folder.
    private fun source(path: String): File {
        val file = File(root, path).canonicalFile
        require(file.path.startsWith(root.canonicalPath + File.separator)) { "not a stored file" }
        return file
    }

    private fun key(text: String): ByteArray? = if (text.isEmpty()) null else Base64.decode(text, Base64.NO_WRAP)

    private fun answer(work: () -> Any): String =
        try { "ok:${work()}" } catch (e: Throwable) { "err:${e.message ?: e.javaClass.simpleName}" }

    @JavascriptInterface
    fun version(): Int = 2

    @JavascriptInterface
    fun begin(path: String, level: Int, fileKey: String, chunkSize: Int): String = answer {
        val id = ids.incrementAndGet()
        writers[id] = Writing(ArklyFileWriter(target(path), level, key(fileKey), chunkSize))
        id
    }

    // A failure is told at the next call for the same file.
    @JavascriptInterface
    fun append(id: Int, data: String): String = answer {
        val w = open(id)
        val bytes = Base64.decode(data, Base64.NO_WRAP)
        w.room.acquire()
        pen.execute {
            try {
                if (w.failed == null) w.file.append(bytes)
            } catch (e: Throwable) {
                w.failed = e.message ?: e.javaClass.simpleName
            } finally {
                w.room.release()
            }
        }
        ""
    }

    @JavascriptInterface
    fun finish(id: Int): String = answer {
        drain()
        open(id).file.finish()
        writers.remove(id)
        ""
    }

    @JavascriptInterface
    fun abort(id: Int) {
        val w = writers.remove(id) ?: return
        drain()
        w.file.abort()
    }

    @JavascriptInterface
    fun rewrite(from: String, fromKey: String, to: String, level: Int, toKey: String, chunkSize: Int): Int {
        val id = ids.incrementAndGet()
        val job = Job()
        jobs[id] = job
        worker.execute {
            try {
                rewriteArklyFile(source(from), key(fromKey), target(to), level, key(toKey), chunkSize) { job.part = it }
            } catch (e: Throwable) {
                job.source = e is ArklySourceException
                job.error = e.message ?: e.javaClass.simpleName
            }
            job.done = true
        }
        return id
    }

    // The database as Kotlin reads it, for the page to compare. Polled like a rewrite.
    @JavascriptInterface
    fun dbReport(): Int {
        val id = ids.incrementAndGet()
        val job = Job()
        jobs[id] = job
        worker.execute {
            try { job.result = arklyDbReport(context) } catch (e: Throwable) { job.error = e.message ?: e.javaClass.simpleName }
            job.done = true
        }
        return id
    }

    // Opens a backup in Documents/Arkly with its passkey and reads all of it (Decision 996). Polled like a rewrite.
    @JavascriptInterface
    fun checkBackup(name: String, passkey: String): Int {
        val id = ids.incrementAndGet()
        val job = Job()
        jobs[id] = job
        worker.execute {
            try {
                require(Regex("[A-Za-z0-9_-]+\\.dz").matches(name)) { "not a backup name" }
                @Suppress("DEPRECATION") // where the Filesystem plugin writes Documents
                val folder = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), "Arkly")
                val r = checkArklyBackup(File(folder, name), passkey.toCharArray(), { Base64.decode(it, Base64.NO_WRAP) }) { job.part = it }
                job.result = JSONObject().put("entries", r.entries).put("files", r.files).put("skipped", r.skipped).toString()
            } catch (e: Throwable) {
                job.error = e.message ?: e.javaClass.simpleName
            }
            job.done = true
        }
        return id
    }

    @JavascriptInterface
    fun state(id: Int): String {
        val job = jobs[id] ?: return JSONObject().put("done", true).put("error", "no such job").toString()
        val done = job.done
        if (done) jobs.remove(id)
        return JSONObject().put("p", job.part).put("done", done).put("error", job.error ?: JSONObject.NULL).put("source", job.source).put("r", job.result ?: JSONObject.NULL).toString()
    }
}
