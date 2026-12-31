package io.kalamdraw.studio.render

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.Uri
import android.os.*
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.getcapacitor.*
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

@CapacitorPlugin(
    name = "BackgroundRenderer",
    permissions = [
        Permission(strings = [Manifest.permission.POST_NOTIFICATIONS], alias = "notifications")
    ]
)
class BackgroundRendererPlugin : Plugin(), RenderForegroundService.Companion.Listener {

    private lateinit var db: RenderQueueDb

    override fun load() {
        db = RenderQueueDb(context.applicationContext)
        RenderForegroundService.addListener(this)
    }

    override fun handleOnDestroy() {
        RenderForegroundService.removeListener(this)
        super.handleOnDestroy()
    }

    @PluginMethod
    fun startRenderJob(call: PluginCall) {
        val jobId = call.getString("jobId") ?: return call.reject("Missing jobId")
        val projectId = call.getString("projectId") ?: ""
        val projectTitle = call.getString("projectTitle") ?: "KalamDraw Video"
        val jobConfigPath = call.getString("jobConfigPath") ?: return call.reject("Missing jobConfigPath")
        val outputFileName = call.getString("outputFileName") ?: "KalamDraw.mp4"
        val width = call.getInt("width", 1280) ?: 1280
        val height = call.getInt("height", 720) ?: 720
        val fps = call.getInt("fps", 30) ?: 30
        val quality = call.getString("quality") ?: "balanced"
        val batteryThreshold = call.getInt("batteryThreshold", 12) ?: 12

        val initial = NativeRenderJob(
            jobId = jobId,
            projectId = projectId,
            projectTitle = projectTitle,
            status = "queued",
            progress = 0,
            currentFrame = 0,
            totalFrames = 1,
            currentSceneIndex = 0,
            etaSeconds = 0,
            configPath = jobConfigPath,
            outputPath = null,
            errorMessage = null,
            startedAt = System.currentTimeMillis(),
            updatedAt = System.currentTimeMillis()
        )
        db.upsert(initial)

        val intent = Intent(context, RenderForegroundService::class.java).apply {
            action = RenderForegroundService.ACTION_START
            putExtra(RenderForegroundService.EXTRA_JOB_ID, jobId)
            putExtra(RenderForegroundService.EXTRA_PROJECT_ID, projectId)
            putExtra(RenderForegroundService.EXTRA_PROJECT_TITLE, projectTitle)
            putExtra(RenderForegroundService.EXTRA_CONFIG_PATH, jobConfigPath)
            putExtra(RenderForegroundService.EXTRA_OUTPUT_NAME, outputFileName)
            putExtra(RenderForegroundService.EXTRA_WIDTH, width)
            putExtra(RenderForegroundService.EXTRA_HEIGHT, height)
            putExtra(RenderForegroundService.EXTRA_FPS, fps)
            putExtra(RenderForegroundService.EXTRA_QUALITY, quality)
            putExtra(RenderForegroundService.EXTRA_BATTERY_THRESHOLD, batteryThreshold)
        }
        ContextCompat.startForegroundService(context, intent)

        call.resolve(JSObject().apply {
            put("started", true)
            put("jobId", jobId)
        })
    }

    @PluginMethod
    fun pauseRenderJob(call: PluginCall) {
        val jobId = call.getString("jobId") ?: return call.reject("Missing jobId")
        RenderForegroundService.setPaused(jobId, true)
        call.resolve(JSObject().put("paused", true))
    }

    @PluginMethod
    fun resumeRenderJob(call: PluginCall) {
        val jobId = call.getString("jobId") ?: return call.reject("Missing jobId")
        RenderForegroundService.setPaused(jobId, false)
        call.resolve(JSObject().put("resumed", true))
    }

    @PluginMethod
    fun cancelRenderJob(call: PluginCall) {
        val jobId = call.getString("jobId") ?: return call.reject("Missing jobId")
        RenderForegroundService.cancelJob(jobId)
        call.resolve(JSObject().put("cancelled", true))
    }

    @PluginMethod
    fun getActiveJobs(call: PluginCall) {
        val arr = db.listJobsJson()
        val ret = JSObject()
        ret.put("jobs", JSArray(arr.toString()))
        call.resolve(ret)
    }

    @PluginMethod
    fun getDeviceHealth(call: PluginCall) {
        val intent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = intent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = intent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val status = intent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
        val batteryPct = if (level >= 0 && scale > 0) (level * 100) / scale else 100

        val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        val thermalStr = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            when (pm.currentThermalStatus) {
                PowerManager.THERMAL_STATUS_NONE -> "Normal"
                PowerManager.THERMAL_STATUS_LIGHT -> "Warm"
                PowerManager.THERMAL_STATUS_MODERATE -> "Moderate"
                PowerManager.THERMAL_STATUS_SEVERE -> "Hot (Throttled)"
                else -> "Critical"
            }
        } else "Normal"

        val ignoringBattery = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pm.isIgnoringBatteryOptimizations(context.packageName)
        } else true

        val stat = StatFs(context.filesDir.absolutePath)
        val availMb = (stat.availableBlocksLong * stat.blockSizeLong) / (1024 * 1024)

        call.resolve(JSObject().apply {
            put("batteryLevel", batteryPct)
            put("isCharging", charging)
            put("thermalStatus", thermalStr)
            put("availableStorageMb", availMb)
            put("ignoringBatteryOptimizations", ignoringBattery)
        })
    }

    @PluginMethod
    fun requestBatteryOptimizationExemption(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                data = Uri.parse("package:${context.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
        }
        call.resolve(JSObject().put("opened", true))
    }

    @PluginMethod
    fun requestNotificationPermission(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (getPermissionState("notifications") != PermissionState.GRANTED) {
                requestPermissionForAlias("notifications", call, "notifPermCallback")
                return
            }
        }
        call.resolve(JSObject().put("granted", true))
    }

    @PermissionCallback
    private fun notifPermCallback(call: PluginCall) {
        val granted = getPermissionState("notifications") == PermissionState.GRANTED
        call.resolve(JSObject().put("granted", granted))
    }

    @PluginMethod
    fun openExportedVideo(call: PluginCall) {
        val filePath = call.getString("filePath") ?: return call.reject("Missing filePath")
        val uri = if (filePath.startsWith("content://")) {
            Uri.parse(filePath)
        } else {
            Uri.fromFile(java.io.File(filePath))
        }
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "video/mp4")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(intent)
        call.resolve(JSObject().put("opened", true))
    }

    @PluginMethod
    fun recoverInterruptedJobs(call: PluginCall) {
        val req = androidx.work.OneTimeWorkRequestBuilder<RenderRecoveryWorker>().build()
        androidx.work.WorkManager.getInstance(context.applicationContext).enqueue(req)
        call.resolve(JSObject().put("scheduled", true))
    }

    @PluginMethod
    fun cleanupTempFiles(call: PluginCall) {
        var deleted = 0
        context.cacheDir.listFiles()?.forEach { f ->
            if (f.name.startsWith("render_") && f.name.endsWith(".mp4")) {
                if (f.delete()) deleted++
            }
        }
        call.resolve(JSObject().put("deletedCount", deleted))
    }

    override fun onJobProgress(job: NativeRenderJob) {
        notifyListeners("renderProgress", JSObject(job.toJson().toString()))
    }

    override fun onJobCompleted(job: NativeRenderJob) {
        notifyListeners("renderCompleted", JSObject(job.toJson().toString()))
    }

    override fun onJobFailed(job: NativeRenderJob) {
        notifyListeners("renderFailed", JSObject(job.toJson().toString()))
    }
}
