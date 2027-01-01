import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileAudio,
  FileUp,
  Layers,
  Mic,
  Play,
  RefreshCw,
  Sparkles,
  UserCheck,
  Wand2,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import {
  generateScenesFromStageADraft,
  generateStageADraft,
  parseScriptFile,
} from '../services/scriptAutomation';
import { revalidateStoryboardDrafts } from '../engine/storyAnalyzer';
import { computeWaveformPeaks, detectSpeechSegmentsFromPcm } from '../services/voiceStudio';
import { startSpeechDictation } from '../native/nativeSpeech';
import type { BoardBackgroundType, HandStyleId } from '../types/studio';
import type {
  AlignmentMismatchItem,
  CharacterActionPose,
  CharacterRegistryEntry,
  HybridAnimationStyle,
  StoryboardLineDraft,
  VoiceoverInput,
  WorkflowInputMode,
} from '../types/storyboard';

const ROHAN_STORY_SCRIPT = `Rohan wakes up early in the morning.
Rohan gets ready for school.
Rohan picks up his school bag.
Rohan walks towards his school.
Rohan enters his classroom.`;

const BUSINESS_FINANCE_SCRIPT = `Priya saves part of her salary every month to build an emergency fund.
She reviews profit growth on a bar chart using her laptop.
Her startup launches like a rocket and wins a national trophy.`;

const HINDI_WATER_CYCLE_SCRIPT = `सूरज की धूप से समुद्र का पानी भाप बनकर ऊपर उठता है।
ऊपर आसमान में बादल बनते हैं और हरे खेतों पर बारिश बरसती है।
किसान खुशी से अपनी फसल उगाते हैं।`;

const ACTION_POSES: CharacterActionPose[] = [
  'waking-up',
  'getting-ready',
  'picking-up-bag',
  'walking',
  'cycling',
  'entering-room',
  'sitting-studying',
  'reading-book',
  'writing-board',
  'thinking',
  'presenting-chart',
  'working-laptop',
  'celebrating',
  'standing-talking',
  'farming',
  'treating-patient',
];

export const ScriptStudioScreen: React.FC = () => {
  const {
    currentProject,
    createNewProject,
    updateCurrentProject,
    setActiveScene,
    setPlayhead,
    setScreen,
    settings,
    showToast,
  } = useStudioStore();

  const [workflowMode, setWorkflowMode] = useState<WorkflowInputMode>(
    currentProject?.scriptWorkflowMode ?? 'script-only'
  );
  const [script, setScript] = useState(currentProject?.scriptSource ?? '');
  const [audioTranscript, setAudioTranscript] = useState('');
  const [voiceClip, setVoiceClip] = useState<VoiceoverInput | null>(null);
  const [dictating, setDictating] = useState(false);

  const [boardType, setBoardType] = useState<BoardBackgroundType>(
    currentProject?.scenes[0]?.backgroundType ?? 'whiteboard'
  );
  const [handStyle, setHandStyle] = useState<HandStyleId>(
    currentProject?.defaultHandStyle ?? 'right-marker-hand'
  );
  const [hybridStyle, setHybridStyle] = useState<HybridAnimationStyle>(
    currentProject?.hybridStyle ?? 'selective-color'
  );
  const [generateVoice, setGenerateVoice] = useState(true);
  const [allowOnlineAssets, setAllowOnlineAssets] = useState(false);

  // Stage A State
  const [drafts, setDrafts] = useState<StoryboardLineDraft[]>(
    currentProject?.storyboardDraft ?? []
  );
  const [characterRegistry, setCharacterRegistry] = useState<CharacterRegistryEntry[]>(
    currentProject?.characterRegistry ?? []
  );
  const [mismatches, setMismatches] = useState<AlignmentMismatchItem[]>([]);
  const [blockingError, setBlockingError] = useState<string | null>(null);
  const [syncConfidence, setSyncConfidence] = useState<number | null>(null);

  const [busyStageA, setBusyStageA] = useState(false);
  const [busyStageB, setBusyStageB] = useState(false);
  const [stageBSummary, setStageBSummary] = useState<string | null>(null);

  // Strict per-project isolation reset whenever project switches or New Project starts
  useEffect(() => {
    setWorkflowMode(currentProject?.scriptWorkflowMode ?? 'script-only');
    setScript(currentProject?.scriptSource ?? '');
    setBoardType(currentProject?.scenes[0]?.backgroundType ?? 'whiteboard');
    setHandStyle(currentProject?.defaultHandStyle ?? 'right-marker-hand');
    setHybridStyle(currentProject?.hybridStyle ?? 'selective-color');
    setDrafts(currentProject?.storyboardDraft ?? []);
    setCharacterRegistry(currentProject?.characterRegistry ?? []);
    setVoiceClip(null);
    setAudioTranscript('');
    setMismatches([]);
    setBlockingError(null);
    setSyncConfidence(null);
    setStageBSummary(null);
  }, [currentProject?.id]);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await parseScriptFile(file);
      setScript(text);
      showToast(`Imported script from ${file.name}`);
    } catch (err) {
      showToast(`Failed to read file: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
    e.target.value = '';
  };

  const handleUploadAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
        // use fallback duration
      }
    }
    setVoiceClip({ name: file.name, duration, dataUrl, waveform, segments });
    setBlockingError(null);
    showToast(
      segments && segments.length > 1
        ? `Audio "${file.name}" (${duration}s) — ${segments.length} speech segments detected`
        : `Audio "${file.name}" (${duration}s) loaded`
    );
    e.target.value = '';
  };

  const handleDictateTranscript = () => {
    setDictating(true);
    startSpeechDictation({
      language: currentProject?.language === 'en' ? 'en' : 'hi',
      continuous: true,
      onResult: (spoken) => {
        if (!spoken.trim()) return;
        setAudioTranscript((prev) => (prev.trim() ? `${prev.trim()}\n${spoken}` : spoken));
      },
      onError: (msg) => showToast(msg),
      onEnd: () => setDictating(false),
    });
  };

  // STAGE A: Line-by-Line Analysis -> Character Registry -> Validation Draft
  const handleRunStageA = async () => {
    setBusyStageA(true);
    setBlockingError(null);
    setStageBSummary(null);
    try {
      let proj = currentProject;
      if (!proj) {
        proj = await createNewProject({
          title: 'Story Whiteboard Project',
          language: 'bilingual',
          aspectRatio: '16:9',
        });
      }

      const stageA = await generateStageADraft(proj, {
        mode: workflowMode,
        scriptText: script,
        voiceClip: voiceClip ?? undefined,
        transcriptText: audioTranscript,
        visualTreatment: hybridStyle,
        localLlmEndpoint: settings.localLlmEndpoint,
      });

      setDrafts(stageA.drafts);
      setCharacterRegistry(stageA.characterRegistry);
      setMismatches(stageA.mismatches);
      setSyncConfidence(stageA.syncConfidence);
      setBlockingError(stageA.blockingError ?? null);

      updateCurrentProject((p) => ({
        ...p,
        scriptSource: script,
        scriptWorkflowMode: workflowMode,
        hybridStyle,
        storyboardDraft: stageA.drafts,
        characterRegistry: stageA.characterRegistry,
      }));

      if (stageA.blockingError) {
        showToast('Stage A paused: audio transcript needed before scene generation');
      } else {
        const flagged = stageA.drafts.filter((d) => d.validationStatus !== 'valid').length;
        showToast(
          flagged > 0
            ? `Stage A draft ready (${stageA.drafts.length} lines, ${flagged} need review)`
            : `Stage A verified: ${stageA.drafts.length} storyboard drafts ready!`
        );
      }
    } finally {
      setBusyStageA(false);
    }
  };

  const handleUpdateDraftField = (
    lineId: string,
    patch: Partial<StoryboardLineDraft>
  ) => {
    setDrafts((prev) => {
      const updated = prev.map((d) => (d.lineId === lineId ? { ...d, ...patch } : d));
      const revalidated = revalidateStoryboardDrafts(updated, characterRegistry);
      updateCurrentProject((p) => ({
        ...p,
        storyboardDraft: revalidated,
      }));
      return revalidated;
    });
  };

  // STAGE B: Build Real Scenes Strictly From Reviewed Drafts
  const handleRunStageB = async () => {
    if (drafts.length === 0) return;
    setBusyStageB(true);
    try {
      let proj = currentProject;
      if (!proj) {
        proj = await createNewProject({
          title: 'Story Whiteboard Project',
          language: 'bilingual',
          aspectRatio: '16:9',
        });
      }

      const result = await generateScenesFromStageADraft(proj, drafts, characterRegistry, {
        backgroundType: boardType,
        handStyle,
        visualTreatment: hybridStyle,
        generateVoiceover: workflowMode === 'script-only' ? generateVoice : false,
        allowOnlineAssets,
        existingVoiceClip:
          workflowMode !== 'script-only' && voiceClip ? voiceClip : undefined,
      });

      updateCurrentProject((p) => ({
        ...p,
        scriptSource: script || p.scriptSource,
        scriptWorkflowMode: workflowMode,
        hybridStyle,
        storyboardDraft: drafts,
        characterRegistry: result.characterRegistry,
        projectAssets: result.projectAssets,
        scenes: result.scenes,
        subtitles: result.subtitles,
        audioClips: [
          ...p.audioClips.filter((c) => c.track !== 'voice'),
          ...result.audioClips,
        ],
      }));

      if (result.scenes[0]) {
        setActiveScene(result.scenes[0].id);
      }
      setPlayhead(0.2);

      setStageBSummary(
        `Stage B complete: ${result.scenes.length} synchronized scenes built from ${drafts.length} reviewed storyboard lines (${result.characterRegistry.length} continuous characters, ${result.assetSummary.procedurallyGenerated} custom vector layers, ${result.assetSummary.flaggedCount} flagged).`
      );
      showToast(`Generated ${result.scenes.length} storyboard-faithful scenes!`);
    } finally {
      setBusyStageB(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-5 pb-24 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Script-to-Storyboard &amp; Scene Studio</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Two-stage intelligent pipeline: Stage A creates &amp; validates a line-by-line visual storyboard with character continuity before Stage B generates animation.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm font-medium cursor-pointer">
          <FileUp className="w-4 h-4 text-sky-600" aria-hidden="true" />
          <span>Import TXT / DOCX</span>
          <input
            type="file"
            accept=".txt,.md,.docx"
            onChange={handleImportFile}
            className="sr-only"
          />
        </label>
      </div>

      {/* Workflow Tabs: Script Only / Audio Only / Script + Audio */}
      <div className="flex flex-wrap gap-2 bg-slate-100 dark:bg-slate-800/80 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-700">
        {(
          [
            { id: 'script-only', label: 'A. Script Only' },
            { id: 'audio-only', label: 'B. Audio Only (Voiceover)' },
            { id: 'script-plus-audio', label: 'C. Script + Audio Sync' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setWorkflowMode(tab.id);
              setBlockingError(null);
            }}
            className={`flex-1 min-w-[150px] py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
              workflowMode === tab.id
                ? 'bg-sky-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-4 space-y-4">
        {workflowMode !== 'audio-only' && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Sample Stories:
              </span>
              <button
                type="button"
                onClick={() => setScript(ROHAN_STORY_SCRIPT)}
                className="rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-400/30 hover:bg-sky-500/25 px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Rohan Morning → Classroom (5 Scenes)
              </button>
              <button
                type="button"
                onClick={() => setScript(BUSINESS_FINANCE_SCRIPT)}
                className="rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Priya Startup &amp; Finance
              </button>
              <button
                type="button"
                onClick={() => setScript(HINDI_WATER_CYCLE_SCRIPT)}
                className="rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                हिन्दी जल चक्र (Science Story)
              </button>
            </div>

            <textarea
              rows={6}
              value={script}
              onChange={(e) => setScript(e.target.value)}
              placeholder="Write or paste your story or explainer script (one clear event per sentence)..."
              aria-label="Video Narration Script"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent p-3.5 text-base leading-relaxed font-sans"
            />
          </>
        )}

        {workflowMode !== 'script-only' && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/50 dark:bg-rose-950/20 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                <FileAudio className="w-4 h-4" />
                <span>
                  {workflowMode === 'script-plus-audio'
                    ? 'Timing Authority: Voiceover Audio Upload'
                    : 'Audio-Only Narration Input & Transcript'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer">
                  <FileUp className="w-3.5 h-3.5" />
                  <span>{voiceClip ? `Loaded: ${voiceClip.name}` : 'Upload Audio (MP3/WAV/M4A)'}</span>
                  <input
                    type="file"
                    accept="audio/*"
                    onChange={handleUploadAudio}
                    className="sr-only"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleDictateTranscript}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>{dictating ? 'Listening...' : 'Dictate Transcript'}</span>
                </button>
              </div>
            </div>

            {voiceClip && (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Audio duration: <strong>{voiceClip.duration}s</strong> • Speech segments detected:{' '}
                <strong>{voiceClip.segments?.length ?? 0}</strong>
              </p>
            )}

            <textarea
              rows={4}
              value={audioTranscript}
              onChange={(e) => setAudioTranscript(e.target.value)}
              placeholder={
                workflowMode === 'audio-only'
                  ? 'Required: Paste, import, or dictate the exact spoken sentences in your voiceover audio (one per line) so every illustration matches your words...'
                  : 'Optional: Paste spoken audio transcript to cross-check missing/extra sentences against your script above...'
              }
              aria-label="Audio Transcript"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-3 text-sm"
            />
          </div>
        )}

        {/* Style & Generation Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="script-hybrid-style" className="block text-xs font-semibold mb-1">
              Hybrid Animation Style
            </label>
            <select
              id="script-hybrid-style"
              value={hybridStyle}
              onChange={(e) => setHybridStyle(e.target.value as HybridAnimationStyle)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            >
              <option value="selective-color">Selective Color (2D + Highlights)</option>
              <option value="classic-whiteboard">Classic Whiteboard (Black Outline)</option>
              <option value="bw-cinematic">B&amp;W Cinematic Sketch</option>
            </select>
          </div>

          <div>
            <label htmlFor="script-board" className="block text-xs font-semibold mb-1">
              Board Surface
            </label>
            <select
              id="script-board"
              value={boardType}
              onChange={(e) => setBoardType(e.target.value as BoardBackgroundType)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            >
              <option value="whiteboard">Whiteboard</option>
              <option value="blackboard">Blackboard (Chalk)</option>
              <option value="notebook">Notebook Paper</option>
              <option value="grid">Grid Paper</option>
              <option value="kraft">Kraft Paper</option>
            </select>
          </div>

          <div>
            <label htmlFor="script-hand" className="block text-xs font-semibold mb-1">
              Drawing Hand
            </label>
            <select
              id="script-hand"
              value={handStyle}
              onChange={(e) => setHandStyle(e.target.value as HandStyleId)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            >
              <option value="right-marker-hand">Right Hand (Marker)</option>
              <option value="left-marker-hand">Left Hand (Marker)</option>
              <option value="right-pencil-hand">Right Hand (Pencil)</option>
              <option value="cursor-pen">Minimal Pen Pointer</option>
            </select>
          </div>

          <div className="flex flex-col justify-center gap-1.5 px-2">
            {workflowMode === 'script-only' && (
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={generateVoice}
                  onChange={(e) => setGenerateVoice(e.target.checked)}
                />
                <span>Auto-generate voiceover</span>
              </label>
            )}
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={allowOnlineAssets}
                onChange={(e) => setAllowOnlineAssets(e.target.checked)}
              />
              <span>Include Openverse/Wiki</span>
            </label>
          </div>
        </div>

        {/* Mandatory Two-Stage Action Bar */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={
              busyStageA ||
              (workflowMode === 'script-only' && !script.trim()) ||
              (workflowMode === 'script-plus-audio' && !script.trim())
            }
            onClick={() => void handleRunStageA()}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold px-4 py-2.5 text-sm cursor-pointer"
          >
            <Layers className="w-4 h-4" aria-hidden="true" />
            <span>
              {busyStageA
                ? 'Analyzing Story...'
                : 'Stage A: Analyze & Build Draft Storyboard'}
            </span>
          </button>

          <button
            type="button"
            disabled={busyStageB || drafts.length === 0}
            onClick={() => void handleRunStageB()}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-semibold px-4 py-2.5 text-sm cursor-pointer"
          >
            <Wand2 className="w-4 h-4" aria-hidden="true" />
            <span>
              {busyStageB
                ? 'Generating Sketches & Animation...'
                : `Stage B: Generate ${drafts.length || ''} Whiteboard Scenes`.trim()}
            </span>
          </button>

          {currentProject && currentProject.scenes.length > 0 && (
            <button
              type="button"
              onClick={() => setScreen('editor')}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-600 font-semibold px-4 py-2.5 text-sm cursor-pointer"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              <span>Open Canvas Editor</span>
            </button>
          )}
        </div>

        {blockingError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/40 p-3.5 text-sm text-rose-800 dark:text-rose-200 flex items-start gap-2.5"
          >
            <AlertTriangle className="w-5 h-5 shrink-0 text-rose-600 mt-0.5" />
            <div>
              <div className="font-bold">Transcript Required — No Random Scenes Generated</div>
              <p className="text-xs mt-1">{blockingError}</p>
            </div>
          </div>
        )}

        {stageBSummary && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3.5 text-sm text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{stageBSummary}</span>
          </div>
        )}
      </div>

      {/* Character & Asset Continuity Registry */}
      {characterRegistry.length > 0 && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-sky-600" />
              <span>Project Character Continuity Registry ({characterRegistry.length})</span>
            </h2>
            {syncConfidence !== null && (
              <span className="text-xs font-semibold text-sky-600">
                Audio Sync Confidence: {Math.round(syncConfidence * 100)}%
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2.5">
            {characterRegistry.map((ch) => (
              <div
                key={ch.id}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 px-3 py-2 text-xs"
              >
                <span
                  className="w-4 h-4 rounded-full border border-slate-400 shrink-0"
                  style={{ backgroundColor: ch.shirtColor }}
                  title={`Shirt color: ${ch.shirtColor}`}
                />
                <div>
                  <div className="font-bold">
                    {ch.name}{' '}
                    <span className="font-normal text-slate-500">({ch.archetype})</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Hair: {ch.hairStyle} • Accessory: {ch.accessory}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Script + Audio Alignment Mismatches */}
      {mismatches.length > 0 && (
        <section className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-4 space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" />
            <span>Script ↔ Audio Alignment Notices ({mismatches.length})</span>
          </h2>
          <ul className="space-y-1 text-xs text-amber-900 dark:text-amber-200">
            {mismatches.map((m, i) => (
              <li key={i}>• [{m.type}] {m.message}</li>
            ))}
          </ul>
        </section>
      )}

      {/* STAGE A: Editable Line-by-Line Storyboard Drafts */}
      {drafts.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
              Stage A Visual Storyboard Draft ({drafts.length} Lines — Review &amp; Edit Before Generating Video)
            </h2>
            <button
              type="button"
              onClick={() => void handleRunStageA()}
              className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Re-Analyze Script
            </button>
          </div>

          <div className="space-y-3">
            {drafts.map((draft, idx) => (
              <article
                key={draft.lineId}
                className={`rounded-2xl border p-4 space-y-3 bg-white dark:bg-slate-800/80 ${
                  draft.validationStatus === 'needs-review'
                    ? 'border-rose-400 dark:border-rose-600'
                    : draft.validationStatus === 'warning'
                    ? 'border-amber-400 dark:border-amber-600'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <span className="rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-300 px-2.5 py-1">
                      Line #{idx + 1} ({draft.lineId})
                    </span>
                    <span className="font-mono text-slate-500">
                      {draft.audioStartTime !== undefined && draft.audioEndTime !== undefined
                        ? `${draft.audioStartTime.toFixed(1)}s – ${draft.audioEndTime.toFixed(1)}s`
                        : `~${draft.estimatedDuration}s`}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    {draft.validationStatus === 'valid' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Matched &amp; Verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-200 px-2.5 py-0.5 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5" /> {draft.validationStatus}
                      </span>
                    )}
                  </div>
                </div>

                {draft.validationIssues.length > 0 && (
                  <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-2.5 text-xs text-rose-800 dark:text-rose-200">
                    {draft.validationIssues.map((iss, j) => (
                      <div key={j}>• {iss}</div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-500 mb-1">
                      Original Sentence
                    </label>
                    <input
                      type="text"
                      value={draft.originalSentence}
                      onChange={(e) =>
                        handleUpdateDraftField(draft.lineId, { originalSentence: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-transparent px-2.5 py-1.5 text-sm font-medium"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-semibold text-slate-500 mb-1">
                        Main Action / Pose
                      </label>
                      <select
                        value={draft.mainAction}
                        onChange={(e) =>
                          handleUpdateDraftField(draft.lineId, {
                            mainAction: e.target.value as CharacterActionPose,
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5"
                      >
                        {ACTION_POSES.map((pose) => (
                          <option key={pose} value={pose}>
                            {pose.replace(/-/g, ' ')}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-500 mb-1">
                        Location
                      </label>
                      <input
                        type="text"
                        value={draft.location}
                        onChange={(e) =>
                          handleUpdateDraftField(draft.lineId, { location: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-transparent px-2 py-1.5"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-slate-500">Characters:</span>{' '}
                    <span>{draft.charactersInvolved.join(', ') || 'None (Concept)'}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-500">Camera:</span>{' '}
                    <span>{draft.cameraComposition}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-500">Duration (s):</span>{' '}
                    <input
                      type="number"
                      min={1.5}
                      max={30}
                      step={0.5}
                      value={draft.estimatedDuration}
                      onChange={(e) =>
                        handleUpdateDraftField(draft.lineId, {
                          estimatedDuration: Math.max(1.5, Number(e.target.value)),
                        })
                      }
                      className="w-16 rounded border border-slate-300 dark:border-slate-600 bg-transparent px-1.5 py-0.5 ml-1"
                    />
                  </div>
                </div>

                <div className="text-xs space-y-1 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900/60 rounded-xl p-3">
                  <div>
                    <strong>Meaning:</strong> {draft.sentenceMeaning}
                  </div>
                  <div>
                    <strong>Visual &amp; Sketch Plan:</strong> {draft.sketchDescription}
                  </div>
                  <div>
                    <strong>Objects &amp; Elements:</strong>{' '}
                    {draft.objectsInvolved.join(', ') || 'None specified'} (
                    {draft.drawingElements.join(' • ')})
                  </div>
                  <div>
                    <strong>Continuity:</strong> {draft.characterContinuity}
                  </div>
                  <div>
                    <strong>Animation:</strong> {draft.proposedAnimation}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Stage B Generated Scenes Summary */}
      {currentProject && currentProject.scenes.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Stage B Active Scenes ({currentProject.scenes.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {currentProject.scenes.map((scene, idx) => (
              <div
                key={scene.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-sky-600">
                    Scene {idx + 1} • {scene.duration}s • {scene.transitionIn}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveScene(scene.id);
                      setScreen('editor');
                    }}
                    className="text-xs font-semibold text-sky-600 hover:underline cursor-pointer"
                  >
                    Edit Scene
                  </button>
                </div>
                <p className="text-sm font-medium">{scene.narrationText || scene.title}</p>
                <p className="text-xs text-slate-500">
                  {scene.elements.length} layers: {scene.elements.map((e) => e.name).join(', ')}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
