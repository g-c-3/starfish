package __PACKAGE__;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.provider.Settings;
import android.view.MotionEvent;
import android.view.View;
import android.view.animation.LinearInterpolator;

// One pill with a round handle holding a ringing golden bell, as the native app draws it (Decision 982): drag it to the left end to
// snooze, to the right end to stop. Let go earlier and it springs back, so a touch does nothing. Green lines pulse outwards on the
// left, red on the right.
public class ArklySwipeTrack extends View {
    public interface Listener { void onSwipe(boolean snooze); }
    public Listener listener;
    private final float d;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private float offset = 0f; // handle position from the centre, -1 (snooze) to 1 (stop)
    private float phase = 0f;  // 0..1, loops: drives the lines and the bell's swing
    private boolean done = false, moving = true;
    private float downX, downOffset;
    private ValueAnimator pulse, back;
    private static final int GREEN = 0xFF1F7A58, GREEN_LINE = 0xFF4CC794, GREEN_WORD = 0xFF9FE0C2, RED = 0xFFE24848, RED_WORD = 0xFFFF7A7A;
    private static final int TRACK = 0xFF151C19, GOLD = 0xFFFFC83D, GOLD_DARK = 0xFFE0A21B, GOLD_RIM = 0xFFC98F12;

    public ArklySwipeTrack(Context c, float density) { super(c); d = density; }

    // Still once silenced, and with animations switched off.
    public void setMoving(boolean on) {
        moving = on;
        if (pulse != null) { pulse.cancel(); pulse = null; }
        phase = 0f;
        if (on && isAttachedToWindow()) start();
        invalidate();
    }

    private void start() {
        pulse = ValueAnimator.ofFloat(0f, 1f);
        pulse.setDuration(3000); pulse.setRepeatCount(ValueAnimator.INFINITE); pulse.setInterpolator(new LinearInterpolator());
        pulse.addUpdateListener((x) -> { phase = (float) x.getAnimatedValue(); invalidate(); });
        pulse.start();
    }

    @Override
    protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        if (moving && pulse == null && !animationsOff()) start();
    }

    private boolean animationsOff() {
        return Settings.Global.getFloat(getContext().getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f;
    }

    @Override
    protected void onDetachedFromWindow() {
        if (pulse != null) { pulse.cancel(); pulse = null; }
        if (back != null) back.cancel();
        super.onDetachedFromWindow();
    }

    private float span() { return Math.max(1f, getWidth() / 2f - getHeight() / 2f); }

    @Override
    protected void onDraw(Canvas c) {
        float w = getWidth(), h = getHeight(), round = h / 2f;
        RectF box = new RectF(0, 0, w, h);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(TRACK);
        c.drawRoundRect(box, round, round, paint);
        int tint = offset < 0 ? GREEN : RED; // the side being pulled towards lights up
        paint.setColor(tint);
        paint.setAlpha((int) (255 * 0.92f * Math.min(1f, Math.abs(offset))));
        c.drawRoundRect(box, round, round, paint);
        // On a narrow pill the handle and its lines shrink, and each word takes the room left beside them.
        float k = Math.min(1f, w / (330f * d));
        float r = (h / 2f - 8f * d) * k;
        float edge = 8f * d;
        float room = w / 2f - (r + 27f * d * k) - edge;
        float scale = Math.min(1.3f, getResources().getConfiguration().fontScale);
        paint.setTextAlign(Paint.Align.CENTER);
        paint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        paint.setTextSize(Math.max(1f, Math.min(18f * d * scale, room / 3.7f))); // "Snooze" is about 3.5 times as wide as its height
        float base = h / 2f - (paint.ascent() + paint.descent()) / 2f;
        paint.setColor(GREEN_WORD);
        c.drawText("Snooze", edge + room / 2f, base, paint);
        paint.setColor(RED_WORD);
        c.drawText("Stop", w - edge - room / 2f, base, paint);
        float cx = w / 2f + offset * span(), cy = h / 2f;
        // lines pulsing outwards in turn
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeWidth(4f * d * k);
        float front = phase * 3.6f;
        for (int n = 0; n < 3; n++) {
            float lit = Math.max(0f, 1f - Math.abs(front - (n + 0.5f)) / 1.1f);
            float rad = r + (8 + n * 8.5f) * d * k;
            RectF arc = new RectF(cx - rad, cy - rad, cx + rad, cy + rad);
            paint.setColor(GREEN_LINE); paint.setAlpha((int) (255 * (0.18f + 0.82f * lit)));
            c.drawArc(arc, 150f, 60f, false, paint);
            paint.setColor(RED); paint.setAlpha((int) (255 * (0.18f + 0.82f * lit)));
            c.drawArc(arc, -30f, 60f, false, paint);
        }
        // the handle and the bell
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(0xFFFFFFFF);
        c.drawCircle(cx, cy, r, paint);
        float unit = r * 0.58f;
        c.save();
        c.rotate((float) (9 * Math.sin(phase * 4 * Math.PI)), cx, cy - unit * 0.7f); // the bell swings from its top
        bell(c, cx, cy + unit * 0.05f, unit);
        c.restore();
    }

    private void bell(Canvas c, float cx, float cy, float u) {
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(GOLD);
        path.reset();
        path.moveTo(cx - 0.86f * u, cy + 0.55f * u);
        path.cubicTo(cx - 0.55f * u, cy + 0.25f * u, cx - 0.72f * u, cy - 0.62f * u, cx, cy - 0.68f * u);
        path.cubicTo(cx + 0.72f * u, cy - 0.62f * u, cx + 0.55f * u, cy + 0.25f * u, cx + 0.86f * u, cy + 0.55f * u);
        path.close();
        c.drawPath(path, paint);
        paint.setColor(0xFFFFE9A0); // a soft highlight down the left
        path.reset();
        path.moveTo(cx - 0.45f * u, cy + 0.3f * u);
        path.cubicTo(cx - 0.42f * u, cy - 0.05f * u, cx - 0.4f * u, cy - 0.42f * u, cx - 0.1f * u, cy - 0.52f * u);
        path.cubicTo(cx - 0.3f * u, cy - 0.35f * u, cx - 0.3f * u, cy - 0.0f * u, cx - 0.33f * u, cy + 0.3f * u);
        path.close();
        c.drawPath(path, paint);
        paint.setColor(GOLD_DARK); // the flared rim
        c.drawOval(new RectF(cx - 0.9f * u, cy + 0.42f * u, cx + 0.9f * u, cy + 0.72f * u), paint);
        paint.setColor(GOLD_RIM);
        c.drawOval(new RectF(cx - 0.78f * u, cy + 0.5f * u, cx + 0.78f * u, cy + 0.68f * u), paint);
        paint.setColor(GOLD);
        c.drawCircle(cx, cy - 0.78f * u, 0.13f * u, paint); // the top ring
        paint.setColor(GOLD_DARK);
        c.drawCircle(cx, cy + 0.86f * u, 0.2f * u, paint);  // the clapper
    }

    // The handle moves by how far the finger has moved, from wherever the pill was touched.
    @Override
    public boolean onTouchEvent(MotionEvent e) {
        if (done) return true;
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                if (getParent() != null) getParent().requestDisallowInterceptTouchEvent(true);
                if (back != null) back.cancel();
                downX = e.getRawX(); downOffset = offset;
                return true;
            case MotionEvent.ACTION_MOVE:
                offset = Math.max(-1f, Math.min(1f, downOffset + (e.getRawX() - downX) / span()));
                invalidate();
                return true;
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL:
                if (e.getActionMasked() == MotionEvent.ACTION_UP && Math.abs(offset) >= 0.85f) {
                    done = true;
                    float end = offset < 0 ? -1f : 1f;
                    if (listener != null) listener.onSwipe(end < 0);
                    back = ValueAnimator.ofFloat(offset, end);
                    back.setDuration(100);
                    back.addUpdateListener((x) -> { offset = (float) x.getAnimatedValue(); invalidate(); });
                } else {
                    final float from = offset;
                    back = ValueAnimator.ofFloat(0f, 0.4f); // seconds
                    back.setDuration(400); back.setInterpolator(new LinearInterpolator());
                    back.addUpdateListener((x) -> { offset = from * spring((float) x.getAnimatedValue()); invalidate(); });
                }
                back.start();
                return true;
            default:
                return true;
        }
    }

    // What is left of the distance t seconds after letting go: a spring of stiffness 1500 and damping ratio 0.6.
    private static float spring(float t) {
        if (t >= 0.4f) return 0f;
        double w = Math.sqrt(1500), z = 0.6, wd = w * Math.sqrt(1 - z * z);
        return (float) (Math.exp(-z * w * t) * (Math.cos(wd * t) + z * w / wd * Math.sin(wd * t)));
    }
}
