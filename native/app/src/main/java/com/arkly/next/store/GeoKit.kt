package com.arkly.next.store

import java.net.URI
import java.net.URLDecoder

// Pasted coordinates and map links, as the current app reads them (src/js/geoparse.js), pure JVM (Decision 838).
// Offline only: a short map link is reported as short and is not followed here.
object GeoKit {
    sealed class Result {
        class Found(val lat: Double, val lng: Double, val name: String) : Result()
        class Short(val url: String) : Result()
        class Bad(val message: String, val empty: Boolean = false) : Result()
    }

    private const val NUM = "-?\\d+(?:\\.\\d+)?"
    private val URL_RE = Regex("https?://[^\\s<>\"']+", RegexOption.IGNORE_CASE)
    private val PAIR_RE = Regex("^\\s*($NUM)\\s*(?:,|;|\\s)\\s*($NUM)\\s*$")
    private val HEMI_RE = Regex("^\\s*(\\d+(?:\\.\\d+)?)\\s*°?\\s*([NSns])\\s*(?:,|;|\\s)\\s*(\\d+(?:\\.\\d+)?)\\s*°?\\s*([EWew])\\s*$")
    private val QUERY_KEYS = listOf("q", "query", "ll", "sll", "center", "destination", "daddr")
    const val ENTER = "Enter latitude and longitude, like 11.2416, 76.9632, or paste a Google Maps link."
    private const val NO_LINK = "No coordinates found in this link."

    private fun decode(s: String) = try { URLDecoder.decode(s.replace("+", "%2B"), "UTF-8") } catch (e: Exception) { s }

    private fun found(lat: Double, lng: Double, name: String = ""): Result = when {
        !lat.isFinite() || !lng.isFinite() -> Result.Bad("Not a valid number.")
        Math.abs(lat) > 90 -> Result.Bad("Latitude must be between -90 and 90. Check the order: latitude first.")
        Math.abs(lng) > 180 -> Result.Bad("Longitude must be between -180 and 180.")
        else -> Result.Found(lat, lng, name)
    }

    fun isShortLink(url: String): Boolean = try {
        val u = URI(url)
        val h = u.host.lowercase()
        h == "maps.app.goo.gl" || (h == "goo.gl" && (u.path ?: "").startsWith("/maps"))
    } catch (e: Exception) { false }

    /** Coordinates inside a map link. The place pin (!3d!4d) beats the view centre (@), which beats query parameters. */
    fun fromUrl(url: String): Result? {
        val d = decode(url)
        var m = Regex("!3d($NUM)!4d($NUM)").find(d) ?: Regex("@($NUM),($NUM)").find(d)
        if (m == null) {
            try {
                val query = URI(url).rawQuery.orEmpty().split('&').filter { it.contains('=') }.associate { it.substringBefore('=') to (try { URLDecoder.decode(it.substringAfter('='), "UTF-8") } catch (e: Exception) { it.substringAfter('=') }) }
                for (k in QUERY_KEYS) {
                    val q = query[k]?.let { Regex("^\\s*($NUM)\\s*,\\s*($NUM)\\s*$").find(it) }
                    if (q != null) { m = q; break }
                }
            } catch (e: Exception) { /* not a parseable link */ }
        }
        if (m == null) return null
        val raw = Regex("/maps/place/([^/@?]+)").find(d)?.groupValues?.get(1)?.replace('+', ' ')?.trim().orEmpty()
        return found(m.groupValues[1].toDouble(), m.groupValues[2].toDouble(), if (Regex("^[\\d.,\\s-]+$").matches(raw)) "" else raw)
    }

    fun parse(input: String): Result {
        val t = input.trim()
        if (t.isEmpty()) return Result.Bad(ENTER, empty = true)
        Regex("^geo:($NUM),($NUM)", RegexOption.IGNORE_CASE).find(t)?.let { return found(it.groupValues[1].toDouble(), it.groupValues[2].toDouble()) }
        URL_RE.find(t)?.let {
            val url = it.value.replace(Regex("[.,;)]+$"), "")
            if (isShortLink(url)) return Result.Short(url)
            return fromUrl(url) ?: Result.Bad(NO_LINK)
        }
        HEMI_RE.find(t)?.let { m ->
            val g = m.groupValues
            return found((if (g[2].uppercase() == "S") -1 else 1) * g[1].toDouble(), (if (g[4].uppercase() == "W") -1 else 1) * g[3].toDouble())
        }
        PAIR_RE.find(t)?.let { return found(it.groupValues[1].toDouble(), it.groupValues[2].toDouble()) }
        return Result.Bad(ENTER)
    }

    // Six decimals from the exact value of the number, rounded half up, as JavaScript's toFixed (a negative that rounds to zero keeps its sign).
    private fun fixed6(v: Double): String {
        val t = java.math.BigDecimal(v).setScale(6, java.math.RoundingMode.HALF_UP).toPlainString()
        return if (v < 0 && !t.startsWith("-")) "-$t" else t
    }

    /** `11.241600° N, 76.963200° E`, as the detail view of the current app. */
    fun degrees(lat: Double, lng: Double) = "${fixed6(Math.abs(lat))}° ${if (lat >= 0) "N" else "S"}, ${fixed6(Math.abs(lng))}° ${if (lng >= 0) "E" else "W"}"

    fun decimal(lat: Double, lng: Double) = "${fixed6(lat)}, ${fixed6(lng)}"
}
