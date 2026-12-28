@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.arkly.next

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

/** The voice settings: where recordings play by default (Speaker or Earpiece) and noise reduction (Decisions 281, 283, 900). */
object VoiceSettings {
    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences("voice", Context.MODE_PRIVATE)
    fun earpiece(context: Context) = prefs(context).getBoolean("earpiece", false)
    fun setEarpiece(context: Context, on: Boolean) = prefs(context).edit().putBoolean("earpiece", on).apply()
    fun noiseReduction(context: Context) = prefs(context).getBoolean("noise", false)
    fun setNoiseReduction(context: Context, on: Boolean) = prefs(context).edit().putBoolean("noise", on).apply()
}

/** Moves playback to the earpiece and puts the phone's audio mode back (scripts/java/ArklyAudioRouteBridge.java). */
class AudioRoute(context: Context) {
    private val audio = context.applicationContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private var previous = AudioManager.MODE_NORMAL
    private var active = false

    /** False when the phone has no earpiece or refuses it; playback then stays on the speaker. */
    @Suppress("DEPRECATION")
    fun earpiece(): Boolean = runCatching {
        if (!active) previous = audio.mode
        audio.mode = AudioManager.MODE_IN_COMMUNICATION
        active = true
        val ok = if (Build.VERSION.SDK_INT >= 31) audio.availableCommunicationDevices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE }?.let { audio.setCommunicationDevice(it) } == true
        else { audio.isSpeakerphoneOn = false; true }
        if (!ok) restore()
        ok
    }.getOrDefault(false)

    /** Does nothing unless the earpiece is on, so a call's own mode is never touched. */
    @Suppress("DEPRECATION")
    fun restore() {
        if (!active) return
        runCatching {
            if (Build.VERSION.SDK_INT >= 31) audio.clearCommunicationDevice() else audio.isSpeakerphoneOn = false
            audio.mode = previous
        }
        active = false
    }
}

@Composable
fun OutputChips(earpiece: Boolean, enabled: Boolean = true, pick: (Boolean) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        FilterChip(!earpiece, { if (earpiece) pick(false) }, { Text("Speaker") }, enabled = enabled)
        FilterChip(earpiece, { if (!earpiece) pick(true) }, { Text("Earpiece") }, enabled = enabled)
    }
}
