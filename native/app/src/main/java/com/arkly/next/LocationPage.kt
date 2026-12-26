package com.arkly.next

import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.foundation.text.KeyboardOptions
import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Looper
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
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

/** The phone's own location, one fix at a time; the most accurate one so far is kept. Nothing leaves the phone. */
@Composable
private fun rememberFix(active: Boolean): State<Location?> {
    val context = LocalContext.current
    val fix = remember { mutableStateOf<Location?>(null) }
    DisposableEffect(active) {
        val manager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                val best = fix.value
                if (best == null || location.accuracy <= best.accuracy || location.time - best.time > 20_000) fix.value = location
            }
            @Deprecated("Deprecated in Java") override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
            override fun onProviderEnabled(provider: String) {}
            override fun onProviderDisabled(provider: String) {}
        }
        if (active) {
            // Per provider: with only approximate permission the GPS one is refused and the network one still works.
            listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER).forEach { p ->
                try { if (manager.isProviderEnabled(p)) manager.requestLocationUpdates(p, 1000L, 0f, listener, Looper.getMainLooper()) }
                catch (e: SecurityException) { /* not allowed for this provider */ }
            }
        }
        onDispose { manager.removeUpdates(listener) }
    }
    return fix
}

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
    val fix by rememberFix(here && granted)
    // What Verify link found, kept for the text it was found for: the text, latitude, longitude, name.
    var verified by rememberSaveable { mutableStateOf(arrayListOf<String>()) }
    var verifying by remember { mutableStateOf(false) }
    var refused by remember { mutableStateOf("" to "") } // the text and why its link could not be read
    val read = if (here) null else GeoKit.parse(input)
    val short = read as? GeoKit.Result.Short
    val parsed = if (short != null && verified.firstOrNull() == input) GeoKit.Result.Found(verified[1].toDouble(), verified[2].toDouble(), verified[3]) else read
    // The place to save: the pasted coordinates, or the fix once there is one.
    val place: Pair<Double, Double>? = if (here) fix?.let { it.latitude to it.longitude } else (parsed as? GeoKit.Result.Found)?.let { it.lat to it.lng }
    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(!here, { here = false }, { Text("Coordinates or link") })
            FilterChip(here, { here = true }, { Text("Where I am") })
        }
        if (!here) {
            OutlinedTextField(input, { input = it }, Modifier.fillMaxWidth(), label = { Text("Coordinates or a Google Maps link") }, placeholder = { Text("11.2416, 76.9632") }, minLines = 2)
            when (parsed) {
                is GeoKit.Result.Found -> Text(GeoKit.degrees(parsed.lat, parsed.lng) + "\n" + GeoKit.decimal(parsed.lat, parsed.lng))
                is GeoKit.Result.Short -> {
                    Text("Short links hold no coordinates. Verify link contacts Google once to read it. Nothing else is sent.")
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
            val on = LocationManagerCompat.isLocationEnabled(manager)
            if (!granted) Button({ ask.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)) }) { Text("Allow location") }
            else if (!on) {
                Text("The phone's location is off.")
                Button({ context.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)) }) { Text("Open location settings") }
            } else if (fix == null) Text("Finding your position…")
            else fix?.let { f ->
                Text(GeoKit.degrees(f.latitude, f.longitude) + "\n" + GeoKit.decimal(f.latitude, f.longitude))
                Text("Accurate to ${Math.round(f.accuracy)} meters. It keeps improving while this page is open.", style = MaterialTheme.typography.bodySmall)
            }
        }
        OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text("Name (optional)") },
            placeholder = { (parsed as? GeoKit.Result.Found)?.name?.takeIf { it.isNotEmpty() }?.let { Text(it) } }, singleLine = true, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
        OutlinedTextField(note, { note = it }, Modifier.fillMaxWidth(), label = { Text("Note (optional)") }, minLines = 2, keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences))
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
        Button({
            val p = place ?: return@Button
            val accuracy = if (here) fix?.accuracy?.let { Math.round(it) } else null
            val label = name.trim().ifEmpty { (parsed as? GeoKit.Result.Found)?.name.orEmpty() }
            val text = note.trim().ifEmpty { if (accuracy != null) "Accurate to $accuracy meters" else "" }
            scope.launch {
                val ok = withContext(Dispatchers.IO) { runCatching { saveLocation(store, label, p.first, p.second, text) }.isSuccess }
                if (ok) done() else error = "It could not be saved."
            }
        }, enabled = place != null) { Text("Save") }
        Text("Nothing is sent unless you tap Verify link. Maps and pictures of the place come later.", style = MaterialTheme.typography.bodySmall)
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
