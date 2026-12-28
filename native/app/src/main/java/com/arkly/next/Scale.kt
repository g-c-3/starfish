package com.arkly.next

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density

/**
 * For the parts of a screen that have a fixed place (Decision 915): their text grows with the phone's Font size only to 1.3
 * times, so it cannot push anything off the screen. What a person reads in a list that scrolls keeps the full size.
 */
@Composable
fun FixedText(content: @Composable () -> Unit) {
    val now = LocalDensity.current
    CompositionLocalProvider(LocalDensity provides Density(now.density, now.fontScale.coerceAtMost(1.3f)), content = content)
}

/** Whether the screen is short of room: narrow by the Display size, or its text large by the Font size (Decision 958). */
@Composable
fun tightScreen(): Boolean {
    val screen = LocalConfiguration.current
    return screen.screenWidthDp < 340 || screen.fontScale > 1.15f
}

/** A field with its buttons beside it; short of room, under it. */
@Composable
fun FieldLine(field: @Composable (Modifier) -> Unit, buttons: @Composable () -> Unit) {
    if (tightScreen()) Column {
        field(Modifier.fillMaxWidth())
        Row { buttons() }
    } else Row(verticalAlignment = Alignment.CenterVertically) {
        field(Modifier.weight(1f))
        buttons()
    }
}
