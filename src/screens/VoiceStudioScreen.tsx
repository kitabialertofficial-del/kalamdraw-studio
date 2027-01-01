import React, { useEffect, useRef, useState } from 'react';
import { Mic, Music, Play, Square, Trash2, Upload, Volume2, Wand2 } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import {
  computeWaveformPeaks,
  speakPreviewWithWebSpeech,
  synthesizeBackgroundMusicLoop,
  synthesizeOfflineNarrationWav,
  synthesizeSfxClip,
} from '../services/voiceStudio';
import { containsDevanagari } from '../services/fonts';
import { generateStoryboardFromVoiceover } from '../services/scriptAutomation';

export const VoiceStudioScreen: React.FC = () => {
  const {
    currentProject,
    addAudioClip,
    updateAudioClip,
    deleteAudioClip,
    updateCurrentProject,
    setActiveScene,
    setPlayhead,
    setScreen,
    settings,
    showToast,
  } = useStudioStore();

  const [ttsText, setTtsText] = useState(
    currentProject?.scenes[0]?.narrationText ?? ''
  );
  const [language, setLanguage] = useState<'hi' | 'en'>(
    containsDevanagari(ttsText) ? 'hi' : currentProject?.language === 'en' ? 'en' : 'hi'
  );
  const [gender, setGender] = useState<'female' | 'male'>('female');
  const [rate, setRate] = useState(1.0);
  const [pitch, setPitch] = useState(1.0);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  useEffect(() => {
    const nextText = currentProject?.scenes[0]?.narrationText ?? '';
    setTtsText(nextText);
    setLanguage(containsDevanagari(nextText) ? 'hi' : currentProject?.language === 'en' ? 'en' : 'hi');
  }, [currentProject?.id]);

  if (!currentProject) {
    return <div className="p-6 text-center">Create or open a project first.</div>;
  }

  const handleGenerateTts = async () => {
    if (!ttsText.trim()) return;
    const res = await synthesizeOfflineNarrationWav(ttsText, {
      language,
      voiceGender: gender,
      rate,
      pitch,
      piperEndpoint: settings.localPiperEndpoint,
    });
    addAudioClip({
      id: `voice-${Date.now()}`,
      track: 'voice',
      name: `${language.toUpperCase()} Voice (${ttsText.slice(0, 18)})`,
      startTime: 0,
      duration: res.duration,
      trimStart: 0,
      trimEnd: res.duration,
      volume: 1.0,
      fadeIn: 0.05,
      fadeOut: 0.1,
      sourceType: 'tts',
      dataUrl: res.dataUrl,
      waveform: res.waveform,
      ttsMeta: {
        text: ttsText,
        language,
        voiceName: `${language}-${gender}`,
        rate,
        pitch,
        engine: res.engine,
      },
    });
    showToast(
      res.engine === 'android-tts'
        ? `Generated offline Android speech (${res.duration}s)!`
        : res.engine === 'piper-local'
          ? 'Generated Piper TTS voiceover!'
          : 'Generated voiceover track (live SpeechSynthesis synced on Play)'
    );
  };

  const handleToggleRecord = async () => {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = async () => {
          const dataUrl = String(reader.result);
          let dur = 3.0;
          let waveform = new Array(48).fill(0.3);
          try {
            const ctx = new AudioContext();
            const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
            dur = Number(decoded.duration.toFixed(2));
            waveform = computeWaveformPeaks(decoded.getChannelData(0), 48);
            await ctx.close();
          } catch {
            // keep defaults
          }
          addAudioClip({
            id: `rec-${Date.now()}`,
            track: 'voice',
            name: `Mic Recording (${dur}s)`,
            startTime: 0,
            duration: dur,
            trimStart: 0,
            trimEnd: dur,
            volume: 1.0,
            fadeIn: 0.05,
            fadeOut: 0.08,
            sourceType: 'recording',
            dataUrl,
            waveform,
          });
          showToast('Saved microphone recording');
        };
        reader.readAsDataURL(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      showToast('Microphone permission unavailable in this environment');
    }
  };

  const handleUploadAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    let dur = 4.0;
    let waveform = new Array(48).fill(0.35);
    try {
      const ctx = new AudioContext();
      const decoded = await ctx.decodeAudioData(buf.slice(0));
      dur = Number(decoded.duration.toFixed(2));
      waveform = computeWaveformPeaks(decoded.getChannelData(0), 48);
      await ctx.close();
    } catch {
      // ignore decode fallback
    }
    const reader = new FileReader();
    reader.onload = () => {
      addAudioClip({
        id: `upload-${Date.now()}`,
        track: 'music',
        name: file.name.slice(0, 28),
        startTime: 0,
        duration: dur,
        trimStart: 0,
        trimEnd: dur,
        volume: 0.7,
        fadeIn: 0.2,
        fadeOut: 0.4,
        sourceType: 'upload',
        dataUrl: String(reader.result),
        waveform,
      });
      showToast(`Imported audio "${file.name}"`);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-5 pb-24 space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Free Voice &amp; Audio Studio</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Offline TTS synthesis, local Piper TTS bridge, Web Speech preview, mic recording, SFX &amp; CC0 music.
        </p>
      </div>

      {/* TTS Generator */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-4 space-y-4">
        <h2 className="font-semibold text-base flex items-center gap-2">
          <Volume2 className="w-4 h-4 text-sky-600" aria-hidden="true" />
          <span>Voiceover Generator (Hindi &amp; English)</span>
        </h2>

        <textarea
          rows={3}
          value={ttsText}
          onChange={(e) => {
            setTtsText(e.target.value);
            if (containsDevanagari(e.target.value)) setLanguage('hi');
          }}
          aria-label="Voiceover text"
          className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent p-3 text-sm"
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as 'hi' | 'en')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-2"
            >
              <option value="hi">Hindi (हिन्दी)</option>
              <option value="en">English</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Voice Style</label>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value as 'female' | 'male')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-2"
            >
              <option value="female">Female</option>
              <option value="male">Male</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Speed ({rate}x)</label>
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.1}
              value={rate}
              onChange={(e) => setRate(Number(e.target.value))}
              className="w-full"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Pitch ({pitch}x)</label>
            <input
              type="range"
              min={0.7}
              max={1.4}
              step={0.05}
              value={pitch}
              onChange={(e) => setPitch(Number(e.target.value))}
              className="w-full"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleGenerateTts()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold px-4 py-2 text-sm cursor-pointer"
          >
            <Wand2 className="w-4 h-4" aria-hidden="true" />
            <span>Generate Voice Track</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const ok = speakPreviewWithWebSpeech(ttsText, language, rate, pitch);
              if (!ok) showToast('Device Web Speech unavailable; generated WAV playback works below');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-600 font-semibold px-3.5 py-2 text-sm cursor-pointer"
          >
            <Play className="w-4 h-4" aria-hidden="true" />
            <span>Preview System TTS</span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleRecord()}
            className={`inline-flex items-center gap-1.5 rounded-xl font-semibold px-3.5 py-2 text-sm cursor-pointer ${
              recording
                ? 'bg-rose-600 text-white'
                : 'border border-slate-300 dark:border-slate-600'
            }`}
          >
            {recording ? (
              <>
                <Square className="w-4 h-4" aria-hidden="true" />
                <span>Stop Recording</span>
              </>
            ) : (
              <>
                <Mic className="w-4 h-4 text-rose-600" aria-hidden="true" />
                <span>Record Mic</span>
              </>
            )}
          </button>

          <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-600 font-semibold px-3.5 py-2 text-sm cursor-pointer">
            <Upload className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            <span>Upload Audio</span>
            <input type="file" accept="audio/*" onChange={handleUploadAudio} className="sr-only" />
          </label>
        </div>
      </section>

      {/* Built-in SFX & Background Music */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-4 space-y-2.5">
          <h2 className="font-semibold text-sm">Built-in Whiteboard Sound Effects (CC0)</h2>
          <div className="flex flex-wrap gap-2">
            {(['pen-scratch', 'pop', 'chime', 'whoosh', 'success-bell'] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  const sfx = synthesizeSfxClip(preset);
                  addAudioClip({
                    id: `sfx-${Date.now()}`,
                    track: 'sfx',
                    name: sfx.label,
                    startTime: 0.2,
                    duration: sfx.duration,
                    trimStart: 0,
                    trimEnd: sfx.duration,
                    volume: 0.85,
                    fadeIn: 0.02,
                    fadeOut: 0.05,
                    sourceType: 'synth-sfx',
                    dataUrl: sfx.dataUrl,
                    waveform: sfx.waveform,
                  });
                  showToast(`Added ${sfx.label}`);
                }}
                className="rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                + {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-4 space-y-2.5">
          <h2 className="font-semibold text-sm flex items-center gap-1.5">
            <Music className="w-4 h-4 text-amber-600" aria-hidden="true" />
            <span>Royalty-Free Background Music Loops</span>
          </h2>
          <div className="flex flex-wrap gap-2">
            {(['calm-acoustic', 'upbeat-studio', 'focus-ambient'] as const).map((style) => (
              <button
                key={style}
                type="button"
                onClick={() => {
                  const mus = synthesizeBackgroundMusicLoop(style, 8);
                  addAudioClip({
                    id: `music-${Date.now()}`,
                    track: 'music',
                    name: mus.label,
                    startTime: 0,
                    duration: mus.duration,
                    trimStart: 0,
                    trimEnd: mus.duration,
                    volume: 0.35,
                    fadeIn: 0.5,
                    fadeOut: 0.8,
                    sourceType: 'synth-music',
                    dataUrl: mus.dataUrl,
                    waveform: mus.waveform,
                  });
                  showToast(`Added ${mus.label}`);
                }}
                className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                + {style}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Project Audio Clips & Waveform Editor */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
          Audio Tracks in Project ({currentProject.audioClips.length})
        </h2>
        {currentProject.audioClips.length === 0 ? (
          <p className="text-sm text-slate-500">No audio clips added yet.</p>
        ) : (
          <div className="space-y-2.5">
            {currentProject.audioClips.map((clip) => (
              <div
                key={clip.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="inline-block rounded bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300 px-2 py-0.5 text-[10px] font-bold uppercase mr-2">
                      {clip.track}
                    </span>
                    <span className="font-semibold text-sm">{clip.name}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {clip.dataUrl && (
                      <audio controls src={clip.dataUrl} className="h-8 max-w-[180px]" />
                    )}
                    {clip.dataUrl && (clip.track === 'voice' || clip.sourceType === 'upload' || clip.sourceType === 'recording') && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const transcript =
                              clip.ttsMeta?.text ||
                              currentProject.scriptSource ||
                              currentProject.scenes.map((s) => s.narrationText).filter(Boolean).join('\n');
                            const res = await generateStoryboardFromVoiceover(
                              currentProject,
                              {
                                name: clip.name,
                                duration: clip.duration,
                                dataUrl: clip.dataUrl!,
                                waveform: clip.waveform ?? new Array(48).fill(0.4),
                                language: clip.ttsMeta?.language,
                              },
                              {
                                transcriptHint: transcript,
                                scriptText: currentProject.scriptSource?.trim() || undefined,
                              }
                            );
                            updateCurrentProject((p) => ({
                              ...p,
                              storyboardDraft: res.drafts,
                              characterRegistry: res.characterRegistry,
                              projectAssets: res.projectAssets,
                              scenes: res.scenes,
                              subtitles: res.subtitles,
                              audioClips: [
                                ...p.audioClips.filter((c) => c.id !== clip.id && c.track !== 'voice'),
                                ...res.audioClips,
                              ],
                            }));
                            if (res.scenes[0]) setActiveScene(res.scenes[0].id);
                            setPlayhead(0.2);
                            setScreen('editor');
                            showToast(`Created ${res.scenes.length} drawn scenes synced to "${clip.name}"!`);
                          } catch (err) {
                            showToast(
                              err instanceof Error
                                ? err.message
                                : 'Add script/transcript in Script Studio before generating scenes from audio'
                            );
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-white px-2.5 py-1.5 text-xs font-bold cursor-pointer"
                      >
                        <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Video बनाएं</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteAudioClip(clip.id)}
                      aria-label={`Delete ${clip.name}`}
                      className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Waveform Visualization */}
                {clip.waveform && (
                  <div className="flex items-end gap-0.5 h-8 bg-slate-100 dark:bg-slate-900 rounded-lg px-2 py-1">
                    {clip.waveform.map((amp, i) => (
                      <div
                        key={i}
                        className="flex-1 bg-sky-500/80 rounded-xs"
                        style={{ height: `${Math.max(12, Math.round(amp * 100))}%` }}
                      />
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <label className="flex items-center justify-between gap-1">
                    <span>Start(s)</span>
                    <input
                      type="number"
                      min={0}
                      step={0.1}
                      value={clip.startTime}
                      onChange={(e) =>
                        updateAudioClip(clip.id, { startTime: Math.max(0, Number(e.target.value)) })
                      }
                      className="w-16 rounded border border-slate-300 dark:border-slate-600 bg-transparent px-1.5 py-1"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-1">
                    <span>Trim End(s)</span>
                    <input
                      type="number"
                      min={0.2}
                      max={clip.duration}
                      step={0.1}
                      value={clip.trimEnd || clip.duration}
                      onChange={(e) =>
                        updateAudioClip(clip.id, { trimEnd: Math.max(0.2, Number(e.target.value)) })
                      }
                      className="w-16 rounded border border-slate-300 dark:border-slate-600 bg-transparent px-1.5 py-1"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-1">
                    <span>Vol ({Math.round(clip.volume * 100)}%)</span>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={clip.volume}
                      onChange={(e) => updateAudioClip(clip.id, { volume: Number(e.target.value) })}
                      className="w-16"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-1">
                    <span>Fade In/Out</span>
                    <input
                      type="number"
                      min={0}
                      max={3}
                      step={0.1}
                      value={clip.fadeIn}
                      onChange={(e) => updateAudioClip(clip.id, { fadeIn: Number(e.target.value) })}
                      className="w-14 rounded border border-slate-300 dark:border-slate-600 bg-transparent px-1.5 py-1"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
