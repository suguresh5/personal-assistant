package com.restartai.companion

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject

class ActivitySyncWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val prefs = applicationContext.getSharedPreferences("restart_ai", Context.MODE_PRIVATE)
        val token = prefs.getString("access_token", null).orEmpty()
        val userId = prefs.getString("user_id", null).orEmpty()
        if (!prefs.getBoolean("tracking_enabled", false)) return Result.success()
        if (token.isBlank() ||
            userId.isBlank() ||
            BuildConfig.SUPABASE_URL.isBlank() ||
            BuildConfig.SUPABASE_ANON_KEY.isBlank()
        ) {
            return Result.failure()
        }

        val usageManager =
            applicationContext.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val end = System.currentTimeMillis()
        val start = end - 15 * 60 * 1000
        val events = usageManager.queryEvents(start, end)
        val packageDurations = mutableMapOf<String, Long>()
        var activePackage: String? = null
        var activeSince = start

        while (events.hasNextEvent()) {
            val event = UsageEvents.Event()
            events.getNextEvent(event)
            when (event.eventType) {
                UsageEvents.Event.MOVE_TO_FOREGROUND -> {
                    if (activePackage != null) {
                        val duration = (event.timeStamp - activeSince).coerceAtLeast(0)
                        packageDurations[activePackage!!] =
                            (packageDurations[activePackage!!] ?: 0) + duration
                    }
                    activePackage = event.packageName
                    activeSince = event.timeStamp
                }
                UsageEvents.Event.MOVE_TO_BACKGROUND -> {
                    if (activePackage == event.packageName) {
                        val duration = (event.timeStamp - activeSince).coerceAtLeast(0)
                        packageDurations[activePackage!!] =
                            (packageDurations[activePackage!!] ?: 0) + duration
                        activePackage = null
                    }
                }
            }
        }
        if (activePackage != null) {
            val duration = (end - activeSince).coerceAtLeast(0)
            packageDurations[activePackage!!] =
                (packageDurations[activePackage!!] ?: 0) + duration
        }

        val rows = JSONArray()
        packageDurations
            .filterValues { it >= 30_000 }
            .forEach { (packageName, durationMs) ->
                rows.put(
                    JSONObject()
                        .put("user_id", userId)
                        .put("source", "android")
                        .put("device_name", android.os.Build.MODEL)
                        .put("app_name", packageName)
                        .put("category", categorize(packageName))
                        .put("active_seconds", (durationMs / 1000).toInt().coerceAtLeast(0))
                        .put("idle_seconds", 0)
                        .put("observed_at", java.time.Instant.ofEpochMilli(end).toString()),
                )
            }
        if (rows.length() == 0) return Result.success()

        val http = OkHttpClient()
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL.trimEnd('/')}/rest/v1/automatic_activity_events")
            .header("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .header("Authorization", "Bearer $token")
            .header("Content-Type", "application/json")
            .header("Prefer", "return=minimal")
            .post(rows.toString().toRequestBody("application/json".toMediaType()))
            .build()
        return try {
            var activeToken = token
            var response = http.newCall(request.newBuilder()
                .header("Authorization", "Bearer $activeToken")
                .build()).execute()
            if (response.code == 401) {
                response.close()
                activeToken = refreshAccessToken(http, prefs) ?: return Result.failure()
                response = http.newCall(request.newBuilder()
                    .header("Authorization", "Bearer $activeToken")
                    .build()).execute()
            }
            response.use {
                if (it.isSuccessful) Result.success() else Result.retry()
            }
        } catch (_: Exception) {
            Result.retry()
        }

        private fun refreshAccessToken(
            http: OkHttpClient,
            prefs: android.content.SharedPreferences,
        ): String? {
            val refreshToken = prefs.getString("refresh_token", null).orEmpty()
            if (refreshToken.isBlank()) return null

            val requestBody = JSONObject()
                .put("refresh_token", refreshToken)
                .toString()
                .toRequestBody("application/json".toMediaType())
            val request = Request.Builder()
                .url("${BuildConfig.SUPABASE_URL.trimEnd('/')}/auth/v1/token?grant_type=refresh_token")
                .header("apikey", BuildConfig.SUPABASE_ANON_KEY)
                .header("Content-Type", "application/json")
                .post(requestBody)
                .build()
            return try {
                http.newCall(request).execute().use { response ->
                    if (!response.isSuccessful) return null
                    val json = JSONObject(response.body?.string().orEmpty())
                    val accessToken = json.optString("access_token")
                    val nextRefreshToken = json.optString("refresh_token")
                    if (accessToken.isBlank() || nextRefreshToken.isBlank()) return null
                    prefs.edit()
                        .putString("access_token", accessToken)
                        .putString("refresh_token", nextRefreshToken)
                        .apply()
                    accessToken
                }
            } catch (_: Exception) {
                null
            }
        }
    }

    private fun categorize(packageName: String): String {
        val name = packageName.lowercase()
        return when {
            name.contains("youtube") || name.contains("netflix") ||
                name.contains("game") || name.contains("spotify") -> "entertainment"
            name.contains("whatsapp") || name.contains("telegram") ||
                name.contains("messenger") || name.contains("mail") -> "communication"
            name.contains("chrome") || name.contains("browser") ||
                name.contains("docs") || name.contains("classroom") ||
                name.contains("learn") -> "learning"
            name.contains("fit") || name.contains("health") ||
                name.contains("step") -> "health"
            else -> "utility"
        }
    }
}
