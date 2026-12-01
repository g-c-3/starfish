package __PACKAGE__;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.webkit.JavascriptInterface;
import java.io.File;

// Update by patch (patch-update.js, Decision 620). Reachable from the app's own page only, as window.ArklyPatch.
// Applies the downloaded patch (cache/update/arkly-update.patch) to this install's APK and writes cache/update/arkly-update.apk,
// which the page then hands to the system installer as it does a whole APK. Android still refuses an install signed with another key.
// One job at a time on a background thread, polled with status(). The patch file is deleted when the job ends.
// Only a plain single-file install qualifies: a split install (a store bundle) reports supported() false.
public class ArklyPatchBridge {
    private final Context ctx;
    private volatile String state = "idle";
    private volatile String code = "";

    public ArklyPatchBridge(Context ctx) {
        this.ctx = ctx;
    }

    @JavascriptInterface
    public boolean supported() {
        try {
            ApplicationInfo ai = ctx.getApplicationInfo();
            boolean single = ai.splitSourceDirs == null || ai.splitSourceDirs.length == 0;
            return single && ai.sourceDir != null && new File(ai.sourceDir).isFile();
        } catch (Exception e) {
            return false;
        }
    }

    // Starts the job. false when unsupported or one is still running.
    @JavascriptInterface
    public synchronized boolean start() {
        if (!supported() || "running".equals(state)) return false;
        final File dir = new File(ctx.getCacheDir(), "update");
        final File patch = new File(dir, "arkly-update.patch");
        final File out = new File(dir, "arkly-update.apk");
        final File old = new File(ctx.getApplicationInfo().sourceDir);
        if (!patch.isFile()) return false;
        state = "running";
        code = "";
        new Thread(new Runnable() {
            @Override
            public void run() {
                String r;
                try {
                    r = ArklyPatchCore.apply(old, patch, out);
                } catch (Throwable t) {
                    r = "io";
                }
                patch.delete();
                code = r;
                state = ArklyPatchCore.OK.equals(r) ? "done" : "error";
            }
        }, "arkly-patch").start();
        return true;
    }

    // {"state":"idle|running|done|error","code":""}
    @JavascriptInterface
    public String status() {
        return "{\"state\":\"" + state + "\",\"code\":\"" + code + "\"}";
    }
}
