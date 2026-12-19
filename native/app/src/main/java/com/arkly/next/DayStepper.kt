package com.arkly.next

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.arkly.next.store.DayKit
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.text.DateFormat

// One way to choose a day (Decision 853): − and + move a day, move faster the longer they are held, and a tap on the date opens a calendar.
// [days] counts from today; nothing before [min] can be chosen.
@Composable
fun DayStepper(days: Int, min: Int, style: Int, onChange: (Int) -> Unit, modifier: Modifier = Modifier) {
    var picking by remember { mutableStateOf(false) }
    val now = remember { System.currentTimeMillis() }
    val latest by rememberUpdatedState(days)
    val change by rememberUpdatedState(onChange)
    val step = { by: Int -> change(maxOf(min, latest + by)) }
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        HoldButton("−", "Earlier day", days > min) { step(-it) }
        Text(DateFormat.getDateInstance(style).format(java.util.Calendar.getInstance().apply { timeInMillis = now; add(java.util.Calendar.DAY_OF_YEAR, days) }.time),
            Modifier.clickable(onClickLabel = "Pick a date") { picking = true }.padding(horizontal = 12.dp, vertical = 10.dp), style = MaterialTheme.typography.titleSmall)
        HoldButton("+", "Later day", true) { step(it) }
    }
    if (picking) DayPickerDialog(days, min, { picked -> onChange(picked); picking = false }, { picking = false })
}

/** The system calendar on a day; days before [min] (from today) cannot be picked. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DayPickerDialog(days: Int, min: Int, onPick: (Int) -> Unit, onClose: () -> Unit) {
    val now = remember { System.currentTimeMillis() }
    val low = DayKit.utcOfDay(min, now)
    val state = rememberDatePickerState(initialSelectedDateMillis = DayKit.utcOfDay(days, now), selectableDates = object : SelectableDates {
        override fun isSelectableDate(utcTimeMillis: Long) = utcTimeMillis >= low
    })
    DatePickerDialog(onClose,
        confirmButton = { TextButton({ state.selectedDateMillis?.let { onPick(maxOf(min, DayKit.offsetOfUtc(it, now))) }; onClose() }) { Text("OK") } },
        dismissButton = { TextButton(onClose) { Text("Cancel") } }) { DatePicker(state) }
}

// Presses once at once; held, it repeats and speeds up (1 day, then 7, then 30 a repeat).
@Composable
private fun HoldButton(label: String, description: String, enabled: Boolean, step: (Int) -> Unit) {
    val on by rememberUpdatedState(enabled)
    val move by rememberUpdatedState(step)
    val colors = MaterialTheme.colorScheme
    Box(Modifier.size(40.dp).clip(CircleShape).background(if (enabled) colors.secondaryContainer else colors.onSurface.copy(alpha = 0.12f))
        .semantics { role = Role.Button; contentDescription = description; onClick { if (on) move(1); true } }
        .pointerInput(Unit) {
            detectTapGestures(onPress = {
                if (!on) return@detectTapGestures
                move(1)
                coroutineScope {
                    val repeat = launch {
                        delay(350)
                        var n = 0
                        while (on) { move(DayKit.held(n)); n++; delay(110) }
                    }
                    tryAwaitRelease()
                    repeat.cancel()
                }
            })
        }, contentAlignment = Alignment.Center) {
        Text(label, color = if (enabled) colors.onSecondaryContainer else colors.onSurface.copy(alpha = 0.38f))
    }
}
