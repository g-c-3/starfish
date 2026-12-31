package __PACKAGE__;

import android.app.Activity;
import android.view.animation.PathInterpolator;
import android.util.TypedValue;
import android.text.format.DateFormat;
import android.graphics.drawable.GradientDrawable;
import android.graphics.Typeface;
import android.content.IntentFilter;
import android.content.BroadcastReceiver;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.lang.ref.WeakReference;
import java.util.List;

// The look and the motion are the native app's (Decision 982).
// The reminder screen that appears over the lock screen and turns the screen on when a reminder fires (Decision 368): the time and date, the
// reminder's text and a swipe track (Decisions 371, 372): swipe left to snooze, right to stop. They fire the same actions as the
// notification's buttons, so the app handles Snooze and Done exactly as it does from the notification. Reminders ringing together are
// answered one at a time, oldest first; an answered one blows away as dust (Decision 977). Nothing is read from the app's data: the text is
// what the notification already shows on the lock screen ("Vault Reminder" for Vault reminders). Built in code, no layout file.
public class ArklyAlarmActivity extends Activity {
    private static WeakReference<ArklyAlarmActivity> open;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean busy; // an answer is blowing away
    private final Runnable end = () -> { if (!busy) finish(); };
    private FrameLayout host;
    private ScrollView page;
    private LinearLayout column;
    private TextView more, hint, time, date;
    private ArklySwipeTrack swipe;
    private int shown;
    private boolean silenced, answered;
    private final Runnable tick = new Runnable() {
        @Override public void run() { now(); handler.postDelayed(this, 1000L); }
    };
    // The power button silences (the screen is held on here, so it goes off only that way).
    private final BroadcastReceiver off = new BroadcastReceiver() {
        @Override public void onReceive(Context c, Intent i) { ArklyReminderSoundService.silenceNow(c); }
    };
    private static final int BG = 0xFF0B0F0D, GLOW = 0xFF20392F, INK = 0xFFEFE8D8, SOFT = 0xFFA8A18F, GOLD = 0xFFD9B871;

    // Sound and vibration were silenced: the bell stops and the line under the track says so.
    static void silenced() { ringingIs(false); }

    // A ring arrived.
    static void rang() { ringingIs(true); }

    private static void ringingIs(boolean on) {
        ArklyAlarmActivity a = open == null ? null : open.get();
        if (a == null) return;
        a.runOnUiThread(() -> { a.silenced = !on; a.sayRinging(); });
    }

    private void sayRinging() {
        if (hint == null || swipe == null || answered) return;
        hint.setText(silenced ? "Silenced. Swipe to snooze or stop" : "Swipe to snooze or stop");
        swipe.setMoving(!silenced);
    }

    // Closes the screen when the reminder was dealt with elsewhere (Done or Snooze in the notification or the app).
    public static void closeIfOpen() {
        ArklyAlarmActivity a = open == null ? null : open.get();
        if (a != null && !a.busy) a.finish();
    }

    // The unanswered rings changed.
    static void refresh() {
        ArklyAlarmActivity a = open == null ? null : open.get();
        if (a != null && !a.busy && !a.isFinishing()) a.render(false);
    }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        open = new WeakReference<>(this);
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true); }
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        host = new FrameLayout(this);
        host.setClipToPadding(false); // the dust drifts on to the edges
        host.setClipChildren(false);
        host.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[] { BG, GLOW, BG }));
        edgeToEdge();
        setContentView(host);
        IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(off, f, Context.RECEIVER_EXPORTED); else registerReceiver(off, f);
        render(false);
        handler.post(tick);
    }

    // The gradient runs under the system bars; what is read stays clear of them and of the camera.
    private void edgeToEdge() {
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams p = getWindow().getAttributes();
            p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(p);
        }
        host.setOnApplyWindowInsetsListener((v, in) -> {
            int l = in.getSystemWindowInsetLeft(), t = in.getSystemWindowInsetTop(), r = in.getSystemWindowInsetRight(), b = in.getSystemWindowInsetBottom();
            if (Build.VERSION.SDK_INT >= 28 && in.getDisplayCutout() != null) {
                android.view.DisplayCutout c = in.getDisplayCutout();
                l = Math.max(l, c.getSafeInsetLeft()); t = Math.max(t, c.getSafeInsetTop());
                r = Math.max(r, c.getSafeInsetRight()); b = Math.max(b, c.getSafeInsetBottom());
            }
            v.setPadding(l, t, r, b);
            return in;
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (!busy) render(false);
    }

    private int dp(float v) { return (int) (v * getResources().getDisplayMetrics().density); }

    // Shows the oldest ring still waiting. With none known (a fresh process), what the screen was started with.
    private void render(boolean arriving) {
        List<Integer> waiting = ArklyReminderSound.waiting();
        if (waiting.isEmpty() && arriving) { finish(); return; }
        if (waiting.isEmpty() && page != null) return; // nothing new to show: the timer ends the screen
        int id = waiting.isEmpty() ? getIntent().getIntExtra("nid", 0) : waiting.get(0);
        if (page == null || id != shown) build(id, arriving);
        int after = Math.max(0, waiting.size() - 1);
        more.setText(after + " more after this");
        more.setVisibility(after > 0 ? View.VISIBLE : View.GONE);
        // Shown for a minute from the latest ring, like the sound; the notification stays (Decision 373).
        long latest = ArklyReminderSound.latestRing();
        long left = latest == 0 ? 60000L : latest + ArklyReminderSound.SCREEN_MS - System.currentTimeMillis();
        handler.removeCallbacks(end);
        handler.postDelayed(end, Math.max(1000L, left));
    }

    // Sizes, weights and line heights are the native screen's. Text on this fixed screen grows to 1.3 times at most.
    private TextView line(int colour, float sp, float lineSp, String family, int style, int topDp) {
        TextView t = new TextView(this);
        float unit = getResources().getDisplayMetrics().density * Math.min(1.3f, getResources().getConfiguration().fontScale);
        t.setTextSize(TypedValue.COMPLEX_UNIT_PX, sp * unit);
        t.setTypeface(Typeface.create(family, style));
        t.setTextColor(colour); t.setGravity(Gravity.CENTER);
        t.setIncludeFontPadding(false);
        t.setMinHeight(dp(topDp) + (int) (lineSp * unit));
        t.setLineSpacing(Math.max(0f, lineSp * unit - t.getPaint().getFontMetricsInt(null)), 1f);
        t.setPadding(0, dp(topDp), 0, 0);
        column.addView(t, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        return t;
    }

    private void gap(int heightDp, float weight) {
        column.addView(new View(this), new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(heightDp), weight));
    }

    private void now() {
        java.util.Date d = new java.util.Date();
        if (time != null) time.setText(DateFormat.getTimeFormat(this).format(d));
        if (date != null) date.setText(DateFormat.getMediumDateFormat(this).format(d));
    }

    private void build(final int id, boolean arriving) {
        shown = id;
        answered = false;
        Notification n = ArklyReminderSound.shownNotification(id);
        String text = getIntent().getStringExtra("text");
        if (n != null && n.extras != null) {
            CharSequence b = n.extras.getCharSequence(Notification.EXTRA_TEXT);
            text = b == null ? "" : b.toString();
        }
        column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER_HORIZONTAL);
        column.setPadding(dp(24), dp(24), dp(24), dp(24));
        gap(40, 0f);
        time = line(INK, 57, 64, "sans-serif-light", Typeface.NORMAL, 0);
        date = line(SOFT, 16, 24, "sans-serif-medium", Typeface.NORMAL, 0);
        now();
        gap(0, 1f);
        TextView head = line(GOLD, 14, 20, "sans-serif-medium", Typeface.NORMAL, 0);
        head.setText("REMINDER");
        head.setLetterSpacing(4f / 14f);
        TextView title = line(INK, 32, 40, "sans-serif", Typeface.BOLD, 16);
        title.setText(text == null || text.isEmpty() ? "Reminder" : text);
        title.setMaxLines(3);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        more = line(SOFT, 16, 24, "sans-serif-medium", Typeface.NORMAL, 12);
        gap(0, 1f);

        Notification.Action snooze = null, stop = null;
        if (n != null && n.actions != null) {
            for (Notification.Action act : n.actions) {
                String s = String.valueOf(act.title).toLowerCase();
                if (s.contains("snooze")) snooze = act; else if (stop == null) stop = act;
            }
        }
        final PendingIntent snoozeIntent = snooze != null ? snooze.actionIntent : null;
        final PendingIntent stopIntent = stop != null ? stop.actionIntent : null;
        final ArklySwipeTrack track = new ArklySwipeTrack(this, getResources().getDisplayMetrics().density);
        column.addView(track, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(96)));
        track.listener = (isSnooze) -> answer(id, isSnooze, isSnooze ? snoozeIntent : stopIntent, track);
        swipe = track;
        hint = line(SOFT, 14, 20, "sans-serif", Typeface.NORMAL, 16);
        ((LinearLayout.LayoutParams) hint.getLayoutParams()).bottomMargin = dp(24);
        sayRinging();

        page = new ScrollView(this);
        page.setFillViewport(true);
        page.addView(column, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        host.removeAllViews();
        host.addView(page);
        // Each reminder rises into place.
        page.setAlpha(0f);
        page.setTranslationY(dp(44));
        page.animate().alpha(1f).translationY(0f).setStartDelay(110).setDuration(300).setInterpolator(new PathInterpolator(0.16f, 1f, 0.3f, 1f)).start();
    }

    // Told at once; the screen blows away once the handle has reached its end.
    private void answer(int id, boolean snooze, PendingIntent action, View track) {
        busy = true;
        answered = true;
        // Freed from the service first, so the notification can then be removed.
        ArklyReminderSound.answered(this, id);
        try { if (action != null) action.send(); } catch (Throwable ignored) { /* the notification's own button still works */ }
        if (action == null) {
            try { ((NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE)).cancel(id); } catch (Throwable ignored) { /* gone */ }
        }
        handler.postDelayed(() -> blow(snooze, track), 120L);
    }

    private void blow(boolean snooze, View track) {
        if (isFinishing()) return;
        Bitmap picture = null;
        int w = column.getWidth(), h = column.getHeight();
        try {
            if (w > 0 && h > 0) {
                picture = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                column.draw(new Canvas(picture));
            }
        } catch (Throwable ignored) { picture = null; }
        final Runnable after = () -> {
            busy = false;
            if (isFinishing()) return;
            page = null;
            render(true);
        };
        try {
            ArklyDustView dust = new ArklyDustView(this, picture, 0, -page.getScrollY(), snooze, 0.86f, 1f, 36, false);
            page.setVisibility(View.INVISIBLE);
            host.addView(dust);
            dust.blow(() -> handler.postDelayed(after, 150L));
        } catch (Throwable t) { after.run(); } // out of memory: the answer is already given
    }

    // A volume key silences this ring's sound and vibration; the screen and the swipe track stay (Decision 376).
    // Either volume key (or mute) silences sound and vibration; the key is taken whole, press and release, so the phone neither changes the
    // volume nor shows its panel (Decision 441).
    @Override
    public boolean dispatchKeyEvent(android.view.KeyEvent event) {
        int k = event.getKeyCode();
        if (k == android.view.KeyEvent.KEYCODE_VOLUME_UP || k == android.view.KeyEvent.KEYCODE_VOLUME_DOWN || k == android.view.KeyEvent.KEYCODE_VOLUME_MUTE) {
            if (event.getAction() == android.view.KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) ArklyReminderSoundService.silenceNow(this);
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(end);
        handler.removeCallbacks(tick);
        try { unregisterReceiver(off); } catch (Throwable ignored) { /* not registered */ }
        if (open != null && open.get() == this) open = null;
        super.onDestroy();
    }
}
