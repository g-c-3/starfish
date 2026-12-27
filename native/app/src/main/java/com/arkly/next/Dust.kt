package com.arkly.next

import android.graphics.Bitmap
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.graphics.toArgb
import com.arkly.next.store.DustKit
import kotlin.math.hypot
import kotlin.random.Random
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

internal const val SETTLE_MS = 120L
internal const val STILL_MS = 700L // under reduced motion: nothing moves, the word is read

private class Cloud(val picture: Bitmap?, val cell: Int, val grains: FloatArray, val dir: Int, val rise: Float, val tint: Int) // grains: x, y, delay, r1, r2

/** Breaks what [dust] is put on into grains of its own picture and blows them off the way it was swiped. */
class Dust(private val layer: GraphicsLayer) {
    private var cloud by mutableStateOf<Cloud?>(null)
    private val time = Animatable(0f)

    /** How far the word behind has come in. */
    fun word(still: Boolean) = if (still) 1f else ((time.value - 0.35f) / 0.35f).coerceIn(0f, 1f)

    /** [fromY] is where the handle is, as a share of the height; the handle is at the side [dir] points to. */
    suspend fun blow(dir: Int, fromY: Float, rise: Float, tint: Color) {
        val picture = runCatching { layer.toImageBitmap().asAndroidBitmap().copy(Bitmap.Config.ARGB_8888, false) }.getOrNull()
        cloud = withContext(Dispatchers.Default) { cut(picture, dir, fromY, rise, tint.toArgb()) }
        time.animateTo(1f, tween(DustKit.MS, 0, LinearEasing))
    }

    private fun cut(picture: Bitmap?, dir: Int, fromY: Float, rise: Float, tint: Int): Cloud {
        if (picture == null) return Cloud(null, 1, FloatArray(0), dir, rise, tint)
        val w = picture.width
        val h = picture.height
        val pixels = IntArray(w * h).also { picture.getPixels(it, 0, w, 0, 0, w, h) }
        var cell = (w / 110).coerceAtLeast(4)
        var found: ArrayList<Int>
        while (true) {
            found = ArrayList()
            for (y in 0 until h step cell) for (x in 0 until w step cell) {
                var seen = false
                var j = y
                while (!seen && j < minOf(h, y + cell)) { for (i in x until minOf(w, x + cell)) if (pixels[j * w + i] ushr 24 > 24) { seen = true; break }; j++ }
                if (seen) found.add(y * w + x)
            }
            if (found.size <= 6000) break
            cell += 2
        }
        val fromX = if (dir < 0) 0f else w.toFloat()
        val far = hypot(w.toFloat(), maxOf(fromY, 1f - fromY) * h)
        val random = Random(found.size)
        val grains = FloatArray(found.size * 5)
        found.forEachIndexed { n, at ->
            val x = (at % w).toFloat()
            val y = (at / w).toFloat()
            grains[n * 5] = x
            grains[n * 5 + 1] = y
            grains[n * 5 + 2] = DustKit.delay(hypot(x - fromX, y - fromY * h) / far, random.nextFloat())
            grains[n * 5 + 3] = random.nextFloat()
            grains[n * 5 + 4] = random.nextFloat()
        }
        return Cloud(picture, cell, grains, dir, rise, tint)
    }

    internal fun modifier(): Modifier {
        val paint = Paint(Paint.FILTER_BITMAP_FLAG)
        val spark = Paint(Paint.ANTI_ALIAS_FLAG)
        val from = Rect()
        val to = RectF()
        val move = FloatArray(5)
        return Modifier.drawWithContent {
            val c = cloud
            if (c == null) {
                layer.record { this@drawWithContent.drawContent() }
                drawLayer(layer)
                return@drawWithContent
            }
            val t = time.value
            val picture = c.picture
            // No picture could be taken: it fades instead.
            if (picture == null) { layer.alpha = 1f - t; drawLayer(layer); return@drawWithContent }
            drawIntoCanvas { canvas ->
                val g = c.grains
                for (n in g.indices step 5) {
                    DustKit.move(t, g[n + 2], g[n + 3], g[n + 4], c.dir, c.rise, move)
                    if (move[3] <= 0.01f) continue
                    val x = g[n].toInt()
                    val y = g[n + 1].toInt()
                    val half = c.cell * move[2] / 2f
                    val cx = g[n] + c.cell / 2f + move[0] * density
                    val cy = g[n + 1] + c.cell / 2f + move[1] * density
                    from.set(x, y, minOf(x + c.cell, picture.width), minOf(y + c.cell, picture.height))
                    to.set(cx - half, cy - half, cx + half, cy + half)
                    paint.alpha = (move[3] * 255).toInt()
                    canvas.nativeCanvas.drawBitmap(picture, from, to, paint)
                    // One grain in six glows in the answer's colour as it lets go.
                    if (g[n + 4] > 0.83f && move[4] > 0f) {
                        spark.color = c.tint
                        spark.alpha = (move[4] * move[3] * 255).toInt()
                        canvas.nativeCanvas.drawCircle(cx, cy, 1.8f * density * (0.5f + g[n + 3]), spark)
                    }
                }
            }
        }
    }
}

@Composable
fun rememberDust(): Dust {
    val layer = rememberGraphicsLayer()
    return remember(layer) { Dust(layer) }
}

@Composable
fun Modifier.dust(dust: Dust): Modifier = then(remember(dust) { dust.modifier() })
