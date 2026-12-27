package com.arkly.next.store

import kotlin.math.abs

// The position shown while a recording plays, moved every frame (Decision 932). A phone's player reports its place in
// uneven steps, so the shown place advances with the clock and leans towards what the player says. Pure JVM.
object PlayKit {
    const val SNAP_MS = 300f // further apart than this is a seek, not jitter
    private const val LEAN_MS = 250f

    /** Where a recording was left and how long it is, in ms. */
    class State(val place: Int, val length: Int)

    fun write(s: State) = "${s.place} ${s.length}"
    fun read(text: String): State? {
        val n = text.trim().split(' ').map { it.toIntOrNull() ?: return null }
        return if (n.size == 2 && n.all { it >= 0 }) State(n[0], n[1]) else null
    }

    /** Where to start: the place left, or the beginning when that is at the end. */
    fun resume(place: Int, length: Int) = if (place < 0 || ended(place, length)) 0 else place

    /** Whether [place] is the end of a recording of [length]. */
    fun ended(place: Int, length: Int) = length > 0 && place >= length - SNAP_MS

    fun stateFile(id: String) = "voice-at-${MapKit.safe(id)}"

    /** [shown] after [passed] ms of playing, the player reporting [real] of [length]. Never steps back unless it snaps. */
    fun glide(shown: Float, real: Float, passed: Float, length: Float): Float {
        var next = shown + passed
        val off = real - next
        next = if (abs(off) > SNAP_MS) real else maxOf(shown, next + off * minOf(1f, passed / LEAN_MS))
        return next.coerceIn(0f, maxOf(0f, length))
    }
}
