package com.arkly.next.store

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.URLEncoder
import java.security.MessageDigest
import kotlin.math.*

// The optional map providers and the tiles saved with a location, as the current app has them (src/js/mapprov.js and
// maptiles.js, Decisions 345 to 348, 794), pure JVM (Decision 929).
object MapKit {
    class Preset(val name: String, val site: String, val where: String, val template: String)

    val PRESETS = listOf(
        Preset("MapTiler", "maptiler.com", "Account > API keys", "https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key={key}"),
        Preset("Stadia Maps", "stadiamaps.com", "Dashboard > Manage properties > API key", "https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}.png?api_key={key}"),
        Preset("Thunderforest", "thunderforest.com", "Account > API keys", "https://tile.thunderforest.com/atlas/{z}/{x}/{y}.png?apikey={key}"),
        Preset("Geoapify", "geoapify.com", "Projects > API keys", "https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey={key}"),
        Preset("Mapbox", "mapbox.com", "Account > Tokens (public token)", "https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256/{z}/{x}/{y}?access_token={key}"),
    )

    const val START_Z = 16.0
    const val MIN_Z = 3.0
    const val MAX_Z = 19.0
    const val TILE = 256
    const val CAP = 150
    const val KEEP_MS = 30L * 86_400_000

    class Provider(val template: String, val key: String) {
        val empty get() = template.isEmpty() && key.isEmpty()
    }

    fun problem(template: String, key: String): String {
        if (!template.startsWith("https://", ignoreCase = true)) return "The template must start with https://"
        for (ph in listOf("{z}", "{x}", "{y}")) if (ph !in template) return "The template needs $ph"
        if ("{key}" in template && key.isEmpty()) return "This template uses {key}: enter the key"
        return ""
    }

    /** What Save keeps: the providers in order, or why not. [moved]: only the second was filled, so it becomes the first. */
    class Saved(val providers: List<Provider>, val moved: Boolean, val problem: String)

    fun arrange(first: Provider, second: Provider): Saved {
        val both = listOf(first, second)
        val filled = both.filter { !it.empty }
        if (filled.isEmpty()) return Saved(emptyList(), false, problem("", ""))
        both.forEachIndexed { i, p ->
            if (!p.empty) problem(p.template, p.key).let { if (it.isNotEmpty()) return Saved(emptyList(), false, "Provider ${i + 1}: $it") }
        }
        return Saved(filled, first.empty, "")
    }

    // As encodeURIComponent.
    private fun encode(s: String) = URLEncoder.encode(s, "UTF-8").replace("+", "%20").replace("%21", "!").replace("%27", "'")
        .replace("%28", "(").replace("%29", ")").replace("%7E", "~")

    fun url(template: String, key: String, z: Int, x: Int, y: Int) =
        template.replace("{z}", "$z").replace("{x}", "$x").replace("{y}", "$y").replace("{key}", encode(key))

    /** Slippy-map position of a point at zoom [z], in tile units. */
    fun position(lat: Double, lng: Double, z: Int): Pair<Double, Double> {
        val n = (1 shl z).toDouble()
        val r = max(-85.0511, min(85.0511, lat)) * PI / 180
        return (lng + 180) / 360 * n to (1 - ln(tan(r) + 1 / cos(r)) / PI) / 2 * n
    }

    /** A tile on the map: [x] and [y] as asked for, [left] and [top] in map units from the box's centre at scale 1. */
    class Place(val x: Int, val y: Int, val left: Double, val top: Double)

    /** The tiles of the current app's 5 x 3 mosaic that reach into a box of [width] by [height] units; only these are asked for. */
    fun visible(lat: Double, lng: Double, z: Int, width: Double, height: Double): List<Place> {
        val n = 1 shl z
        val (px, py) = position(lat, lng, z)
        val ix = floor(px).toInt()
        val iy = floor(py).toInt()
        val out = ArrayList<Place>()
        for (dy in -1..1) for (dx in -2..2) {
            val ty = iy + dy
            val left = (ix + dx - px) * TILE
            val top = (ty - py) * TILE
            if (ty < 0 || ty >= n || left >= width / 2 || left + TILE <= -width / 2 || top >= height / 2 || top + TILE <= -height / 2) continue
            out.add(Place(Math.floorMod(ix + dx, n), ty, left, top))
        }
        return out
    }

    fun tileId(z: Int, x: Int, y: Int) = "$z/$x/$y"

    class Tile(val savedAt: Long, val data: ByteArray)

    /** The tiles of one location and one provider, with the coordinates they were seen for. */
    class Bundle(val lat: Double, val lng: Double, val tiles: Map<String, Tile> = emptyMap()) {
        /** Unchanged when the cap is reached or the tile is there. */
        fun add(id: String, tile: Tile) = if (id in tiles || tiles.size >= CAP) this else Bundle(lat, lng, tiles + (id to tile))

        /** What may still be shown for a location now at [atLat], [atLng]: nothing if it moved, and no tile older than 30 days. */
        fun current(atLat: Double, atLng: Double, now: Long) =
            if (abs(lat - atLat) > 1e-9 || abs(lng - atLng) > 1e-9) Bundle(atLat, atLng)
            else Bundle(lat, lng, tiles.filterValues { it.savedAt >= now - KEEP_MS })

        fun bytes(): ByteArray {
            val out = ByteArrayOutputStream()
            DataOutputStream(out).use { d ->
                d.writeByte(1)
                d.writeDouble(lat)
                d.writeDouble(lng)
                d.writeInt(tiles.size)
                tiles.forEach { (id, t) -> d.writeUTF(id); d.writeLong(t.savedAt); d.writeInt(t.data.size); d.write(t.data) }
            }
            return out.toByteArray()
        }

        companion object {
            fun read(bytes: ByteArray): Bundle = DataInputStream(ByteArrayInputStream(bytes)).use { d ->
                require(d.readByte().toInt() == 1) { "unknown map file" }
                val lat = d.readDouble()
                val lng = d.readDouble()
                val tiles = LinkedHashMap<String, Tile>()
                repeat(d.readInt()) {
                    val id = d.readUTF()
                    val at = d.readLong()
                    val size = d.readInt()
                    require(size in 0..bytes.size) { "damaged map file" }
                    tiles[id] = Tile(at, ByteArray(size).also(d::readFully))
                }
                Bundle(lat, lng, tiles)
            }
        }
    }

    // File names say nothing of the place. An id from a backup that is not a plain name is replaced by its digest.
    internal fun safe(id: String) = if (id.length <= 80 && id.all { it.isLetterOrDigit() || it == '-' || it == '_' }) id
        else MessageDigest.getInstance("SHA-256").digest(id.toByteArray()).joinToString("") { "%02x".format(it) }

    const val PROVIDERS_FILE = "map-providers"
    const val TILES_PREFIX = "map-tiles-"
    fun tilesFile(slot: Int, id: String) = "$TILES_PREFIX$slot-${safe(id)}"
    const val VIEW_PREFIX = "map-view-"
    fun viewFile(id: String) = "$VIEW_PREFIX${safe(id)}"
}
