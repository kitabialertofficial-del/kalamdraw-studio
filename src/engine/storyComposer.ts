import { containsDevanagari, getRecommendedFontForText } from '../services/fonts';
import { discoverAssets } from '../services/assetIntelligence';
import { generateProceduralAsset } from './proceduralGenerator';
import type {
  AssetItem,
  BoardBackgroundType,
  CanvasElement,
  DrawingToolStyle,
  HandStyleId,
} from '../types/studio';

export interface StoryVisualPlan {
  headline: string;
  backdropId?: string;
  primaryConcept: string;
  secondaryConcept?: string;
  primaryAsset: AssetItem;
  secondaryAsset?: AssetItem;
  backdropAsset?: AssetItem;
}

interface ConceptRule {
  pattern: RegExp;
  blueprintId?: string;
  concept: string;
  role: 'backdrop' | 'primary' | 'secondary';
}

const STORY_CONCEPT_RULES: ConceptRule[] = [
  // Composite action-character rules (highest priority)
  {
    pattern: /(साइकिल|bicycle|cycle|cycling|bike)/i,
    blueprintId: 'boy-cycling',
    concept: 'boy bicycle',
    role: 'primary',
  },
  // Characters / People
  {
    pattern: /(रोहन|लड़का|बेटा|बच्चा|boy|kid|son|rohan|rahul|amit|arjun|student)/i,
    blueprintId: 'boy-student',
    concept: 'boy student',
    role: 'primary',
  },
  {
    pattern: /(लड़की|बेटी|बहन|छात्रा|माँ|girl|daughter|sister|she|rita|priya|sita)/i,
    blueprintId: 'girl-student',
    concept: 'girl student',
    role: 'primary',
  },
  {
    pattern: /(किसान|खेत|फसल|गांव|farmer|farm|village|crop)/i,
    blueprintId: 'farmer-field',
    concept: 'farmer farm',
    role: 'primary',
  },
  {
    pattern: /(डॉक्टर|अस्पताल|इलाज|स्वास्थ्य|doctor|hospital|medical|health)/i,
    blueprintId: 'doctor-hospital',
    concept: 'doctor hospital',
    role: 'primary',
  },
  {
    pattern: /(शिक्षक|अध्यापक|गुरु|teacher|speaker|presenter)/i,
    blueprintId: 'human-teacher',
    concept: 'teacher',
    role: 'primary',
  },
  {
    pattern: /(दोस्त|मित्र|खेल|साथ|टीम|friends|team|together|play)/i,
    blueprintId: 'friends-playing',
    concept: 'friends team',
    role: 'primary',
  },
  {
    pattern: /(सोच|विचार|आइडिया|सवाल|think|thought|wonder|question)/i,
    blueprintId: 'human-thinking',
    concept: 'thinking idea',
    role: 'primary',
  },
  // Destinations & Secondary Story Objects
  {
    pattern: /(स्कूल|विद्यालय|पाठशाला|कॉलेज|school|college|campus)/i,
    blueprintId: 'school-building',
    concept: 'school',
    role: 'secondary',
  },
  {
    pattern: /(कक्षा|अध्ययन|बोर्ड|पढ़ता|सीखता|classroom|study|learn|lesson)/i,
    blueprintId: 'classroom-study',
    concept: 'classroom',
    role: 'secondary',
  },
  {
    pattern: /(किताब|पुस्तक|शिक्षा|पढ़ाई|ज्ञान|book|read|education|knowledge)/i,
    blueprintId: 'book',
    concept: 'book',
    role: 'secondary',
  },
  {
    pattern: /(घर|मकान|परिवार|house|home|family)/i,
    blueprintId: 'house',
    concept: 'house home',
    role: 'secondary',
  },
  {
    pattern: /(लैपटॉप|कंप्यूटर|तकनीक|एआई|इंटरनेट|laptop|computer|ai|software|coding)/i,
    blueprintId: 'laptop-ai',
    concept: 'laptop ai',
    role: 'secondary',
  },
  {
    pattern: /(मोबाइल|फोन|ऐप|mobile|phone|smartphone|app)/i,
    blueprintId: 'smartphone',
    concept: 'smartphone',
    role: 'secondary',
  },
  {
    pattern: /(पैसा|रुपया|बचत|बैंक|व्यापार|मुनाफा|money|rupee|finance|bank|profit)/i,
    blueprintId: 'money-finance',
    concept: 'money finance',
    role: 'secondary',
  },
  {
    pattern: /(चार्ट|विकास|ग्राफ|chart|graph|growth|analytics)/i,
    blueprintId: 'bar-chart',
    concept: 'bar chart',
    role: 'secondary',
  },
  {
    pattern: /(रॉकेट|तेज|सफलता|rocket|launch|startup|space)/i,
    blueprintId: 'rocket-launch',
    concept: 'rocket',
    role: 'secondary',
  },
  {
    pattern: /(जीत|पुरस्कार|इनाम|ट्रॉफी|लक्ष्य|trophy|win|award|prize|goal)/i,
    blueprintId: 'trophy-award',
    concept: 'trophy',
    role: 'secondary',
  },
  {
    pattern: /(बल्ब|रोशनी|उपाय|bulb|light|innovation)/i,
    blueprintId: 'lightbulb-idea',
    concept: 'lightbulb',
    role: 'secondary',
  },
  {
    pattern: /(कार|गाड़ी|सफर|car|vehicle|drive)/i,
    blueprintId: 'car',
    concept: 'car',
    role: 'primary',
  },
  {
    pattern: /(समय|घड़ी|रोजाना|सुबह|clock|time|daily|morning|schedule)/i,
    blueprintId: 'clock-time',
    concept: 'clock time',
    role: 'secondary',
  },
  {
    pattern: /(विज्ञान|अणु|प्रयोग|science|atom|physics|chemistry)/i,
    blueprintId: 'science-atom',
    concept: 'science atom',
    role: 'secondary',
  },
  // Backdrops / Scenery
  {
    pattern: /(सड़क|रास्ता|जाता|जाती|चल|दौड़|road|street|way|go|going|goes|ride|morning|धूप)/i,
    blueprintId: 'road-scenery',
    concept: 'road scenery',
    role: 'backdrop',
  },
  {
    pattern: /(पेड़|पौधा|प्रकृति|जंगल|पर्यावरण|हरा|हरे|tree|plant|nature|green|park|forest)/i,
    blueprintId: 'tree-nature',
    concept: 'tree nature',
    role: 'backdrop',
  },
];

function extractShortVisualLabel(sentence: string): string {
  const cleaned = sentence.replace(/[।.,!?;:"'()\[\]]+/g, ' ').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length <= 5) return cleaned;
  return words.slice(0, 5).join(' ');
}

export async function analyzeLineToVisualPlan(
  lineText: string,
  allowOnlineAssets = false
): Promise<StoryVisualPlan> {
  let primaryRule: ConceptRule | undefined;
  let secondaryRule: ConceptRule | undefined;
  let backdropRule: ConceptRule | undefined;

  for (const rule of STORY_CONCEPT_RULES) {
    if (!rule.pattern.test(lineText)) continue;
    if (rule.role === 'primary' && !primaryRule) primaryRule = rule;
    else if (rule.role === 'secondary' && !secondaryRule) secondaryRule = rule;
    else if (rule.role === 'backdrop' && !backdropRule) backdropRule = rule;
  }

  // Avoid duplicate boy-student when boy-cycling already carries the boy + bicycle
  if (primaryRule?.blueprintId === 'boy-cycling') {
    // Great: keep boy-cycling as primary, and if school/house/tree exists keep it as secondary
  }

  // If no explicit primary character/object matched, promote secondary or query asset discovery
  let primaryAsset: AssetItem;
  if (primaryRule?.blueprintId) {
    primaryAsset = generateProceduralAsset(primaryRule.blueprintId);
  } else if (secondaryRule?.blueprintId) {
    primaryAsset = generateProceduralAsset(secondaryRule.blueprintId);
    secondaryRule = undefined;
  } else {
    const query = lineText
      .replace(/[।.,!?;:"'()\[\]]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
      .slice(0, 2)
      .join(' ') || 'idea';
    const discovered = await discoverAssets(query, {
      allowOnline: allowOnlineAssets,
      autoGenerateIfEmpty: true,
    });
    primaryAsset = discovered.items[0] ?? generateProceduralAsset('lightbulb-idea');
  }

  const secondaryAsset = secondaryRule?.blueprintId
    ? generateProceduralAsset(secondaryRule.blueprintId)
    : undefined;

  // Automatically add road backdrop when riding bicycle or going to school
  if (
    !backdropRule &&
    (primaryRule?.blueprintId === 'boy-cycling' || secondaryRule?.blueprintId === 'school-building')
  ) {
    backdropRule = STORY_CONCEPT_RULES.find((r) => r.blueprintId === 'road-scenery');
  }

  const backdropAsset = backdropRule?.blueprintId
    ? generateProceduralAsset(backdropRule.blueprintId)
    : undefined;

  return {
    headline: extractShortVisualLabel(lineText),
    backdropId: backdropRule?.blueprintId,
    primaryConcept: primaryRule?.concept || secondaryRule?.concept || 'story illustration',
    secondaryConcept: secondaryRule?.concept,
    primaryAsset,
    secondaryAsset,
    backdropAsset,
  };
}

/**
 * Builds clean, composite whiteboard elements for a single story scene:
 * - Only crisp short visual title + rich hand-sketched illustrations (backdrop + subject + destination)
 * - Staggered timing starting cleanly at t=0.0s so preview is immediately rich and lively
 * - Full sentence placed cleanly in animated captions below!
 */
export function buildCompositeSceneElements(options: {
  sceneId: string;
  sceneDuration: number;
  cw: number;
  ch: number;
  plan: StoryVisualPlan;
  backgroundType: BoardBackgroundType;
  handStyle: HandStyleId;
  toolStyle: DrawingToolStyle;
}): CanvasElement[] {
  const { sceneId, sceneDuration, cw, ch, plan, backgroundType, handStyle, toolStyle } = options;
  const isPortrait = ch > cw;
  const isDarkBoard = backgroundType === 'blackboard';
  const inkColor = isDarkBoard ? '#f8fafc' : '#0f172a';
  const elements: CanvasElement[] = [];

  const adaptPaths = (asset: AssetItem) =>
    asset.paths.map((p) => ({
      ...p,
      stroke: isDarkBoard && (!p.stroke || p.stroke === '#0f172a') ? '#f8fafc' : p.stroke,
    }));

  // 1. Clean Short Handwritten Title at Top (starts at 0.0s so board never starts blank)
  const titleFont = getRecommendedFontForText(plan.headline);
  elements.push({
    id: `el-title-${sceneId}`,
    sceneId,
    kind: 'text',
    name: plan.headline.slice(0, 24),
    x: Math.round(cw * 0.06),
    y: Math.round(isPortrait ? ch * 0.05 : ch * 0.06),
    width: Math.round(cw * 0.88),
    height: Math.round(isPortrait ? ch * 0.12 : ch * 0.15),
    rotation: 0,
    opacity: 1,
    zIndex: 4,
    startTime: 0.0,
    drawDuration: Math.min(1.4, sceneDuration * 0.28),
    holdDuration: sceneDuration,
    eraseDuration: 0,
    toolStyle,
    handStyle,
    drawDirection: 'normal',
    strokeColor: inkColor,
    fillColor: 'none',
    strokeWidth: 3,
    roughness: 0,
    text: plan.headline,
    fontFamily: titleFont,
    fontSize: isPortrait ? 44 : 40,
    fontWeight: '700',
    textAlign: 'center',
    textRevealMode: 'letter',
  });

  // 2. Backdrop / Road / Nature Scenery (drawn along lower-middle canvas)
  let tCursor = 0.25;
  if (plan.backdropAsset) {
    const bw = Math.round(cw * 0.88);
    const bh = Math.round(
      Math.min(
        ch * (isPortrait ? 0.22 : 0.34),
        bw * ((plan.backdropAsset.viewBox.height || 120) / (plan.backdropAsset.viewBox.width || 280))
      )
    );
    elements.push({
      id: `el-bg-${sceneId}`,
      sceneId,
      kind: 'procedural',
      name: plan.backdropAsset.name,
      x: Math.round((cw - bw) / 2),
      y: Math.round(isPortrait ? ch * 0.56 : ch * 0.54),
      width: bw,
      height: bh,
      rotation: 0,
      opacity: 1,
      zIndex: 1,
      startTime: tCursor,
      drawDuration: Math.min(1.1, sceneDuration * 0.24),
      holdDuration: sceneDuration,
      eraseDuration: 0,
      toolStyle,
      handStyle,
      drawDirection: 'normal',
      strokeColor: inkColor,
      fillColor: 'none',
      strokeWidth: 2.5,
      roughness: 0.1,
      svgViewBox: plan.backdropAsset.viewBox,
      paths: adaptPaths(plan.backdropAsset),
      assetId: plan.backdropAsset.id,
    });
    tCursor += 0.9;
  }

  // 3. Primary Story Illustration (e.g., Boy Riding Bicycle)
  const hasSecondary = Boolean(plan.secondaryAsset);
  const pW = Math.round(
    hasSecondary
      ? isPortrait
        ? cw * 0.52
        : cw * 0.42
      : isPortrait
      ? cw * 0.68
      : cw * 0.48
  );
  const pRatio =
    (plan.primaryAsset.viewBox.height || 160) / (plan.primaryAsset.viewBox.width || 200);
  const pH = Math.round(Math.min(pW * pRatio, isPortrait ? ch * 0.38 : ch * 0.56));
  const pX = hasSecondary
    ? Math.round(isPortrait ? cw * 0.06 : cw * 0.07)
    : Math.round((cw - pW) / 2);
  const pY = Math.round(isPortrait ? ch * 0.24 : ch * 0.26);

  elements.push({
    id: `el-main-${sceneId}`,
    sceneId,
    kind: plan.primaryAsset.source === 'procedural' ? 'procedural' : 'svg',
    name: plan.primaryAsset.name,
    x: pX,
    y: pY,
    width: pW,
    height: pH,
    rotation: 0,
    opacity: 1,
    zIndex: 3,
    startTime: tCursor,
    drawDuration: Math.min(2.2, sceneDuration * 0.42),
    holdDuration: sceneDuration,
    eraseDuration: 0,
    toolStyle,
    handStyle,
    drawDirection: 'normal',
    strokeColor: inkColor,
    fillColor: 'none',
    strokeWidth: 3,
    roughness: 0.1,
    svgViewBox: plan.primaryAsset.viewBox,
    paths: adaptPaths(plan.primaryAsset),
    assetId: plan.primaryAsset.id,
  });

  // 4. Destination / Secondary Story Element (e.g., School Building on right!)
  if (plan.secondaryAsset) {
    const sStart = Number((tCursor + Math.min(1.4, sceneDuration * 0.28)).toFixed(2));
    const sW = Math.round(isPortrait ? cw * 0.44 : cw * 0.38);
    const sRatio =
      (plan.secondaryAsset.viewBox.height || 180) / (plan.secondaryAsset.viewBox.width || 220);
    const sH = Math.round(Math.min(sW * sRatio, isPortrait ? ch * 0.34 : ch * 0.52));
    const sX = Math.round(isPortrait ? cw * 0.5 : cw * 0.55);
    const sY = Math.round(isPortrait ? ch * 0.3 : ch * 0.26);

    elements.push({
      id: `el-dest-${sceneId}`,
      sceneId,
      kind: plan.secondaryAsset.source === 'procedural' ? 'procedural' : 'svg',
      name: plan.secondaryAsset.name,
      x: sX,
      y: sY,
      width: sW,
      height: sH,
      rotation: 0,
      opacity: 1,
      zIndex: 2,
      startTime: sStart,
      drawDuration: Math.min(1.9, sceneDuration * 0.36),
      holdDuration: sceneDuration,
      eraseDuration: 0,
      toolStyle,
      handStyle,
      drawDirection: 'normal',
      strokeColor: inkColor,
      fillColor: 'none',
      strokeWidth: 3,
      roughness: 0.1,
      svgViewBox: plan.secondaryAsset.viewBox,
      paths: adaptPaths(plan.secondaryAsset),
      assetId: plan.secondaryAsset.id,
    });
  }

  // Ensure scene headline isn't cluttered: omit redundant long paragraph body text on board
  // because animated captions cleanly present every word synchronized at the bottom!
  void containsDevanagari(plan.headline);
  return elements;
}
