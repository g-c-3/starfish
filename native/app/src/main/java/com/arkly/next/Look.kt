package com.arkly.next

import android.content.Context
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

/** Light, dark, or as the phone is set (Decision 966). The alarm screen and card stay dark. */
object Look {
    val MODES = listOf("system" to "Same as phone", "light" to "Light", "dark" to "Dark")

    var mode by mutableStateOf("system")
        private set

    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences("look", Context.MODE_PRIVATE)

    fun load(context: Context) { mode = prefs(context).getString("theme", "system") ?: "system" }

    fun save(context: Context, to: String) {
        mode = to
        prefs(context).edit().putString("theme", to).apply()
    }

    @Composable
    fun dark() = when (mode) { "light" -> false; "dark" -> true; else -> isSystemInDarkTheme() }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun LookSettings() {
    val context = LocalContext.current
    Column {
        Text("Appearance", style = MaterialTheme.typography.titleMedium)
        FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Look.MODES.forEach { (mode, name) -> FilterChip(Look.mode == mode, { Look.save(context, mode) }, { Text(name) }) }
        }
    }
}
