package com.arkly.next

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.view.Surface
import android.view.WindowManager
import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.arkly.next.store.FixKit
import com.arkly.next.store.GeoKit
import kotlinx.coroutines.delay
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/** The phone's own fixes while [active], fused into one estimate. Nothing leaves the phone. */
@Composable
fun rememberTrack(active: Boolean): State<FixKit.Track> {
    val context = LocalContext.current
    val track = remember(active) { mutableStateOf(FixKit.Track()) } // a new start, never an old position
    DisposableEffect(active) {
        val manager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        fun take(l: Location) {
            val acc = if (l.hasAccuracy() && l.accuracy > 0) l.accuracy.toDouble() else 5000.0
            track.value = track.value.add(FixKit.Fix(l.latitude, l.longitude, acc), System.currentTimeMillis())
        }
        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) = take(location)
            @Deprecated("Deprecated in Java") override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
            override fun onProviderEnabled(provider: String) {}
            override fun onProviderDisabled(provider: String) {}
        }
        if (active) {
            val providers = listOf(LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER)
            // A position under two minutes old shows at once, as in the current app; the stream refines it.
            providers.mapNotNull { p -> try { manager.getLastKnownLocation(p) } catch (e: Exception) { null } }
                .filter { SystemClock.elapsedRealtimeNanos() - it.elapsedRealtimeNanos < 120_000_000_000L }
                .minByOrNull { it.accuracy }?.let(::take)
            // Per provider: with only approximate permission the GPS one is refused and the network one still works.
            providers.forEach { p ->
                try { if (manager.isProviderEnabled(p)) manager.requestLocationUpdates(p, 1000L, 0f, listener, Looper.getMainLooper()) }
                catch (e: SecurityException) { /* not allowed for this provider */ }
            }
        }
        onDispose { manager.removeUpdates(listener) }
    }
    return track
}

/** Which way north is on the screen (radians), from the phone's sensors; null until the reading has settled. Nothing is kept. */
@Composable
private fun rememberNorth(): State<Double?> {
    val context = LocalContext.current
    val north = remember { mutableStateOf<Double?>(null) }
    DisposableEffect(Unit) {
        val sensors = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
        @Suppress("DEPRECATION") val display = (context.getSystemService(Context.WINDOW_SERVICE) as WindowManager).defaultDisplay
        val compass = FixKit.Compass()
        val m = FloatArray(9)
        val listener = object : SensorEventListener {
            override fun onSensorChanged(event: SensorEvent) {
                SensorManager.getRotationMatrixFromVector(m, event.values.copyOf(min(event.values.size, 4)))
                val angle = when (display.rotation) { Surface.ROTATION_90 -> 90; Surface.ROTATION_180 -> 180; Surface.ROTATION_270 -> 270; else -> 0 }
                fun axis(i: Int) = doubleArrayOf(m[i].toDouble(), m[i + 3].toDouble(), m[i + 6].toDouble())
                compass.add(SystemClock.elapsedRealtime().toDouble(), FixKit.heading(axis(0), axis(1), axis(2), angle))?.let { north.value = it }
            }
            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
        }
        sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)?.let { sensors.registerListener(listener, it, SensorManager.SENSOR_DELAY_GAME) }
        onDispose { sensors.unregisterListener(listener) }
    }
    return north
}

/** The plot to scale, the accuracy and the state of the fix (current app, Decision 341). */
@Composable
fun LiveFix(track: FixKit.Track, approximateOnly: Boolean) {
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    val started = remember { System.currentTimeMillis() }
    LaunchedEffect(Unit) { while (true) { delay(1000); now = System.currentTimeMillis() } }
    val est = track.est
    val quality = est?.let { FixKit.quality(it.acc) }
    val colour = when (quality?.first) { 0 -> Color(0xFF33896A); 1 -> Color(0xFFB98A34); 2 -> MaterialTheme.colorScheme.error; else -> MaterialTheme.colorScheme.onSurface }
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Plot(track, sweeping = quality == null || quality.first == 2)
        Text(if (est == null) "Searching…" else "Accurate to ${FixKit.accWords(est.acc)}", color = colour, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
        if (est != null && quality != null) {
            val age = max(0L, Math.round((now - track.lastFixAt) / 1000.0))
            Text("${quality.second} · ${if (now - track.lastBetterAt < 8000) "improving" else "steady"} · updated $age s ago", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
            Text(GeoKit.degrees(est.lat, est.lng) + "\n" + GeoKit.decimal(est.lat, est.lng), textAlign = TextAlign.Center)
        }
        val hint = when {
            est == null -> if (now - started > 8000) "No signal yet. Move near a window or outdoors." else ""
            approximateOnly && est.acc > 500 -> "Only approximate location is allowed. Allow Precise location for this app in the phone’s app settings."
            est.acc > 100 && now - started > 20000 -> "Move near a window or outdoors for a closer fix."
            else -> ""
        }
        if (hint.isNotEmpty()) Text(hint, style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
    }
}

// Drawn on a 320 square, as the current app's: rings, accuracy circle, trail, and the letters where their directions are.
@Composable
private fun Plot(track: FixKit.Track, sweeping: Boolean) {
    val context = LocalContext.current
    val still = remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    val north by rememberNorth()
    val letters by animateFloatAsState(if (north == null) 0.4f else 1f, tween(250), label = "letters")
    val est = track.est
    val metres = est?.let { FixKit.ring(it, track.trail) }
    val radius by animateFloatAsState(if (est == null || metres == null) 0f else max(6f, min(140f, (est.acc * 140 / metres).toFloat())), tween(if (still) 0 else 500), label = "accuracy")
    val sweep = if (sweeping && !still) rememberInfiniteTransition(label = "sweep").animateFloat(0f, 360f, infiniteRepeatable(tween(2400, easing = LinearEasing)), label = "sweep") else null
    val scheme = MaterialTheme.colorScheme
    val measurer = rememberTextMeasurer()
    val red = if (scheme.background.luminance() < 0.5f) Color(0xFFFF5A5A) else Color(0xFFD62D2D) // the current app's north
    Canvas(Modifier.widthIn(max = 300.dp).fillMaxWidth().aspectRatio(1f).semantics { contentDescription = "Your position and its accuracy, drawn to scale" }) {
        val s = size.width / 320f
        val h = north ?: 0.0
        val centre = Offset(160 * s, 160 * s)
        fun label(text: String, x: Float, y: Float, color: Color, px: Float, end: Boolean = false, weight: FontWeight = FontWeight.Bold) {
            // Sized with the plot, not the phone's Font size: the letters have a fixed place (Decision 915).
            val t = measurer.measure(text, TextStyle(color = color, fontSize = (px * s).toSp(), fontWeight = weight))
            drawText(t, topLeft = Offset(x * s - if (end) t.size.width.toFloat() else t.size.width / 2f, y * s - t.size.height / 2f))
        }
        rotate((-h * 180 / PI).toFloat(), centre) {
            drawCircle(scheme.surfaceVariant, 140 * s, centre)
            listOf(140f, 93.3f, 46.7f).forEach { drawCircle(scheme.outlineVariant, it * s, centre, style = Stroke(s)) }
            drawLine(scheme.outlineVariant, Offset(20 * s, 160 * s), Offset(300 * s, 160 * s), 0.6f * s)
            drawLine(scheme.outlineVariant, Offset(160 * s, 20 * s), Offset(160 * s, 300 * s), 0.6f * s)
            sweep?.let { turn ->
                rotate(turn.value, centre) { drawArc(scheme.primary.copy(alpha = 0.16f), -90f, 60f, true, Offset(20 * s, 20 * s), Size(280 * s, 280 * s)) }
            }
            if (est != null && metres != null) {
                drawCircle(scheme.primary.copy(alpha = 0.2f), radius * s, centre)
                drawCircle(scheme.primary, radius * s, centre, style = Stroke(s))
                val px = 140.0 / metres
                track.trail.forEachIndexed { i, p ->
                    val (east, up) = FixKit.offset(est.lat, est.lng, p.lat, p.lng)
                    if (hypot(east, up) * px > 140) return@forEachIndexed // beyond the outer ring: not on this plot
                    drawCircle(scheme.primary.copy(alpha = 0.25f + 0.6f * (i + 1) / track.trail.size), 2.4f * s,
                        Offset(((160 + east * px) * s).toFloat(), ((160 - up * px) * s).toFloat()))
                }
            }
        }
        drawCircle(scheme.primary.copy(alpha = 0.25f), 11 * s, centre)
        drawCircle(scheme.surface, 6 * s, centre)
        drawCircle(scheme.primary, 4 * s, centre)
        listOf("N", "E", "S", "W").forEachIndexed { i, name ->
            val a = i * PI / 2 - h
            val north = i == 0
            val from = if (north) 149 else 146
            label(name, (160 + from * sin(a)).toFloat(), (160 - from * cos(a)).toFloat(), (if (north) red else scheme.onSurfaceVariant).copy(alpha = letters),
                if (north) 18f else 13f, weight = if (north) FontWeight.Black else FontWeight.Bold)
        }
        if (metres != null) label("ring ${FixKit.meters(metres.toDouble())}", 318f, 312f, scheme.onSurfaceVariant, 11f, end = true)
    }
}
