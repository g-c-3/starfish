package com.arkly.next.store

import java.util.Locale
import kotlin.math.*

// The live position: estimate, trail, ring and compass, as the current app works them out (src/js/locfix.js,
// Decisions 341, 460, 463), pure JVM (Decision 925).
object FixKit {
    class Fix(val lat: Double, val lng: Double, val acc: Double)

    /** [acc] is the best accuracy the phone reported, never a computed claim. */
    class Est(val lat: Double, val lng: Double, val acc: Double, val t: Long)

    private const val M_LAT = 110540.0
    private const val M_LNG = 111320.0
    private val NICE = intArrayOf(5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000)

    /** Metres from [a] to a point: east, north. */
    fun offset(aLat: Double, aLng: Double, bLat: Double, bLng: Double) =
        (bLng - aLng) * cos(aLat * PI / 180) * M_LNG to (bLat - aLat) * M_LAT

    private fun dist(e: Est, f: Fix) = offset(e.lat, e.lng, f.lat, f.lng).let { hypot(it.first, it.second) }

    fun fuse(est: Est?, fix: Fix, now: Long): Est {
        if (est == null) return Est(fix.lat, fix.lng, fix.acc, now)
        if (dist(est, fix) <= est.acc + fix.acc) { // overlapping: blended by 1/acc² unless much worse
            if (fix.acc > est.acc * 2) return est
            val w1 = 1 / (est.acc * est.acc)
            val w2 = 1 / (fix.acc * fix.acc)
            val k = w2 / (w1 + w2)
            return Est(est.lat + (fix.lat - est.lat) * k, est.lng + (fix.lng - est.lng) * k, min(est.acc, fix.acc), now)
        }
        // the person moved, or the estimate is old
        if (fix.acc <= est.acc * 3 || now - est.t > 20000) return Est(fix.lat, fix.lng, fix.acc, now)
        return est
    }

    /** What the page has been told so far; [trail] is the last 24 fixes. */
    class Track(val est: Est? = null, val trail: List<Fix> = emptyList(), val lastFixAt: Long = 0, val lastBetterAt: Long = 0) {
        fun add(fix: Fix, now: Long): Track {
            val next = fuse(est, fix, now)
            return Track(next, (trail + fix).takeLast(24), now, if (next.acc < (est?.acc ?: Double.POSITIVE_INFINITY)) now else lastBetterAt)
        }
    }

    /** The metres the outer ring stands for. */
    fun ring(est: Est, trail: List<Fix>): Int {
        var need = est.acc
        for (p in trail) need = max(need, min(dist(est, p), est.acc * 6))
        return NICE.firstOrNull { it >= need * 1.15 } ?: NICE.last()
    }

    private fun km(m: Double) = String.format(Locale.getDefault(), if (m < 10000) "%,.1f km" else "%,.0f km", m / 1000)
    fun meters(m: Double) = if (m < 1000) "${max(1L, m.roundToLong())} m" else km(m)
    fun accWords(m: Double): String {
        if (m >= 1000) return km(m)
        val n = max(1L, m.roundToLong())
        return if (n == 1L) "1 meter" else "$n meters"
    }

    /** 0 precise or good, 1 fair, 2 rough or approximate; and the word. */
    fun quality(m: Double): Pair<Int, String> = when {
        m <= 5 -> 0 to "Precise"
        m <= 20 -> 0 to "Good"
        m <= 100 -> 1 to "Fair"
        m <= 1000 -> 2 to "Rough"
        else -> 2 to "Approximate"
    }

    /**
     * The heading the dial turns by (radians, clockwise from north). [x], [y], [z] are the phone's right edge, top edge and
     * screen normal as east, north, up; [angle] is the screen's own turn. Near flat the screen is a compass card; upright,
     * the way up on the screen is set against the way the back of the phone faces.
     */
    fun heading(x: DoubleArray, y: DoubleArray, z: DoubleArray, angle: Int): Double {
        fun neg(v: DoubleArray) = doubleArrayOf(-v[0], -v[1], -v[2])
        val (r, u) = when (angle) { 90 -> neg(y) to x; 180 -> neg(x) to neg(y); 270 -> y to neg(x); else -> x to y }
        val flatP = atan2(r[1], u[1])
        val steepP = atan2(r[2], u[2]) - atan2(-z[0], -z[1])
        val wf = min(1.0, max(0.0, (abs(z[2]) - 0.75) / 0.15))
        return -atan2(wf * sin(flatP) + (1 - wf) * sin(steepP), wf * cos(flatP) + (1 - wf) * cos(steepP))
    }

    /** The dial turns once about 0.7 s of readings agree, then follows them smoothed on the circle. */
    class Compass {
        private val recent = ArrayDeque<DoubleArray>() // time, sin, cos
        private var hx = 0.0
        private var hy = 0.0
        var settled = false
            private set

        fun add(now: Double, h: Double): Double? {
            if (!settled) {
                recent.addLast(doubleArrayOf(now, sin(h), cos(h)))
                while (recent.isNotEmpty() && now - recent.first()[0] > 1000) recent.removeFirst()
                val sx = recent.sumOf { it[1] }
                val sy = recent.sumOf { it[2] }
                if (recent.size < 5 || now - recent.first()[0] < 700 || hypot(sx, sy) / recent.size < 0.985) return null
                hx = sx / recent.size
                hy = sy / recent.size
                settled = true
            } else {
                hx += (sin(h) - hx) * 0.15
                hy += (cos(h) - hy) * 0.15
            }
            return atan2(hx, hy)
        }
    }
}
