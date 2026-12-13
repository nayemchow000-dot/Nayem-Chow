package org.kotbaridawah.companion

import android.os.Bundle
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.getcapacitor.BridgeActivity
import java.util.concurrent.TimeUnit

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(UsageAccessPlugin::class.java)
        super.onCreate(savedInstanceState)
        schedulePeriodicSync()
    }

    private fun schedulePeriodicSync() {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        // Android WorkManager enforces a minimum repeat interval of 15 minutes
        val syncWork = PeriodicWorkRequestBuilder<ScreenTimeSyncWorker>(15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .build()

        WorkManager.getInstance(applicationContext).enqueueUniquePeriodicWork(
            "kotbari_screen_time_sync",
            ExistingPeriodicWorkPolicy.KEEP,
            syncWork
        )
    }
}
