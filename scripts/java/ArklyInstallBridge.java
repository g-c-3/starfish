package __PACKAGE__;

import android.Manifest;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.webkit.JavascriptInterface;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;

// Installs cache/update/arkly-update.apk through Android's installer session (patch-update.js, Decision 977), as window.ArklyInstall.
// An APK opened as a file is installed with "Full-screen alarms" switched off (Android 14 and later); a session may ask to keep it.
// It is kept only when it is on now, never turned on. The update that first brings this is still installed the old way.
public class ArklyInstallBridge {
    private final Context ctx;
    private volatile String state = "idle";

    public ArklyInstallBridge(Context ctx) { this.ctx = ctx.getApplicationContext(); }

    @JavascriptInterface
    public boolean supported() { return Build.VERSION.SDK_INT >= 34; }

    // Starts the job. false when unsupported, running, or there is no APK.
    @JavascriptInterface
    public synchronized boolean start() {
        final File apk = new File(new File(ctx.getCacheDir(), "update"), "arkly-update.apk");
        if (!supported() || "running".equals(state) || !apk.isFile()) return false;
        state = "running";
        new Thread(new Runnable() {
            @Override public void run() {
                try { install(apk); state = "done"; } catch (Throwable t) { state = "error"; }
            }
        }, "arkly-install").start();
        return true;
    }

    // "idle", "running", "done" (handed to Android) or "error"
    @JavascriptInterface
    public String status() { return state; }

    private void install(File apk) throws Exception {
        if (Build.VERSION.SDK_INT < 34) throw new IllegalStateException();
        PackageInstaller installer = ctx.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(ctx.getPackageName());
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && nm.canUseFullScreenIntent())
            params.setPermissionState(Manifest.permission.USE_FULL_SCREEN_INTENT, PackageInstaller.SessionParams.PERMISSION_STATE_GRANTED);
        int id = installer.createSession(params);
        try (PackageInstaller.Session session = installer.openSession(id)) {
            try (InputStream in = new FileInputStream(apk); OutputStream out = session.openWrite("arkly.apk", 0, apk.length())) {
                byte[] buf = new byte[65536];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                session.fsync(out);
            }
            // Android adds its answer to this, so it is mutable; it names this app's own receiver.
            PendingIntent answer = PendingIntent.getBroadcast(ctx, id, new Intent(ctx, ArklyInstallReceiver.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
            session.commit(answer.getIntentSender());
        } catch (Exception e) {
            try { installer.abandonSession(id); } catch (Exception ignored) { /* already gone */ }
            throw e;
        }
    }
}
