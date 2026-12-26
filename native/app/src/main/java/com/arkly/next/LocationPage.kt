package com.arkly.next

import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.foundation.text.KeyboardOptions
import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import com.arkly.next.store.FixKit
import com.arkly.next.store.GeoKit
import com.arkly.next.store.Store
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.DateFormat
import java.util.Date
import java.util.UUID

// The one network step of a location: a single answer of a short link, redirect not followed (Decision 924).
private fun hop(url: String): GeoKit.Hop {
    val c = URL(url).openConnection() as HttpURLConnection
    return try {
        c.instanceFollowRedirects = false
        c.connectTimeout = 8000
        c.readTimeout = 8000
        GeoKit.Hop(c.responseCode, c.getHeaderField("Location"))
    } finally { c.disconnect() }
}

// Add a location by coordinates or a pasted map link, or by the phone's current position (current app, Decisions 113, 116, 117).
@Composable
fun LocationPage(store: Store, done: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var here by rememberSaveable { mutableStateOf(false) }
    var input by rememberSaveable { mutableStateOf("") }
    var name by rememberSaveable { mutableStateOf("") }
    var note by rememberSaveable { mutableStateOf("") }
    FormGuard(input, name, note)
    var error by remember { mutableStateOf("") }
    val allowed = {
        listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION).any { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }
    }
    var granted by remember { mutableStateOf(allowed()) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted = allowed() }
    val manager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
    var on by remember { mutableStateOf(LocationManagerCompat.isLocationEnabled(manager)) }
    if (here) LaunchedEffect(Unit) { while (true) { on = LocationManagerCompat.isLocationEnabled(manager); kotlinx.coroutines.delay(1000) } }
    // Keyed on the switch too: turned on from the phone's settings, the fixes start on return.
    val track by rememberTrack(here && granted && on)
    val fix = if (here) track.est else null
    // What Verify link found, kept for the text it was found for: the text, latitude, longitude, name.
    var verified by rememberSaveable { mutableStateOf(arrayListOf<String>()) }
    var verifying by remember { mutableStateOf(false) }
    var refused by remember { mutableStateOf("" to "") } // the text and why its link could not be read
    val read = if (here) null else GeoKit.parse(input)
    val short = read as? GeoKit.Result.Short
    val parsed = if (short != null && verified.firstOrNull() == input) GeoKit.Result.Found(verified[1].toDouble(), verified[2].toDouble(), verified[3]) else read
    // The place to save: the pasted coordinates, or the fix once there is one.
    val place: Pair<Double, Double>? = if (here) fix?.let { it.lat to it.lng } else (parsed as? GeoKit.Result.Found)?.let { it.lat to it.lng }
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        // The two ways share the width, so neither leaves the screen at a large Font size (Decision 928).
        FixedText {
            Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("Coordinates or link" to false, "Where I am" to true).forEach { (text, value) ->
                    FilterChip(here == value, { here = value }, { Text(text, Modifier.fillMaxWidth().padding(vertical = 6.dp), textAlign = TextAlign.Center) }, Modifier.weight(1f).fillMaxHeight())
                }
            }
        }
        if (!here) {
            OutlinedTextField(input, { input = it }, Modifier.fillMaxWidth(), label = { Text("Coordinates or a Google Maps link") }, placeholder = { Text("11.2416, 76.9632") }, minLines = 2)
            when (parsed) {
                is GeoKit.Result.Found -> {
                    Text(GeoKit.degrees(parsed.lat, parsed.lng) + "\n" + GeoKit.decimal(parsed.lat, parsed.lng))
                    GridPlot(parsed.lat, parsed.lng)
                    Text("Grid plot, not a map.", style = MaterialTheme.typography.bodySmall)
                }
                is GeoKit.Result.Short -> {
                    if (refused.first != input) Text("Verify link will fetch coordinates from Google.")
                    OutlinedButton({
                        val text = input
                        verifying = true
                        refused = "" to ""
                        scope.launch {
                            when (val r = withContext(Dispatchers.IO) { GeoKit.resolve(parsed.url, ::hop) }) {
                                is GeoKit.Result.Found -> verified = arrayListOf(text, r.lat.toString(), r.lng.toString(), r.name)
                                is GeoKit.Result.Bad -> refused = text to r.message
                                is GeoKit.Result.Short -> {}
                            }
                            verifying = false
                        }
                    }, enabled = !verifying) { Text(if (verifying) "Contacting Google…" else "Verify link") }
                    if (verifying) LinearProgressIndicator(Modifier.fillMaxWidth())
                    if (refused.first == input) Text("Could not verify: ${refused.second}", color = MaterialTheme.colorScheme.error)
                }
                is GeoKit.Result.Bad -> if (!parsed.empty) Text(parsed.message, color = MaterialTheme.colorScheme.error)
                null -> {}
            }
        } else {
            if (!granted) Button({ ask.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)) }) { Text("Allow location") }
            else if (!on) {
                Text("The phone's location is off.")
                Button({ context.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)) }) { Text("Open location settings") }
            } else LiveFix(track, ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED)
        }
        OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text("Name (optional)") },
            placeholder = { (parsed as? GeoKit.Result.Found)?.name?.takeIf { it.isNotEmpty() }?.let { Text(it) } }, singleLine = true, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
        OutlinedTextField(note, { note = it }, Modifier.fillMaxWidth(), label = { Text("Note (optional)") }, minLines = 2, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
        Button({
            val p = place ?: return@Button
            val accuracy = fix?.acc
            val label = name.trim().ifEmpty { (parsed as? GeoKit.Result.Found)?.name.orEmpty() }
            val text = note.trim().ifEmpty { if (accuracy != null) "Accurate to ${FixKit.accWords(accuracy)}" else "" }
            scope.launch {
                val ok = withContext(Dispatchers.IO) { runCatching { saveLocation(store, label, p.first, p.second, text) }.isSuccess }
                if (ok) done() else error = "It could not be saved."
            }
        }, enabled = place != null) { Text("Save") }
        Text("Nothing is sent unless you tap Verify link.", style = MaterialTheme.typography.bodySmall)
    }
}

// Same row shape as the current app: latitude and longitude columns, the note as the description (src/js/app.js).
private fun saveLocation(store: Store, name: String, lat: Double, lng: Double, note: String): String {
    val id = UUID.randomUUID().toString()
    val now = System.currentTimeMillis()
    val entry = JSONObject().put("id", id).put("type", "location").put("_category", "locations")
        .put("label", name.ifEmpty { "Location " + DateFormat.getTimeInstance(DateFormat.MEDIUM).format(Date(now)) })
        .put("latitude", lat).put("longitude", lng).put("is_private", 0).put("created_at", now).put("updated_at", now)
    if (note.isNotEmpty()) entry.put("description", note)
    store.put(id, entry)
    return id
}
