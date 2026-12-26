package com.arkly.next.store

import java.util.Locale

// The dictation languages, insertion and round rules of the current app (src/js/speechlangs.js, speech.js and app.js;
// Decisions 411 to 413), pure JVM (Decision 930).
object SpeechKit {
    val LANGS = ("af-ZA sq-AL am-ET ar-SA ar-EG ar-AE ar-IQ ar-JO ar-KW ar-LB ar-MA ar-QA ar-DZ ar-TN hy-AM az-AZ eu-ES bn-IN bn-BD " +
        "bs-BA bg-BG my-MM ca-ES zh-CN zh-TW yue-Hant-HK hr-HR cs-CZ da-DK nl-NL nl-BE en-US en-GB en-IN en-AU en-CA en-IE en-NZ en-ZA " +
        "en-SG en-PH en-NG en-KE et-EE fil-PH fi-FI fr-FR fr-CA fr-BE fr-CH gl-ES ka-GE de-DE de-AT de-CH el-GR gu-IN he-IL hi-IN hu-HU " +
        "is-IS id-ID ga-IE it-IT it-CH ja-JP jv-ID kn-IN kk-KZ km-KH ko-KR lo-LA lv-LV lt-LT mk-MK ms-MY ml-IN mr-IN mn-MN ne-NP nb-NO " +
        "fa-IR pl-PL pt-BR pt-PT pa-IN ro-RO ru-RU sr-RS si-LK sk-SK sl-SI es-ES es-MX es-US es-AR es-CO es-CL es-PE es-VE su-ID sw-KE " +
        "sw-TZ sv-SE ta-IN te-IN th-TH tr-TR uk-UA ur-PK uz-UZ vi-VN zu-ZA").split(" ")

    private fun base(tag: String) = tag.substringBefore('-')
    private val counts = LANGS.groupingBy(::base).eachCount()
    private val SHORT = mapOf("US" to "US", "GB" to "UK", "AE" to "UAE", "HK" to "Hong Kong")

    /** "Tamil", or with the region where a language has several entries: "English (US)". */
    fun name(tag: String): String {
        if (tag == "yue-Hant-HK") return "Cantonese (Hong Kong)"
        val base = base(tag)
        val region = tag.substringAfterLast('-')
        if (base == "zh") return "Chinese (${if (region == "CN") "Mandarin, Simplified" else "Mandarin, Traditional"})"
        val name = Locale.forLanguageTag(base).getDisplayLanguage(Locale.ENGLISH).ifEmpty { tag }
        if ((counts[base] ?: 0) <= 1) return name
        return "$name (${SHORT[region] ?: Locale.forLanguageTag(tag).getDisplayCountry(Locale.ENGLISH).ifEmpty { region }})"
    }

    /** The name in the language itself; empty when it adds nothing. */
    fun ownName(tag: String): String {
        if (base(tag) == "en") return ""
        val l = Locale.forLanguageTag(base(tag))
        val own = l.getDisplayLanguage(l)
        val shown = name(tag).lowercase()
        return if (own.isNotEmpty() && !shown.startsWith(own.lowercase())) own else ""
    }

    /** The last one used, else the first of the phone's languages the service has, else English (US). */
    fun start(recent: List<String>, phone: List<String>): String {
        recent.firstOrNull()?.takeIf { it in LANGS }?.let { return it }
        for (t in phone) {
            if (t in LANGS) return t
            LANGS.firstOrNull { base(it) == base(t) }?.let { return it }
        }
        return "en-US"
    }

    /** The text with [phrase] put over the selection, and where the cursor then stands. A space leads when needed. */
    fun insert(text: String, from: Int, to: Int, phrase: String, newLine: Boolean): Pair<String, Int> {
        val a = minOf(from, to).coerceIn(0, text.length)
        val b = maxOf(from, to).coerceIn(0, text.length)
        val lead = if (a > 0 && !text[a - 1].isWhitespace()) " " else ""
        val add = lead + phrase + if (newLine) "\n" else ""
        return text.substring(0, a) + add + text.substring(b) to a + add.length
    }

    /** What to do when a recognition round is over. */
    sealed class Next {
        object Again : Next()
        object Later : Next() // a dropped round, tried again quietly after RETRY_MS
        class Stop(val reason: String) : Next() // empty: nothing to say
    }

    const val RETRY_MS = 600L
    const val GUARD_MS = 3000L

    /** Android's error numbers as the current app's reasons; null for silence or no match, which only end the round. */
    fun reason(code: Int): String? = when (code) {
        6, 7 -> null
        1, 2, 4, 11 -> "network"
        12, 13 -> "language"
        9 -> "permission"
        8 -> "busy"
        else -> "other"
    }

    class Rounds {
        var active = true // false once Stop is pressed
        private var lastStart = 0L
        private var quick = 0
        private var dropped = 0

        fun began(now: Long) { lastStart = now }
        fun heard() { dropped = 0 }

        fun failed(reason: String): Next {
            if (reason == "network" && active && dropped < 3) { dropped++; return Next.Later }
            return Next.Stop(if (active) reason else "") // stopping is not a failure
        }

        fun ended(now: Long): Next {
            if (!active) return Next.Stop("")
            quick = if (now - lastStart < 700) quick + 1 else 0 // rounds that end at once: something is wrong, do not loop
            return if (quick >= 5) Next.Stop("other") else Next.Again
        }
    }

    fun message(reason: String) = when (reason) {
        "device" -> "This phone has no speech recognition service"
        "network", "language" -> "Check Internet Connection"
        "permission" -> "Dictation needs the microphone"
        "busy" -> "The speech recognizer is busy; try again"
        "start" -> "Dictation could not start"
        else -> "Dictation stopped"
    }
}
