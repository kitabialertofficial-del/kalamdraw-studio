package io.kalamdraw.studio.render

import org.json.JSONArray
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.max
import kotlin.math.min

/**
 * Mixes WAV PCM audio tracks (voice, SFX, background music) into 44.1kHz stereo 16-bit PCM
 * with volume, trim, and fade-in/fade-out envelopes for AAC MediaMuxer muxing.
 */
object AudioWavMixer {
    const val TARGET_SAMPLE_RATE = 44100
    const val TARGET_CHANNELS = 2

    fun mixClipsToStereoPcm(audioClips: JSONArray, totalDurationSec: Double): ShortArray? {
        if (audioClips.length() == 0) return null
        val totalFrames = max(TARGET_SAMPLE_RATE, (totalDurationSec * TARGET_SAMPLE_RATE).toInt())
        val mixFloat = FloatArray(totalFrames * TARGET_CHANNELS)
        var anyAudio = false

        for (i in 0 until audioClips.length()) {
            val clip = audioClips.getJSONObject(i)
            val uriOrPath = clip.optString("filePath", "")
            if (uriOrPath.isBlank()) continue
            val cleanPath = uriOrPath.removePrefix("file://")
            val file = File(cleanPath)
            if (!file.exists()) continue

            val wav = readWavPcm(file) ?: continue
            anyAudio = true

            val startSec = max(0.0, clip.optDouble("startTime", 0.0))
            val trimStartSec = max(0.0, clip.optDouble("trimStart", 0.0))
            val durSec = clip.optDouble("duration", wav.durationSec)
            val trimEndSec = clip.optDouble("trimEnd", durSec).let { if (it <= trimStartSec) durSec else it }
            val playableSec = min(trimEndSec - trimStartSec, wav.durationSec - trimStartSec)
            if (playableSec <= 0.05) continue

            val vol = clip.optDouble("volume", 1.0).toFloat().coerceIn(0f, 1.5f)
            val fadeIn = clip.optDouble("fadeIn", 0.0)
            val fadeOut = clip.optDouble("fadeOut", 0.0)

            val outStartFrame = (startSec * TARGET_SAMPLE_RATE).toInt()
            val outFrameCount = (playableSec * TARGET_SAMPLE_RATE).toInt()

            for (f in 0 until outFrameCount) {
                val outFrame = outStartFrame + f
                if (outFrame >= totalFrames) break
                val tLocal = f.toDouble() / TARGET_SAMPLE_RATE
                val srcTime = trimStartSec + tLocal
                val srcSampleIdx = (srcTime * wav.sampleRate).toInt().coerceIn(0, wav.monoSamples.size - 1)

                var env = 1f
                if (fadeIn > 0.0 && tLocal < fadeIn) {
                    env *= (tLocal / fadeIn).toFloat().coerceIn(0f, 1f)
                }
                if (fadeOut > 0.0 && tLocal > playableSec - fadeOut) {
                    env *= ((playableSec - tLocal) / fadeOut).toFloat().coerceIn(0f, 1f)
                }

                val sample = wav.monoSamples[srcSampleIdx] * vol * env
                mixFloat[outFrame * 2] += sample
                mixFloat[outFrame * 2 + 1] += sample
            }
        }

        if (!anyAudio) return null

        val out = ShortArray(mixFloat.size)
        for (i in mixFloat.indices) {
            val clamped = mixFloat[i].coerceIn(-1f, 1f)
            out[i] = (clamped * 32767f).toInt().toShort()
        }
        return out
    }

    private data class WavData(val sampleRate: Int, val monoSamples: FloatArray, val durationSec: Double)

    private fun readWavPcm(file: File): WavData? {
        return try {
            val bytes = file.readBytes()
            if (bytes.size < 44) return null
            val bb = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
            val channels = bb.getShort(22).toInt().coerceAtLeast(1)
            val sampleRate = bb.getInt(24).coerceAtLeast(8000)
            val bitsPerSample = bb.getShort(34).toInt().coerceAtLeast(8)

            // Locate "data" chunk safely
            var dataOffset = 12
            var dataSize = 0
            while (dataOffset + 8 <= bytes.size) {
                val id = String(bytes, dataOffset, 4, Charsets.US_ASCII)
                val sz = bb.getInt(dataOffset + 4)
                if (id == "data") {
                    dataOffset += 8
                    dataSize = min(sz, bytes.size - dataOffset)
                    break
                }
                dataOffset += 8 + max(0, sz)
            }
            if (dataSize <= 0) return null

            val bytesPerFrame = (bitsPerSample / 8) * channels
            val frames = dataSize / bytesPerFrame
            val mono = FloatArray(frames)
            for (f in 0 until frames) {
                val pos = dataOffset + f * bytesPerFrame
                if (bitsPerSample == 16 && pos + 2 <= bytes.size) {
                    mono[f] = bb.getShort(pos) / 32768f
                }
            }
            WavData(sampleRate, mono, frames.toDouble() / sampleRate)
        } catch (_: Exception) {
            null
        }
    }
}
