package com.arkly.next.store

// The files of a release read from the piece of github.com's release page that lists them (Decision 917), pure JVM. Used when
// GitHub's anonymous allowance for requests to its API, 60 an hour for one internet address, is used up: a mobile network
// shares an address among many people.
object ReleasePage {
    /** [size] in bytes, rounded as the page writes it; 0 when it gives none. */
    class Asset(val name: String, val url: String, val size: Long)

    private val Link = Regex("href=\"(/[^\"]+/releases/download/[^\"/]+/([^\"/]+))\"")
    private val Size = Regex(">\\s*([0-9]+(?:\\.[0-9]+)?) (Bytes|KB|MB|GB)\\s*<")

    fun assets(html: String): List<Asset> {
        val links = Link.findAll(html).toList()
        return links.mapIndexed { i, link ->
            // The size stands between this file's link and the next one's.
            val rest = html.substring(link.range.last + 1, links.getOrNull(i + 1)?.range?.first ?: html.length)
            val size = Size.find(rest)?.let {
                val unit = when (it.groupValues[2]) { "KB" -> 1024.0; "MB" -> 1024.0 * 1024; "GB" -> 1024.0 * 1024 * 1024; else -> 1.0 }
                (it.groupValues[1].toDouble() * unit).toLong()
            } ?: 0L
            Asset(link.groupValues[2], "https://github.com" + link.groupValues[1], size)
        }
    }
}
