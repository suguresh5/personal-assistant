package com.restartai.companion

import android.app.AppOpsManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Process
import android.provider.Settings
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class MainActivity : AppCompatActivity() {
    private val http = OkHttpClient()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        val email = findViewById<EditText>(R.id.email)
        val password = findViewById<EditText>(R.id.password)
        val status = findViewById<TextView>(R.id.status)
        val signIn = findViewById<Button>(R.id.sign_in)
        val usagePermission = findViewById<Button>(R.id.usage_permission)
        val startTracking = findViewById<Button>(R.id.start_tracking)
        val stopTracking = findViewById<Button>(R.id.stop_tracking)
        val signOut = findViewById<Button>(R.id.sign_out)

        signIn.setOnClickListener {
            signIn(
                email.text.toString().trim(),
                password.text.toString(),
                status,
            )
        }
        usagePermission.setOnClickListener {
            startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
        }
        startTracking.setOnClickListener {
            if (!hasUsagePermission()) {
                status.text = "Allow Usage Access before starting tracking."
                return@setOnClickListener
            }
            val prefs = getSharedPreferences("restart_ai", MODE_PRIVATE)
            if (prefs.getString("access_token", null).isNullOrBlank()) {
                status.text = "Sign in to RESTART AI before starting tracking."
                return@setOnClickListener
            }

            prefs.edit().putBoolean("tracking_enabled", true).apply()
            WorkManager.getInstance(this).enqueue(OneTimeWorkRequestBuilder<ActivitySyncWorker>().build())
            val request = PeriodicWorkRequestBuilder<ActivitySyncWorker>(15, TimeUnit.MINUTES).build()
            WorkManager.getInstance(this).enqueueUniquePeriodicWork(
                "restart_activity_sync",
                ExistingPeriodicWorkPolicy.UPDATE,
                request,
            )
            status.text = "Tracking consent saved. Android samples may sync every 15 minutes."
        }
        stopTracking.setOnClickListener {
            getSharedPreferences("restart_ai", MODE_PRIVATE)
                .edit()
                .putBoolean("tracking_enabled", false)
                .apply()
            WorkManager.getInstance(this).cancelUniqueWork("restart_activity_sync")
            status.text = "Tracking paused. No more samples will be collected or synced."
        }
        signOut.setOnClickListener {
            WorkManager.getInstance(this).cancelUniqueWork("restart_activity_sync")
            getSharedPreferences("restart_ai", MODE_PRIVATE)
                .edit()
                .clear()
                .apply()
            status.text = "Signed out. Tracking is stopped."
        }

        status.text = if (hasUsagePermission()) {
            "Usage Access granted."
        } else {
            "Usage Access not granted."
        }
    }

    override fun onResume() {
        super.onResume()
        findViewById<TextView>(R.id.status).text =
            if (hasUsagePermission()) "Usage Access granted." else "Usage Access not granted."
    }

    private fun signIn(email: String, password: String, status: TextView) {
        if (email.isBlank() || password.isBlank()) {
            status.text = "Enter your RESTART AI email and password."
            return
        }
        if (BuildConfig.SUPABASE_URL.isBlank() || BuildConfig.SUPABASE_ANON_KEY.isBlank()) {
            status.text = "App configuration is missing. Set SUPABASE_URL and SUPABASE_ANON_KEY."
            return
        }

        Thread {
            val body = JSONObject()
                .put("email", email)
                .put("password", password)
                .toString()
                .toRequestBody("application/json".toMediaType())
            val request = Request.Builder()
                .url("${BuildConfig.SUPABASE_URL.trimEnd('/')}/auth/v1/token?grant_type=password")
                .header("apikey", BuildConfig.SUPABASE_ANON_KEY)
                .header("Content-Type", "application/json")
                .post(body)
                .build()
            try {
                http.newCall(request).execute().use { response ->
                    val responseBody = response.body?.string().orEmpty()
                    if (!response.isSuccessful) {
                        runOnUiThread { status.text = "Sign-in failed: HTTP ${response.code}" }
                        return@use
                    }
                    val accessToken = JSONObject(responseBody).optString("access_token")
                    val refreshToken = JSONObject(responseBody).optString("refresh_token")
                    val userId = JSONObject(responseBody).optJSONObject("user")?.optString("id").orEmpty()
                    if (accessToken.isBlank()) {
                        runOnUiThread { status.text = "Sign-in failed: no access token." }
                        return@use
                    }
                    if (userId.isBlank()) {
                        runOnUiThread { status.text = "Sign-in failed: no account identity." }
                        return@use
                    }
                    getSharedPreferences("restart_ai", MODE_PRIVATE)
                        .edit()
                        .putString("access_token", accessToken)
                        .putString("refresh_token", refreshToken)
                        .putString("user_id", userId)
                        .apply()
                    runOnUiThread { status.text = "Signed in. Usage Access can now be enabled." }
                }
            } catch (cause: Exception) {
                runOnUiThread { status.text = "Sign-in failed: ${cause.message}" }
            }
        }.start()
    }

    private fun hasUsagePermission(): Boolean {
        val appOps = getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val mode = appOps.checkOpNoThrow(
            AppOpsManager.OPSTR_GET_USAGE_STATS,
            Process.myUid(),
            packageName,
        )
        return mode == AppOpsManager.MODE_ALLOWED
    }
}
