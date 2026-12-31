import type {
  BoardBackgroundType,
  CanvasElement,
  DrawingToolStyle,
  HandStyleId,
  SubtitleCue,
  TransitionType,
  WhiteboardProject,
  WhiteboardScene,
} from '../types/studio';
import { discoverAssets } from './assetIntelligence';
import { containsDevanagari, getRecommendedFontForText } from './fonts';
import { detectSilenceRegionsFromWav, synthesizeOfflineNarrationWav } from './voiceStudio';
import { extractDocumentText } from './importManager';

const HINDI_CONCEPT_KEYWORDS: Array<{ pattern: RegExp; concept: string }> = [
  { pattern: /(शिक्षा|पढ़ाई|किताब|स्कूल|विद्या|ज्ञान|education|book|study|learn|school)/i, concept: 'book' },
  { pattern: /(शिक्षक|अध्यापक|छात्र|व्यक्ति|आदमी|इंसान|लोग|teacher|person|human|student|people)/i, concept: 'teacher' },
  { pattern: /(घर|मकान|परिवार|गांव|home|house|family|village)/i, concept: 'house' },
  { pattern: /(पैसा|रुपया|बचत|बैंक|व्यापार|मुनाफा|money|rupee|finance|bank|profit|business|growth)/i, concept: 'bar chart growth' },
  { pattern: /(कंप्यूटर|लैपटॉप|तकनीक|इंटरनेट|एआई|कोड|computer|laptop|tech|ai|software|internet)/i, concept: 'laptop ai' },
  { pattern: /(मोबाइल|फोन|ऐप|एंड्रॉइड|mobile|phone|smartphone|app|android)/i, concept: 'smartphone' },
  { pattern: /(विचार|आइडिया|सोच|उपाय|रोशनी|idea|think|light|bulb|smart|tip)/i, concept: 'lightbulb idea' },
  { pattern: /(पेड़|पौधा|प्रकृति|पर्यावरण|हरा|tree|plant|nature|environment|green)/i, concept: 'tree nature' },
  { pattern: /(रॉकेट|सफलता|तेज|लक्ष्य|स्टार्टअप|rocket|launch|success|startup|fast|goal)/i, concept: 'rocket' },
  { pattern: /(विज्ञान|अणु|प्रयोग|रसायन|भौतिक|science|atom|physics|chemistry|biology)/i, concept: 'science atom' },
  { pattern: /(समय|घड़ी|टाइम|नियोजन|clock|time|schedule|hour)/i, concept: 'clock' },
  { pattern: /(कार|गाड़ी|सफर|यात्रा|car|vehicle|drive|road|travel)/i, concept: 'car' },
  { pattern: /(दुनिया|पृथ्वी|भूगोल|विश्व|earth|globe|world|geography)/i, concept: 'globe' },
  { pattern: /(दिल|प्यार|स्वास्थ्य|heart|love|health)/i, concept: 'heart' },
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
  // Fallback to longest meaningful noun-like token
  const tokens = sentence
    .replace(/[।.,!?;:"'()\[\]]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  return tokens[0] || 'idea';
}

export function splitScriptIntoBeats(script: string): string[] {
  const clean = script.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  // Split by explicit paragraph breaks or sentence endings including Hindi Danda (।)
  const rawParagraphs = clean
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const beats: string[] = [];
  for (const para of rawParagraphs) {
    // Strip optional "Scene 1:" / "दृश्य 1:" prefix
    const stripped = para.replace(/^(scene|दृश्य)\s*\d+\s*[:\-–]\s*/i, '').trim();
    const sentences = stripped
      .split(/(?<=[।.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (sentences.length <= 2) {
      beats.push(stripped);
    } else {
      // Group 1-2 sentences per visual scene
      for (let i = 0; i < sentences.length; i += 2) {
        beats.push(sentences.slice(i, i + 2).join(' '));
      }
    }
  }
  return beats.slice(0, 24);
}

export function estimateNarrationSeconds(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const isHindi = containsDevanagari(text);
  const wpm = isHindi ? 120 : 138;
  const seconds = (words / wpm) * 60 + 1.4;
  return Math.max(3.5, Math.min(24, Number(seconds.toFixed(1))));
}

/**
 * Optional local open-weight AI endpoint (e.g. local Ollama at http://127.0.0.1:11434)
 * Never uses paid APIs or requires API keys. Falls back to built-in rule-based engine.
 */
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
        concept: b.concept || extractVisualConcept(b.text),
        headline: b.headline || b.text.split(/\s+/).slice(0, 5).join(' '),
      }))
    : splitScriptIntoBeats(scriptText).map((text) => ({
        text,
        concept: extractVisualConcept(text),
        headline: text.split(/\s+/).slice(0, 5).join(' ').replace(/[।.,!?]+$/, ''),
      }));

  const cw = project.canvasWidth;
  const ch = project.canvasHeight;
  const isPortrait = ch > cw;
  const bgType = options.backgroundType ?? 'whiteboard';
  const isDarkBoard = bgType === 'blackboard';
  const inkColor = isDarkBoard ? '#f8fafc' : '#0f172a';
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

    // Search open-source asset engine; auto-generates procedural SVG if missing
    const { items, generatedFallback } = await discoverAssets(beat.concept, {
      allowOnline: options.allowOnlineAssets ?? false,
      autoGenerateIfEmpty: true,
    });

    if (generatedFallback || items[0]?.source === 'procedural') {
      procedurallyGenerated++;
    } else {
      matched++;
    }

    const chosenAsset = items[0];
    const elements: CanvasElement[] = [];

    // 1. Headline / Title text (Hindi & English safe)
    const headlineSize = isPortrait ? 52 : 46;
    elements.push({
      id: `el-title-${sceneId}`,
      sceneId,
      kind: 'text',
      name: `Headline ${i + 1}`,
      x: isPortrait ? cw * 0.08 : cw * 0.06,
      y: isPortrait ? ch * 0.08 : ch * 0.1,
      width: isPortrait ? cw * 0.84 : cw * 0.44,
      height: isPortrait ? ch * 0.18 : ch * 0.24,
      rotation: 0,
      opacity: 1,
      zIndex: 1,
      startTime: 0.2,
      drawDuration: Math.min(2.2, duration * 0.35),
      holdDuration: duration,
      eraseDuration: 0,
      toolStyle,
      handStyle,
      drawDirection: 'normal',
      strokeColor: inkColor,
      fillColor: 'none',
      strokeWidth: 3,
      roughness: 0,
      text: beat.headline,
      fontFamily: getRecommendedFontForText(beat.headline),
      fontSize: headlineSize,
      fontWeight: '700',
      textAlign: isPortrait ? 'center' : 'left',
      textRevealMode: 'letter',
    });

    // 2. Primary Illustration (drawn smoothly by hand!)
    if (chosenAsset) {
      const illW = isPortrait ? cw * 0.62 : cw * 0.38;
      const illH = illW * ((chosenAsset.viewBox.height || 100) / (chosenAsset.viewBox.width || 100));
      const clampedH = Math.min(illH, isPortrait ? ch * 0.38 : ch * 0.64);
      elements.push({
        id: `el-art-${sceneId}`,
        sceneId,
        kind: chosenAsset.source === 'procedural' ? 'procedural' : 'svg',
        name: chosenAsset.name,
        x: isPortrait ? (cw - illW) / 2 : cw * 0.54,
        y: isPortrait ? ch * 0.29 : (ch - clampedH) / 2,
        width: illW,
        height: clampedH,
        rotation: 0,
        opacity: 1,
        zIndex: 2,
        startTime: Math.min(1.1, duration * 0.2),
        drawDuration: Math.min(3.0, duration * 0.48),
        holdDuration: duration,
        eraseDuration: 0,
        toolStyle,
        handStyle,
        drawDirection: 'normal',
        strokeColor: inkColor,
        fillColor: 'none',
        strokeWidth: 3,
        roughness: toolStyle === 'sketch' ? 1.1 : 0.25,
        svgViewBox: chosenAsset.viewBox,
        paths: chosenAsset.paths.map((p) => ({
          ...p,
          stroke: isDarkBoard && (!p.stroke || p.stroke === '#0f172a') ? '#f8fafc' : p.stroke,
        })),
        assetId: chosenAsset.id,
      });
    }

    // 3. Narration / Key point body text
    const bodySize = isPortrait ? 34 : 28;
    elements.push({
      id: `el-body-${sceneId}`,
      sceneId,
      kind: 'text',
      name: `Narration Note ${i + 1}`,
      x: isPortrait ? cw * 0.08 : cw * 0.06,
      y: isPortrait ? ch * 0.7 : ch * 0.38,
      width: isPortrait ? cw * 0.84 : cw * 0.43,
      height: isPortrait ? ch * 0.22 : ch * 0.48,
      rotation: 0,
      opacity: 1,
      zIndex: 3,
      startTime: Math.min(1.8, duration * 0.32),
      drawDuration: Math.min(2.6, duration * 0.45),
      holdDuration: duration,
      eraseDuration: 0,
      toolStyle,
      handStyle,
      drawDirection: 'normal',
      strokeColor: isDarkBoard ? '#cbd5e1' : '#334155',
      fillColor: 'none',
      strokeWidth: 2,
      roughness: 0,
      text: beat.text,
      fontFamily: getRecommendedFontForText(beat.text),
      fontSize: bodySize,
      fontWeight: '400',
      textAlign: isPortrait ? 'center' : 'left',
      textRevealMode: 'word',
    });

    const scene: WhiteboardScene = {
      id: sceneId,
      order: i,
      title: `Scene ${i + 1}: ${beat.headline.slice(0, 24)}`,
      narrationText: beat.text,
      duration,
      backgroundType: bgType,
      backgroundColor: isDarkBoard ? '#16241d' : '#ffffff',
      transitionIn: i === 0 ? 'none' : transitions[i % transitions.length],
      transitionDuration: 0.45,
      elements,
    };
    scenes.push(scene);

    subtitles.push({
      id: `sub-${sceneId}`,
      sceneId,
      startTime: globalCursor,
      endTime: globalCursor + duration,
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
 * Generates synchronized whiteboard scenes + hand-drawn illustrations + captions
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
    allowOnlineAssets?: boolean;
  } = {}
): Promise<{
  scenes: WhiteboardScene[];
  subtitles: SubtitleCue[];
  audioClips: WhiteboardProject['audioClips'];
  assetSummary: { matched: number; procedurallyGenerated: number };
}> {
  const totalDur = Math.max(3.5, Number(voiceClip.duration.toFixed(2)));
  const hintBeats = options.transcriptHint?.trim()
    ? splitScriptIntoBeats(options.transcriptHint)
    : [];

  // Detect speech pauses in WAV if available, or divide cleanly into balanced visual scenes
  const gaps = voiceClip.dataUrl.startsWith('data:audio/wav;base64,')
    ? detectSilenceRegionsFromWav(voiceClip.dataUrl, 0.025, 0.3)
    : [];

  const sceneCount =
    hintBeats.length > 0
      ? hintBeats.length
      : Math.max(2, Math.min(6, Math.round(totalDur / 4.5)));

  const durations: number[] = [];
  if (gaps.length >= sceneCount - 1 && hintBeats.length === 0) {
    let prev = 0;
    for (let i = 0; i < sceneCount - 1; i++) {
      const splitPoint = Number(((gaps[i].start + gaps[i].end) / 2).toFixed(2));
      const d = Math.max(2.0, splitPoint - prev);
      durations.push(d);
      prev += d;
    }
    durations.push(Math.max(2.0, Number((totalDur - prev).toFixed(2))));
  } else {
    const each = Number((totalDur / sceneCount).toFixed(2));
    for (let i = 0; i < sceneCount; i++) {
      durations.push(
        i === sceneCount - 1
          ? Math.max(2.0, Number((totalDur - each * (sceneCount - 1)).toFixed(2)))
          : each
      );
    }
  }

  const defaultConcepts = ['microphone voice', 'idea lightbulb', 'chart growth', 'book education', 'laptop ai', 'rocket goal'];
  const cw = project.canvasWidth;
  const ch = project.canvasHeight;
  const isPortrait = ch > cw;
  const bgType = options.backgroundType ?? 'whiteboard';
  const isDarkBoard = bgType === 'blackboard';
  const inkColor = isDarkBoard ? '#f8fafc' : '#0f172a';
  const handStyle = project.defaultHandStyle;
  const toolStyle = isDarkBoard ? 'chalk' : project.defaultToolStyle;

  const scenes: WhiteboardScene[] = [];
  const subtitles: SubtitleCue[] = [];
  let cursor = 0;
  let matched = 0;
  let procedurallyGenerated = 0;

  for (let i = 0; i < sceneCount; i++) {
    const dur = durations[i];
    const text =
      hintBeats[i] ||
      (voiceClip.language === 'hi'
        ? `वॉयसओवर दृश्य ${i + 1}: मुख्य बिंदु`
        : `Voiceover Scene ${i + 1}: Key Visual Highlight`);
    const concept = hintBeats[i]
      ? extractVisualConcept(hintBeats[i])
      : defaultConcepts[i % defaultConcepts.length];

    const { items, generatedFallback } = await discoverAssets(concept, {
      allowOnline: options.allowOnlineAssets ?? false,
      autoGenerateIfEmpty: true,
    });
    if (generatedFallback || items[0]?.source === 'procedural') procedurallyGenerated++;
    else matched++;

    const asset = items[0];
    const sceneId = `vo-scene-${Date.now()}-${i}`;
    const elements: CanvasElement[] = [
      {
        id: `vo-title-${sceneId}`,
        sceneId,
        kind: 'text',
        name: `Voice Heading ${i + 1}`,
        x: isPortrait ? cw * 0.08 : cw * 0.06,
        y: isPortrait ? ch * 0.08 : ch * 0.12,
        width: isPortrait ? cw * 0.84 : cw * 0.44,
        height: isPortrait ? ch * 0.18 : ch * 0.28,
        rotation: 0,
        opacity: 1,
        zIndex: 1,
        startTime: 0.15,
        drawDuration: Math.min(1.8, dur * 0.4),
        holdDuration: dur,
        eraseDuration: 0,
        toolStyle,
        handStyle,
        drawDirection: 'normal',
        strokeColor: inkColor,
        fillColor: 'none',
        strokeWidth: 3,
        roughness: 0,
        text,
        fontFamily: getRecommendedFontForText(text),
        fontSize: isPortrait ? 44 : 38,
        fontWeight: '700',
        textAlign: isPortrait ? 'center' : 'left',
        textRevealMode: 'word',
      },
    ];

    if (asset) {
      const illW = isPortrait ? cw * 0.58 : cw * 0.36;
      const illH = illW * ((asset.viewBox.height || 100) / (asset.viewBox.width || 100));
      const clampedH = Math.min(illH, isPortrait ? ch * 0.38 : ch * 0.62);
      elements.push({
        id: `vo-art-${sceneId}`,
        sceneId,
        kind: asset.source === 'procedural' ? 'procedural' : 'svg',
        name: asset.name,
        x: isPortrait ? (cw - illW) / 2 : cw * 0.55,
        y: isPortrait ? ch * 0.32 : (ch - clampedH) / 2,
        width: illW,
        height: clampedH,
        rotation: 0,
        opacity: 1,
        zIndex: 2,
        startTime: Math.min(0.6, dur * 0.18),
        drawDuration: Math.min(2.4, dur * 0.5),
        holdDuration: dur,
        eraseDuration: 0,
        toolStyle,
        handStyle,
        drawDirection: 'normal',
        strokeColor: inkColor,
        fillColor: 'none',
        strokeWidth: 3,
        roughness: 0.25,
        svgViewBox: asset.viewBox,
        paths: asset.paths,
        assetId: asset.id,
      });
    }

    scenes.push({
      id: sceneId,
      order: i,
      title: `Voice Scene ${i + 1}`,
      narrationText: text,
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
      text,
      language: containsDevanagari(text) ? 'hi' : 'en',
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

