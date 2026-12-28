@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.arkly.next

import android.app.Activity
import android.app.NotificationManager
import android.os.Build
import android.provider.Settings
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.core.app.NotificationManagerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import com.arkly.next.store.Store
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Settings > Reminder sound (Decisions 837, 904): for every reminder that has no setting of its own. */
@Composable
fun SoundSettings(store: Store) {
    val context = LocalContext.current.applicationContext
    var s by remember { mutableStateOf(ReminderSound.setting(context)) }
    Column {
        Text("Reminder sound", style = MaterialTheme.typography.titleMedium)
        SoundChoice(store, s) { s = it; ReminderSound.save(context, it) }
        AlarmScreenChecks()
    }
}

// What the phone has to allow for a reminder to show its screen; read again on return from Android's settings.
@Composable
private fun AlarmScreenChecks() {
    val context = LocalContext.current
    var seen by remember { mutableIntStateOf(0) }
    val owner = context as? ComponentActivity
    DisposableEffect(owner) {
        val watch = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) seen++ }
        owner?.lifecycle?.addObserver(watch)
        onDispose { owner?.lifecycle?.removeObserver(watch) }
    }
    val own = Uri.parse("package:${context.packageName}")
    val manager = context.getSystemService(NotificationManager::class.java)
    key(seen) {
        Column(Modifier.padding(top = 12.dp)) {
            Text("Screen when a reminder rings", style = MaterialTheme.typography.titleSmall)
            Allowed("Notifications", NotificationManagerCompat.from(context).areNotificationsEnabled(),
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
            if (Build.VERSION.SDK_INT >= 34) Allowed("Full-screen alarms", manager.canUseFullScreenIntent(), Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, own))
            Allowed("Show over other apps", Settings.canDrawOverlays(context), Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, own))
        }
    }
}

@Composable
private fun Allowed(name: String, on: Boolean, ask: Intent) {
    val context = LocalContext.current
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text("$name: ${if (on) "allowed" else "off"}", Modifier.weight(1f))
        if (!on) OutlinedButton({ runCatching { context.startActivity(ask) } }) { Text("Allow") }
    }
}

/** A step inside a reminder's page: its sound, then Done returns to the form (as Decision 895). */
@Composable
fun SoundStep(open: Boolean, close: () -> Unit, sound: @Composable () -> Unit, form: @Composable () -> Unit) {
    val density = LocalDensity.current
    BackHandler(open, close)
    AnimatedContent(open, transitionSpec = { pageMotion(targetState, density) }, label = "sound") { showing ->
        if (showing) Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            sound()
            Button(close) { Text("Done") }
        } else form()
    }
}

/** One reminder's sound: that of all reminders, or its own ([own] not null). */
@Composable
fun OwnSound(store: Store, own: SoundSetting?, change: (SoundSetting?) -> Unit) {
    val context = LocalContext.current.applicationContext
    Column {
        Text("Sound for this reminder", style = MaterialTheme.typography.titleMedium)
        Toggle("Same as all reminders", own == null) { change(if (it) null else ReminderSound.setting(context)) }
        if (own != null) SoundChoice(store, own, change)
    }
}

fun soundLine(own: SoundSetting?) = "Sound: " + (own?.mode?.text ?: "same as all reminders")

@Composable
private fun Toggle(text: String, on: Boolean, enabled: Boolean = true, set: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(text, Modifier.weight(1f))
        Switch(on, set, enabled = enabled)
    }
}

// The phone's own list of sounds, which plays each as it is tapped.
private fun picker(s: SoundSetting): Intent {
    val type = if (s.mode == SoundMode.Alarm) RingtoneManager.TYPE_ALARM else RingtoneManager.TYPE_NOTIFICATION
    val usual = RingtoneManager.getDefaultUri(type)
    return Intent(RingtoneManager.ACTION_RINGTONE_PICKER)
        .putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, type)
        .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false)
        .putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true)
        .putExtra(RingtoneManager.EXTRA_RINGTONE_DEFAULT_URI, usual)
        .putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, if (s.uri.isEmpty()) usual else Uri.parse(s.uri))
}

private fun fileName(context: Context, uri: Uri): String = runCatching {
    context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
}.getOrNull() ?: "Audio file"

@Composable
fun SoundChoice(store: Store, s: SoundSetting, change: (SoundSetting) -> Unit) {
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    var audio by remember { mutableStateOf<String?>(null) } // the kept file's name; null when there is none
    var error by remember { mutableStateOf("") }
    var test by remember { mutableStateOf<MediaPlayer?>(null) }
    LaunchedEffect(Unit) { audio = withContext(Dispatchers.IO) { runCatching { ReminderAudio.name(store) }.getOrNull() } }
    fun hush() { test?.let { runCatching { it.release() } }; test = null }
    DisposableEffect(Unit) { onDispose { hush() } }
    LaunchedEffect(test) { if (test != null) { delay(6000); hush() } }
    val now by rememberUpdatedState(s)

    val tone = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        @Suppress("DEPRECATION")
        val uri = result.data?.getParcelableExtra<Uri>(RingtoneManager.EXTRA_RINGTONE_PICKED_URI)
        if (result.resultCode == Activity.RESULT_OK && uri != null) {
            val usual = uri == RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM) || uri == RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            val title = if (usual) "" else runCatching { RingtoneManager.getRingtone(context, uri)?.getTitle(context) }.getOrNull() ?: "Chosen sound"
            change(SoundSetting(now.mode, now.vibrate, now.rise, if (usual) "" else uri.toString(), title))
        }
    }
    val file = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) scope.launch {
            error = ""
            val kept = withContext(Dispatchers.IO) { runCatching { ReminderAudio.keep(context, store, uri, fileName(context, uri)) } }
            kept.fold({ audio = it; change(SoundSetting(SoundMode.Audio, now.vibrate, now.rise)) }, { error = "That file could not be kept. It must be audio of 12 MB or less." })
        }
    }

    Column {
        SoundMode.entries.forEach { m ->
            val pick: () -> Unit = {
                hush()
                if (m == SoundMode.Audio && audio == null) file.launch(arrayOf("audio/*"))
                else if (m != s.mode) change(SoundSetting(m, s.vibrate, s.rise))
            }
            Row(Modifier.fillMaxWidth().selectable(s.mode == m, onClick = pick).padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                RadioButton(s.mode == m, null)
                Text(m.text, Modifier.padding(start = 12.dp))
            }
        }
        if (s.mode == SoundMode.Alarm || s.mode == SoundMode.Notification) FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(s.title.ifEmpty { "Phone default" }, Modifier.align(Alignment.CenterVertically).padding(end = 8.dp))
            OutlinedButton({ hush(); runCatching { tone.launch(picker(s)) }.onFailure { error = "This phone has no sound list to open." } }) { Text("Choose tone") }
        }
        if (s.mode == SoundMode.Audio) FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(audio.orEmpty(), Modifier.align(Alignment.CenterVertically).padding(end = 8.dp))
            OutlinedButton({ hush(); file.launch(arrayOf("audio/*")) }) { Text("Choose file") }
        }
        Toggle("Vibrate", s.vibrate) { change(SoundSetting(s.mode, it, s.rise, s.uri, s.title)) }
        Toggle("Rising volume", s.rise, s.mode == SoundMode.Alarm || s.mode == SoundMode.Audio) { change(SoundSetting(s.mode, s.vibrate, it, s.uri, s.title)) }
        if (s.mode != SoundMode.None) OutlinedButton({
            if (test != null) hush() else scope.launch {
                error = ""
                val made = withContext(Dispatchers.IO) {
                    runCatching {
                        val alarm = s.mode != SoundMode.Notification
                        MediaPlayer().apply {
                            setAudioAttributes(AudioAttributes.Builder().setUsage(if (alarm) AudioAttributes.USAGE_ALARM else AudioAttributes.USAGE_NOTIFICATION)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                            if (s.mode == SoundMode.Audio) {
                                val plain = requireNotNull(ReminderAudio.plain(context, store))
                                plain.inputStream().use { setDataSource(it.fd) }
                                plain.delete() // the player holds it open
                            } else setDataSource(context, if (s.uri.isNotEmpty()) Uri.parse(s.uri)
                                else RingtoneManager.getDefaultUri(if (alarm) RingtoneManager.TYPE_ALARM else RingtoneManager.TYPE_NOTIFICATION))
                            prepare()
                        }
                    }.getOrNull()
                }
                if (made == null) error = "That sound could not be played." else { made.start(); test = made }
            }
        }) { Text(if (test != null) "Stop" else "Test") }
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
        Text("An alarm tone or audio file plays on the alarm volume for up to a minute. A volume key, Snooze, Done or opening the app stops it.", style = MaterialTheme.typography.bodySmall)
    }
}
