package __PACKAGE__;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.WindowManager;
import android.util.TypedValue;
import android.view.animation.PathInterpolator;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.LinkedHashMap;

// The look and the motion are the native app's (Decision 982).
// The reminder card shown in the middle of the screen over whatever app is open (Decision 373). One card at a time: the oldest unanswered,
// with "N more after this"; answering it blows it away and brings the next (Decision 977). A card goes if its notification goes (Done, Snooze
// or a swipe-away elsewhere). Added also while the phone is locked: it is then under the lock screen and is the first thing seen after
// unlocking. It stays until the reminder is dealt with (Decision 374). Shows only what the notification shows.
// Needs the "display over other apps" permission; without it nothing is shown and the notification does its work.
public final class ArklyReminderCard {
    private static final long CHECK_MS = 2000L;
    private static final Handler H = new Handler(Looper.getMainLooper());
    private static final LinkedHashMap<Integer, Notification> WAITING = new LinkedHashMap<>(); // oldest first; ringing again keeps its place
    private static final LinkedHashMap<Integer, Long> ADDED = new LinkedHashMap<>();
    private static LinearLayout container;
    private static LinearLayout card;
    private static TextView more;
    private static WindowManager wm;
    private static Context app;
    private static int shown;
    private static boolean dusting;
    private static int risen; // ringing again redraws the card where it stands

    private ArklyReminderCard() {}

    public static boolean hasCards() { return !WAITING.isEmpty() || dusting; }

    public static boolean allowed(Context c) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(c);
    }

    public static void show(Context ctx, int id, Notification n) {
        try {
            app = ctx.getApplicationContext();
            if (n == null || !allowed(app)) return;
            WAITING.put(id, n);
            ADDED.put(id, System.currentTimeMillis());
            if (id == shown) shown = 0; // drawn again with what it says now
            render();
            H.removeCallbacks(CHECK);
            H.postDelayed(CHECK, CHECK_MS);
        } catch (Throwable ignored) { /* no card; the notification stands */ }
    }

    public static void remove(int id) {
        try {
            ADDED.remove(id);
            if (WAITING.remove(id) != null) render();
        } catch (Throwable ignored) { /* already gone */ }
    }

    private static final Runnable CHECK = new Runnable() {
        @Override public void run() {
            long now = System.currentTimeMillis();
            for (Integer id : new ArrayList<>(WAITING.keySet())) {
                Long at = ADDED.get(id);
                if ((at == null || now - at >= CHECK_MS) && !stillShowing(app, id)) remove(id);
            }
            if (!WAITING.isEmpty()) H.postDelayed(this, CHECK_MS);
        }
    };

    // Puts the oldest waiting reminder on the card, or takes the window away when none is left.
    private static void render() {
        if (dusting) return;
        if (WAITING.isEmpty()) {
            shown = 0; card = null; risen = 0;
            if (container != null && wm != null) { wm.removeView(container); container = null; }
            return;
        }
        int first = WAITING.keySet().iterator().next();
        if (card == null || first != shown) {
            if (container == null) window();
            container.removeAllViews();
            shown = first;
            card = build(first, WAITING.get(first));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            container.addView(card, lp);
            if (first != risen) rise(card);
            risen = first;
        }
        int after = WAITING.size() - 1;
        more.setText(after + " more after this");
        more.setVisibility(after > 0 ? android.view.View.VISIBLE : android.view.View.GONE);
    }

    private static int dp(float v) { return (int) (v * app.getResources().getDisplayMetrics().density); }

    // Sizes, weights and line heights are the native card's. Text grows to 1.3 times at most.
    private static TextView line(LinearLayout into, int colour, float sp, float lineSp, String family, int style, int topDp, int bottomDp) {
        TextView t = new TextView(app);
        float unit = app.getResources().getDisplayMetrics().density * Math.min(1.3f, app.getResources().getConfiguration().fontScale);
        t.setTextSize(TypedValue.COMPLEX_UNIT_PX, sp * unit);
        t.setTypeface(Typeface.create(family, style));
        t.setTextColor(colour); t.setGravity(Gravity.CENTER);
        t.setIncludeFontPadding(false);
        t.setMinHeight(dp(topDp) + dp(bottomDp) + (int) (lineSp * unit));
        t.setLineSpacing(Math.max(0f, lineSp * unit - t.getPaint().getFontMetricsInt(null)), 1f);
        t.setPadding(0, dp(topDp), 0, dp(bottomDp));
        into.addView(t, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        return t;
    }

    private static void rise(android.view.View v) {
        v.setAlpha(0f);
        v.setTranslationY(dp(44));
        v.animate().alpha(1f).translationY(0f).setDuration(300).setInterpolator(new PathInterpolator(0.16f, 1f, 0.3f, 1f)).start();
    }

    private static LinearLayout build(final int id, Notification n) {
        Context c = app;
        CharSequence text = n.extras != null ? n.extras.getCharSequence(Notification.EXTRA_TEXT) : null;
        PendingIntent snooze = null, stop = null;
        if (n.actions != null) {
            for (Notification.Action a : n.actions) {
                String s = String.valueOf(a.title).toLowerCase();
                if (s.contains("snooze")) snooze = a.actionIntent; else if (stop == null) stop = a.actionIntent;
            }
        }
        final PendingIntent snoozeIntent = snooze, stopIntent = stop;
        int pad = dp(18);
        LinearLayout out = new LinearLayout(c);
        out.setOrientation(LinearLayout.VERTICAL);
        out.setGravity(Gravity.CENTER_HORIZONTAL);
        out.setPadding(pad, pad, pad, pad);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xF70F2019); bg.setCornerRadius(dp(28));
        out.setBackground(bg);
        TextView head = line(out, 0xFFD9B871, 12, 16, "sans-serif-medium", Typeface.NORMAL, 0, 0);
        head.setText("REMINDER");
        head.setLetterSpacing(4f / 12f);
        TextView x = line(out, 0xFFEFE8D8, 24, 32, "sans-serif", Typeface.BOLD, 8, 18);
        x.setText(text == null || text.length() == 0 ? "Reminder" : text);
        x.setMaxLines(4);
        x.setEllipsize(android.text.TextUtils.TruncateAt.END);
        more = line(out, 0xFFA8A18F, 14, 20, "sans-serif", Typeface.NORMAL, 0, 12);
        final ArklySwipeTrack track = new ArklySwipeTrack(c, c.getResources().getDisplayMetrics().density);
        out.addView(track, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(96)));
        track.listener = (isSnooze) -> answer(id, isSnooze, isSnooze ? snoozeIntent : stopIntent, track);
        return out;
    }

    // Told at once; the card blows away once the handle has reached its end.
    private static void answer(int id, boolean snooze, PendingIntent action, android.view.View track) {
        Context c = app;
        final android.view.View leaving = card;
        dusting = true;
        // Freed from the service first, so the notification can then be removed.
        ArklyReminderSound.answered(c, id);
        try { if (action != null) action.send(); } catch (Throwable ignored) { /* the notification's own button still works */ }
        if (action == null) {
            try { ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(id); } catch (Throwable ignored) { /* gone */ }
        }
        WAITING.remove(id); ADDED.remove(id);
        H.postDelayed(() -> blow(leaving, snooze), 120L);
    }

    private static void blow(android.view.View leaving, boolean snooze) {
        Bitmap picture = null;
        int w = leaving == null ? 0 : leaving.getWidth(), h = leaving == null ? 0 : leaving.getHeight();
        try {
            if (w > 0 && h > 0) {
                picture = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                leaving.draw(new Canvas(picture));
            }
        } catch (Throwable ignored) { picture = null; }
        try {
            // Room above and below for the dust; the window stays centred, so the card's picture does not move.
            int room = dp(110), tall = Math.max(h, dp(120));
            ArklyDustView dust = new ArklyDustView(app, picture, 0, room + (tall - h) / 2f, snooze, 0.75f, 0.8f, 24, true);
            container.removeAllViews();
            container.addView(dust, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, tall + room * 2));
            dust.blow(() -> H.postDelayed(ArklyReminderCard::next, 150L));
        } catch (Throwable t) { next(); }
    }

    private static void next() {
        dusting = false; card = null; shown = 0;
        try {
            if (container != null) container.removeAllViews();
            render();
        } catch (Throwable ignored) { /* already gone */ }
    }

    // Centred on the screen (Decision 436): at most 600 dp wide with the same space on both sides, and clear of a camera cutout on
    // either side, so in landscape it is not pushed to the side away from the cutout. Recomputed on every measure, so a rotation follows.
    private static void window() {
        Context c = app;
        wm = (WindowManager) c.getSystemService(Context.WINDOW_SERVICE);
        container = new LinearLayout(c) {
            @Override protected void onMeasure(int w, int h) {
                float dd = getResources().getDisplayMetrics().density;
                int side = Math.max((int) (14 * dd), (android.view.View.MeasureSpec.getSize(w) - (int) (600 * dd)) / 2);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    android.view.WindowInsets wi = getRootWindowInsets();
                    android.view.DisplayCutout dc = wi == null ? null : wi.getDisplayCutout();
                    if (dc != null) side = Math.max(side, Math.max(dc.getSafeInsetLeft(), dc.getSafeInsetRight()) + (int) (14 * dd));
                }
                if (getPaddingLeft() != side || getPaddingRight() != side) setPadding(side, 0, side, 0);
                super.onMeasure(w, h);
            }
        };
        container.setOrientation(LinearLayout.VERTICAL);
        container.setClipToPadding(false); // the dust drifts on to the edges
        container.setClipChildren(false);
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE;
        WindowManager.LayoutParams wp = new WindowManager.LayoutParams(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT, type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT);
        wp.gravity = Gravity.CENTER;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) wp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        wm.addView(container, wp);
    }

    private static boolean stillShowing(Context c, int id) {
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
            for (android.service.notification.StatusBarNotification s : nm.getActiveNotifications()) if (s.getId() == id) return true;
            return false;
        } catch (Throwable t) { return true; }
    }
}
