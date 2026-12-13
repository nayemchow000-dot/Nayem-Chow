package org.kotbaridawah.companion

import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

class ScreenTimeSyncWorker(
    appContext: Context,
    params: WorkerParameters
) : Worker(appContext, params) {

    override fun doWork(): Result {
        val (ok, status, _) = performSync(applicationContext)
        if (ok) return Result.success()
        return if (status in 500..599 || status == 0) Result.retry() else Result.failure()
    }

    companion object {
        const val PREFS_NAME = "kotbari_companion_sync_prefs"
        const val KEY_API_BASE = "api_base_url"
        const val KEY_TOKEN = "jwt_token"
        const val KEY_ENABLED = "sync_enabled"

        fun performSync(context: Context): Triple<Boolean, Int, String> {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val enabled = prefs.getBoolean(KEY_ENABLED, false)
            val baseUrl = (prefs.getString(KEY_API_BASE, "") ?: "").trim().trimEnd('/')
            val token = (prefs.getString(KEY_TOKEN, "") ?: "").trim()

            if (!enabled || baseUrl.isEmpty() || token.isEmpty()) {
                return Triple(false, 400, "Sync disabled or not logged in")
            }
            if (!UsageStatsHelper.hasUsageAccess(context)) {
                return Triple(false, 403, "Usage Access permission not granted")
            }

            return try {
                val payload = UsageStatsHelper.queryDailySummary(context)
                val url = URL("$baseUrl/api/my-time/sync")
                val conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 12_000
                    readTimeout = 12_000
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                    setRequestProperty("Authorization", "Bearer $token")
                }

                OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                    writer.write(payload.toString())
                    writer.flush()
                }

                val code = conn.responseCode
                val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                val body = stream?.let {
                    BufferedReader(InputStreamReader(it, Charsets.UTF_8)).use { r -> r.readText() }
                } ?: ""
                conn.disconnect()

                if (code in 200..299) {
                    Triple(true, code, "Synced successfully")
                } else {
                    Triple(false, code, body.ifBlank { "HTTP $code" })
                }
            } catch (e: Exception) {
                Triple(false, 0, e.message ?: "Network error")
            }
        }
    }
}
