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
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

// Update from the app (Decision 820): runs only on a tap, sends nothing but the request.
private const val RELEASE = "https://api.github.com/repos/g-c-3/starfish/releases/tags/native-trial"

private data class Build_(val number: Long, val url: String)

private fun connect(url: String) = (URL(url).openConnection() as HttpURLConnection).apply {
    connectTimeout = 10000; readTimeout = 30000
    if (responseCode != 200) error("GitHub answered $responseCode")
}

private fun latest(): Build_ {
    val assets = JSONObject(connect(RELEASE).inputStream.bufferedReader().use { it.readText() }).getJSONArray("assets")
    return (0 until assets.length()).mapNotNull { i ->
        val a = assets.getJSONObject(i)
        Regex("arkly-native-(\\d+)\\.apk").matchEntire(a.getString("name"))?.let { Build_(it.groupValues[1].toLong(), a.getString("browser_download_url")) }
    }.maxByOrNull { it.number } ?: error("no build published")
}

private fun download(context: Context, url: String): File {
    val file = File(context.cacheDir, "update/arkly.apk").apply { parentFile?.mkdirs() }
    connect(url).inputStream.use { from -> file.outputStream().use { from.copyTo(it) } }
    return file
}

// Android checks the signature and asks before installing.
private fun install(context: Context, file: File) {
    if (Build.VERSION.SDK_INT >= 26 && !context.packageManager.canRequestPackageInstalls()) {
        context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}")))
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
    fun run(label: String, work: suspend () -> Unit) {
        busy = true; status = label
        scope.launch {
            try { work() } catch (e: Exception) { status = "Could not update: ${e.message}" }
            busy = false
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
                    val got = withContext(Dispatchers.IO) { download(context, next.url) }
                    ready = got; status = "Downloaded"; install(context, got)
                }
                else -> run("Checking…") {
                    val newest = withContext(Dispatchers.IO) { latest() }
                    if (newest.number > mine) { found = newest; status = "Version 0.${newest.number} is available" } else status = "You have the newest version"
                }
            }
        }) { Text(if (ready != null) "Install" else if (found != null) "Download and install" else "Check for updates") }
        if (status.isNotEmpty()) Text(status, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text("Checks GitHub only when you tap. Nothing about you is sent.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
