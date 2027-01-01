package __PACKAGE__

import android.webkit.JavascriptInterface

// window.ArklyCore: the app's Kotlin part (Phase 173, Decision 988). The file engine is added here.
class ArklyCoreBridge {
    @JavascriptInterface
    fun version(): Int = 1
}
