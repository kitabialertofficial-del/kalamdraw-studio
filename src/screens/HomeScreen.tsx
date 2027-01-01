import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FileText,
  FileUp,
  Film,
  FolderOpen,
  Mic,
  Pause,
  PenTool,
  Play,
  PlusCircle,
  RotateCcw,
  Sparkles,
  Square,
  Upload,
  Wand2,
  WifiOff,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { getProjectTotalDuration, resolveSceneAtGlobalTime } from '../engine/sceneRenderer';
import { storageEngine } from '../services/storage';
import { StudioCanvasPreview } from '../components/StudioCanvasPreview';
import { createProjectFromTemplate, PROJECT_TEMPLATES } from '../components/GlobalProductivityModals';
import {
  analyzeScript,
  generateStoryboardFromScript,
  generateStoryboardFromVoiceover,
  parseScriptFile,
} from '../services/scriptAutomation';
import {
  computeWaveformPeaks,
  decodeAudioClipToBuffer,
  detectSpeechSegmentsFromPcm,
  scheduleSpeechForAudioClips,
  synthesizeOfflineNarrationWav,
} from '../services/voiceStudio';
import { startSpeechDictation } from '../native/nativeSpeech';
import type { BoardBackgroundType, HandStyleId } from '../types/studio';

const DEFAULT_STORY_SCRIPT =
  'रोहन रोजाना साइकिल से अपने स्कूल जाता है।\nरास्ते में हरे पेड़ और सुनहरी धूप चमकती है।\nस्कूल पहुंचकर वह किताबें पढ़ता है और सीखता है।';

function formatClock(sec: number, fps: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  const fr = Math.floor((s - Math.floor(s)) * fps);
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}:${String(fr).padStart(2, '0')}`;
}

export const HomeScreen: React.FC = () => {
  const {
    projects,
    currentProject,
    renderJobs,
    playhead,
    isPlaying,
    openProject,
    createNewProject,
    updateCurrentProject,
    setActiveScene,
    setPlayhead,
    stepFrames,
    setIsPlaying,
    setScreen,
    settings,
    crashRecoveryCandidate,
    recoverCrashSession,
    dismissCrashSession,
    showToast,
  } = useStudioStore();

  const [lowStorageMb, setLowStorageMb] = useState<number | null>(null);
  const [builderMode, setBuilderMode] = useState<'script' | 'voiceover'>('script');
  const [scriptText, setScriptText] = useState(
    currentProject?.scriptSource ?? ''
  );
  const [boardStyle, setBoardStyle] = useState<BoardBackgroundType>(
    currentProject?.scenes[0]?.backgroundType ?? 'whiteboard'
  );
  const [handStyle, setHandStyle] = useState<HandStyleId>(
    currentProject?.defaultHandStyle ?? 'right-marker-hand'
  );
  const [autoVoice, setAutoVoice] = useState(true);
  const [busy, setBusy] = useState(false);

  // Voiceover-to-video states
  const [voTranscript, setVoTranscript] = useState('');
  const [voClip, setVoClip] = useState<{
    name: string;
    duration: number;
    dataUrl: string;
    waveform: number[];
    segments?: Array<{ startTime: number; endTime: number }>;
  } | null>(null);
  const [recording, setRecording] = useState(false);
  const [dictating, setDictating] = useState(false);
  const recRef = useRef<MediaRecorder | null>(null);
  const speechStopRef = useRef<(() => void) | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  // Playback refs for middle preview
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const activeJob = renderJobs.find((j) => j.status === 'running' || j.status === 'paused');
  const isHi = settings.language === 'hi';

  useEffect(() => {
    setScriptText(currentProject?.scriptSource ?? '');
    setBoardStyle(currentProject?.scenes[0]?.backgroundType ?? 'whiteboard');
    setHandStyle(currentProject?.defaultHandStyle ?? 'right-marker-hand');
    setVoTranscript('');
    setVoClip(null);
  }, [currentProject?.id]);

  useEffect(() => {
    void storageEngine.getStorageStats().then((st) => {
      if (st.quotaRemainingMb < (settings.lowStorageAlertMb ?? 120)) {
        setLowStorageMb(st.quotaRemainingMb);
      }
    });
  }, [settings.lowStorageAlertMb]);

  useEffect(() => {
    if (!isPlaying || !currentProject) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
        audioCtxRef.current = null;
      }
      return;
    }

    const totalDur = getProjectTotalDuration(currentProject);
    lastFrameRef.current = performance.now();

    const stopSpeech = scheduleSpeechForAudioClips(
      currentProject.audioClips,
      useStudioStore.getState().playhead
    );

    const startAudio = async () => {
      if (typeof AudioContext === 'undefined' || currentProject.audioClips.length === 0) return;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const startPlayhead = useStudioStore.getState().playhead;
      for (const clip of currentProject.audioClips) {
        if (clip.muted) continue;
        if (
          clip.ttsMeta &&
          (clip.ttsMeta.engine === 'web-speech' || clip.ttsMeta.engine === 'offline-phoneme') &&
          typeof window !== 'undefined' &&
          'speechSynthesis' in window
        ) {
          continue;
        }
        const buf = await decodeAudioClipToBuffer(ctx, clip);
        if (!buf || audioCtxRef.current !== ctx) continue;
        const len = (clip.trimEnd - clip.trimStart) || clip.duration;
        const clipEnd = clip.startTime + len;
        if (clipEnd <= startPlayhead) continue;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const gain = ctx.createGain();
        gain.gain.value = clip.volume;
        src.connect(gain);
        gain.connect(ctx.destination);
        const offsetInClip = Math.max(0, startPlayhead - clip.startTime);
        const when =
          clip.startTime > startPlayhead
            ? ctx.currentTime + (clip.startTime - startPlayhead)
            : ctx.currentTime;
        src.start(when, clip.trimStart + offsetInClip, Math.max(0.1, len - offsetInClip));
      }
    };
    void startAudio();

    const tick = (now: number) => {
      const dt = (now - lastFrameRef.current) / 1000;
      lastFrameRef.current = now;
      const cur = useStudioStore.getState().playhead;
      const next = cur + dt;
      if (next >= totalDur) {
        useStudioStore.setState({ playhead: 0, isPlaying: false });
        return;
      }
      useStudioStore.setState({ playhead: next });
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      stopSpeech();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
        audioCtxRef.current = null;
      }
    };
  }, [isPlaying, currentProject?.id]);

  const scriptAnalysis = useMemo(() => analyzeScript(scriptText), [scriptText]);
  const totalDur = useMemo(
    () => (currentProject ? getProjectTotalDuration(currentProject) : 5),
    [currentProject]
  );
  const resolved = useMemo(
    () =>
      currentProject
        ? resolveSceneAtGlobalTime(currentProject, playhead) ?? {
            scene: currentProject.scenes[0],
            sceneIndex: 0,
            sceneLocalTime: 0,
          }
        : null,
    [currentProject, playhead]
  );
  const activeSubtitleCue = useMemo(() => {
    if (!currentProject) return undefined;
    const cue = (currentProject.subtitles ?? []).find(
      (s) => playhead >= s.startTime && playhead <= s.endTime
    );
    return cue
      ? {
          text: cue.text,
          startTime: cue.startTime,
          endTime: cue.endTime,
          currentTime: playhead,
        }
      : undefined;
  }, [currentProject, playhead]);

  const activeSubtitle = activeSubtitleCue?.text ?? '';

  const handleImportScript = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await parseScriptFile(file);
      setScriptText(txt);
      showToast(`Loaded script from ${file.name}`);
    } catch {
      showToast('Unable to parse script file');
    }
    e.target.value = '';
  };

  const handleGenerateScriptVideo = async () => {
    if (!scriptText.trim()) return;
    setBusy(true);
    try {
      let proj = currentProject;
      if (!proj) {
        proj = await createNewProject({
          title: 'Whiteboard Script Video',
          language: 'bilingual',
          aspectRatio: '16:9',
        });
      }
      const res = await generateStoryboardFromScript(proj, scriptText, {
        backgroundType: boardStyle,
        handStyle,
        generateVoiceover: autoVoice,
        localLlmEndpoint: settings.localLlmEndpoint,
      });
      updateCurrentProject((p) => ({
        ...p,
        scriptSource: scriptText,
        scriptWorkflowMode: 'script-only',
        storyboardDraft: res.drafts,
        characterRegistry: res.characterRegistry,
        projectAssets: res.projectAssets,
        scenes: res.scenes,
        subtitles: res.subtitles,
        audioClips: [...p.audioClips.filter((c) => c.track !== 'voice'), ...res.audioClips],
      }));
      if (res.scenes[0]) setActiveScene(res.scenes[0].id);
      setPlayhead(0.2);
      setIsPlaying(true);
      showToast(
        res.assetSummary.flaggedCount > 0
          ? `Created ${res.scenes.length} scenes (${res.assetSummary.flaggedCount} need review in Script Studio)`
          : `Video ready in preview: ${res.scenes.length} story-matched scenes created!`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUploadVoiceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(new Blob([buf], { type: file.type || 'audio/mpeg' }));
    });
    let duration = 6.0;
    let waveform = new Array(48).fill(0.4);
    let segments: Array<{ startTime: number; endTime: number }> | undefined;
    if (typeof AudioContext !== 'undefined') {
      try {
        const ctx = new AudioContext();
        const decoded = await ctx.decodeAudioData(buf.slice(0));
        duration = Number(decoded.duration.toFixed(2));
        const ch0 = decoded.getChannelData(0);
        waveform = computeWaveformPeaks(ch0, 48);
        segments = detectSpeechSegmentsFromPcm(ch0, decoded.sampleRate);
        await ctx.close();
      } catch {
        // fallback duration
      }
    }
    setVoClip({ name: file.name, duration, dataUrl, waveform, segments });
    showToast(
      segments && segments.length > 1
        ? `Audio loaded: ${file.name} (${duration}s, ${segments.length} speech parts detected)`
        : `Voiceover loaded: ${file.name} (${duration}s)`
    );
    e.target.value = '';
  };

  const handleToggleDictate = () => {
    if (dictating && speechStopRef.current) {
      speechStopRef.current();
      speechStopRef.current = null;
      setDictating(false);
      return;
    }
    const baseText = voTranscript.trim();
    setDictating(true);
    speechStopRef.current = startSpeechDictation({
      language: currentProject?.language === 'en' ? 'en' : 'hi',
      continuous: true,
      onResult: (spoken) => {
        if (!spoken.trim()) return;
        setVoTranscript(baseText ? `${baseText}\n${spoken}` : spoken);
      },
      onError: (msg) => {
        showToast(msg);
      },
      onEnd: () => {
        setDictating(false);
        speechStopRef.current = null;
      },
    });
  };

  const handleToggleMicRecord = async () => {
    if (recording && recRef.current) {
      recRef.current.stop();
      setRecording(false);
      if (speechStopRef.current) {
        speechStopRef.current();
        speechStopRef.current = null;
      }
      setDictating(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      const baseText = voTranscript.trim();
      speechStopRef.current = startSpeechDictation({
        language: currentProject?.language === 'en' ? 'en' : 'hi',
        continuous: true,
        onResult: (spoken) => {
          if (spoken.trim()) {
            setVoTranscript(baseText ? `${baseText}\n${spoken}` : spoken);
          }
        },
        onEnd: () => setDictating(false),
      });
      setDictating(true);

      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        const buf = await blob.arrayBuffer();
        const dataUrl = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.readAsDataURL(blob);
        });
        let dur = 4.5;
        let wf = new Array(48).fill(0.45);
        let segs: Array<{ startTime: number; endTime: number }> | undefined;
        if (typeof AudioContext !== 'undefined') {
          try {
            const ctx = new AudioContext();
            const dec = await ctx.decodeAudioData(buf);
            dur = Number(dec.duration.toFixed(2));
            const ch0 = dec.getChannelData(0);
            wf = computeWaveformPeaks(ch0, 48);
            segs = detectSpeechSegmentsFromPcm(ch0, dec.sampleRate);
            await ctx.close();
          } catch {
            // fallback
          }
        }
        setVoClip({ name: 'Recorded Voiceover', duration: dur, dataUrl, waveform: wf, segments: segs });
        showToast(`Recorded voiceover (${dur}s)`);
      };
      recRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      showToast('Microphone permission unavailable — use Dictate or Upload Audio');
    }
  };

  const handleGenerateVoiceoverVideo = async () => {
    if (!voClip && !voTranscript.trim()) {
      showToast('Upload voiceover audio or enter/dictate spoken text first.');
      return;
    }
    setBusy(true);
    try {
      let proj = currentProject;
      if (!proj) {
        proj = await createNewProject({
          title: 'Voiceover Whiteboard Video',
          language: 'bilingual',
          aspectRatio: '16:9',
        });
      }

      let activeVoice = voClip;
      if (!activeVoice) {
        const line = voTranscript.trim();
        const lang: 'hi' | 'en' = /[\u0900-\u097F]/.test(line) ? 'hi' : 'en';
        const synth = await synthesizeOfflineNarrationWav(line, {
          language: lang,
          piperEndpoint: settings.localPiperEndpoint,
        });
        activeVoice = {
          name: `${lang.toUpperCase()} Narration`,
          duration: synth.duration,
          dataUrl: synth.dataUrl,
          waveform: synth.waveform,
        };
      }

      const res = await generateStoryboardFromVoiceover(proj, activeVoice, {
        transcriptHint: voTranscript,
        backgroundType: boardStyle,
        handStyle,
        speechSegments: activeVoice.segments,
      });

      updateCurrentProject((p) => ({
        ...p,
        scriptSource: voTranscript || p.scriptSource,
        scriptWorkflowMode: 'audio-only',
        storyboardDraft: res.drafts,
        characterRegistry: res.characterRegistry,
        projectAssets: res.projectAssets,
        scenes: res.scenes,
        subtitles: res.subtitles,
        audioClips: [...p.audioClips.filter((c) => c.track !== 'voice'), ...res.audioClips],
      }));
      if (res.scenes[0]) setActiveScene(res.scenes[0].id);
      setPlayhead(0.2);
      setIsPlaying(true);
      showToast(
        res.alignment.mismatches.length > 0
          ? `Created ${res.scenes.length} scenes (${res.alignment.mismatches.length} script/audio timing notice(s))`
          : `Created ${res.scenes.length} voiceover-synced scenes in preview!`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Transcript required to match voiceover scenes');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-3 sm:px-5 py-4 pb-24 space-y-5">
      {/* Studio Intro Strip */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#14171e] p-4 shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
            <span>100% Free • Open-Source • Offline-First</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {isHi ? 'कलामड्रॉ व्हाइटबोर्ड स्टूडियो' : 'KalamDraw Whiteboard Studio'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
            {isHi
              ? 'स्क्रिप्ट या वॉयसओवर से तुरंत व्हाइटबोर्ड वीडियो बनाएँ और प्रीव्यू देखें।'
              : 'Create Hindi & English hand-drawn whiteboard videos from Script or Voiceover — live preview ready.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setScreen('script')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs sm:text-sm font-semibold px-3.5 py-2 shadow-sm transition cursor-pointer"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>{isHi ? 'एआई स्क्रिप्ट से वीडियो' : 'AI Script to Video'}</span>
          </button>
          <button
            type="button"
            onClick={() => setScreen('new-project')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs sm:text-sm font-semibold px-3.5 py-2 transition cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" aria-hidden="true" />
            <span>{isHi ? 'नया प्रोजेक्ट' : 'New Project'}</span>
          </button>
        </div>
      </section>

      {/* Crash / Storage / Render Alerts */}
      {crashRecoveryCandidate && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 p-4"
        >
          <div className="space-y-0.5">
            <p className="text-sm font-semibold flex items-center gap-1.5">
              <RotateCcw className="w-4 h-4 text-sky-600" aria-hidden="true" />
              <span>Unsaved Session Found: {crashRecoveryCandidate.title}</span>
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Snapshot from {new Date(crashRecoveryCandidate.savedAt).toLocaleTimeString()}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void recoverCrashSession()}
              className="rounded-xl bg-sky-600 text-white text-xs font-semibold px-3.5 py-2 cursor-pointer"
            >
              Recover Session
            </button>
            <button
              type="button"
              onClick={() => void dismissCrashSession()}
              className="rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold px-3 py-2 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {lowStorageMb !== null && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/40 p-3.5 text-xs text-rose-900 dark:text-rose-200"
        >
          <span className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            Low local storage warning: ~{lowStorageMb} MB quota remaining.
          </span>
          <button
            type="button"
            onClick={() => setScreen('settings')}
            className="rounded-lg bg-rose-600 text-white px-3 py-1 font-semibold cursor-pointer"
          >
            Storage
          </button>
        </div>
      )}

      {activeJob && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-4"
        >
          <div className="space-y-1">
            <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              Background Render {activeJob.status === 'paused' ? 'Paused' : 'In Progress'}:{' '}
              {activeJob.projectTitle}
            </p>
            <p className="text-xs text-amber-800 dark:text-amber-300">
              Frame {activeJob.currentFrame}/{activeJob.totalFrames} ({activeJob.progress}%) • ETA{' '}
              {activeJob.etaSeconds}s
            </p>
          </div>
          <button
            type="button"
            onClick={() => setScreen('export')}
            className="rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold px-4 py-2 cursor-pointer"
          >
            View Render Progress
          </button>
        </div>
      )}

      {/* MIDDLE SECTION: Live Video Preview + Script-to-Video & Voiceover-to-Video */}
      <section
        aria-label="Middle Whiteboard Video Preview and Creator"
        className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
      >
        {/* Video Preview Stage (Middle Focal Point) */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-[#0b0d13] text-slate-100 overflow-hidden flex flex-col justify-between shadow-xl">
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-white/10 bg-[#121620]">
            <div className="flex items-center gap-2 min-w-0">
              <Film className="w-4 h-4 text-sky-400 shrink-0" />
              <span className="text-xs font-bold truncate">
                {currentProject?.title || 'Whiteboard Video Preview'}
              </span>
              {currentProject && (
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-mono text-sky-300">
                  {currentProject.aspectRatio} • {currentProject.scenes.length} Scenes
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setScreen('editor')}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
              >
                <PenTool className="w-3 h-3 text-emerald-400" />
                <span>Canvas</span>
              </button>
              <button
                type="button"
                onClick={() => setScreen('export')}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-500 text-slate-950 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
              >
                <span>Export</span>
              </button>
            </div>
          </div>

          <div
            className={`flex-1 flex items-center justify-center p-3 bg-[#080a0e] ${
              currentProject && currentProject.canvasHeight > currentProject.canvasWidth
                ? 'min-h-[300px] sm:min-h-[350px]'
                : 'min-h-[220px] sm:min-h-[280px]'
            }`}
          >
            {currentProject && resolved ? (
              <div
                style={{ aspectRatio: `${currentProject.canvasWidth} / ${currentProject.canvasHeight}` }}
                className={`mx-auto flex items-center justify-center ${
                  currentProject.canvasHeight > currentProject.canvasWidth
                    ? 'h-[280px] sm:h-[330px] max-w-full'
                    : 'w-full max-w-[540px] max-h-[250px] sm:max-h-[300px]'
                }`}
              >
                <StudioCanvasPreview
                  project={currentProject}
                  scene={resolved.scene}
                  sceneTime={resolved.sceneLocalTime}
                  subtitleText={activeSubtitle}
                  subtitleCue={activeSubtitleCue}
                  previewScale={0.75}
                  className="w-full h-full rounded-lg shadow-2xl ring-1 ring-white/10"
                />
              </div>
            ) : (
              <p className="text-xs text-slate-400">Create or generate a project to preview video.</p>
            )}
          </div>

          {/* Interactive Scrubber & Transport */}
          {currentProject && (
            <div className="px-3.5 py-2.5 bg-[#121620] border-t border-white/10 space-y-2">
              <input
                type="range"
                min={0}
                max={Math.max(1, totalDur)}
                step={1 / (currentProject.fps || 30)}
                value={playhead}
                aria-label="Preview Scrubber"
                onChange={(e) => setPlayhead(Number(e.target.value))}
                className="w-full accent-sky-400 cursor-pointer"
              />
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono text-[11px] text-sky-400 font-bold">
                  {formatClock(playhead, currentProject.fps)} / {formatClock(totalDur, currentProject.fps)}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => stepFrames(-1)}
                    aria-label="Previous Frame"
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPlaying(!isPlaying)}
                    aria-label={isPlaying ? 'Pause Video Preview' : 'Play Video Preview'}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white text-slate-950 hover:bg-sky-400 px-4 py-1.5 font-bold cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                    <span>{isPlaying ? 'Pause' : 'Play Preview'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => stepFrames(1)}
                    aria-label="Next Frame"
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <span className="text-[11px] text-slate-400 truncate max-w-[120px]">
                  {resolved?.scene.title}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Quick Whiteboard Video Builder: Script se Video & Voiceover se Video */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#14171e] p-4 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold flex items-center gap-1.5">
                <Wand2 className="w-4 h-4 text-sky-400" />
                <span>Create Whiteboard Video</span>
              </h2>
              <div className="flex items-center gap-1.5">
                <select
                  value={handStyle}
                  onChange={(e) => setHandStyle(e.target.value as HandStyleId)}
                  aria-label="Drawing Hand"
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-transparent px-2 py-1 text-xs font-semibold"
                >
                  <option value="right-marker-hand">Right Hand</option>
                  <option value="left-marker-hand">Left Hand</option>
                  <option value="right-pencil-hand">Pencil Hand</option>
                </select>
                <select
                  value={boardStyle}
                  onChange={(e) => setBoardStyle(e.target.value as BoardBackgroundType)}
                  aria-label="Board Style"
                  className="rounded-lg border border-slate-300 dark:border-slate-600 bg-transparent px-2 py-1 text-xs font-semibold"
                >
                  <option value="whiteboard">Whiteboard</option>
                  <option value="blackboard">Blackboard</option>
                  <option value="notebook">Notebook Paper</option>
                </select>
              </div>
            </div>

            {/* Mode Switch: Script to Video vs Voiceover to Video */}
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-[#0c0e12] p-1 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setBuilderMode('script')}
                aria-pressed={builderMode === 'script'}
                className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg cursor-pointer transition-colors ${
                  builderMode === 'script'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Script से Video</span>
              </button>
              <button
                type="button"
                onClick={() => setBuilderMode('voiceover')}
                aria-pressed={builderMode === 'voiceover'}
                className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg cursor-pointer transition-colors ${
                  builderMode === 'voiceover'
                    ? 'bg-rose-500 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                <span>Voiceover से Video</span>
              </button>
            </div>

            {builderMode === 'script' ? (
              <div className="space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setScriptText(DEFAULT_STORY_SCRIPT)}
                    className="rounded-lg bg-sky-500/15 text-sky-400 border border-sky-400/30 hover:bg-sky-500/25 px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                  >
                    रोहन स्कूल कहानी (Story)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setScriptText(
                        'Every big idea starts with a single bright spark.\nModern tools help students learn faster from anywhere.'
                      )
                    }
                    className="rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                  >
                    English Sample
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={scriptText}
                  onChange={(e) => setScriptText(e.target.value)}
                  aria-label="Quick Script Input"
                  placeholder="Type Hindi or English script (each line becomes an animated whiteboard scene)..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent dark:bg-[#0c0e12] p-2.5 text-sm leading-relaxed"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    Analysis: <strong className="text-sky-400">{scriptAnalysis.beatCount} scenes</strong> •{' '}
                    ~{scriptAnalysis.totalEstimatedSec}s ({scriptAnalysis.language.toUpperCase()})
                  </span>
                  <label className="inline-flex items-center gap-1 text-sky-400 font-semibold cursor-pointer">
                    <FileUp className="w-3.5 h-3.5" />
                    <span>Import TXT/DOCX</span>
                    <input type="file" accept=".txt,.md,.docx" onChange={handleImportScript} className="hidden" />
                  </label>
                </div>

                <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoVoice}
                    onChange={(e) => setAutoVoice(e.target.checked)}
                    className="w-4 h-4 accent-sky-500"
                  />
                  <span>Include auto-generated Hindi/English voiceover &amp; captions</span>
                </label>

                <button
                  type="button"
                  disabled={busy || !scriptText.trim()}
                  onClick={() => void handleGenerateScriptVideo()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-500 hover:from-sky-400 hover:to-cyan-400 disabled:opacity-50 text-slate-950 font-bold py-2.5 text-sm cursor-pointer shadow-md shadow-sky-500/20"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{busy ? 'Generating Scenes...' : 'Generate Video from Script'}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="grid grid-cols-3 gap-1.5">
                  <label className="flex items-center justify-center gap-1 rounded-xl border border-dashed border-slate-400 dark:border-slate-600 bg-slate-50 dark:bg-[#0c0e12] px-2 py-2.5 font-semibold cursor-pointer hover:border-rose-400">
                    <Upload className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span className="truncate">{voClip ? voClip.name : 'Upload Audio'}</span>
                    <input type="file" accept="audio/*" onChange={handleUploadVoiceFile} className="hidden" />
                  </label>

                  <button
                    type="button"
                    onClick={() => void handleToggleMicRecord()}
                    className={`flex items-center justify-center gap-1 rounded-xl border px-2 py-2.5 font-semibold cursor-pointer ${
                      recording
                        ? 'bg-rose-600 border-rose-500 text-white animate-pulse'
                        : 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0c0e12]'
                    }`}
                  >
                    {recording ? <Square className="w-3.5 h-3.5 fill-current" /> : <Mic className="w-3.5 h-3.5 text-rose-400" />}
                    <span>{recording ? 'Stop Mic' : 'Record'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleDictate}
                    className={`flex items-center justify-center gap-1 rounded-xl border px-2 py-2.5 font-semibold cursor-pointer ${
                      dictating && !recording
                        ? 'bg-sky-600 border-sky-400 text-white animate-pulse'
                        : 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-[#0c0e12]'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                    <span>{dictating ? 'Listening...' : 'Dictate'}</span>
                  </button>
                </div>

                {voClip && (
                  <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-2.5 py-1.5 text-[11px] text-rose-300 flex items-center justify-between gap-2">
                    <span className="truncate font-semibold">{voClip.name}</span>
                    <span className="font-mono shrink-0">
                      {voClip.duration}s{voClip.segments && voClip.segments.length > 1 ? ` • ${voClip.segments.length} parts` : ''}
                    </span>
                  </div>
                )}

                <textarea
                  rows={3}
                  value={voTranscript}
                  onChange={(e) => setVoTranscript(e.target.value)}
                  aria-label="Voiceover Transcript or Topics"
                  placeholder="ऑडियो में जो बोला गया है वह बोलकर या लिखकर दें — हर लाइन स्क्रीन पर हाथ से ड्रॉ और कैप्शन के साथ सिंक होगी..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent dark:bg-[#0c0e12] p-2.5 text-sm"
                />

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGenerateVoiceoverVideo()}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-white font-bold py-2.5 text-sm cursor-pointer shadow-md shadow-rose-500/20"
                >
                  <Mic className="w-4 h-4" />
                  <span>{busy ? 'Syncing Full Audio Video...' : 'Generate Video from Voiceover'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Project Templates */}
      <section aria-label="Project Templates" className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Quick Project Templates
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {PROJECT_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => void createProjectFromTemplate(tpl.id)}
              className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-sky-500 p-3.5 text-left space-y-1 transition cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-xs">{tpl.name}</span>
                <span className="rounded bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 text-[10px] font-mono">
                  {tpl.aspectRatio}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{tpl.desc}</p>
            </button>
          ))}
        </div>
      </section>

      {/* Active / Recent Projects */}
      <section aria-label="Recent Projects" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Recent Offline Projects ({projects.length})
          </h2>
          <button
            type="button"
            onClick={() => setScreen('projects')}
            className="text-sm font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
          >
            Manage All
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {projects.slice(0, 6).map((p) => {
            const isCurrent = currentProject?.id === p.id;
            const totalProjDur = getProjectTotalDuration(p);
            return (
              <div
                key={p.id}
                className={`rounded-2xl border p-4 bg-white dark:bg-slate-800/70 flex flex-col justify-between gap-3 ${
                  isCurrent
                    ? 'border-sky-500 ring-1 ring-sky-500/30'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-base truncate">{p.title}</h3>
                    <span className="shrink-0 rounded-md bg-slate-100 dark:bg-slate-700 px-2 py-0.5 text-xs font-mono">
                      {p.aspectRatio}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {p.scenes.length} scene{p.scenes.length === 1 ? '' : 's'} • {totalProjDur.toFixed(1)}s •{' '}
                    {p.language.toUpperCase()}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void openProject(p.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold py-2 px-3 cursor-pointer"
                  >
                    <FolderOpen className="w-4 h-4" aria-hidden="true" />
                    <span>{isCurrent ? 'Continue Editing' : 'Open'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
