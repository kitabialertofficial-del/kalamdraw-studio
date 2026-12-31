package io.kalamdraw.studio.render

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import android.os.*
import android.provider.MediaStore
import android.view.Surface
import androidx.core.app.NotificationCompat
import io.kalamdraw.studio.MainActivity
import io.kalamdraw.studio.R
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class RenderForegroundService : Service() {

    companion object {
        const val CHANNEL_PROGRESS = "kalamdraw_render_progress"
        const val CHANNEL_COMPLETE = "kalamdraw_render_complete"
        const val NOTIF_ID_PROGRESS = 4001

        const val ACTION_START = "io.kalamdraw.studio.render.START"
        const val ACTION_PAUSE_RESUME = "io.kalamdraw.studio.render.PAUSE_RESUME"
        const val ACTION_CANCEL = "io.kalamdraw.studio.render.CANCEL"

        const val EXTRA_JOB_ID = "jobId"
        const val EXTRA_PROJECT_ID = "projectId"
        const val EXTRA_PROJECT_TITLE = "projectTitle"
        const val EXTRA_CONFIG_PATH = "jobConfigPath"
        const val EXTRA_OUTPUT_NAME = "outputFileName"
        const val EXTRA_WIDTH = "width"
        const val EXTRA_HEIGHT = "height"
        const val EXTRA_FPS = "fps"
        const val EXTRA_QUALITY = "quality"
        const val EXTRA_BATTERY_THRESHOLD = "batteryThreshold"

        interface Listener {
            fun onJobProgress(job: NativeRenderJob)
            fun onJobCompleted(job: NativeRenderJob)
            fun onJobFailed(job: NativeRenderJob)
        }

        private val listeners = ConcurrentHashMap.newKeySet<Listener>()
        private val pausedJobs = ConcurrentHashMap<String, AtomicBoolean>()
        private val cancelledJobs = ConcurrentHashMap<String, AtomicBoolean>()
        @Volatile
        private var currentActiveJobId: String? = null

        fun addListener(l: Listener) { listeners.add(l) }
        fun removeListener(l: Listener) { listeners.remove(l) }

        fun setPaused(jobId: String, paused: Boolean) {
            pausedJobs[jobId]?.set(paused)
        }

        fun cancelJob(jobId: String) {
            cancelledJobs[jobId]?.set(true)
            pausedJobs[jobId]?.set(false)
        }
    }

    private val executor = Executors.newSingleThreadExecutor()
    private lateinit var db: RenderQueueDb
    private lateinit var nm: NotificationManager
    private var wakeLock: PowerManager.WakeLock? = null

    override fun onCreate() {
        super.onCreate()
        db = RenderQueueDb(applicationContext)
        nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        createNotificationChannels()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_PAUSE_RESUME -> {
                val jid = intent.getStringExtra(EXTRA_JOB_ID) ?: currentActiveJobId
                if (jid != null) {
                    val flag = pausedJobs[jid]
                    if (flag != null) {
                        val next = !flag.get()
                        flag.set(next)
                        updateProgressNotification(jid, "Render ${if (next) "Paused" else "Resumed"}", -1, paused = next)
                    }
                }
                return START_NOT_STICKY
            }
            ACTION_CANCEL -> {
                val jid = intent.getStringExtra(EXTRA_JOB_ID) ?: currentActiveJobId
                if (jid != null) cancelJob(jid)
                return START_NOT_STICKY
            }
            ACTION_START -> {
                val jobId = intent.getStringExtra(EXTRA_JOB_ID) ?: return START_NOT_STICKY
                val projectId = intent.getStringExtra(EXTRA_PROJECT_ID) ?: ""
                val projectTitle = intent.getStringExtra(EXTRA_PROJECT_TITLE) ?: "KalamDraw Video"
                val configPath = intent.getStringExtra(EXTRA_CONFIG_PATH) ?: return START_NOT_STICKY
                val outputName = intent.getStringExtra(EXTRA_OUTPUT_NAME) ?: "KalamDraw_${System.currentTimeMillis()}.mp4"
                val width = intent.getIntExtra(EXTRA_WIDTH, 1280).let { if (it % 2 == 0) it else it + 1 }
                val height = intent.getIntExtra(EXTRA_HEIGHT, 720).let { if (it % 2 == 0) it else it + 1 }
                val fps = intent.getIntExtra(EXTRA_FPS, 30)
                val quality = intent.getStringExtra(EXTRA_QUALITY) ?: "balanced"
                val batteryThreshold = intent.getIntExtra(EXTRA_BATTERY_THRESHOLD, 12)

                val notif = buildProgressNotification(jobId, projectTitle, 0, "Preparing background encoder...", false)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(NOTIF_ID_PROGRESS, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
                } else {
                    startForeground(NOTIF_ID_PROGRESS, notif)
                }

                pausedJobs[jobId] = AtomicBoolean(false)
                cancelledJobs[jobId] = AtomicBoolean(false)
                currentActiveJobId = jobId

                executor.execute {
                    executeRenderJob(
                        jobId,
                        projectId,
                        projectTitle,
                        configPath,
                        outputName,
                        width,
                        height,
                        fps,
                        quality,
                        batteryThreshold
                    )
                }
            }
        }
        return START_REDELIVER_INTENT
    }

    private fun executeRenderJob(
        jobId: String,
        projectId: String,
        projectTitle: String,
        configPath: String,
        outputName: String,
        width: Int,
        height: Int,
        fps: Int,
        quality: String,
        batteryThreshold: Int
    ) {
        val startedAt = System.currentTimeMillis()
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "KalamDraw::RenderWakeLock").apply {
            acquire(30 * 60 * 1000L) // max 30 min per job safety
        }

        val tempMp4 = File(cacheDir, "render_${jobId}.mp4")

        try {
            // Check free storage (>= 40MB)
            val stat = StatFs(cacheDir.absolutePath)
            val availMb = (stat.availableBlocksLong * stat.blockSizeLong) / (1024 * 1024)
            if (availMb < 40) {
                throw IllegalStateException("Insufficient storage (${availMb} MB free). Free up space to export.")
            }

            val cleanConfigPath = configPath.removePrefix("file://")
            val jsonStr = File(cleanConfigPath).readText(Charsets.UTF_8)
            val jobSpec = JSONObject(jsonStr)
            val renderer = NativeSceneRenderer(jobSpec)
            val totalDurationSec = renderer.totalDurationSeconds()
            val totalFrames = (totalDurationSec * fps).toInt().coerceAtLeast(1)

            val audioClips = jobSpec.optJSONArray("audioClips")
            val mixedPcm = if (audioClips != null && audioClips.length() > 0) {
                AudioWavMixer.mixClipsToStereoPcm(audioClips, totalDurationSec)
            } else null

            val bitrateMult = when (quality) {
                "high" -> 4.5
                "fast" -> 1.4
                else -> 2.6
            }
            val videoBitrate = (width * height * bitrateMult).toInt().coerceAtLeast(1_500_000)

            val videoFormat = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
                setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
                setInteger(MediaFormat.KEY_BIT_RATE, videoBitrate)
                setInteger(MediaFormat.KEY_FRAME_RATE, fps)
                setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
            }

            val videoEncoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
            videoEncoder.configure(videoFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            val inputSurface: Surface = videoEncoder.createInputSurface()
            videoEncoder.start()

            val muxer = MediaMuxer(tempMp4.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            var videoTrackIndex = -1
            var audioTrackIndex = -1
            var muxerStarted = false

            // Prepare AAC audio encoder if project has audio
            var audioEncoder: MediaCodec? = null
            if (mixedPcm != null) {
                val audioFmt = MediaFormat.createAudioFormat(
                    MediaFormat.MIMETYPE_AUDIO_AAC,
                    AudioWavMixer.TARGET_SAMPLE_RATE,
                    AudioWavMixer.TARGET_CHANNELS
                ).apply {
                    setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
                    setInteger(MediaFormat.KEY_BIT_RATE, 128_000)
                    setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384)
                }
                audioEncoder = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
                audioEncoder.configure(audioFmt, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
                audioEncoder.start()
            }

            val bufferInfo = MediaCodec.BufferInfo()
            val frameDurationUs = 1_000_000L / fps
            var encodedVideoFrames = 0L
            val pauseFlag = pausedJobs[jobId]!!
            val cancelFlag = cancelledJobs[jobId]!!

            fun drainVideo(endOfStream: Boolean) {
                if (endOfStream) videoEncoder.signalEndOfInputStream()
                while (true) {
                    val outIdx = videoEncoder.dequeueOutputBuffer(bufferInfo, if (endOfStream) 10_000 else 0)
                    if (outIdx == MediaCodec.INFO_TRY_AGAIN_LATER) {
                        if (!endOfStream) break
                    } else if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        if (videoTrackIndex == -1) {
                            videoTrackIndex = muxer.addTrack(videoEncoder.outputFormat)
                            if (audioEncoder == null || audioTrackIndex != -1) {
                                muxer.start()
                                muxerStarted = true
                            }
                        }
                    } else if (outIdx >= 0) {
                        val encodedData = videoEncoder.getOutputBuffer(outIdx)
                        if (encodedData != null && (bufferInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0 && bufferInfo.size > 0 && muxerStarted) {
                            encodedData.position(bufferInfo.offset)
                            encodedData.limit(bufferInfo.offset + bufferInfo.size)
                            bufferInfo.presentationTimeUs = encodedVideoFrames * frameDurationUs
                            encodedVideoFrames++
                            muxer.writeSampleData(videoTrackIndex, encodedData, bufferInfo)
                        }
                        videoEncoder.releaseOutputBuffer(outIdx, false)
                        if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break
                    }
                }
            }

            // Encode AAC audio track cleanly first or concurrently once format negotiated
            // Wait until video format is added before muxer.start(), then encode audio if present
            val pcmByteBuffer = if (mixedPcm != null) {
                ByteBuffer.allocate(mixedPcm.size * 2).order(ByteOrder.LITTLE_ENDIAN).apply {
                    asShortBuffer().put(mixedPcm)
                }.array()
            } else null
            var audioOffsetBytes = 0
            var audioEosSent = false
            var audioDone = audioEncoder == null

            fun pumpAudio() {
                val enc = audioEncoder ?: return
                val bytes = pcmByteBuffer ?: return
                if (!audioEosSent) {
                    val inIdx = enc.dequeueInputBuffer(0)
                    if (inIdx >= 0) {
                        val inBuf = enc.getInputBuffer(inIdx)!!
                        inBuf.clear()
                        if (audioOffsetBytes >= bytes.size) {
                            enc.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                            audioEosSent = true
                        } else {
                            val chunk = minOf(inBuf.remaining(), bytes.size - audioOffsetBytes)
                            inBuf.put(bytes, audioOffsetBytes, chunk)
                            val ptsUs = (audioOffsetBytes.toLong() / (AudioWavMixer.TARGET_CHANNELS * 2)) * 1_000_000L / AudioWavMixer.TARGET_SAMPLE_RATE
                            enc.queueInputBuffer(inIdx, 0, chunk, ptsUs, 0)
                            audioOffsetBytes += chunk
                        }
                    }
                }
                val aInfo = MediaCodec.BufferInfo()
                while (true) {
                    val outIdx = enc.dequeueOutputBuffer(aInfo, 0)
                    if (outIdx == MediaCodec.INFO_TRY_AGAIN_LATER) break
                    if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                        if (audioTrackIndex == -1) {
                            audioTrackIndex = muxer.addTrack(enc.outputFormat)
                            if (videoTrackIndex != -1 && !muxerStarted) {
                                muxer.start()
                                muxerStarted = true
                            }
                        }
                    } else if (outIdx >= 0) {
                        val outBuf = enc.getOutputBuffer(outIdx)
                        if (outBuf != null && (aInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0 && aInfo.size > 0 && muxerStarted) {
                            outBuf.position(aInfo.offset)
                            outBuf.limit(aInfo.offset + aInfo.size)
                            muxer.writeSampleData(audioTrackIndex, outBuf, aInfo)
                        }
                        enc.releaseOutputBuffer(outIdx, false)
                        if ((aInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                            audioDone = true
                            break
                        }
                    }
                }
            }

            var lastNotifTime = 0L
            for (frameIdx in 0 until totalFrames) {
                if (cancelFlag.get()) {
                    throw InterruptedException("Render cancelled by user")
                }

                // Battery auto-pause protection
                val bat = readBatteryLevel()
                if (bat.first in 1..batteryThreshold && !bat.second) {
                    pauseFlag.set(true)
                }

                while (pauseFlag.get()) {
                    if (cancelFlag.get()) throw InterruptedException("Render cancelled")
                    emitJob(
                        NativeRenderJob(
                            jobId, projectId, projectTitle, "paused",
                            ((frameIdx * 100) / totalFrames), frameIdx, totalFrames, 0, 0,
                            configPath, null, null, startedAt, System.currentTimeMillis()
                        ),
                        isCompleted = false
                    )
                    Thread.sleep(250)
                }

                // Thermal throttle check (API 29+)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val thermal = pm.currentThermalStatus
                    if (thermal >= PowerManager.THERMAL_STATUS_SEVERE) {
                        Thread.sleep(35)
                    }
                }

                val tSec = (frameIdx.toDouble() / totalFrames) * totalDurationSec
                val canvas = try {
                    inputSurface.lockHardwareCanvas()
                } catch (_: Throwable) {
                    inputSurface.lockCanvas(null)
                }
                val sceneIdx = try {
                    renderer.renderFrameAtTime(canvas, tSec)
                } finally {
                    inputSurface.unlockCanvasAndPost(canvas)
                }

                drainVideo(false)
                if (!audioDone) pumpAudio()

                val now = System.currentTimeMillis()
                if (now - lastNotifTime >= 500 || frameIdx == totalFrames - 1) {
                    lastNotifTime = now
                    val pct = (((frameIdx + 1) * 98) / totalFrames).coerceIn(1, 98)
                    val elapsedSec = ((now - startedAt) / 1000.0).coerceAtLeast(0.2)
                    val rate = (frameIdx + 1) / elapsedSec
                    val eta = ((totalFrames - frameIdx - 1) / rate).toInt().coerceAtLeast(0)
                    val jobState = NativeRenderJob(
                        jobId, projectId, projectTitle, "running", pct,
                        frameIdx + 1, totalFrames, sceneIdx, eta,
                        configPath, null, null, startedAt, now
                    )
                    db.upsert(jobState)
                    emitJob(jobState, isCompleted = false)
                    updateProgressNotification(
                        jobId,
                        projectTitle,
                        pct,
                        "Scene ${sceneIdx + 1} • Frame ${frameIdx + 1}/$totalFrames • ETA ${eta}s",
                        false
                    )
                }
            }

            // Finish audio + video EOS
            while (!audioDone) {
                pumpAudio()
                Thread.sleep(5)
            }
            drainVideo(true)

            videoEncoder.stop()
            videoEncoder.release()
            audioEncoder?.stop()
            audioEncoder?.release()
            inputSurface.release()
            if (muxerStarted) muxer.stop()
            muxer.release()

            if (!tempMp4.exists() || tempMp4.length() < 1024) {
                throw IllegalStateException("Muxed MP4 file is empty")
            }

            val savedLocation = publishVideoToMovies(tempMp4, outputName)
            val completedJob = NativeRenderJob(
                jobId, projectId, projectTitle, "completed", 100,
                totalFrames, totalFrames, 0, 0,
                configPath, savedLocation, null, startedAt, System.currentTimeMillis()
            )
            db.upsert(completedJob)
            emitJob(completedJob, isCompleted = true)
            showCompletionNotification(projectTitle, savedLocation)
        } catch (e: InterruptedException) {
            val cancelledJob = NativeRenderJob(
                jobId, projectId, projectTitle, "cancelled", 0, 0, 0, 0, 0,
                configPath, null, "Cancelled", startedAt, System.currentTimeMillis()
            )
            db.upsert(cancelledJob)
            emitJob(cancelledJob, isCompleted = false, isFailed = true)
        } catch (e: Exception) {
            val failedJob = NativeRenderJob(
                jobId, projectId, projectTitle, "failed", 0, 0, 0, 0, 0,
                configPath, null, e.message ?: "Render error", startedAt, System.currentTimeMillis()
            )
            db.upsert(failedJob)
            emitJob(failedJob, isCompleted = false, isFailed = true)
            showFailureNotification(projectTitle, e.message ?: "Render failed")
        } finally {
            tempMp4.delete()
            pausedJobs.remove(jobId)
            cancelledJobs.remove(jobId)
            currentActiveJobId = null
            wakeLock?.let { if (it.isHeld) it.release() }
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
    }

    private fun publishVideoToMovies(tempFile: File, fileName: String): String {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Video.Media.DISPLAY_NAME, fileName)
                put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/KalamDraw")
                put(MediaStore.Video.Media.IS_PENDING, 1)
            }
            val resolver = contentResolver
            val uri: Uri? = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
            if (uri != null) {
                resolver.openOutputStream(uri)?.use { out ->
                    FileInputStream(tempFile).use { inp -> inp.copyTo(out) }
                }
                values.clear()
                values.put(MediaStore.Video.Media.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
                return uri.toString()
            }
        }
        val destDir = File(getExternalFilesDir(Environment.DIRECTORY_MOVIES), "KalamDraw").apply { mkdirs() }
        val dest = File(destDir, fileName)
        tempFile.copyTo(dest, overwrite = true)
        return dest.absolutePath
    }

    private fun readBatteryLevel(): Pair<Int, Boolean> {
        val intent = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = intent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = intent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val status = intent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
        val pct = if (level >= 0 && scale > 0) (level * 100) / scale else 100
        return Pair(pct, charging)
    }

    private fun emitJob(job: NativeRenderJob, isCompleted: Boolean, isFailed: Boolean = false) {
        listeners.forEach {
            when {
                isCompleted -> it.onJobCompleted(job)
                isFailed -> it.onJobFailed(job)
                else -> it.onJobProgress(job)
            }
        }
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val prog = NotificationChannel(
                CHANNEL_PROGRESS,
                "Background Video Rendering",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Shows live progress while exporting whiteboard videos in the background"
            }
            val done = NotificationChannel(
                CHANNEL_COMPLETE,
                "Completed Video Exports",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Alerts when a whiteboard video finishes exporting"
            }
            nm.createNotificationChannel(prog)
            nm.createNotificationChannel(done)
        }
    }

    private fun buildProgressNotification(
        jobId: String,
        title: String,
        progress: Int,
        detail: String,
        paused: Boolean
    ): Notification {
        val openAppIntent = PendingIntent.getActivity(
            this, 0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val pauseIntent = PendingIntent.getService(
            this, 1,
            Intent(this, RenderForegroundService::class.java).apply {
                action = ACTION_PAUSE_RESUME
                putExtra(EXTRA_JOB_ID, jobId)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val cancelIntent = PendingIntent.getService(
            this, 2,
            Intent(this, RenderForegroundService::class.java).apply {
                action = ACTION_CANCEL
                putExtra(EXTRA_JOB_ID, jobId)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, CHANNEL_PROGRESS)
            .setSmallIcon(R.drawable.ic_stat_kalamdraw)
            .setContentTitle(if (paused) "Paused: $title" else "Rendering: $title")
            .setContentText(detail)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openAppIntent)
            .setProgress(100, progress.coerceIn(0, 100), progress < 0)
            .addAction(0, if (paused) "Resume" else "Pause", pauseIntent)
            .addAction(0, "Cancel", cancelIntent)
            .build()
    }

    private fun updateProgressNotification(
        jobId: String,
        title: String,
        progress: Int,
        detail: String = "Rendering in background",
        paused: Boolean
    ) {
        nm.notify(NOTIF_ID_PROGRESS, buildProgressNotification(jobId, title, progress, detail, paused))
    }

    private fun showCompletionNotification(title: String, outputLocation: String) {
        val openAppIntent = PendingIntent.getActivity(
            this, 3,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notif = NotificationCompat.Builder(this, CHANNEL_COMPLETE)
            .setSmallIcon(R.drawable.ic_stat_kalamdraw)
            .setContentTitle("Video Export Ready: $title")
            .setContentText("Saved to Movies/KalamDraw ($outputLocation)")
            .setAutoCancel(true)
            .setContentIntent(openAppIntent)
            .build()
        nm.notify((System.currentTimeMillis() % 100000).toInt(), notif)
    }

    private fun showFailureNotification(title: String, reason: String) {
        val notif = NotificationCompat.Builder(this, CHANNEL_COMPLETE)
            .setSmallIcon(R.drawable.ic_stat_kalamdraw)
            .setContentTitle("Render Stopped: $title")
            .setContentText(reason)
            .setAutoCancel(true)
            .build()
        nm.notify((System.currentTimeMillis() % 100000).toInt(), notif)
    }
}
