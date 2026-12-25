package com.arkly.next

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import com.arkly.next.store.ReleasePage
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

// Update from the app (Decision 820): runs only on a tap, sends nothing but the request.
// By patch where the release has one from the installed build (Decision 891): the new APK is rebuilt from the installed one by
// ArklyPatchCore.java, which checks its SHA-256; any failure falls back to the whole APK.
private const val RELEASE = "https://api.github.com/repos/g-c-3/starfish/releases/tags/native-trial"
private const val PAGE = "https://github.com/g-c-3/starfish/releases/expanded_assets/native-trial" // the same files, without the API's hourly limit

/** [size] and [patchSize] in bytes; [patch] is null when the release has no patch from the installed build. */
private data class Build_(val number: Long, val url: String, val size: Long, val patch: String?, val patchSize: Long)

private class Refused(val code: Int) : Exception("GitHub answered $code")

private fun connect(url: String) = (URL(url).openConnection() as HttpURLConnection).apply {
    connectTimeout = 10000; readTimeout = 30000
    if (responseCode != 200) throw Refused(responseCode)
}

private fun read(url: String) = connect(url).inputStream.bufferedReader().use { it.readText() }

// From the API; when it refuses because the address has used up its hour (Decision 917), from the release page.
private fun files(): List<ReleasePage.Asset> = try {
    val json = JSONObject(read(RELEASE)).getJSONArray("assets")
    (0 until json.length()).map { json.getJSONObject(it) }.map { ReleasePage.Asset(it.getString("name"), it.getString("browser_download_url"), it.optLong("size")) }
} catch (e: Refused) {
    if (e.code != 403 && e.code != 429) throw e
    ReleasePage.assets(read(PAGE))
}

private fun latest(mine: Long): Build_ {
    val assets = files()
    val (number, apk) = assets.mapNotNull { a ->
        Regex("arkly-native-(\\d+)\\.apk").matchEntire(a.name)?.let { it.groupValues[1].toLong() to a }
    }.maxByOrNull { it.first } ?: error("no build published")
    val patch = assets.firstOrNull { it.name == "arkly-native-patch-$mine-to-$number.arkp" }
    return Build_(number, apk.url, apk.size, patch?.url, patch?.size ?: 0L)
}

private fun download(url: String, file: File, size: Long, progress: Progress) {
    progress.start()
    val connection = connect(url)
    val total = connection.contentLength.toLong().takeIf { it > 0 } ?: size // exact, where the release page only rounds
    connection.inputStream.use { from ->
        file.outputStream().use { to ->
            val buffer = ByteArray(64 * 1024)
            var done = 0L
            while (true) {
                val n = from.read(buffer)
                if (n < 0) break
                to.write(buffer, 0, n)
                done += n
                progress.report(done, total)
            }
        }
    }
}

/** The new APK in the cache, by patch when one fits. [say] is told what is happening. */
private suspend fun fetch(context: Context, next: Build_, progress: Progress, say: (String) -> Unit): File {
    val dir = File(context.cacheDir, "update")
    fun fresh() { dir.deleteRecursively(); dir.mkdirs() }
    val out = File(dir, "arkly.apk")
    withContext(Dispatchers.IO) { fresh() }
    val app = context.applicationInfo
    // A split install has no single APK to patch.
    if (next.patch != null && app.splitSourceDirs.isNullOrEmpty()) {
        say("Downloading a small update…")
        val built = try {
            val patch = File(dir, "arkly.arkp")
            withContext(Dispatchers.IO) { download(next.patch, patch, next.patchSize, progress) }
            say("Putting the update together…")
            progress.start()
            coroutineScope {
                val job = async(Dispatchers.IO) { ArklyPatchCore.apply(File(app.sourceDir), patch, out) }
                val part = File(out.path + ".part")
                while (job.isActive) { progress.report(part.length(), next.size); delay(100) }
                job.await() == ArklyPatchCore.OK
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            false
        }
        if (built) return out
        withContext(Dispatchers.IO) { fresh() }
        say("The small update did not work. Downloading the whole app…")
    } else say("Downloading…")
    withContext(Dispatchers.IO) { download(next.url, out, next.size, progress) }
    return out
}

// The same rule as versionName in build.gradle.kts (Decision 914).
private fun versionOf(build: Long) = "${build / 100}.${build / 10 % 10}.${build % 10}"

private fun sizeOf(bytes: Long) = if (bytes < 1_000_000) "${maxOf(1L, (bytes + 500) / 1000)} KB" else "%.1f MB".format(bytes / 1e6)

// Android checks the signature and asks before installing.
private fun install(context: Context, file: File) {
    if (Build.VERSION.SDK_INT >= 26 && !context.packageManager.canRequestPackageInstalls()) {
        context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")))
        return
    }
    if (Build.VERSION.SDK_INT >= 34) {
        // Off the screen's thread: the whole APK is copied into the session.
        thread { runCatching { SessionInstall.start(context, file) }.onFailure { SessionInstall.failed = "Could not install: ${it.message}" } }
        return
    }
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
    context.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
}

@Composable
fun UpdateSection() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val info = remember { context.packageManager.getPackageInfo(context.packageName, 0) }
    @Suppress("DEPRECATION") val mine = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()
    var status by remember { mutableStateOf("") }
    var found by remember { mutableStateOf<Build_?>(null) }
    var ready by remember { mutableStateOf<File?>(null) }
    var busy by remember { mutableStateOf(false) }
    var downloading by remember { mutableStateOf(false) }
    val progress = remember { Progress() }
    fun run(label: String, work: suspend () -> Unit) {
        busy = true; status = label
        scope.launch {
            try { work() } catch (e: Exception) { status = "Could not update: ${e.message}" }
            busy = false; downloading = false
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Version ${info.versionName}", style = MaterialTheme.typography.titleMedium)
        Button(enabled = !busy, onClick = {
            val file = ready
            val next = found
            when {
                file != null -> try { install(context, file) } catch (e: Exception) { status = "Could not install: ${e.message}" }
                next != null -> run("Downloading…") {
                    downloading = true
                    val got = fetch(context, next, progress) { status = it }
                    ready = got; status = "Downloaded"; install(context, got)
                }
                else -> run("Checking…") {
                    val newest = withContext(Dispatchers.IO) { latest(mine) }
                    if (newest.number > mine) { found = newest; status = "Version ${versionOf(newest.number)} is available (${sizeOf(if (newest.patch != null) newest.patchSize else newest.size)})" } else status = "You have the newest version"
                }
            }
        }) { Text(if (ready != null) "Install" else if (found != null) "Download and install" else "Check for updates") }
        if (status.isNotEmpty()) Text(status, color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (SessionInstall.failed.isNotEmpty()) Text(SessionInstall.failed, color = MaterialTheme.colorScheme.error)
        if (downloading) ProgressLine(progress)
        Text("Checks GitHub only when you tap. Nothing about you is sent.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
