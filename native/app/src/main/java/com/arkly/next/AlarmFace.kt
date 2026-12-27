package com.arkly.next

import android.provider.Settings
import android.text.format.DateFormat
import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.Date
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.sin
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// What the alarm screen shows (Decision 907): the time, the reminder's title and the current app's swipe track with its swinging
// bell and the lines pulsing outwards (scripts/java/ArklySwipeTrack.java). Nothing moves under reduced motion.
private val Land = CubicBezierEasing(0.16f, 1f, 0.3f, 1f)
// The native green for Snooze, red for Stop (Decision 908).
private val Green = Color(0xFF1F7A58)
private val GreenLine = Color(0xFF4CC794)
private val Red = Color(0xFFE24848)

/** [answer] is told at once; [gone] once the screen has blown away as dust (Decision 940). */
@Composable
fun AlarmFace(title: String, ringing: Boolean, waiting: Int, answer: (Boolean) -> Unit, gone: () -> Unit) {
    val context = LocalContext.current
    val still = remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    var now by remember { mutableStateOf(Date()) }
    LaunchedEffect(Unit) { while (true) { now = Date(); delay(1000) } }
    val enter = remember { Animatable(if (still) 1f else 0f) }
    val dust = rememberDust()
    var toward by remember { mutableIntStateOf(0) } // -1 snooze, 1 stop, 0 not answered
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) { enter.animateTo(1f, tween(300, 110, Land)) }

    fun choose(snooze: Boolean) {
        if (toward != 0) return
        toward = if (snooze) -1 else 1
        answer(snooze)
        scope.launch {
            if (still) delay(STILL_MS) else {
                delay(SETTLE_MS) // the handle reaches its end first
                dust.blow(if (snooze) -1 else 1, 0.86f, 1f, if (snooze) GreenLine else Red)
                delay(150)
            }
            gone()
        }
    }

    val colors = MaterialTheme.colorScheme
    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(colors.background, colors.secondaryContainer, colors.background)))) {
        Column(
            Modifier.fillMaxSize().safeDrawingPadding().graphicsLayer {
                alpha = enter.value
                translationY = (1f - enter.value) * 44.dp.toPx()
            }.dust(dust).padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(40.dp))
            Text(DateFormat.getTimeFormat(context).format(now), color = colors.onBackground, style = MaterialTheme.typography.displayLarge, fontWeight = FontWeight.Light)
            Text(DateFormat.getMediumDateFormat(context).format(now), color = colors.onSurfaceVariant, style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.weight(1f))
            Text("REMINDER", color = colors.primary, style = MaterialTheme.typography.labelLarge, letterSpacing = 4.sp)
            Text(title, Modifier.padding(top = 16.dp), color = colors.onBackground, style = MaterialTheme.typography.headlineLarge,
                fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, maxLines = 3, overflow = TextOverflow.Ellipsis)
            if (waiting > 0) Text("$waiting more after this", Modifier.padding(top = 12.dp), color = colors.onSurfaceVariant, style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.weight(1f))
            SwipeTrack(ringing && !still && toward == 0, ::choose)
            Text(if (ringing) "Swipe to snooze or stop" else "Silenced. Swipe to snooze or stop", Modifier.padding(top = 16.dp, bottom = 24.dp),
                color = colors.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
        }
        if (toward != 0) Text(if (toward < 0) "Snoozed" else "Stopped", Modifier.align(Alignment.Center).graphicsLayer { alpha = dust.word(still) },
            color = if (toward < 0) GreenLine else Red, style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Bold)
    }
}

// One pill with a round handle holding the bell: to the left end snoozes, to the right end stops. Let go earlier and it springs
// back, so a touch does nothing.
@Composable
internal fun SwipeTrack(moving: Boolean, choose: (Boolean) -> Unit) {
    val scope = rememberCoroutineScope()
    val at = remember { Animatable(0f) } // -1..1 from the middle
    val span = remember { floatArrayOf(1f) } // how far the handle can go, in pixels; set while drawing
    val phase = remember { mutableFloatStateOf(0f) } // read only while drawing
    LaunchedEffect(moving) {
        if (!moving) { phase.floatValue = 0f; return@LaunchedEffect }
        val start = withFrameMillis { it }
        while (true) withFrameMillis { phase.floatValue = ((it - start) % 3000) / 3000f }
    }
    var chosen by remember { mutableStateOf(false) } // the handle stays at the end it reached
    val words = rememberTextMeasurer()
    val scale = LocalDensity.current.fontScale
    Canvas(
        Modifier.fillMaxWidth().height(96.dp).draggable(
            rememberDraggableState { d -> scope.launch { at.snapTo((at.value + d / span[0]).coerceIn(-1f, 1f)) } },
            Orientation.Horizontal,
            enabled = !chosen,
            onDragStopped = {
                if (abs(at.value) < 0.85f) at.animateTo(0f, spring(dampingRatio = 0.6f))
                else { chosen = true; val end = if (at.value < 0) -1f else 1f; choose(end < 0); at.animateTo(end, tween(100)) }
            },
        ),
    ) {
        span[0] = (size.width / 2f - size.height / 2f).coerceAtLeast(1f)
        val round = CornerRadius(size.height / 2f)
        drawRoundRect(Color(0xFF151C19), cornerRadius = round)
        drawRoundRect((if (at.value < 0) Green else Red).copy(alpha = abs(at.value) * 0.92f), cornerRadius = round)
        // On a narrow pill the handle and its lines shrink, and each word takes the room left beside them.
        val k = (size.width / 330.dp.toPx()).coerceAtMost(1f)
        val r = (size.height / 2f - 8.dp.toPx()) * k
        val edge = 8.dp.toPx()
        val room = size.width / 2f - (r + 27.dp.toPx() * k) - edge
        // "Snooze" is about three and a half times as wide as the text is tall.
        val tall = minOf(18.dp.toPx() * scale, room / 3.7f)
        val style = TextStyle(fontSize = (tall / (density * scale)).sp, fontWeight = FontWeight.Bold)
        listOf(Triple("Snooze", -1f, Color(0xFF9FE0C2)), Triple("Stop", 1f, Color(0xFFFF7A7A))).forEach { (word, side, color) ->
            val made = words.measure(word, style.copy(color = color))
            val x = center.x + side * (size.width / 2f - edge - room / 2f)
            drawText(made, topLeft = Offset(x - made.size.width / 2f, center.y - made.size.height / 2f))
        }
        val knob = Offset(center.x + at.value * span[0], center.y)
        // Lines pulsing outwards in turn: green to the left, red to the right.
        val front = phase.floatValue * 3.6f
        for (k2 in 0 until 3) {
            val lit = (1f - abs(front - (k2 + 0.5f)) / 1.1f).coerceAtLeast(0f)
            val rad = r + (8 + k2 * 8.5f).dp.toPx() * k
            val line = Stroke(4.dp.toPx() * k, cap = StrokeCap.Round)
            listOf(150f to GreenLine, -30f to Red).forEach { (from, color) ->
                drawArc(color.copy(alpha = 0.18f + 0.82f * lit), from, 60f, false, knob - Offset(rad, rad), Size(rad * 2, rad * 2), style = line)
            }
        }
        drawCircle(Color.White, r, knob)
        val u = r * 0.58f
        rotate((9 * sin(phase.floatValue * 4 * PI)).toFloat(), knob - Offset(0f, u * 0.7f)) { bell(knob + Offset(0f, u * 0.05f), u) }
    }
}

private fun DrawScope.bell(c: Offset, u: Float) {
    fun Path.to(x1: Float, y1: Float, x2: Float, y2: Float, x: Float, y: Float) = cubicTo(c.x + x1 * u, c.y + y1 * u, c.x + x2 * u, c.y + y2 * u, c.x + x * u, c.y + y * u)
    val gold = Color(0xFFFFC83D)
    val dark = Color(0xFFE0A21B)
    fun oval(color: Color, wide: Float, top: Float, bottom: Float) = drawOval(color, Offset(c.x - wide * u, c.y + top * u), Size(wide * 2 * u, (bottom - top) * u))
    drawPath(Path().apply {
        moveTo(c.x - 0.86f * u, c.y + 0.55f * u)
        to(-0.55f, 0.25f, -0.72f, -0.62f, 0f, -0.68f)
        to(0.72f, -0.62f, 0.55f, 0.25f, 0.86f, 0.55f)
        close()
    }, gold)
    drawPath(Path().apply {
        moveTo(c.x - 0.45f * u, c.y + 0.3f * u)
        to(-0.42f, -0.05f, -0.4f, -0.42f, -0.1f, -0.52f)
        to(-0.3f, -0.35f, -0.3f, 0f, -0.33f, 0.3f)
        close()
    }, Color(0xFFFFE9A0))
    oval(dark, 0.9f, 0.42f, 0.72f)
    oval(Color(0xFFC98F12), 0.78f, 0.5f, 0.68f)
    drawCircle(gold, 0.13f * u, c + Offset(0f, -0.78f * u))
    drawCircle(dark, 0.2f * u, c + Offset(0f, 0.86f * u))
}
