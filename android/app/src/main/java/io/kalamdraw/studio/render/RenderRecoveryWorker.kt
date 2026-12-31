package io.kalamdraw.studio.render

import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.io.File

/**
 * WorkManager recoverable worker: checks RenderQueueDb for interrupted/queued jobs
 * (e.g. after low-memory OS reclaim) and restarts RenderForegroundService safely
 * within Android execution policies. Cannot run after user Force Stop or shutdown.
 */
class RenderRecoveryWorker(appContext: Context, params: WorkerParameters) :
    Worker(appContext, params) {

    override fun doWork(): Result {
        val db = RenderQueueDb(applicationContext)
        val jobs = db.listJobs()
        val recoverable = jobs.firstOrNull {
            (it.status == "queued" || it.status == "running" || it.status == "paused") &&
                it.retryCount < 3 &&
                File(it.configPath.removePrefix("file://")).exists()
        } ?: return Result.success()

        db.upsert(recoverable.copy(status = "queued", retryCount = recoverable.retryCount + 1, updatedAt = System.currentTimeMillis()))

        val intent = Intent(applicationContext, RenderForegroundService::class.java).apply {
            action = RenderForegroundService.ACTION_START
            putExtra(RenderForegroundService.EXTRA_JOB_ID, recoverable.jobId)
            putExtra(RenderForegroundService.EXTRA_PROJECT_ID, recoverable.projectId)
            putExtra(RenderForegroundService.EXTRA_PROJECT_TITLE, recoverable.projectTitle)
            putExtra(RenderForegroundService.EXTRA_CONFIG_PATH, recoverable.configPath)
            putExtra(RenderForegroundService.EXTRA_OUTPUT_NAME, "Recovered_${recoverable.jobId}.mp4")
        }
        return try {
            ContextCompat.startForegroundService(applicationContext, intent)
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }
}
