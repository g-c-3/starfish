package com.arkly.next

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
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
