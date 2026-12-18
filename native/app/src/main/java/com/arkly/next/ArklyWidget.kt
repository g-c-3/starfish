package com.arkly.next

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.os.Build
import android.widget.RemoteViews

/** Home-screen quick capture (Decisions 264 to 266, 840): the name opens the app; each other button opens its capture page. Nothing is shown or stored by the widget. */
class ArklyWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        ids.forEach { manager.updateAppWidget(it, views(context)) }
    }

    private fun views(context: Context): RemoteViews {
        val v = RemoteViews(context.packageName, R.layout.widget)
        // One explicit, immutable intent per button; a request code each, as extras do not tell two intents apart.
        listOf(R.id.w_open to null, R.id.w_note to "note", R.id.w_voice to "voice", R.id.w_money to "money",
            R.id.w_reminder to "reminder", R.id.w_location to "location").forEachIndexed { i, (view, kind) ->
            val open = Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            if (kind != null) open.putExtra(CAPTURE, kind)
            v.setOnClickPendingIntent(view, PendingIntent.getActivity(context, 100 + i, open,
                PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0)))
        }
        return v
    }

    companion object { const val CAPTURE = "capture" }
}
