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
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.ArrayList;
import java.util.LinkedHashMap;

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
            shown = 0; card = null;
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
            lp.setMargins(0, 0, 0, dp(10));
            container.addView(card, lp);
        }
        int after = WAITING.size() - 1;
        more.setText(after + " more after this");
        more.setVisibility(after > 0 ? android.view.View.VISIBLE : android.view.View.GONE);
    }

    private static int dp(float v) { return (int) (v * app.getResources().getDisplayMetrics().density); }

    private static LinearLayout build(final int id, Notification n) {
        Context c = app;
        CharSequence title = n.extras != null ? n.extras.getCharSequence(Notification.EXTRA_TITLE) : null;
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
        bg.setColor(Color.parseColor("#F2191920")); bg.setCornerRadius(dp(28));
        out.setBackground(bg);
        out.setElevation(dp(12));
        TextView t = new TextView(c);
        t.setText(title == null || title.length() == 0 ? "Reminder" : title);
        t.setTextColor(Color.parseColor("#8D8DA0")); t.setTextSize(12); t.setGravity(Gravity.CENTER);
        out.addView(t);
        TextView x = new TextView(c);
        x.setText(text == null ? "" : text);
        x.setTextColor(Color.WHITE); x.setTextSize(24); x.setTypeface(null, Typeface.BOLD); x.setGravity(Gravity.CENTER);
        x.setPadding(0, dp(6), 0, dp(6));
        out.addView(x);
        more = new TextView(c);
        more.setTextColor(Color.parseColor("#8D8DA0")); more.setTextSize(13); more.setGravity(Gravity.CENTER);
        out.addView(more);
        final ArklySwipeTrack track = new ArklySwipeTrack(c, c.getResources().getDisplayMetrics().density);
        LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(76));
        tp.topMargin = dp(10);
        track.setLayoutParams(tp);
        track.listener = (isSnooze) -> answer(id, isSnooze, isSnooze ? snoozeIntent : stopIntent, track);
        out.addView(track);
        return out;
    }

    private static void answer(int id, boolean snooze, PendingIntent action, android.view.View track) {
        Context c = app;
        Bitmap picture = null;
        int w = card == null ? 0 : card.getWidth(), h = card == null ? 0 : card.getHeight();
        try {
            if (w > 0 && h > 0) {
                picture = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                card.draw(new Canvas(picture));
            }
        } catch (Throwable ignored) { picture = null; }
        dusting = true;
        float fromY = h > 0 ? (track.getTop() + track.getHeight() / 2f) / h : 0.8f;
        // Freed from the service first, so the notification can then be removed.
        ArklyReminderSound.answered(c, id);
        try { if (action != null) action.send(); } catch (Throwable ignored) { /* the notification's own button still works */ }
        if (action == null) {
            try { ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(id); } catch (Throwable ignored) { /* gone */ }
        }
        WAITING.remove(id); ADDED.remove(id);
        try {
            ArklyDustView dust = new ArklyDustView(c, picture, 0, 0, snooze, fromY, 0.25f, 28);
            container.removeAllViews();
            container.addView(dust, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, Math.max(h, dp(120))));
            dust.blow(ArklyReminderCard::next);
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
