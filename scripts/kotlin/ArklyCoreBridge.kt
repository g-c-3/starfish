package __PACKAGE__

import android.content.Context
import android.util.Base64
import android.webkit.JavascriptInterface
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

// window.ArklyCore: the app's Kotlin part (Phase 173). The file engine (Decision 989), called by src/js/nativefiles.js.
// It is given one file's key at a time, never the master or Vault key, and writes only into files/.
// Calls that write answer "ok:<value>" or "err:<reason>". A rewrite runs on its own thread and is polled.
class ArklyCoreBridge(context: Context) {
    private val root: File = context.filesDir
    private val ids = AtomicInteger()
    private val writers = ConcurrentHashMap<Int, ArklyFileWriter>()
    private val jobs = ConcurrentHashMap<Int, Job>()
    private val worker = Executors.newSingleThreadExecutor()
    private val stored = Regex("files/[0-9a-f]{32}")

    private class Job {
        @Volatile var part = 0.0
        @Volatile var done = false
        @Volatile var error: String? = null
        @Volatile var source = false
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
        writers[id] = ArklyFileWriter(target(path), level, key(fileKey), chunkSize)
        id
    }

    @JavascriptInterface
    fun append(id: Int, data: String): String = answer {
        checkNotNull(writers[id]) { "no such file" }.append(Base64.decode(data, Base64.NO_WRAP))
        ""
    }

    @JavascriptInterface
    fun finish(id: Int): String = answer {
        checkNotNull(writers[id]) { "no such file" }.finish()
        writers.remove(id)
        ""
    }

    @JavascriptInterface
    fun abort(id: Int) { writers.remove(id)?.abort() }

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

    @JavascriptInterface
    fun state(id: Int): String {
        val job = jobs[id] ?: return JSONObject().put("done", true).put("error", "no such job").toString()
        val done = job.done
        if (done) jobs.remove(id)
        return JSONObject().put("p", job.part).put("done", done).put("error", job.error ?: JSONObject.NULL).put("source", job.source).toString()
    }
}
