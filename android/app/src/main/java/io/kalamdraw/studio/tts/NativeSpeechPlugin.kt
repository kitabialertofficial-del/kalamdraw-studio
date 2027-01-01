package io.kalamdraw.studio.tts

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.activity.result.ActivityResult
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.util.Locale

@CapacitorPlugin(
    name = "NativeSpeech",
    permissions = [
        Permission(strings = [Manifest.permission.RECORD_AUDIO], alias = "microphone")
    ]
)
class NativeSpeechPlugin : Plugin() {

    private var activeCall: PluginCall? = null

    @PluginMethod
    fun recognizeOnce(call: PluginCall) {
        if (getPermissionState("microphone") != PermissionState.GRANTED &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissionForAlias("microphone", call, "micPermissionCallback")
            return
        }
        launchRecognizer(call)
    }

    @PermissionCallback
    private fun micPermissionCallback(call: PluginCall) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            launchRecognizer(call)
        } else {
            call.reject("Microphone permission required for voice dictation")
        }
    }

    private fun launchRecognizer(call: PluginCall) {
        val lang = call.getString("language") ?: "hi-IN"
        val prompt = call.getString("prompt") ?: "Speak Hindi or English script..."

        // Prefer headless on-device SpeechRecognizer first; fallback to system dialog Intent
        activity.runOnUiThread {
            if (SpeechRecognizer.isRecognitionAvailable(context)) {
                try {
                    val sr = SpeechRecognizer.createSpeechRecognizer(context)
                    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                        putExtra(RecognizerIntent.EXTRA_LANGUAGE, if (lang.startsWith("en")) "en-IN" else "hi-IN")
                        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
                        putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                    }
                    activeCall = call
                    sr.setRecognitionListener(object : RecognitionListener {
                        override fun onReadyForSpeech(params: Bundle?) {}
                        override fun onBeginningOfSpeech() {}
                        override fun onRmsChanged(rmsdB: Float) {}
                        override fun onBufferReceived(buffer: ByteArray?) {}
                        override fun onEndOfSpeech() {}
                        override fun onEvent(eventType: Int, params: Bundle?) {}
                        override fun onPartialResults(partialResults: Bundle?) {}
                        override fun onError(error: Int) {
                            sr.destroy()
                            // Fallback cleanly to system speech prompt dialog if headless fails
                            startIntentFallback(call, lang, prompt)
                        }
                        override fun onResults(results: Bundle?) {
                            val list = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                            val text = list?.firstOrNull()?.trim() ?: ""
                            sr.destroy()
                            val res = JSObject()
                            res.put("text", text)
                            call.resolve(res)
                            activeCall = null
                        }
                    })
                    sr.startListening(intent)
                    return@runOnUiThread
                } catch (_: Exception) {
                }
            }
            startIntentFallback(call, lang, prompt)
        }
    }

    private fun startIntentFallback(call: PluginCall, lang: String, prompt: String) {
        try {
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, if (lang.startsWith("en")) Locale.US.toLanguageTag() else "hi-IN")
                putExtra(RecognizerIntent.EXTRA_PROMPT, prompt)
            }
            startActivityForResult(call, intent, "speechIntentResult")
        } catch (e: Exception) {
            call.reject("Speech recognizer unavailable on device: ${e.message}")
        }
    }

    @ActivityCallback
    private fun speechIntentResult(call: PluginCall, result: ActivityResult) {
        if (result.resultCode == Activity.RESULT_OK) {
            val matches = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
            val text = matches?.firstOrNull()?.trim() ?: ""
            val res = JSObject()
            res.put("text", text)
            call.resolve(res)
        } else {
            val res = JSObject()
            res.put("text", "")
            call.resolve(res)
        }
        activeCall = null
    }
}
