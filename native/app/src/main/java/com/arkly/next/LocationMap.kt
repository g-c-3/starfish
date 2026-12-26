package com.arkly.next

import android.graphics.BitmapFactory
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import com.arkly.next.store.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import kotlin.math.floor
import kotlin.math.log2
import kotlin.math.pow
import kotlin.math.roundToInt

private class MapRefused(val code: Int) : IOException()

// The only code that asks a provider for map data: one tile, after a tap (Decisions 345, 929).
private fun fetchTile(url: String): ByteArray {
    val c = URL(url).openConnection() as HttpURLConnection
    return try {
        c.connectTimeout = 10_000
        c.readTimeout = 10_000
        if (c.responseCode != 200) throw MapRefused(c.responseCode)
        if (c.contentType?.startsWith("image/") != true) throw MapRefused(200) // an error page is never saved
        c.inputStream.use { input ->
            val out = java.io.ByteArrayOutputStream()
            val buffer = ByteArray(16_384)
            while (true) {
                val n = input.read(buffer)
                if (n < 0) break
                out.write(buffer, 0, n)
                if (out.size() > 2_000_000) throw IOException("too large")
            }
            out.toByteArray()
        }
    } finally { c.disconnect() }
}

private class MapLoaded(val providers: List<MapKit.Provider>, val saved: Map<Int, MapKit.Bundle>, val zoom: Double, val last: Int)

/** The map of a saved location: saved tiles show on open with no network, a provider is asked only after a tap. */
@Composable
fun LocationMap(store: Store, id: String, lat: Double, lng: Double) {
    val scope = rememberCoroutineScope()
    var loaded by remember(id) { mutableStateOf<MapLoaded?>(null) }
    var shown by remember(id) { mutableIntStateOf(0) } // the provider slot on screen, 0 for none
    var online by remember(id) { mutableStateOf(false) }
    var zoom by remember(id) { mutableDoubleStateOf(MapKit.START_Z) }
    var message by remember(id) { mutableStateOf("") }
    val saved = remember(id) { mutableStateMapOf<Int, MapKit.Bundle>() }
    LaunchedEffect(id) {
        val got = withContext(Dispatchers.IO) {
            runCatching {
                val (z, last) = store.mapView(id)
                MapLoaded(store.providers(), listOf(1, 2).associateWith { store.tiles(id, it, lat, lng) }, z, last)
            }
        }.getOrNull()
        if (got == null) { message = "The saved map could not be opened."; return@LaunchedEffect }
        saved.putAll(got.saved)
        zoom = got.zoom
        val slots = if (got.providers.size > 1) listOf(1, 2) else listOf(1)
        val has = slots.filter { got.saved.getValue(it).tiles.isNotEmpty() }
        shown = if (got.last in has) got.last else has.firstOrNull() ?: 0 // the map last used here, else one with saved tiles
        loaded = got
    }
    val data = loaded
    if (data == null) { if (message.isNotEmpty()) Text(message, color = MaterialTheme.colorScheme.error); return }
    val two = data.providers.size > 1
    Column(Modifier.fillMaxWidth().padding(bottom = 12.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (shown == 0) GridPlot(lat, lng) // the map takes its place (Decision 347)
        else MapBox(store, id, lat, lng, shown, data.providers.getOrNull(shown - 1).takeIf { online }, saved, zoom,
            { zoom = it }, { z -> scope.launch(Dispatchers.IO) { runCatching { store.saveMapView(id, z, if (two) shown else 0) } } }) { message = it }
        if (shown != 0) {
            val base = if (online) "Pinch to zoom. Tiles you view are saved with this location." else "Saved map. Pinch to zoom."
            Text(if (two) "Map $shown. $base" else base, style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
            Text("Current zoom: " + String.format(Locale.getDefault(), "%.1f", zoom), style = MaterialTheme.typography.bodySmall)
        }
        if (message.isNotEmpty()) Text(message, color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center)
        fun show(slot: Int) {
            if (data.providers.getOrNull(slot - 1) == null) { message = "Set a map provider first: Locations > Map providers."; return }
            message = ""
            shown = slot
            online = true
            val z = zoom
            if (two) scope.launch(Dispatchers.IO) { runCatching { store.saveMapView(id, z, slot) } }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally)) {
            if (two) listOf(1, 2).forEach { slot ->
                val on = shown == slot
                OutlinedButton({ show(slot) }, Modifier.weight(1f), enabled = !(on && online)) {
                    Text(if (!on) "Show map $slot" else if (online) "Showing map $slot" else "Load more detail", textAlign = TextAlign.Center)
                }
            } else {
                val has = saved[1]?.tiles?.isNotEmpty() == true
                if (!(shown == 1 && online) && !(has && data.providers.isEmpty()))
                    OutlinedButton({ show(1) }) { Text(if (has) "Load more detail" else "Show map") }
            }
        }
    }
}

/** Where the point is on the globe, from the coordinates alone: no map data, no network (current app, Decision 93). */
@Composable
fun GridPlot(lat: Double, lng: Double) {
    val scheme = MaterialTheme.colorScheme
    Canvas(Modifier.fillMaxWidth().aspectRatio(2f).clip(RoundedCornerShape(12.dp)).semantics { contentDescription = "Position on a grid of latitude and longitude" }) {
        val s = size.width / 360f
        drawRect(scheme.surfaceVariant)
        fun line(from: Offset, to: Offset, axis: Boolean) =
            drawLine(if (axis) scheme.onSurfaceVariant else scheme.outlineVariant, from, to, (if (axis) 0.8f else 0.5f) * s)
        for (lo in -150..150 step 30) line(Offset((lo + 180) * s, 0f), Offset((lo + 180) * s, size.height), lo == 0)
        for (la in -60..60 step 30) line(Offset(0f, (90 - la) * s), Offset(size.width, (90 - la) * s), la == 0)
        val at = Offset((lng + 180).toFloat().coerceIn(6f, 354f) * s, (90 - lat).toFloat().coerceIn(6f, 174f) * s)
        drawCircle(scheme.primary.copy(alpha = 0.22f), 9 * s, at)
        drawCircle(scheme.surface, 4.1f * s, at)
        drawCircle(scheme.primary, 3.5f * s, at)
    }
}

@Composable
private fun MapBox(
    store: Store, id: String, lat: Double, lng: Double, slot: Int, provider: MapKit.Provider?, saved: MutableMap<Int, MapKit.Bundle>,
    zoom: Double, change: (Double) -> Unit, settled: (Double) -> Unit, say: (String) -> Unit,
) {
    val now by rememberUpdatedState(zoom)
    val done by rememberUpdatedState(settled)
    val pictures = remember(id, slot) { mutableStateMapOf<String, ImageBitmap>() }
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val width = maxWidth
        val height = min(maxWidth, 420.dp)
        val level = floor(zoom + 1e-6).toInt().coerceIn(MapKit.MIN_Z.toInt(), MapKit.MAX_Z.toInt())
        val places = remember(lat, lng, level, width, height) { MapKit.visible(lat, lng, level, width.value.toDouble(), height.value.toDouble()) }
        LaunchedEffect(slot, provider, places) {
            fun picture(bytes: ByteArray) = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
            val wanted = places.map { MapKit.tileId(level, it.x, it.y) to it }
            wanted.forEach { (tile, _) ->
                val stored = saved[slot]?.tiles?.get(tile)
                if (tile !in pictures && stored != null) withContext(Dispatchers.Default) { picture(stored.data) }?.let { pictures[tile] = it }
            }
            val missing = wanted.filter { it.first !in pictures }
            if (provider == null || missing.isEmpty()) return@LaunchedEffect
            // What was fetched is saved even when the page is left or the zoom moves on meanwhile.
            withContext(NonCancellable) {
                say("")
                val results = coroutineScope {
                    missing.map { (tile, place) ->
                        async {
                            tile to withContext(Dispatchers.IO) {
                                runCatching { fetchTile(MapKit.url(provider.template, provider.key, level, place.x, place.y)) }
                                    .mapCatching { bytes -> bytes to (picture(bytes) ?: throw MapRefused(200)) }
                            }.also { r -> r.getOrNull()?.let { pictures[tile] = it.second } }
                        }
                    }.awaitAll()
                }
                val seen = results.mapNotNull { (tile, r) -> r.getOrNull()?.let { tile to MapKit.Tile(System.currentTimeMillis(), it.first) } }.toMap()
                if (seen.isNotEmpty()) withContext(Dispatchers.IO) { runCatching { store.keepTiles(id, slot, lat, lng, seen) }.getOrNull() }
                    ?.let { saved[slot] = it } ?: say("The map could not be saved.")
                results.firstNotNullOfOrNull { it.second.exceptionOrNull() }?.let { e ->
                    say(if (e is MapRefused) "The provider did not send the map (${e.code}). Check the key and the template." else "Could not get the map. Check the connection.")
                }
            }
        }
        val scheme = MaterialTheme.colorScheme
        Canvas(Modifier.fillMaxWidth().height(height).clip(RoundedCornerShape(16.dp)).semantics { contentDescription = "Map around the saved position" }
            .pointerInput(Unit) {
                // Two fingers zoom; one finger is left to the page, which scrolls.
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed = false)
                    var z = now
                    var pinched = false
                    do {
                        val event = awaitPointerEvent()
                        if (event.changes.count { it.pressed } >= 2) {
                            val by = event.calculateZoom()
                            if (by > 0f && by != 1f) {
                                z = (z + log2(by.toDouble())).coerceIn(MapKit.MIN_Z, MapKit.MAX_Z)
                                pinched = true
                                change(z)
                            }
                            event.changes.forEach { it.consume() }
                        }
                    } while (event.changes.any { it.pressed })
                    if (pinched) done(z)
                }
            }) {
            drawRect(scheme.surfaceVariant)
            val unit = density * 2.0.pow(zoom - level)
            places.forEach { p ->
                val picture = pictures[MapKit.tileId(level, p.x, p.y)] ?: return@forEach
                val x0 = (center.x + p.left * unit).roundToInt()
                val y0 = (center.y + p.top * unit).roundToInt()
                val x1 = (center.x + (p.left + MapKit.TILE) * unit).roundToInt()
                val y1 = (center.y + (p.top + MapKit.TILE) * unit).roundToInt()
                drawImage(picture, dstOffset = IntOffset(x0, y0), dstSize = IntSize(x1 - x0, y1 - y0))
            }
            drawCircle(Color(0x73000000), 9.dp.toPx(), center + Offset(0f, 1.dp.toPx()))
            drawCircle(Color.White, 8.dp.toPx(), center)
            drawCircle(scheme.primary, 5.dp.toPx(), center)
        }
    }
}
