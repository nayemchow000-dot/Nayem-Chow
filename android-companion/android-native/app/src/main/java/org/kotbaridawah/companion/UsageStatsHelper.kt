package org.kotbaridawah.companion

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import android.os.Process
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

object UsageStatsHelper {

    private val dhakaTz: TimeZone = TimeZone.getTimeZone("Asia/Dhaka")

    fun hasUsageAccess(context: Context): Boolean {
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName
            )
        } else {
            @Suppress("DEPRECATION")
            appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName
            )
        }
        return mode == AppOpsManager.MODE_ALLOWED
    }

    fun isIgnoringBatteryOptimizations(context: Context): Boolean {
        val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        return pm.isIgnoringBatteryOptimizations(context.packageName)
    }

    private fun categorizePackage(packageName: String): String {
        val lower = packageName.lowercase(Locale.ROOT)
        return when {
            lower.contains("facebook") || lower.contains("instagram") ||
                lower.contains("whatsapp") || lower.contains("messenger") ||
                lower.contains("telegram") || lower.contains("imo") ||
                lower.contains("tiktok") || lower.contains("snapchat") ||
                lower.contains("twitter") || lower.contains("x.android") ||
                lower.contains("threads") -> "social"

            lower.contains("youtube") || lower.contains("netflix") ||
                lower.contains("mxtech") || lower.contains("vlc") ||
                lower.contains("primevideo") || lower.contains("chorki") ||
                lower.contains("hoichoi") -> "video"

            lower.contains("pubg") || lower.contains("freefire") ||
                lower.contains("roblox") || lower.contains("ludo") ||
                lower.contains("clash") || lower.contains("minecraft") ||
                lower.contains("game") -> "games"

            lower.contains("quran") || lower.contains("muslim") ||
                lower.contains("hadith") || lower.contains("athan") ||
                lower.contains("prayer") || lower.contains("islam") ||
                lower.contains("dua") -> "islamic"

            else -> "other"
        }
    }

    private fun resolveAppLabel(pm: PackageManager, packageName: String): String {
        return try {
            val appInfo = pm.getApplicationInfo(packageName, 0)
            pm.getApplicationLabel(appInfo).toString().ifBlank { packageName }
        } catch (_: Exception) {
            packageName
        }
    }

    fun queryDailySummary(context: Context, requestedDate: String? = null): JSONObject {
        val df = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = dhakaTz }
        val cal = Calendar.getInstance(dhakaTz)
        if (!requestedDate.isNullOrBlank()) {
            try {
                val parsed = df.parse(requestedDate)
                if (parsed != null) cal.time = parsed
            } catch (_: Exception) {
                // fallback to today
            }
        }
        val recordDate = df.format(cal.time)
        cal.set(Calendar.HOUR_OF_DAY, 0)
        cal.set(Calendar.MINUTE, 0)
        cal.set(Calendar.SECOND, 0)
        cal.set(Calendar.MILLISECOND, 0)
        val startMs = cal.timeInMillis
        val nowMs = System.currentTimeMillis()
        val dayEndMs = minOf(startMs + 24L * 60L * 60L * 1000L, nowMs)

        val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val events = usm.queryEvents(startMs, dayEndMs)
        val event = UsageEvents.Event()

        val activeStart = HashMap<String, Long>()
        val durationMsByPkg = HashMap<String, Long>()
        var pickups = 0

        val foregroundEvents = setOf(
            UsageEvents.Event.ACTIVITY_RESUMED,
            @Suppress("DEPRECATION")
            UsageEvents.Event.MOVE_TO_FOREGROUND
        )
        val backgroundEvents = setOf(
            UsageEvents.Event.ACTIVITY_PAUSED,
            @Suppress("DEPRECATION")
            UsageEvents.Event.MOVE_TO_BACKGROUND
        )

        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            val pkg = event.packageName ?: continue
            if (pkg == context.packageName) continue

            when (event.eventType) {
                in foregroundEvents -> {
                    activeStart[pkg] = event.timeStamp
                }
                in backgroundEvents -> {
                    val startedAt = activeStart.remove(pkg)
                    if (startedAt != null && event.timeStamp > startedAt) {
                        durationMsByPkg[pkg] = (durationMsByPkg[pkg] ?: 0L) + (event.timeStamp - startedAt)
                    }
                }
                UsageEvents.Event.KEYGUARD_HIDDEN, UsageEvents.Event.SCREEN_INTERACTIVE -> {
                    if (event.eventType == UsageEvents.Event.KEYGUARD_HIDDEN) {
                        pickups++
                    }
                }
            }
        }

        // Clamp still-foreground apps at dayEndMs
        for ((pkg, startedAt) in activeStart) {
            if (dayEndMs > startedAt) {
                durationMsByPkg[pkg] = (durationMsByPkg[pkg] ?: 0L) + (dayEndMs - startedAt)
            }
        }

        val pm = context.packageManager
        var totalMinutes = 0
        var social = 0
        var video = 0
        var games = 0
        var islamic = 0
        var other = 0

        data class AppAgg(val pkg: String, val name: String, val mins: Int, val cat: String)
        val apps = ArrayList<AppAgg>()

        for ((pkg, ms) in durationMsByPkg) {
            val mins = (ms / 60_000L).toInt()
            if (mins <= 0) continue
            val cat = categorizePackage(pkg)
            totalMinutes += mins
            when (cat) {
                "social" -> social += mins
                "video" -> video += mins
                "games" -> games += mins
                "islamic" -> islamic += mins
                else -> other += mins
            }
            apps.add(AppAgg(pkg, resolveAppLabel(pm, pkg), mins, cat))
        }

        apps.sortByDescending { it.mins }
        val topAppsJson = JSONArray()
        apps.take(8).forEach { app ->
            topAppsJson.put(
                JSONObject().apply {
                    put("appName", app.name)
                    put("packageName", app.pkg)
                    put("minutes", app.mins)
                    put("category", app.cat)
                }
            )
        }

        val categoriesJson = JSONObject().apply {
            put("social", social)
            put("video", video)
            put("games", games)
            put("islamic", islamic)
            put("other", other)
        }

        return JSONObject().apply {
            put("recordDate", recordDate)
            put("minutes", minOf(1440, totalMinutes))
            put("pickups", pickups)
            put("categories", categoriesJson)
            put("topApps", topAppsJson)
            put("sourceDetail", "android_usage_stats_v1")
        }
    }
}
