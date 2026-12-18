package com.arkly.next

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

/** Settings > Reminder sound (Decision 837): applies to every reminder made here. */
@Composable
fun SoundSettings() {
    val context = LocalContext.current.applicationContext
    var s by remember { mutableStateOf(ReminderSound.setting(context)) }
    fun set(next: SoundSetting) { s = next; ReminderSound.save(context, next) }
    Column {
        Text("Reminder sound", style = MaterialTheme.typography.titleMedium)
        SoundMode.entries.forEach { m ->
            Row(Modifier.fillMaxWidth().selectable(s.mode == m) { set(SoundSetting(m, s.vibrate, s.rise)) }.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                RadioButton(s.mode == m, null)
                Text(m.text, Modifier.padding(start = 12.dp))
            }
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("Vibrate", Modifier.weight(1f))
            Switch(s.vibrate, { set(SoundSetting(s.mode, it, s.rise)) })
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("Rising volume (alarm tone)", Modifier.weight(1f))
            Switch(s.rise, { set(SoundSetting(s.mode, s.vibrate, it)) }, enabled = s.mode == SoundMode.Alarm)
        }
        Text("The alarm tone plays on the alarm volume for up to a minute. Snooze, Done or opening the app stops it.", style = MaterialTheme.typography.bodySmall)
    }
}
