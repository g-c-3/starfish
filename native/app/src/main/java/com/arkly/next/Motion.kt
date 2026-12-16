package com.arkly.next

import androidx.compose.animation.*
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.tween
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp

// The one page motion (Decisions 385 to 397): the old page leaves in 170 ms over 44 px, the new one arrives after 110 ms in 300 ms.
private val Land = CubicBezierEasing(0.16f, 1f, 0.3f, 1f)
private val Leave = CubicBezierEasing(0.4f, 0f, 1f, 1f)

fun pageMotion(forward: Boolean, density: Density): ContentTransform {
    val px = with(density) { 44.dp.roundToPx() } * if (forward) 1 else -1
    val enter = slideInHorizontally(tween(300, 110, Land)) { px } + fadeIn(tween(300, 110))
    val exit = slideOutHorizontally(tween(170, 0, Leave)) { -px } + fadeOut(tween(100))
    return ContentTransform(enter, exit, sizeTransform = SizeTransform(clip = false))
}
