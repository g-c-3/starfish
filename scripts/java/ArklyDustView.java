package __PACKAGE__;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.provider.Settings;
import android.view.View;
import android.view.animation.LinearInterpolator;
import java.util.Random;

// An answered alarm breaks into fine dust of its own picture and drifts off the way it was swiped. "Snoozed" or "Stopped" gathers
// out of the dust in gold, stands a moment and blows away too (Decisions 977, 982, 983). Grains turn gold as they fly, and a few
// glint. Nothing moves with animations switched off: the word shows for a moment.
public class ArklyDustView extends View {
    // One timeline, in milliseconds.
    private static final float PAGE_SPREAD = 650f, PAGE_FLIGHT = 750f;  // the screen leaves
    private static final float GATHER_AT = 650f, GATHER_MS = 750f;      // the word forms
    private static final float LEAVE_AT = 2050f, LEAVE_SPREAD = 400f, LEAVE_FLIGHT = 700f; // the word leaves
    private static final long MS = 3150L, STILL_MS = 700L;
    private static final int GOLD = 0xFFE9C46A, GLINT = 0xFFFFF0C2;
    private static final int STEPS = 6, FADES = 12; // grains are drawn in batches of one colour, size and opacity

    // A picture cut into grains, and where each batch of them goes on a frame.
    private static final class Cloud {
        float left, top;
        int cell, n;
        float[] x, y, r1, r2, delay; // delay 0..1 of the spread
        int[] tone, alpha;           // index into colours; the grain's own opacity 0..255
        int[] colours;
        int[] key, count;            // per frame
        float[] px, py, out;
    }

    private final Cloud page, word;
    private final Bitmap wordPicture;
    private final float rise, d;
    private final int dir;
    private final boolean still;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG), grain = new Paint(), glint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private float[] glints = new float[256];
    private int glintCount;
    private float ms = 0f;

    // left, top: where the picture was. fromY: the handle's height as a share of the picture. The handle is at the side swiped to.
    public ArklyDustView(Context c, Bitmap picture, float left, float top, boolean snooze, float fromY, float rise, float wordSp, boolean pill) {
        super(c);
        d = c.getResources().getDisplayMetrics().density;
        this.rise = rise;
        dir = snooze ? -1 : 1;
        float textPx = wordSp * d * Math.min(1.3f, c.getResources().getConfiguration().fontScale);
        wordPicture = draw(snooze ? "Snoozed" : "Stopped", textPx, pill);
        still = picture == null || Settings.Global.getFloat(c.getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f;
        page = still ? null : cut(picture, 26000, dir < 0 ? 0f : picture.getWidth(), fromY * picture.getHeight());
        if (page != null) { page.left = left; page.top = top; }
        word = still ? null : cut(wordPicture, 9000, dir < 0 ? 0f : wordPicture.getWidth(), wordPicture.getHeight() / 2f);
        grain.setStrokeCap(Paint.Cap.SQUARE);
        glint.setStrokeCap(Paint.Cap.ROUND);
    }

    // The word in gold, on its pill for the card.
    private Bitmap draw(String text, float textPx, boolean pill) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setTextSize(textPx); p.setTypeface(Typeface.DEFAULT_BOLD); p.setTextAlign(Paint.Align.CENTER);
        float halfW = p.measureText(text) / 2f + 28f * d, halfH = textPx * 0.67f + 12f * d;
        int w = (int) Math.ceil(halfW * 2f), h = (int) Math.ceil(halfH * 2f);
        Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        if (pill) {
            p.setColor(0xF70F2019);
            c.drawRoundRect(new RectF(0, 0, w, h), halfH, halfH, p);
        }
        p.setColor(0xFFFFFFFF);
        p.setShader(new LinearGradient(0, halfH - textPx / 2f, 0, halfH + textPx / 2f,
            new int[] { 0xFFFFEDB0, 0xFFE9C46A, 0xFFC99A3C }, null, Shader.TileMode.CLAMP));
        c.drawText(text, halfW, halfH - (p.ascent() + p.descent()) / 2f, p);
        return b;
    }

    // Cells about a density-independent pixel across, each with its average colour; larger only if there would be too many.
    private Cloud cut(Bitmap picture, int most, float fromX, float fromY) {
        int w = picture.getWidth(), h = picture.getHeight();
        int[] pixels = new int[w * h];
        picture.getPixels(pixels, 0, w, 0, 0, w, h);
        int cell = Math.max(2, Math.round(d));
        int[] at = new int[most], argb = new int[most];
        int n;
        while (true) {
            n = 0;
            boolean full = false;
            for (int y = 0; y < h && !full; y += cell) for (int x = 0; x < w; x += cell) {
                int a = 0, r = 0, g = 0, b = 0, size = 0;
                for (int j = y; j < Math.min(h, y + cell); j++) for (int i = x; i < Math.min(w, x + cell); i++) {
                    int q = pixels[j * w + i], qa = q >>> 24;
                    a += qa; r += ((q >> 16) & 255) * qa; g += ((q >> 8) & 255) * qa; b += (q & 255) * qa; size++;
                }
                if (a / size <= 10) continue;
                if (n == most) { full = true; break; }
                at[n] = y * w + x;
                argb[n++] = (a / size) << 24 | (r / a) << 16 | (g / a) << 8 | (b / a);
            }
            if (!full) break;
            cell += 1;
        }
        Cloud o = new Cloud();
        o.cell = cell; o.n = n;
        o.x = new float[n]; o.y = new float[n]; o.r1 = new float[n]; o.r2 = new float[n]; o.delay = new float[n];
        o.tone = new int[n]; o.alpha = new int[n];
        int[] bin = new int[512]; // colours that look alike share one
        long[] sum = new long[512 * 4];
        int tones = 0;
        float far = (float) Math.hypot(w, Math.max(fromY, h - fromY));
        Random random = new Random(n);
        for (int k = 0; k < n; k++) {
            float x = at[k] % w, y = at[k] / w;
            o.x[k] = x + cell / 2f; o.y[k] = y + cell / 2f;
            o.r1[k] = random.nextFloat(); o.r2[k] = random.nextFloat();
            float dist = Math.max(0f, Math.min(1f, (float) Math.hypot(x - fromX, y - fromY) / far));
            o.delay[k] = 0.86f * dist + 0.14f * random.nextFloat(); // a wave from the handle, a little ragged
            int q = argb[k], r = (q >> 16) & 255, g = (q >> 8) & 255, b = q & 255;
            int key = (r >> 5) << 6 | (g >> 5) << 3 | (b >> 5);
            if (bin[key] == 0) bin[key] = ++tones;
            int t = bin[key] - 1;
            o.tone[k] = t; o.alpha[k] = q >>> 24;
            sum[t * 4] += r; sum[t * 4 + 1] += g; sum[t * 4 + 2] += b; sum[t * 4 + 3]++;
        }
        o.colours = new int[tones];
        for (int t = 0; t < tones; t++) {
            long c = Math.max(1, sum[t * 4 + 3]);
            o.colours[t] = (int) (sum[t * 4] / c) << 16 | (int) (sum[t * 4 + 1] / c) << 8 | (int) (sum[t * 4 + 2] / c);
        }
        o.key = new int[n]; o.px = new float[n]; o.py = new float[n]; o.out = new float[n * 2];
        o.count = new int[tones * STEPS * FADES + 1];
        return o;
    }

    public void blow(Runnable done) {
        if (still) { invalidate(); postDelayed(done, STILL_MS); return; }
        ValueAnimator a = ValueAnimator.ofFloat(0f, MS);
        a.setDuration(MS); a.setInterpolator(new LinearInterpolator());
        a.addUpdateListener((x) -> { ms = (float) x.getAnimatedValue(); invalidate(); });
        a.addListener(new AnimatorListenerAdapter() {
            @Override public void onAnimationEnd(Animator x) { done.run(); }
        });
        a.start();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        float wx = (getWidth() - wordPicture.getWidth()) / 2f, wy = (getHeight() - wordPicture.getHeight()) / 2f;
        if (still) { paint.setAlpha(255); canvas.drawBitmap(wordPicture, wx, wy, paint); return; }
        glintCount = 0;
        if (ms < PAGE_SPREAD + PAGE_FLIGHT) scatter(canvas, page, 0f, PAGE_SPREAD, PAGE_FLIGHT, false);
        if (ms >= GATHER_AT) {
            word.left = wx; word.top = wy;
            float formed = GATHER_AT + GATHER_MS;
            if (ms < formed) scatter(canvas, word, GATHER_AT, 0.35f * GATHER_MS, 0.65f * GATHER_MS, true);
            else if (ms < LEAVE_AT) { paint.setAlpha(255); canvas.drawBitmap(wordPicture, wx, wy, paint); }
            else scatter(canvas, word, LEAVE_AT, LEAVE_SPREAD, LEAVE_FLIGHT, false);
        }
        sparkle(canvas);
    }

    // Draws the grains of one cloud. gather runs the flight backwards, so they come together.
    private void scatter(Canvas canvas, Cloud o, float start, float spread, float flight, boolean gather) {
        java.util.Arrays.fill(o.count, 0);
        float t = ms - start;
        for (int k = 0; k < o.n; k++) {
            float p = (t - o.delay[k] * spread) / flight;
            p = p < 0f ? 0f : p > 1f ? 1f : p;
            if (gather) p = 1f - p;
            float fade = p <= 0.3f ? 0f : (p - 0.3f) / 0.7f;
            int level = (int) (o.alpha[k] * (1f - fade * fade * (3f - 2f * fade)) / 255f * (FADES - 1) + 0.5f);
            if (level == 0) { o.key[k] = -1; continue; }
            float e = p * p * (1.7f - 0.7f * p); // lets go gently, then gathers speed
            float r1 = o.r1[k], r2 = o.r2[k];
            // Neighbours share a current, so the dust curls instead of jittering.
            float swirlX = (float) Math.sin(o.y[k] / d * 0.045f + p * 4.2f + r2 * 0.9f) * 16f * p;
            float swirlY = (float) Math.cos(o.x[k] / d * 0.038f + p * 3.6f + r1 * 0.9f) * 14f * p;
            o.px[k] = o.left + o.x[k] + (dir * e * (50f + 130f * r1 * r1) + swirlX) * d;
            o.py[k] = o.top + o.y[k] + (-rise * e * (30f + 110f * r2) + rise * swirlY) * d;
            int step = (int) (p * (STEPS - 1) + 0.5f);
            int key = (o.tone[k] * STEPS + step) * FADES + level;
            o.key[k] = key;
            o.count[key]++;
            if (k % 41 == 0 && p > 0.08f && p < 0.85f) glimmer(o.px[k], o.py[k]);
        }
        for (int k = 1; k < o.count.length; k++) o.count[k] += o.count[k - 1];
        for (int k = 0; k < o.n; k++) {
            int key = o.key[k];
            if (key < 0) continue;
            int i = --o.count[key] * 2;
            o.out[i] = o.px[k]; o.out[i + 1] = o.py[k];
        }
        int drawn = 0;
        for (int k = 0; k < o.n; k++) if (o.key[k] >= 0) drawn++;
        for (int key = 0; key < o.count.length - 1; key++) {
            int from = o.count[key], to = key + 1 < o.count.length - 1 ? o.count[key + 1] : drawn;
            if (to <= from) continue;
            int level = key % FADES, step = key / FADES % STEPS, tone = key / FADES / STEPS;
            float along = step / (float) (STEPS - 1);
            grain.setColor(0xFF000000 | mix(o.colours[tone], GOLD, Math.min(1f, along * 1.6f)));
            grain.setAlpha(level * 255 / (FADES - 1));
            grain.setStrokeWidth(Math.max(1f, o.cell * (1f - 0.55f * along)));
            canvas.drawPoints(o.out, from * 2, (to - from) * 2, grain);
        }
    }

    private static int mix(int a, int b, float f) {
        int r = (int) (((a >> 16) & 255) * (1f - f) + ((b >> 16) & 255) * f);
        int g = (int) (((a >> 8) & 255) * (1f - f) + ((b >> 8) & 255) * f);
        int u = (int) ((a & 255) * (1f - f) + (b & 255) * f);
        return r << 16 | g << 8 | u;
    }

    private void glimmer(float x, float y) {
        if (glintCount * 2 == glints.length) glints = java.util.Arrays.copyOf(glints, glints.length * 2);
        glints[glintCount * 2] = x; glints[glintCount * 2 + 1] = y;
        glintCount++;
    }

    // A few motes of light with a soft halo, twinkling out of step.
    private void sparkle(Canvas canvas) {
        for (int i = 0; i < glintCount; i++) {
            float twinkle = (float) Math.sin(ms * 0.012f + i * 2.4f);
            if (twinkle <= 0f) continue;
            float x = glints[i * 2], y = glints[i * 2 + 1];
            glint.setColor(GOLD); glint.setAlpha((int) (55 * twinkle));
            glint.setStrokeWidth(7f * d);
            canvas.drawPoint(x, y, glint);
            glint.setColor(GLINT); glint.setAlpha((int) (230 * twinkle));
            glint.setStrokeWidth(2f * d);
            canvas.drawPoint(x, y, glint);
        }
    }
}
