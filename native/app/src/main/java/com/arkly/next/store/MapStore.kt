package com.arkly.next.store

import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream

// Providers, keys, saved tiles and the last view, all sealed as Shelf files (Decisions 895, 929). Call off the screen's thread.

private fun Store.bytes(name: String): ByteArray? = alone {
    if (!hasFile(name)) null else ByteArrayOutputStream().also { readFile(name, it) }.toByteArray()
}

private fun Store.write(name: String, data: ByteArray): Unit = alone {
    openFile(name).use { it.write(data) }
    keepFile(name)
}

fun Store.providers(): List<MapKit.Provider> {
    val list = JSONArray(String(bytes(MapKit.PROVIDERS_FILE) ?: return emptyList(), Charsets.UTF_8))
    return (0 until list.length()).map { val p = list.getJSONObject(it); MapKit.Provider(p.getString("template"), p.getString("key")) }
}

/** Saves what [MapKit.arrange] made. Saved tiles move with the second provider when it becomes the only one. */
fun Store.saveProviders(saved: MapKit.Saved): Unit = alone {
    if (saved.moved) fileNames(MapKit.TILES_PREFIX + "2-").forEach { name ->
        val first = MapKit.TILES_PREFIX + "1-" + name.removePrefix(MapKit.TILES_PREFIX + "2-")
        bytes(name)?.let { write(first, it) }
        deleteFile(name)
    }
    write(MapKit.PROVIDERS_FILE, JSONArray(saved.providers.map { JSONObject().put("template", it.template).put("key", it.key) }).toString().toByteArray(Charsets.UTF_8))
    if (saved.moved || saved.providers.size < 2) forgetLastMaps() // slot numbers changed or only one map is left
}

fun Store.removeProviders(): Unit = alone {
    deleteFile(MapKit.PROVIDERS_FILE)
    forgetLastMaps()
}

private fun Store.forgetLastMaps() = fileNames(MapKit.VIEW_PREFIX).forEach { name ->
    val v = JSONObject(String(bytes(name)!!, Charsets.UTF_8))
    v.remove("last")
    write(name, v.toString().toByteArray(Charsets.UTF_8))
}

/** The zoom and the provider last used on a location. */
fun Store.mapView(id: String): Pair<Double, Int> {
    val v = bytes(MapKit.viewFile(id))?.let { JSONObject(String(it, Charsets.UTF_8)) } ?: return MapKit.START_Z to 0
    return v.optDouble("zoom", MapKit.START_Z).coerceIn(MapKit.MIN_Z, MapKit.MAX_Z) to v.optInt("last")
}

fun Store.saveMapView(id: String, zoom: Double, last: Int) =
    write(MapKit.viewFile(id), JSONObject().put("zoom", zoom).put("last", last).toString().toByteArray(Charsets.UTF_8))

/** A location's saved tiles; old ones and those of other coordinates are dropped from the file. */
fun Store.tiles(id: String, slot: Int, lat: Double, lng: Double): MapKit.Bundle = alone {
    val name = MapKit.tilesFile(slot, id)
    val stored = bytes(name)?.let { MapKit.Bundle.read(it) } ?: return@alone MapKit.Bundle(lat, lng)
    val now = stored.current(lat, lng, System.currentTimeMillis())
    if (now.tiles.isEmpty()) deleteFile(name) else if (now.tiles.size != stored.tiles.size) write(name, now.bytes())
    now
}

/** Adds tiles just seen to those on file and returns the result. */
fun Store.keepTiles(id: String, slot: Int, lat: Double, lng: Double, seen: Map<String, MapKit.Tile>): MapKit.Bundle = alone {
    var bundle = tiles(id, slot, lat, lng)
    seen.forEach { (tile, t) -> bundle = bundle.add(tile, t) }
    if (bundle.tiles.isNotEmpty()) write(MapKit.tilesFile(slot, id), bundle.bytes())
    bundle
}

fun Store.hasSavedMaps() = fileNames(MapKit.TILES_PREFIX).isNotEmpty()
fun Store.deleteSavedMaps(): Unit = alone { fileNames(MapKit.TILES_PREFIX).forEach { deleteFile(it) } }

fun Store.deleteMapsOf(id: String): Unit = alone {
    deleteFile(MapKit.tilesFile(1, id))
    deleteFile(MapKit.tilesFile(2, id))
    deleteFile(MapKit.viewFile(id))
}
