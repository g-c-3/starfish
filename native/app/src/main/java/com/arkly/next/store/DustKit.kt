package com.arkly.next.store

import kotlin.math.sin

// How one grain of an answered alarm moves (Decision 940). Pure JVM.
object DustKit {
    const val MS = 1100
    private const val FLIGHT = 0.5f // the share of the whole time one grain flies

    /** When a grain lets go: the nearest to the handle first ([dist] 0..1), a little ragged ([r] 0..1). */
    fun delay(dist: Float, r: Float) = (1f - FLIGHT) * (0.82f * dist.coerceIn(0f, 1f) + 0.18f * r)

    /** Fills [out] with dx and dy in dp, size and opacity 0..1, and spark 0..1, at time [t] 0..1. */
    fun move(t: Float, delay: Float, r1: Float, r2: Float, dir: Int, rise: Float, out: FloatArray) {
        val p = ((t - delay) / FLIGHT).coerceIn(0f, 1f)
        val e = p * p
        out[0] = dir * e * (70f + 170f * r1) + sin(p * 7f + r2 * 6.3f) * 9f * p
        out[1] = -rise * (e * (20f + 130f * r2) + sin(p * 5f + r1 * 6.3f) * 7f * p)
        out[2] = 1f - 0.8f * p
        out[3] = 1f - e
        out[4] = 4f * p * (1f - p)
    }
}
