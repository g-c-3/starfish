package com.arkly.next.store

import kotlin.math.abs

// The position shown while a recording plays, moved every frame (Decision 932). A phone's player reports its place in
// uneven steps, so the shown place advances with the clock and leans towards what the player says. Pure JVM.
object PlayKit {
    const val SNAP_MS = 300f // further apart than this is a seek, not jitter
    private const val LEAN_MS = 250f

    /** [shown] after [passed] ms of playing, the player reporting [real] of [length]. Never steps back unless it snaps. */
    fun glide(shown: Float, real: Float, passed: Float, length: Float): Float {
        var next = shown + passed
        val off = real - next
        next = if (abs(off) > SNAP_MS) real else maxOf(shown, next + off * minOf(1f, passed / LEAN_MS))
        return next.coerceIn(0f, maxOf(0f, length))
    }
}
