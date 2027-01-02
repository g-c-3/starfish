package __PACKAGE__;

import android.app.Activity;
import android.app.Application;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.PowerManager;
import android.webkit.JavascriptInterface;

import androidx.core.content.ContextCompat;

// Keeps the app running while a long job runs (Decision 998): a foreground service with a progress notification and a
// partial wake lock. It does no work itself. The page starts and ends it through window.ArklyWork (src/js/keepalive.js).
// The notification holds only the text the page gives it, which names no item. Closing the app ends it.
public class ArklyWorkService extends Service {
    private static final String CHANNEL = "arkly_work_v1";
    private static final int ID = 0x41574b;
    private static final long WAKE_LIMIT_MS = 60L * 60L * 1000L;

    private static final Object LOCK = new Object();
    private static boolean wanted = false;
    private static ArklyWorkService live; // in the foreground
    private static String channelName = "";
    private static String text = "";
    private static int percent = -1;

    private PowerManager.WakeLock wake;
    private int startId;

    public static class Bridge {
        private final Context context;

        public Bridge(final Activity activity) {
            context = activity.getApplicationContext();
            // The page that runs the job goes with its activity.
            activity.getApplication().registerActivityLifecycleCallbacks(new Application.ActivityLifecycleCallbacks() {
                @Override public void onActivityDestroyed(Activity a) { if (a == activity) { stop(); a.getApplication().unregisterActivityLifecycleCallbacks(this); } }
                @Override public void onActivityCreated(Activity a, Bundle b) { }
                @Override public void onActivityStarted(Activity a) { }
                @Override public void onActivityResumed(Activity a) { }
                @Override public void onActivityPaused(Activity a) { }
                @Override public void onActivityStopped(Activity a) { }
                @Override public void onActivitySaveInstanceState(Activity a, Bundle b) { }
            });
        }

        // Call while the app is in front: Android 12 and later refuse a start from the background.
        @JavascriptInterface
        public void start(String channel, String line) {
            synchronized (LOCK) {
                wanted = true;
                channelName = channel;
                text = line;
                percent = -1;
                if (live != null) { live.show(); return; }
            }
            try {
                ContextCompat.startForegroundService(context, new Intent(context, ArklyWorkService.class));
            } catch (Exception e) {
                synchronized (LOCK) { wanted = false; } // the job runs as it did without the service
            }
        }

        @JavascriptInterface
        public void progress(String line, int done) {
            synchronized (LOCK) {
                text = line;
                percent = done;
                if (live != null) live.show();
            }
        }

        // A stop before the service is up is acted on when it comes up: it must reach startForeground() first.
        @JavascriptInterface
        public void stop() {
            synchronized (LOCK) {
                wanted = false;
                if (live != null) live.end();
            }
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        synchronized (LOCK) {
            startId = id;
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) startForeground(ID, build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
                else startForeground(ID, build());
            } catch (Exception e) {
                stopSelf(id);
                return START_NOT_STICKY;
            }
            live = this;
            if (!wanted) { end(); return START_NOT_STICKY; }
            if (wake == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "arkly:work");
                    wake.setReferenceCounted(false);
                }
            }
            if (wake != null) wake.acquire(WAKE_LIMIT_MS);
        }
        return START_NOT_STICKY;
    }

    @SuppressWarnings("deprecation")
    private Notification build() {
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(new NotificationChannel(CHANNEL, channelName.isEmpty() ? "Arkly" : channelName, NotificationManager.IMPORTANCE_LOW));
            b = new Notification.Builder(this, CHANNEL);
        } else {
            b = new Notification.Builder(this);
        }
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (open != null) {
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);
            b.setContentIntent(PendingIntent.getActivity(this, 0, open, flags));
        }
        b.setSmallIcon(android.R.drawable.stat_notify_sync).setContentTitle(text).setOngoing(true).setOnlyAlertOnce(true);
        if (percent >= 0) b.setProgress(100, Math.min(percent, 100), false);
        else b.setProgress(0, 0, true);
        return b.build();
    }

    private void show() {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(ID, build());
        } catch (Exception ignored) { /* notifications are off: the service still runs */ }
    }

    private void release() {
        if (wake != null && wake.isHeld()) wake.release();
    }

    private void end() {
        release();
        live = null;
        stopForeground(true);
        stopSelf(startId);
    }

    // Android 15's time limit for this kind of service.
    public void onTimeout(int id, int type) {
        synchronized (LOCK) { end(); }
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        synchronized (LOCK) { wanted = false; end(); }
    }

    @Override
    public void onDestroy() {
        synchronized (LOCK) {
            release();
            if (live == this) live = null;
        }
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
