import type {
  AssetItem,
  AudioClip,
  BoardBackgroundType,
  DrawingToolStyle,
  HandStyleId,
  SubtitleCue,
  TransitionType,
  WhiteboardProject,
  WhiteboardScene,
} from '../types/studio';
import type {
  CharacterRegistryEntry,
  HybridAnimationStyle,
  ScriptAudioAlignmentResult,
  StageBGenerationOptions,
  StageBGenerationResult,
  StoryboardLineDraft,
  VoiceoverInput,
  WorkflowInputMode,
} from '../types/storyboard';
import { containsDevanagari } from './fonts';
import { synthesizeOfflineNarrationWav } from './voiceStudio';
import { extractDocumentText } from './importManager';
import { buildStageBElementsFromDraft } from '../engine/storyComposer';
import {
  analyzeWorkflowToStoryboard,
  buildStoryboardDraftFromScript,
  estimateSentenceDuration,
  splitStorySentences,
} from '../engine/storyAnalyzer';

export async function parseScriptFile(file: File): Promise<string> {
  return await extractDocumentText(file);
}

export function extractVisualConcept(sentence: string): string {
  const { drafts } = buildStoryboardDraftFromScript('preview', sentence);
  const d = drafts[0];
  if (!d) return 'empty input';
  if (d.validationStatus === 'needs-review') return 'needs-review';
  return (
    d.objectsInvolved[0] ||
    (d.charactersInvolved[0] ? `${d.charactersInvolved[0]} ${d.mainAction}` : d.location)
  );
}

export function splitScriptIntoBeats(script: string): string[] {
  return splitStorySentences(script);
}

export function estimateNarrationSeconds(text: string): number {
  return estimateSentenceDuration(text);
}

async function tryLocalOpenWeightSegmentation(
  script: string,
  localEndpoint?: string
): Promise<Array<{ text: string; concept: string; headline: string }> | null> {
  if (!localEndpoint || !localEndpoint.trim()) return null;
  try {
    const resp = await fetch(`${localEndpoint.replace(/\/$/, '')}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(4500),
      body: JSON.stringify({
        model: 'llama3.2',
        prompt: `Split this script into JSON array of objects [{"text":"...", "concept":"english visual keyword", "headline":"short 3-5 word title"}]:\n${script}`,
        stream: false,
      }),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { response?: string };
    const match = data.response?.match(/\[[\s\S]*\]/);
    if (!match) return null;
    const parsed = JSON.parse(match[0]);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    return null;
  } catch {
    return null;
  }
}

export interface AutoStoryboardOptions {
  backgroundType?: BoardBackgroundType;
  handStyle?: HandStyleId;
  toolStyle?: DrawingToolStyle;
  visualTreatment?: HybridAnimationStyle;
  generateVoiceover?: boolean;
  allowOnlineAssets?: boolean;
  localLlmEndpoint?: string;
}

/**
 * STAGE A: Generates an editable line-by-line visual storyboard draft + Character Registry
 * with optional Script + Audio alignment for Workflows A, B, and C.
 */
export async function generateStageADraft(
  project: WhiteboardProject,
  options: {
    mode: WorkflowInputMode;
    scriptText?: string;
    voiceClip?: VoiceoverInput;
    transcriptText?: string;
    visualTreatment?: HybridAnimationStyle;
    localLlmEndpoint?: string;
  }
): Promise<ScriptAudioAlignmentResult> {
  let effectiveScript = options.scriptText ?? '';
  if (options.mode === 'script-only' && options.localLlmEndpoint) {
    const aiBeats = await tryLocalOpenWeightSegmentation(
      effectiveScript,
      options.localLlmEndpoint
    );
    if (aiBeats && aiBeats.length > 0) {
      effectiveScript = aiBeats.map((b) => b.text).join('\n');
    }
  }

  return analyzeWorkflowToStoryboard({
    projectId: project.id,
    mode: options.mode,
    scriptText: effectiveScript,
    voiceClip: options.voiceClip,
    transcriptText: options.transcriptText,
    visualTreatment: options.visualTreatment ?? project.hybridStyle ?? 'selective-color',
  });
}

/**
 * STAGE B: Converts reviewed Stage A StoryboardLineDrafts + CharacterRegistry into
 * synchronized WhiteboardScenes, Subtitles, AudioClips, and strictly project-owned Assets.
 */
export async function generateScenesFromStageADraft(
  project: WhiteboardProject,
  drafts: StoryboardLineDraft[],
  characterRegistry: CharacterRegistryEntry[],
  options: StageBGenerationOptions = {}
): Promise<StageBGenerationResult> {
  const cw = project.canvasWidth;
  const ch = project.canvasHeight;
  const bgType = options.backgroundType ?? 'whiteboard';
  const isDarkBoard = bgType === 'blackboard';
  const handStyle = options.handStyle ?? project.defaultHandStyle;
  const toolStyle = options.toolStyle ?? (isDarkBoard ? 'chalk' : project.defaultToolStyle);

  const transitions: TransitionType[] = ['none', 'wipe-left', 'fade', 'slide-up'];
  const scenes: WhiteboardScene[] = [];
  const subtitles: SubtitleCue[] = [];
  const audioClips: AudioClip[] = [];
  const projectAssets: AssetItem[] = [];

  let globalCursor = 0;
  let matched = 0;
  let procedurallyGenerated = 0;
  let flaggedCount = 0;

  for (let i = 0; i < drafts.length; i++) {
    const rawDraft = drafts[i];
    const draft: StoryboardLineDraft = {
      ...rawDraft,
      projectId: project.id,
      visualTreatment: options.visualTreatment ?? rawDraft.visualTreatment ?? 'selective-color',
    };
    const sceneId = `scene-${project.id.slice(-6)}-${Date.now()}-${i}`;
    const hasAudioTimes =
      options.existingVoiceClip &&
      draft.audioStartTime !== undefined &&
      draft.audioEndTime !== undefined &&
      draft.audioEndTime > draft.audioStartTime;

    const duration = hasAudioTimes
      ? Math.max(1.8, Number((draft.audioEndTime! - draft.audioStartTime!).toFixed(2)))
      : Math.max(2.0, draft.estimatedDuration || estimateSentenceDuration(draft.originalSentence));

    if (draft.validationStatus !== 'valid') {
      flaggedCount++;
    }

    const built = await buildStageBElementsFromDraft({
      draft,
      characterRegistry,
      sceneId,
      sceneDuration: duration,
      cw,
      ch,
      backgroundType: bgType,
      handStyle,
      toolStyle,
      allowOnlineAssets: options.allowOnlineAssets ?? false,
    });

    matched += built.matchedOnlineCount;
    procedurallyGenerated += built.proceduralCount;
    for (const a of built.createdAssets) {
      if (!projectAssets.some((x) => x.id === a.id)) {
        projectAssets.push({ ...a, projectId: project.id });
      }
    }

    const startCursor = hasAudioTimes ? draft.audioStartTime! : globalCursor;
    const endCursor = Number((startCursor + duration).toFixed(2));

    scenes.push({
      id: sceneId,
      order: i,
      title: `Scene ${i + 1}: ${draft.location}`,
      narrationText: draft.originalSentence,
      duration,
      backgroundType: bgType,
      backgroundColor:
        draft.visualTreatment === 'bw-cinematic'
          ? isDarkBoard
            ? '#09090b'
            : '#f8fafc'
          : isDarkBoard
          ? '#16241d'
          : '#ffffff',
      transitionIn: i === 0 ? 'none' : transitions[i % transitions.length],
      transitionDuration: 0.4,
      elements: built.elements,
    });

    subtitles.push({
      id: `sub-${sceneId}`,
      sceneId,
      startTime: Number(startCursor.toFixed(2)),
      endTime: endCursor,
      text: draft.originalSentence,
      language: containsDevanagari(draft.originalSentence) ? 'hi' : 'en',
    });

    if (!options.existingVoiceClip && options.generateVoiceover !== false) {
      const lang: 'hi' | 'en' = containsDevanagari(draft.originalSentence) ? 'hi' : 'en';
      const synth = await synthesizeOfflineNarrationWav(draft.originalSentence, {
        language: lang,
        durationSec: Math.max(2.0, duration - 0.25),
      });
      audioClips.push({
        id: `voice-${sceneId}`,
        track: 'voice',
        name: `Voice Scene ${i + 1}`,
        sceneId,
        startTime: Number(startCursor.toFixed(2)),
        duration: synth.duration,
        trimStart: 0,
        trimEnd: synth.duration,
        volume: 1.0,
        fadeIn: 0.08,
        fadeOut: 0.12,
        sourceType: 'tts',
        dataUrl: synth.dataUrl,
        waveform: synth.waveform,
        ttsMeta: {
          text: draft.originalSentence,
          language: lang,
          voiceName: lang === 'hi' ? 'Hindi Offline Voice' : 'English Offline Voice',
          rate: 1.0,
          pitch: 1.0,
          engine: 'offline-phoneme',
        },
      });
    }

    globalCursor = Math.max(globalCursor + duration, endCursor);
  }

  if (options.existingVoiceClip) {
    const vc = options.existingVoiceClip;
    const clipLen = Math.max(1, vc.duration || globalCursor);
    audioClips.push({
      id: `vo-${project.id.slice(-6)}-${Date.now()}`,
      track: 'voice',
      name: vc.name.slice(0, 28),
      sceneId: scenes[0]?.id,
      startTime: 0,
      duration: clipLen,
      trimStart: 0,
      trimEnd: clipLen,
      volume: 1,
      fadeIn: 0.05,
      fadeOut: 0.15,
      sourceType: 'upload',
      dataUrl: vc.dataUrl,
      waveform: vc.waveform,
    });
  }

  return {
    scenes,
    subtitles,
    audioClips,
    characterRegistry,
    projectAssets,
    assetSummary: { matched, procedurallyGenerated, flaggedCount },
  };
}

/**
 * Convenience two-stage pipeline: runs Stage A draft + Stage B generation
 * and returns drafts, registry, scenes, subtitles, audioClips, and project-scoped assets.
 */
export async function generateStoryboardFromScript(
  project: WhiteboardProject,
  scriptText: string,
  options: AutoStoryboardOptions = {}
): Promise<
  StageBGenerationResult & {
    drafts: StoryboardLineDraft[];
  }
> {
  const stageA = await generateStageADraft(project, {
    mode: 'script-only',
    scriptText,
    visualTreatment: options.visualTreatment ?? project.hybridStyle ?? 'selective-color',
    localLlmEndpoint: options.localLlmEndpoint,
  });

  const stageB = await generateScenesFromStageADraft(
    project,
    stageA.drafts,
    stageA.characterRegistry,
    {
      backgroundType: options.backgroundType,
      handStyle: options.handStyle,
      toolStyle: options.toolStyle,
      visualTreatment: options.visualTreatment ?? project.hybridStyle ?? 'selective-color',
      generateVoiceover: options.generateVoiceover,
      allowOnlineAssets: options.allowOnlineAssets,
    }
  );

  return {
    ...stageB,
    drafts: stageA.drafts,
  };
}

/**
 * Synchronizes an uploaded Voiceover clip with the two-stage storyboard engine.
 * Rule 1 & Rule 7: NEVER substitutes a random or hardcoded story when no spoken transcript exists.
 */
export async function generateStoryboardFromVoiceover(
  project: WhiteboardProject,
  voiceClip: {
    name: string;
    duration: number;
    dataUrl: string;
    waveform: number[];
    language?: 'hi' | 'en';
    segments?: Array<{ startTime: number; endTime: number; spokenText?: string }>;
  },
  options: {
    transcriptHint?: string;
    scriptText?: string;
    backgroundType?: BoardBackgroundType;
    handStyle?: HandStyleId;
    toolStyle?: DrawingToolStyle;
    visualTreatment?: HybridAnimationStyle;
    speechSegments?: Array<{ startTime: number; endTime: number; spokenText?: string }>;
  } = {}
): Promise<
  StageBGenerationResult & {
    drafts: StoryboardLineDraft[];
    alignment: ScriptAudioAlignmentResult;
  }
> {
  const segments = options.speechSegments ?? voiceClip.segments;
  const hasScript = Boolean(options.scriptText?.trim());
  const mode: WorkflowInputMode = hasScript ? 'script-plus-audio' : 'audio-only';

  const stageA = await generateStageADraft(project, {
    mode,
    scriptText: options.scriptText,
    transcriptText: options.transcriptHint,
    voiceClip: {
      ...voiceClip,
      segments,
    },
    visualTreatment: options.visualTreatment ?? project.hybridStyle ?? 'selective-color',
  });

  if (stageA.blockingError || stageA.drafts.length === 0) {
    throw new Error(
      stageA.blockingError ||
        'Voiceover has no transcript sentences to illustrate. Please dictate or paste the spoken text.'
    );
  }

  const stageB = await generateScenesFromStageADraft(
    project,
    stageA.drafts,
    stageA.characterRegistry,
    {
      backgroundType: options.backgroundType,
      handStyle: options.handStyle,
      toolStyle: options.toolStyle,
      visualTreatment: options.visualTreatment ?? project.hybridStyle ?? 'selective-color',
      existingVoiceClip: {
        ...voiceClip,
        segments,
      },
    }
  );

  return {
    ...stageB,
    drafts: stageA.drafts,
    alignment: stageA,
  };
}

export interface ScriptAnalysisReport {
  language: 'hi' | 'en' | 'bilingual';
  wordCount: number;
  beatCount: number;
  totalEstimatedSec: number;
  beats: Array<{ index: number; text: string; concept: string; estimatedSec: number }>;
}

export function analyzeScript(script: string): ScriptAnalysisReport {
  const { drafts } = buildStoryboardDraftFromScript('analyze', script);
  const hasDevanagari = containsDevanagari(script);
  const hasLatin = /[a-zA-Z]{2,}/.test(script);
  const language: 'hi' | 'en' | 'bilingual' =
    hasDevanagari && hasLatin ? 'bilingual' : hasDevanagari ? 'hi' : 'en';

  const wordCount = script.trim().split(/\s+/).filter(Boolean).length;
  const beats = drafts.map((d, idx) => ({
    index: idx,
    text: d.originalSentence,
    concept:
      d.validationStatus === 'needs-review'
        ? 'needs-review'
        : d.objectsInvolved[0] ||
          (d.charactersInvolved[0] ? `${d.charactersInvolved[0]} ${d.mainAction}` : d.location),
    estimatedSec: d.estimatedDuration,
  }));

  return {
    language,
    wordCount,
    beatCount: beats.length,
    totalEstimatedSec: Number(
      beats.reduce((s, b) => s + b.estimatedSec, 0).toFixed(1)
    ),
    beats,
  };
}
