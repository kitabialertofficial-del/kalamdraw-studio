package io.kalamdraw.studio.tts

import android.media.MediaMetadataRetriever
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.util.Locale
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@CapacitorPlugin(name = "NativeTts")
class NativeTtsPlugin : Plugin(), TextToSpeech.OnInitListener {

    private var tts: TextToSpeech? = null
    @Volatile
    private var ready = false
    private val initLatch = CountDownLatch(1)

    override fun load() {
        super.load()
        try {
            tts = TextToSpeech(context.applicationContext, this)
        } catch (_: Exception) {
            ready = false
            initLatch.countDown()
        }
    }

    override fun onInit(status: Int) {
        ready = status == TextToSpeech.SUCCESS
        initLatch.countDown()
    }

    override fun handleOnDestroy() {
        try {
            tts?.stop()
            tts?.shutdown()
        } catch (_: Exception) {
        }
        tts = null
        super.handleOnDestroy()
    }

    private fun ensureReady(): TextToSpeech? {
        try {
            initLatch.await(4, TimeUnit.SECONDS)
        } catch (_: InterruptedException) {
        }
        return if (ready) tts else null
    }

    private fun applyVoiceConfig(engine: TextToSpeech, language: String, rate: Float, pitch: Float, gender: String) {
        val locale = if (language == "hi") Locale("hi", "IN") else Locale("en", "IN")
        val langRes = engine.setLanguage(locale)
        if (langRes == TextToSpeech.LANG_MISSING_DATA || langRes == TextToSpeech.LANG_NOT_SUPPORTED) {
            engine.setLanguage(if (language == "hi") Locale("hi") else Locale.US)
        }
        engine.setSpeechRate(rate.coerceIn(0.5f, 2.0f))
        engine.setPitch(pitch.coerceIn(0.5f, 2.0f))

        try {
            val voices = engine.voices ?: return
            val targetPrefix = if (language == "hi") "hi" else "en"
            val matched = voices.firstOrNull { v ->
                v.locale.language.equals(targetPrefix, ignoreCase = true) &&
                    !v.isNetworkConnectionRequired &&
                    (if (gender == "male") v.name.contains("male", ignoreCase = true) || v.name.contains("-m-", ignoreCase = true)
                    else v.name.contains("female", ignoreCase = true) || v.name.contains("-f-", ignoreCase = true))
            } ?: voices.firstOrNull { v ->
                v.locale.language.equals(targetPrefix, ignoreCase = true) && !v.isNetworkConnectionRequired
            } ?: voices.firstOrNull { v ->
                v.locale.language.equals(targetPrefix, ignoreCase = true)
            }
            if (matched != null) {
                engine.voice = matched
            }
        } catch (_: Exception) {
        }
    }

    @PluginMethod
    fun synthesizeToWav(call: PluginCall) {
        val text = call.getString("text")?.trim() ?: ""
        if (text.isEmpty()) {
            call.reject("Text is empty")
            return
        }
        val language = call.getString("language") ?: "hi"
        val rate = call.getFloat("rate") ?: 1.0f
        val pitch = call.getFloat("pitch") ?: 1.0f
        val gender = call.getString("voiceGender") ?: "female"

        Thread {
            val engine = ensureReady()
            if (engine == null) {
                call.reject("Android TextToSpeech engine unavailable")
                return@Thread
            }

            applyVoiceConfig(engine, language, rate, pitch, gender)
            val utteranceId = "kd_tts_${UUID.randomUUID()}"
            val outFile = File(context.cacheDir, "$utteranceId.wav")
            val doneLatch = CountDownLatch(1)
            var synthError: String? = null

            engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(id: String?) {}
                override fun onDone(id: String?) {
                    if (id == utteranceId) doneLatch.countDown()
                }
                @Deprecated("Deprecated in Java")
                override fun onError(id: String?) {
                    if (id == utteranceId) {
                        synthError = "Synthesis failed"
                        doneLatch.countDown()
                    }
                }
                override fun onError(id: String?, errorCode: Int) {
                    if (id == utteranceId) {
                        synthError = "Synthesis failed (code $errorCode)"
                        doneLatch.countDown()
                    }
                }
            })

            val params = Bundle()
            val code = engine.synthesizeToFile(text, params, outFile, utteranceId)
            if (code != TextToSpeech.SUCCESS) {
                outFile.delete()
                call.reject("Failed to enqueue TextToSpeech synthesis")
                return@Thread
            }

            val finished = doneLatch.await(15, TimeUnit.SECONDS)
            if (!finished || synthError != null || !outFile.exists() || outFile.length() <= 44L) {
                outFile.delete()
                call.reject(synthError ?: "TextToSpeech timed out")
                return@Thread
            }

            try {
                val bytes = outFile.readBytes()
                var durationSec = 2.0
                try {
                    val mmr = MediaMetadataRetriever()
                    mmr.setDataSource(outFile.absolutePath)
                    val msStr = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)
                    mmr.release()
                    val ms = msStr?.toLongOrNull() ?: 0L
                    if (ms > 0L) durationSec = Math.max(0.6, ms / 1000.0)
                } catch (_: Exception) {
                    // Fallback WAV byte estimate (22050Hz * 2 bytes)
                    durationSec = Math.max(0.8, (bytes.size - 44).toDouble() / 44100.0)
                }
                val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                outFile.delete()

                val res = JSObject()
                res.put("dataUrl", "data:audio/wav;base64,$b64")
                res.put("duration", String.format(Locale.US, "%.2f", durationSec).toDouble())
                res.put("engine", "android-tts")
                call.resolve(res)
            } catch (e: Exception) {
                outFile.delete()
                call.reject("Failed reading synthesized WAV: ${e.message}")
            }
        }.start()
    }

    @PluginMethod
    fun speakNow(call: PluginCall) {
        val text = call.getString("text")?.trim() ?: ""
        if (text.isEmpty()) {
            call.resolve()
            return
        }
        val language = call.getString("language") ?: "hi"
        val rate = call.getFloat("rate") ?: 1.0f
        val pitch = call.getFloat("pitch") ?: 1.0f
        val gender = call.getString("voiceGender") ?: "female"

        val engine = ensureReady()
        if (engine == null) {
            call.reject("Android TextToSpeech unavailable")
            return
        }
        applyVoiceConfig(engine, language, rate, pitch, gender)
        engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "speak_${System.currentTimeMillis()}")
        call.resolve()
    }

    @PluginMethod
    fun stopSpeaking(call: PluginCall) {
        tts?.stop()
        call.resolve()
    }
}
