package com.arkly.next

import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.unit.dp
import java.text.DateFormat
import java.util.Calendar

private val Clock = Regex("\\bat (\\d{1,2})(?:[:.](\\d{2}))?\\s?([ap]m)?\\b", RegexOption.IGNORE_CASE)

// The day and time, filled from the text where it names them; otherwise an hour from now.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReminderPage(text: String, save: (Long) -> Unit) {
    val start = remember {
        val soon = Calendar.getInstance().apply { add(Calendar.HOUR_OF_DAY, 1) }
        val said = Clock.find(text)
        var hour = said?.groupValues?.get(1)?.toInt() ?: soon.get(Calendar.HOUR_OF_DAY)
        val half = said?.groupValues?.get(3)?.lowercase().orEmpty()
        if (half.isNotEmpty()) hour = hour % 12 + if (half == "pm") 12 else 0
        val minute = if (said == null) soon.get(Calendar.MINUTE) else said.groupValues[2].toIntOrNull() ?: 0
        hour.coerceIn(0, 23) to minute.coerceIn(0, 59)
    }
    val time = rememberTimePickerState(start.first, start.second)
    var days by rememberSaveable { mutableIntStateOf(if (text.contains("tomorrow", true)) 1 else 0) }
    val at = Calendar.getInstance().apply {
        add(Calendar.DAY_OF_YEAR, days)
        set(Calendar.HOUR_OF_DAY, time.hour); set(Calendar.MINUTE, time.minute); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
    }.timeInMillis
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { save(at) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(text, maxLines = 3)
        Row(verticalAlignment = Alignment.CenterVertically) {
            TextButton({ days-- }, enabled = days > 0) { Text("−") }
            Text(DateFormat.getDateInstance(DateFormat.FULL).format(at))
            TextButton({ days++ }) { Text("+") }
        }
        TimeInput(time)
        val later = at > System.currentTimeMillis()
        if (!later) Text("That time has passed.", color = MaterialTheme.colorScheme.error)
        Button({ if (Build.VERSION.SDK_INT >= 33) ask.launch(Manifest.permission.POST_NOTIFICATIONS) else save(at) }, enabled = later) { Text("Set reminder") }
        Text("Going back keeps this as a note.", style = MaterialTheme.typography.bodySmall)
    }
}
