package __PACKAGE__;

import android.app.Activity;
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
import android.widget.TextClock;
import android.widget.TextView;
import java.lang.ref.WeakReference;
import java.util.List;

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
    private TextView more;
    private int shown;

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
        host.setBackgroundColor(Color.parseColor("#14141A"));
        setContentView(host);
        render(false);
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

    private TextView line(CharSequence s, int colour, float sp, int topDp) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextColor(colour); t.setTextSize(sp); t.setGravity(Gravity.CENTER);
        t.setPadding(0, dp(topDp), 0, 0);
        column.addView(t);
        return t;
    }

    private TextClock clock(String twelve, String day, int colour, float sp) {
        TextClock t = new TextClock(this);
        t.setFormat12Hour(twelve); t.setFormat24Hour(day);
        t.setTextColor(colour); t.setTextSize(sp); t.setGravity(Gravity.CENTER);
        column.addView(t);
        return t;
    }

    private void build(final int id, boolean arriving) {
        shown = id;
        Notification n = ArklyReminderSound.shownNotification(id);
        String title = getIntent().getStringExtra("title"), text = getIntent().getStringExtra("text");
        if (n != null && n.extras != null) {
            CharSequence a = n.extras.getCharSequence(Notification.EXTRA_TITLE), b = n.extras.getCharSequence(Notification.EXTRA_TEXT);
            title = a == null ? "" : a.toString();
            text = b == null ? "" : b.toString();
        }
        int grey = Color.parseColor("#8D8DA0"), pad = dp(24);
        column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER);
        column.setPadding(pad, pad, pad, pad);
        clock("h:mm a", "HH:mm", Color.WHITE, 48);
        clock("EEE, d MMM yyyy", "EEE, d MMM yyyy", grey, 16);
        line(title == null || title.isEmpty() ? "Reminder" : title, grey, 12, 36);
        TextView x = line(text == null ? "" : text, Color.WHITE, 30, 8);
        x.setTypeface(null, android.graphics.Typeface.BOLD);
        more = line("", grey, 14, 10);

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
        LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(84));
        tp.topMargin = dp(40);
        track.setLayoutParams(tp);
        track.listener = (isSnooze) -> answer(id, isSnooze, isSnooze ? snoozeIntent : stopIntent, track);
        column.addView(track);

        page = new ScrollView(this);
        page.setFillViewport(true);
        page.addView(column, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        host.removeAllViews();
        host.addView(page);
        if (arriving) { // the next one arrives as a page does
            page.setAlpha(0f);
            page.setTranslationX(dp(44));
            page.animate().alpha(1f).translationX(0f).setDuration(300).setInterpolator(new android.view.animation.DecelerateInterpolator(2f)).start();
        }
    }

    private void answer(int id, boolean snooze, PendingIntent action, View track) {
        busy = true;
        Bitmap picture = null;
        int w = column.getWidth(), h = column.getHeight();
        try {
            if (w > 0 && h > 0) {
                picture = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                column.draw(new Canvas(picture));
            }
        } catch (Throwable ignored) { picture = null; }
        float fromY = h > 0 ? (track.getTop() + track.getHeight() / 2f) / h : 0.8f;
        // Freed from the service first, so the notification can then be removed.
        ArklyReminderSound.answered(this, id);
        try { if (action != null) action.send(); } catch (Throwable ignored) { /* the notification's own button still works */ }
        if (action == null) {
            try { ((NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE)).cancel(id); } catch (Throwable ignored) { /* gone */ }
        }
        ArklyDustView dust = new ArklyDustView(this, picture, 0, -page.getScrollY(), snooze, fromY, 1f, 36);
        page.setVisibility(View.INVISIBLE);
        host.addView(dust);
        dust.blow(() -> {
            busy = false;
            if (isFinishing()) return;
            page = null;
            render(true);
        });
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
        if (open != null && open.get() == this) open = null;
        super.onDestroy();
    }
}
