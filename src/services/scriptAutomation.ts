import type {
  BoardBackgroundType,
  DrawingToolStyle,
  HandStyleId,
  SubtitleCue,
  TransitionType,
  WhiteboardProject,
  WhiteboardScene,
} from '../types/studio';
import { containsDevanagari } from './fonts';
import { detectSilenceRegionsFromWav, synthesizeOfflineNarrationWav } from './voiceStudio';
import { extractDocumentText } from './importManager';
import { analyzeLineToVisualPlan, buildCompositeSceneElements } from '../engine/storyComposer';

const HINDI_CONCEPT_KEYWORDS: Array<{ pattern: RegExp; concept: string }> = [
  { pattern: /(साइकिल|bicycle|cycle|bike)/i, concept: 'boy bicycle' },
  { pattern: /(स्कूल|विद्यालय|school|college)/i, concept: 'school' },
  { pattern: /(रोहन|लड़का|छात्र|boy|kid|student)/i, concept: 'boy student' },
  { pattern: /(लड़की|बेटी|छात्रा|girl)/i, concept: 'girl student' },
  { pattern: /(शिक्षा|पढ़ाई|किताब|ज्ञान|education|book|study|learn)/i, concept: 'book' },
  { pattern: /(शिक्षक|अध्यापक|व्यक्ति|आदमी|teacher|person|human|people)/i, concept: 'teacher' },
  { pattern: /(किसान|खेत|गांव|farmer|farm|village)/i, concept: 'farmer farm' },
  { pattern: /(डॉक्टर|अस्पताल|स्वास्थ्य|doctor|hospital|health)/i, concept: 'doctor hospital' },
  { pattern: /(घर|मकान|परिवार|home|house|family)/i, concept: 'house' },
  { pattern: /(पैसा|रुपया|बचत|बैंक|व्यापार|मुनाफा|money|rupee|finance|bank|profit|business|growth)/i, concept: 'bar chart growth' },
  { pattern: /(कंप्यूटर|लैपटॉप|तकनीक|इंटरनेट|एआई|कोड|computer|laptop|tech|ai|software|internet)/i, concept: 'laptop ai' },
  { pattern: /(मोबाइल|फोन|ऐप|एंड्रॉइड|mobile|phone|smartphone|app|android)/i, concept: 'smartphone' },
  { pattern: /(विचार|आइडिया|सोच|उपाय|रोशनी|idea|think|light|bulb|smart|tip)/i, concept: 'lightbulb idea' },
  { pattern: /(पेड़|पौधा|प्रकृति|पर्यावरण|हरा|हरे|tree|plant|nature|environment|green)/i, concept: 'tree nature' },
  { pattern: /(रॉकेट|सफलता|तेज|लक्ष्य|स्टार्टअप|rocket|launch|success|startup|fast|goal)/i, concept: 'rocket' },
  { pattern: /(विज्ञान|अणु|प्रयोग|रसायन|भौतिक|science|atom|physics|chemistry|biology)/i, concept: 'science atom' },
  { pattern: /(समय|घड़ी|टाइम|नियोजन|clock|time|schedule|hour)/i, concept: 'clock' },
  { pattern: /(कार|गाड़ी|सफर|यात्रा|car|vehicle|drive|road|travel)/i, concept: 'car' },
  { pattern: /(जीत|पुरस्कार|ट्रॉफी|trophy|win|award)/i, concept: 'trophy' },
];

export async function parseScriptFile(file: File): Promise<string> {
  return await extractDocumentText(file);
}

export function extractVisualConcept(sentence: string): string {
  for (const rule of HINDI_CONCEPT_KEYWORDS) {
    if (rule.pattern.test(sentence)) {
      return rule.concept;
    }
  }
  const tokens = sentence
    .replace(/[।.,!?;:"'()\[\]]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  return tokens[0] || 'idea';
}

export function splitScriptIntoBeats(script: string): string[] {
  const clean = script.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const rawParagraphs = clean
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const beats: string[] = [];
  for (const para of rawParagraphs) {
    const stripped = para.replace(/^(scene|दृश्य)\s*\d+\s*[:\-–]\s*/i, '').trim();
    const sentences = stripped
      .split(/(?<=[।.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    // Line-by-line extraction so every individual story beat gets its own visual storyboard scene
    for (const s of sentences) {
      if (s) beats.push(s);
    }
  }
  return beats.slice(0, 24);
}

export function estimateNarrationSeconds(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const isHindi = containsDevanagari(text);
  const wpm = isHindi ? 120 : 138;
  const seconds = (words / wpm) * 60 + 1.6;
  return Math.max(4.0, Math.min(24, Number(seconds.toFixed(1))));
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
  generateVoiceover?: boolean;
  allowOnlineAssets?: boolean;
  localLlmEndpoint?: string;
}

export async function generateStoryboardFromScript(
  project: WhiteboardProject,
  scriptText: string,
  options: AutoStoryboardOptions = {}
): Promise<{
  scenes: WhiteboardScene[];
  subtitles: SubtitleCue[];
  audioClips: WhiteboardProject['audioClips'];
  assetSummary: { matched: number; procedurallyGenerated: number };
}> {
  const aiBeats = await tryLocalOpenWeightSegmentation(scriptText, options.localLlmEndpoint);
  const beats = aiBeats
    ? aiBeats.map((b) => ({
        text: b.text,
        headline: b.headline || b.text.split(/\s+/).slice(0, 5).join(' '),
      }))
    : splitScriptIntoBeats(scriptText).map((text) => ({
        text,
        headline: text.split(/\s+/).slice(0, 5).join(' ').replace(/[।.,!?]+$/, ''),
      }));

  const cw = project.canvasWidth;
  const ch = project.canvasHeight;
  const bgType = options.backgroundType ?? 'whiteboard';
  const isDarkBoard = bgType === 'blackboard';
  const handStyle = options.handStyle ?? project.defaultHandStyle;
  const toolStyle = options.toolStyle ?? (isDarkBoard ? 'chalk' : project.defaultToolStyle);

  const transitions: TransitionType[] = ['none', 'wipe-left', 'fade', 'slide-up'];
  const scenes: WhiteboardScene[] = [];
  const subtitles: SubtitleCue[] = [];
  const audioClips: WhiteboardProject['audioClips'] = [];

  let globalCursor = 0;
  let matched = 0;
  let procedurallyGenerated = 0;

  for (let i = 0; i < beats.length; i++) {
    const beat = beats[i];
    const sceneId = `scene-${Date.now()}-${i}`;
    const duration = estimateNarrationSeconds(beat.text);

    // Line-by-line story comprehension -> Backdrop + Subject/Action + Destination/Prop!
    const visualPlan = await analyzeLineToVisualPlan(
      beat.text,
      options.allowOnlineAssets ?? false
    );
    if (visualPlan.primaryAsset.source === 'procedural') procedurallyGenerated++;
    else matched++;
    if (visualPlan.secondaryAsset) procedurallyGenerated++;

    const elements = buildCompositeSceneElements({
      sceneId,
      sceneDuration: duration,
      cw,
      ch,
      plan: visualPlan,
      backgroundType: bgType,
      handStyle,
      toolStyle,
    });

    scenes.push({
      id: sceneId,
      order: i,
      title: `Scene ${i + 1}: ${visualPlan.headline.slice(0, 24)}`,
      narrationText: beat.text,
      duration,
      backgroundType: bgType,
      backgroundColor: isDarkBoard ? '#16241d' : '#ffffff',
      transitionIn: i === 0 ? 'none' : transitions[i % transitions.length],
      transitionDuration: 0.4,
      elements,
    });

    subtitles.push({
      id: `sub-${sceneId}`,
      sceneId,
      startTime: Number(globalCursor.toFixed(2)),
      endTime: Number((globalCursor + duration).toFixed(2)),
      text: beat.text,
      language: containsDevanagari(beat.text) ? 'hi' : 'en',
    });

    if (options.generateVoiceover !== false) {
      const lang: 'hi' | 'en' = containsDevanagari(beat.text) ? 'hi' : 'en';
      const synth = await synthesizeOfflineNarrationWav(beat.text, {
        language: lang,
        durationSec: Math.max(2.0, duration - 0.3),
      });
      audioClips.push({
        id: `voice-${sceneId}`,
        track: 'voice',
        name: `Voice Scene ${i + 1}`,
        sceneId,
        startTime: globalCursor,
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
          text: beat.text,
          language: lang,
          voiceName: lang === 'hi' ? 'Hindi Offline Voice' : 'English Offline Voice',
          rate: 1.0,
          pitch: 1.0,
          engine: 'offline-phoneme',
        },
      });
    }

    globalCursor += duration;
  }

  return {
    scenes,
    subtitles,
    audioClips,
    assetSummary: { matched, procedurallyGenerated },
  };
}

export interface ScriptAnalysisReport {
  language: 'hi' | 'en' | 'bilingual';
  wordCount: number;
  beatCount: number;
  totalEstimatedSec: number;
  beats: Array<{
    index: number;
    text: string;
    concept: string;
    headline: string;
    estimatedSec: number;
  }>;
}

export function analyzeScript(script: string): ScriptAnalysisReport {
  const rawBeats = splitScriptIntoBeats(script);
  const words = script.trim().split(/\s+/).filter(Boolean);
  const hasHi = containsDevanagari(script);
  const hasEn = /[a-zA-Z]{2,}/.test(script);
  const language: 'hi' | 'en' | 'bilingual' =
    hasHi && hasEn ? 'bilingual' : hasHi ? 'hi' : 'en';

  const beats = rawBeats.map((text, idx) => ({
    index: idx,
    text,
    concept: extractVisualConcept(text),
    headline: text.split(/\s+/).slice(0, 5).join(' ').replace(/[।.,!?]+$/, ''),
    estimatedSec: estimateNarrationSeconds(text),
  }));

  const totalEstimatedSec = Number(
    beats.reduce((sum, b) => sum + b.estimatedSec, 0).toFixed(1)
  );

  return {
    language,
    wordCount: words.length,
    beatCount: beats.length,
    totalEstimatedSec,
    beats,
  };
}

/**
 * Generates synchronized multi-element whiteboard scenes + hand-drawn illustrations + animated captions
 * directly from an uploaded, recorded, or synthesized voiceover audio clip.
 */
export async function generateStoryboardFromVoiceover(
  project: WhiteboardProject,
  voiceClip: {
    name: string;
    duration: number;
    dataUrl: string;
    waveform: number[];
    language?: 'hi' | 'en';
  },
  options: {
    transcriptHint?: string;
    backgroundType?: BoardBackgroundType;
    handStyle?: HandStyleId;
    allowOnlineAssets?: boolean;
    speechSegments?: Array<{ startTime: number; endTime: number }>;
  } = {}
): Promise<{
  scenes: WhiteboardScene[];
  subtitles: SubtitleCue[];
  audioClips: WhiteboardProject['audioClips'];
  assetSummary: { matched: number; procedurallyGenerated: number };
}> {
  const totalDur = Math.max(4.0, Number(voiceClip.duration.toFixed(2)));
  const hintBeats = options.transcriptHint?.trim()
    ? splitScriptIntoBeats(options.transcriptHint)
    : [];

  const detectedSegments =
    options.speechSegments && options.speechSegments.length > 0
      ? options.speechSegments
      : voiceClip.dataUrl.startsWith('data:audio/wav;base64,')
        ? (() => {
            const gaps = detectSilenceRegionsFromWav(voiceClip.dataUrl, 0.025, 0.3);
            if (gaps.length === 0) return [];
            const segs: Array<{ startTime: number; endTime: number }> = [];
            let prev = 0;
            for (const g of gaps) {
              const mid = Number(((g.start + g.end) / 2).toFixed(2));
              if (mid - prev >= 1.2) {
                segs.push({ startTime: prev, endTime: mid });
                prev = mid;
              }
            }
            if (totalDur - prev >= 0.8 || segs.length === 0) {
              segs.push({ startTime: prev, endTime: totalDur });
            } else {
              segs[segs.length - 1].endTime = totalDur;
            }
            return segs;
          })()
        : [];

  const sceneCount =
    hintBeats.length > 0
      ? hintBeats.length
      : detectedSegments.length >= 2
        ? detectedSegments.length
        : Math.max(2, Math.min(12, Math.round(totalDur / 4.2)));

  const durations: number[] = [];
  if (hintBeats.length === 0 && detectedSegments.length === sceneCount) {
    let used = 0;
    for (let i = 0; i < sceneCount; i++) {
      const segDur = Math.max(1.4, Number((detectedSegments[i].endTime - detectedSegments[i].startTime).toFixed(2)));
      if (i === sceneCount - 1) {
        durations.push(Math.max(1.4, Number((totalDur - used).toFixed(2))));
      } else {
        durations.push(segDur);
        used += segDur;
      }
    }
  } else if (hintBeats.length > 0) {
    // Weight each spoken phrase across the full audio length by its spoken word count so voiceover + drawing stay in lockstep
    const weights = hintBeats.map((b) => Math.max(2, b.trim().split(/\s+/).filter(Boolean).length));
    const totalWeight = weights.reduce((a, b) => a + b, 0) || sceneCount;
    let used = 0;
    for (let i = 0; i < sceneCount; i++) {
      if (i === sceneCount - 1) {
        durations.push(Math.max(1.2, Number((totalDur - used).toFixed(2))));
      } else {
        const d = Math.max(1.4, Number(((weights[i] / totalWeight) * totalDur).toFixed(2)));
        durations.push(d);
        used += d;
      }
    }
  } else {
    const each = Number((totalDur / sceneCount).toFixed(2));
    for (let i = 0; i < sceneCount; i++) {
      durations.push(
        i === sceneCount - 1
          ? Math.max(1.4, Number((totalDur - each * (sceneCount - 1)).toFixed(2)))
          : each
      );
    }
  }

  const fallbackStoryLines =
    voiceClip.language === 'hi'
      ? [
          'रोहन रोजाना साइकिल से स्कूल जाता है',
          'कक्षा में किताबों से नया ज्ञान सीखता है',
          'सपनों की उड़ान और सफलता हासिल करता है',
        ]
      : [
          'Boy rides his bicycle to school',
          'Students learn lessons from books',
          'Teamwork achieves bright success',
        ];

  const cw = project.canvasWidth;
  const ch = project.canvasHeight;
  const bgType = options.backgroundType ?? 'whiteboard';
  const isDarkBoard = bgType === 'blackboard';
  const handStyle = options.handStyle ?? project.defaultHandStyle;
  const toolStyle = isDarkBoard ? 'chalk' : project.defaultToolStyle;

  const scenes: WhiteboardScene[] = [];
  const subtitles: SubtitleCue[] = [];
  let cursor = 0;
  let matched = 0;
  let procedurallyGenerated = 0;

  for (let i = 0; i < sceneCount; i++) {
    const dur = durations[i];
    const lineText = hintBeats[i] || fallbackStoryLines[i % fallbackStoryLines.length];
    const visualPlan = await analyzeLineToVisualPlan(
      lineText,
      options.allowOnlineAssets ?? false
    );
    if (visualPlan.primaryAsset.source === 'procedural') procedurallyGenerated++;
    else matched++;
    if (visualPlan.secondaryAsset) procedurallyGenerated++;

    const sceneId = `vo-scene-${Date.now()}-${i}`;
    const elements = buildCompositeSceneElements({
      sceneId,
      sceneDuration: dur,
      cw,
      ch,
      plan: visualPlan,
      backgroundType: bgType,
      handStyle,
      toolStyle,
    });

    scenes.push({
      id: sceneId,
      order: i,
      title: `Voice Scene ${i + 1}: ${visualPlan.headline.slice(0, 20)}`,
      narrationText: lineText,
      duration: dur,
      backgroundType: bgType,
      backgroundColor: isDarkBoard ? '#16241d' : '#ffffff',
      transitionIn: i === 0 ? 'none' : 'wipe-left',
      transitionDuration: 0.4,
      elements,
    });

    subtitles.push({
      id: `vo-sub-${sceneId}`,
      sceneId,
      startTime: Number(cursor.toFixed(2)),
      endTime: Number((cursor + dur).toFixed(2)),
      text: lineText,
      language: containsDevanagari(lineText) ? 'hi' : 'en',
    });

    cursor += dur;
  }

  return {
    scenes,
    subtitles,
    audioClips: [
      {
        id: `vo-main-${Date.now()}`,
        track: 'voice',
        name: voiceClip.name.slice(0, 28),
        sceneId: scenes[0]?.id,
        startTime: 0,
        duration: totalDur,
        trimStart: 0,
        trimEnd: totalDur,
        volume: 1,
        fadeIn: 0.05,
        fadeOut: 0.15,
        sourceType: 'upload',
        dataUrl: voiceClip.dataUrl,
        waveform: voiceClip.waveform,
      },
    ],
    assetSummary: { matched, procedurallyGenerated },
  };
}

