package org.kotbaridawah.companion

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.concurrent.Executors

@CapacitorPlugin(name = "UsageAccess")
class UsageAccessPlugin : Plugin() {

    private val executor = Executors.newSingleThreadExecutor()

    @PluginMethod
    fun isGranted(call: PluginCall) {
        val granted = UsageStatsHelper.hasUsageAccess(context)
        call.resolve(JSObject().put("granted", granted))
    }

    @PluginMethod
    fun openSettings(call: PluginCall) {
        val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
            data = Uri.fromParts("package", context.packageName, null)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        try {
            context.startActivity(intent)
        } catch (_: Exception) {
            val fallback = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(fallback)
        }
        call.resolve()
    }

    @PluginMethod
    fun isIgnoringBatteryOptimizations(call: PluginCall) {
        val ignoring = UsageStatsHelper.isIgnoringBatteryOptimizations(context)
        call.resolve(JSObject().put("ignoring", ignoring))
    }

    @PluginMethod
    fun requestIgnoreBatteryOptimizations(call: PluginCall) {
        val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
            data = Uri.parse("package:${context.packageName}")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        try {
            context.startActivity(intent)
        } catch (_: Exception) {
            val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(fallback)
        }
        call.resolve()
    }

    @PluginMethod
    fun getDailyUsage(call: PluginCall) {
        if (!UsageStatsHelper.hasUsageAccess(context)) {
            call.reject("Usage Access permission not granted")
            return
        }
        val date = call.getString("date")
        executor.execute {
            try {
                val summary = UsageStatsHelper.queryDailySummary(context, date)
                call.resolve(JSObject.fromJSONObject(summary))
            } catch (e: Exception) {
                call.reject(e.message ?: "Failed to read UsageStats")
            }
        }
    }

    @PluginMethod
    fun configureSync(call: PluginCall) {
        val prefs = context.getSharedPreferences(ScreenTimeSyncWorker.PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit()
            .putString(ScreenTimeSyncWorker.KEY_API_BASE, call.getString("apiBaseUrl", ""))
            .putString(ScreenTimeSyncWorker.KEY_TOKEN, call.getString("token", ""))
            .putBoolean(ScreenTimeSyncWorker.KEY_ENABLED, call.getBoolean("enabled", true) ?: true)
            .apply()
        call.resolve(JSObject().put("saved", true))
    }

    @PluginMethod
    fun syncNow(call: PluginCall) {
        executor.execute {
            val res = ScreenTimeSyncWorker.performSync(context)
            val out = JSObject()
                .put("synced", res.first)
                .put("statusCode", res.second)
                .put("message", res.third)
            call.resolve(out)
        }
    }
}
