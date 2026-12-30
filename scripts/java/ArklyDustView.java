package __PACKAGE__;

import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.provider.Settings;
import android.view.View;
import android.view.animation.LinearInterpolator;
import java.util.Random;

// An answered alarm breaks into grains of its own picture and blows off the way it was swiped, with "Snoozed" or "Stopped" behind
// (Decision 977; the native app's Decision 940). Nothing moves with animations switched off: the word shows for a moment.
public class ArklyDustView extends View {
    private static final long MS = 1100L, STILL_MS = 700L;
    private static final float FLIGHT = 0.5f; // the share of the whole time one grain flies
    private final Bitmap picture;
    private final float left, top, rise, wordPx;
    private final boolean pill; // the card's word stands on a pill
    private final int dir, tint, wordColour;
    private final String word;
    private final Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG), spark = new Paint(Paint.ANTI_ALIAS_FLAG), text = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Rect from = new Rect();
    private final RectF to = new RectF();
    private float[] grains = new float[0]; // x, y, delay, r1, r2
    private int cell = 4;
    private float t = 0f;
    private boolean still;

    // left, top: where the picture was. fromY: the handle's height as a share of the picture. The handle is at the side swiped to.
    public ArklyDustView(Context c, Bitmap picture, float left, float top, boolean snooze, float fromY, float rise, float wordSp, boolean pill) {
        super(c);
        this.picture = picture; this.left = left; this.top = top; this.rise = rise; this.pill = pill;
        wordPx = wordSp * c.getResources().getDisplayMetrics().density * Math.min(1.3f, c.getResources().getConfiguration().fontScale);
        dir = snooze ? -1 : 1;
        tint = snooze ? 0xFF4CC794 : 0xFFE24848;
        wordColour = !pill ? tint : snooze ? 0xFF9FE0C2 : 0xFFFF7A7A;
        word = snooze ? "Snoozed" : "Stopped";
        still = picture == null || Settings.Global.getFloat(c.getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f;
        if (!still) cut(fromY);
    }

    public void blow(Runnable done) {
        if (still) { t = 1f; invalidate(); postDelayed(done, STILL_MS); return; }
        ValueAnimator a = ValueAnimator.ofFloat(0f, 1f);
        a.setDuration(MS); a.setInterpolator(new LinearInterpolator());
        a.addUpdateListener((x) -> { t = (float) x.getAnimatedValue(); invalidate(); });
        a.addListener(new AnimatorListenerAdapter() {
            @Override public void onAnimationEnd(Animator x) { done.run(); }
        });
        a.start();
    }

    private void cut(float fromY) {
        int w = picture.getWidth(), h = picture.getHeight();
        int[] pixels = new int[w * h];
        picture.getPixels(pixels, 0, w, 0, 0, w, h);
        cell = Math.max(4, w / 110);
        int[] found = new int[6000];
        int n;
        while (true) {
            n = 0;
            boolean full = false;
            for (int y = 0; y < h && !full; y += cell) for (int x = 0; x < w; x += cell) {
                boolean seen = false;
                for (int j = y; !seen && j < Math.min(h, y + cell); j++) for (int i = x; i < Math.min(w, x + cell); i++) if ((pixels[j * w + i] >>> 24) > 24) { seen = true; break; }
                if (!seen) continue;
                if (n == found.length) { full = true; break; }
                found[n++] = y * w + x;
            }
            if (!full) break;
            cell += 2;
        }
        float fromX = dir < 0 ? 0f : w;
        float far = (float) Math.hypot(w, Math.max(fromY, 1f - fromY) * h);
        Random random = new Random(n);
        grains = new float[n * 5];
        for (int k = 0; k < n; k++) {
            float x = found[k] % w, y = found[k] / w;
            float dist = Math.max(0f, Math.min(1f, (float) Math.hypot(x - fromX, y - fromY * h) / far));
            grains[k * 5] = x;
            grains[k * 5 + 1] = y;
            grains[k * 5 + 2] = (1f - FLIGHT) * (0.82f * dist + 0.18f * random.nextFloat()); // nearest to the handle lets go first
            grains[k * 5 + 3] = random.nextFloat();
            grains[k * 5 + 4] = random.nextFloat();
        }
    }

    @Override
    protected void onDraw(Canvas canvas) {
        float d = getResources().getDisplayMetrics().density;
        float in = still ? 1f : Math.max(0f, Math.min(1f, (t - 0.35f) / 0.35f));
        text.setColor(wordColour); text.setAlpha((int) (255 * in));
        text.setTextAlign(Paint.Align.CENTER); text.setTypeface(Typeface.DEFAULT_BOLD);
        text.setTextSize(wordPx);
        if (pill) {
            float hw = text.measureText(word) / 2f + 28f * d, hh = wordPx * 0.67f + 12f * d;
            spark.setColor(0xFF0F2019); spark.setAlpha((int) (247 * in));
            canvas.drawRoundRect(new RectF(getWidth() / 2f - hw, getHeight() / 2f - hh, getWidth() / 2f + hw, getHeight() / 2f + hh), hh, hh, spark);
        }
        canvas.drawText(word, getWidth() / 2f, getHeight() / 2f - (text.ascent() + text.descent()) / 2f, text);
        if (still) return;
        for (int g = 0; g < grains.length; g += 5) {
            float p = Math.max(0f, Math.min(1f, (t - grains[g + 2]) / FLIGHT)), e = p * p, r1 = grains[g + 3], r2 = grains[g + 4];
            float alpha = 1f - e;
            if (alpha <= 0.01f) continue;
            float dx = dir * e * (70f + 170f * r1) + (float) Math.sin(p * 7f + r2 * 6.3f) * 9f * p;
            float dy = -rise * (e * (20f + 130f * r2) + (float) Math.sin(p * 5f + r1 * 6.3f) * 7f * p);
            int x = (int) grains[g], y = (int) grains[g + 1];
            float half = cell * (1f - 0.8f * p) / 2f;
            float cx = left + grains[g] + cell / 2f + dx * d, cy = top + grains[g + 1] + cell / 2f + dy * d;
            from.set(x, y, Math.min(x + cell, picture.getWidth()), Math.min(y + cell, picture.getHeight()));
            to.set(cx - half, cy - half, cx + half, cy + half);
            paint.setAlpha((int) (alpha * 255));
            canvas.drawBitmap(picture, from, to, paint);
            float glow = 4f * p * (1f - p);
            if (r2 > 0.83f && glow > 0f) { // one grain in six glows in the answer's colour as it lets go
                spark.setColor(tint); spark.setAlpha((int) (glow * alpha * 255));
                canvas.drawCircle(cx, cy, 1.8f * d * (0.5f + r1), spark);
            }
        }
    }
}
