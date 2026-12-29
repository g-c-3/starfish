package com.arkly.next

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.arkly.next.store.ClockKit
import com.arkly.next.store.RepeatKit
import com.arkly.next.store.Store
import java.text.DateFormat
import java.util.Calendar

/** The day, time and repeat of a reminder, as picked on screen. */
@OptIn(ExperimentalMaterial3Api::class)
class WhenState(val picker: TimePickerState, dayState: MutableIntState, repeatState: MutableState<String?>, val minDays: Int) {
    var days by dayState
    var repeat by repeatState
    fun at(): Long = Calendar.getInstance().apply {
        add(Calendar.DAY_OF_YEAR, days)
        set(Calendar.HOUR_OF_DAY, picker.hour); set(Calendar.MINUTE, picker.minute); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
    }.timeInMillis
    /** A repeating reminder may start in the past (src/js/app.js); a one-off must be ahead. */
    fun valid() = repeat != null || at() > System.currentTimeMillis()
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun rememberWhen(hour: Int, minute: Int, startDays: Int, startRepeat: String?): WhenState {
    val time = rememberTimePickerState(hour, minute)
    val days = rememberSaveable { mutableIntStateOf(startDays) }
    val repeat = rememberSaveable { mutableStateOf(startRepeat) }
    return remember { WhenState(time, days, repeat, minOf(0, startDays)) }
}

/** Whole days from today to the day of `at`; negative when it is past. */
fun daysFromToday(at: Long): Int {
    fun midnight(t: Long) = Calendar.getInstance().apply { timeInMillis = t; set(Calendar.HOUR_OF_DAY, 12); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }.timeInMillis
    return Math.round((midnight(at) - midnight(System.currentTimeMillis())) / 86_400_000.0).toInt()
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WhenFields(w: WhenState, warn: Boolean = true, centered: Boolean = true) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp), horizontalAlignment = if (centered) Alignment.CenterHorizontally else Alignment.Start) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            DayStepper(w.days, w.minDays, DateFormat.FULL, { w.days = it })
        }
        TimeInput(w.picker)
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(w.repeat == null, { w.repeat = null }, { Text("Once") })
            RepeatKit.RULES.forEach { (rule, name) -> FilterChip(w.repeat == rule, { w.repeat = rule }, { Text(name) }) }
        }
        if (warn && !w.valid()) Text("That time has passed.", color = MaterialTheme.colorScheme.error)
    }
}

// The title, then the day and time, filled from the text where it names them; otherwise an hour from now (Decision 972).
@Composable
fun ReminderPage(store: Store, text: String, change: (String) -> Unit, note: Boolean = true, save: (Long, String?, SoundSetting?) -> Unit) {
    val start = remember {
        val now = System.currentTimeMillis()
        ClockKit.find(text, now) ?: Calendar.getInstance().apply { timeInMillis = now; add(Calendar.HOUR_OF_DAY, 1) }.let { soon ->
            // Nothing said: an hour from now, which may be tomorrow.
            ClockKit.Said(soon.get(Calendar.HOUR_OF_DAY), soon.get(Calendar.MINUTE), if (text.contains("tomorrow", true)) 1 else daysFromToday(soon.timeInMillis))
        }
    }
    val w = rememberWhen(start.hour, start.minute, start.days, null)
    var own by remember { mutableStateOf<SoundSetting?>(null) } // null: as all reminders
    var sounds by rememberSaveable { mutableStateOf(false) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { save(w.at(), w.repeat, own) }
    SoundStep(sounds, { sounds = false }, { OwnSound(store, own) { own = it } }) {
    Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        OutlinedTextField(text, change, Modifier.fillMaxWidth(), label = { Text("Title") }, maxLines = 4, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        WhenFields(w)
        OutlinedButton({ sounds = true }) { Text(soundLine(own)) }
        Button({ if (Build.VERSION.SDK_INT >= 33) ask.launch(Manifest.permission.POST_NOTIFICATIONS) else save(w.at(), w.repeat, own) }, enabled = w.valid() && text.isNotBlank()) { Text("Set reminder") }
        if (note) Text("Going back keeps this as a note.", style = MaterialTheme.typography.bodySmall)
    }
    }
}
