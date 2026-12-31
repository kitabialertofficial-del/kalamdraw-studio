package io.kalamdraw.studio.render

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject

data class NativeRenderJob(
    val jobId: String,
    val projectId: String,
    val projectTitle: String,
    val status: String,
    val progress: Int,
    val currentFrame: Int,
    val totalFrames: Int,
    val currentSceneIndex: Int,
    val etaSeconds: Int,
    val configPath: String,
    val outputPath: String?,
    val errorMessage: String?,
    val startedAt: Long,
    val updatedAt: Long,
    val rangeStartSec: Double = 0.0,
    val rangeEndSec: Double = -1.0,
    val customBitrate: Int = 0,
    val sampleRate: Int = 44100,
    val retryCount: Int = 0
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("jobId", jobId)
        put("projectId", projectId)
        put("projectTitle", projectTitle)
        put("status", status)
        put("progress", progress)
        put("currentFrame", currentFrame)
        put("totalFrames", totalFrames)
        put("currentSceneIndex", currentSceneIndex)
        put("etaSeconds", etaSeconds)
        put("outputFormat", "mp4")
        put("outputPath", outputPath ?: JSONObject.NULL)
        put("errorMessage", errorMessage ?: JSONObject.NULL)
        put("startedAt", startedAt)
        put("updatedAt", updatedAt)
        put("nativeBackground", true)
    }
}

class RenderQueueDb(context: Context) :
    SQLiteOpenHelper(context, "kalamdraw_render_queue.db", null, 2) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS render_queue (
                job_id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                project_title TEXT NOT NULL,
                status TEXT NOT NULL,
                progress INTEGER NOT NULL,
                current_frame INTEGER NOT NULL,
                total_frames INTEGER NOT NULL,
                current_scene_index INTEGER NOT NULL,
                eta_seconds INTEGER NOT NULL,
                config_path TEXT NOT NULL,
                output_path TEXT,
                error_message TEXT,
                started_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                range_start_sec REAL NOT NULL DEFAULT 0.0,
                range_end_sec REAL NOT NULL DEFAULT -1.0,
                custom_bitrate INTEGER NOT NULL DEFAULT 0,
                sample_rate INTEGER NOT NULL DEFAULT 44100,
                retry_count INTEGER NOT NULL DEFAULT 0
            )
            """.trimIndent()
        )
    }

    /**
     * Safe additive migration from v1 -> v2. Never drops existing tables or records.
     */
    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            db.execSQL("ALTER TABLE render_queue ADD COLUMN range_start_sec REAL NOT NULL DEFAULT 0.0")
            db.execSQL("ALTER TABLE render_queue ADD COLUMN range_end_sec REAL NOT NULL DEFAULT -1.0")
            db.execSQL("ALTER TABLE render_queue ADD COLUMN custom_bitrate INTEGER NOT NULL DEFAULT 0")
            db.execSQL("ALTER TABLE render_queue ADD COLUMN sample_rate INTEGER NOT NULL DEFAULT 44100")
            db.execSQL("ALTER TABLE render_queue ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0")
        }
    }

    @Synchronized
    fun upsert(job: NativeRenderJob) {
        val cv = ContentValues().apply {
            put("job_id", job.jobId)
            put("project_id", job.projectId)
            put("project_title", job.projectTitle)
            put("status", job.status)
            put("progress", job.progress)
            put("current_frame", job.currentFrame)
            put("total_frames", job.totalFrames)
            put("current_scene_index", job.currentSceneIndex)
            put("eta_seconds", job.etaSeconds)
            put("config_path", job.configPath)
            put("output_path", job.outputPath)
            put("error_message", job.errorMessage)
            put("started_at", job.startedAt)
            put("updated_at", job.updatedAt)
            put("range_start_sec", job.rangeStartSec)
            put("range_end_sec", job.rangeEndSec)
            put("custom_bitrate", job.customBitrate)
            put("sample_rate", job.sampleRate)
            put("retry_count", job.retryCount)
        }
        writableDatabase.insertWithOnConflict("render_queue", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    @Synchronized
    fun listJobs(): List<NativeRenderJob> {
        val out = mutableListOf<NativeRenderJob>()
        val cursor = readableDatabase.rawQuery(
            "SELECT * FROM render_queue ORDER BY updated_at DESC LIMIT 30",
            null
        )
        cursor.use { c ->
            while (c.moveToNext()) {
                out.add(
                    NativeRenderJob(
                        jobId = c.getString(c.getColumnIndexOrThrow("job_id")),
                        projectId = c.getString(c.getColumnIndexOrThrow("project_id")),
                        projectTitle = c.getString(c.getColumnIndexOrThrow("project_title")),
                        status = c.getString(c.getColumnIndexOrThrow("status")),
                        progress = c.getInt(c.getColumnIndexOrThrow("progress")),
                        currentFrame = c.getInt(c.getColumnIndexOrThrow("current_frame")),
                        totalFrames = c.getInt(c.getColumnIndexOrThrow("total_frames")),
                        currentSceneIndex = c.getInt(c.getColumnIndexOrThrow("current_scene_index")),
                        etaSeconds = c.getInt(c.getColumnIndexOrThrow("eta_seconds")),
                        configPath = c.getString(c.getColumnIndexOrThrow("config_path")),
                        outputPath = c.getString(c.getColumnIndexOrThrow("output_path")),
                        errorMessage = c.getString(c.getColumnIndexOrThrow("error_message")),
                        startedAt = c.getLong(c.getColumnIndexOrThrow("started_at")),
                        updatedAt = c.getLong(c.getColumnIndexOrThrow("updated_at")),
                        rangeStartSec = c.getDouble(c.getColumnIndexOrThrow("range_start_sec")),
                        rangeEndSec = c.getDouble(c.getColumnIndexOrThrow("range_end_sec")),
                        customBitrate = c.getInt(c.getColumnIndexOrThrow("custom_bitrate")),
                        sampleRate = c.getInt(c.getColumnIndexOrThrow("sample_rate")),
                        retryCount = c.getInt(c.getColumnIndexOrThrow("retry_count"))
                    )
                )
            }
        }
        return out
    }

    @Synchronized
    fun listJobsJson(): JSONArray {
        val arr = JSONArray()
        listJobs().forEach { arr.put(it.toJson()) }
        return arr
    }
}
