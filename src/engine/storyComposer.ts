import { containsDevanagari, getRecommendedFontForText } from '../services/fonts';
import { discoverAssets } from '../services/assetIntelligence';
import { generateProceduralAsset } from './proceduralGenerator';
import {
  applyHybridVisualTreatment,
  generateCharacterPoseAsset,
  generateEnvironmentAsset,
} from './characterSketchEngine';
import { buildStoryboardDraftFromScript } from './storyAnalyzer';
import type {
  AssetItem,
  BoardBackgroundType,
  CanvasElement,
  DrawingToolStyle,
  HandStyleId,
} from '../types/studio';
import type {
  CharacterRegistryEntry,
  HybridAnimationStyle,
  StoryboardLineDraft,
} from '../types/storyboard';

export interface StoryVisualPlan {
  headline: string;
  backdropId?: string;
  primaryConcept: string;
  secondaryConcept?: string;
  primaryAsset: AssetItem;
  secondaryAsset?: AssetItem;
  backdropAsset?: AssetItem;
  validationStatus?: StoryboardLineDraft['validationStatus'];
  validationIssues?: string[];
}

const OBJECT_TO_BLUEPRINT: Array<{ pattern: RegExp; blueprintId: string; skipIfAction?: string[] }> = [
  { pattern: /(school\s*building|school|campus)/i, blueprintId: 'school-building' },
  { pattern: /(books?|textbook)/i, blueprintId: 'book', skipIfAction: ['reading-book', 'sitting-studying'] },
  { pattern: /(laptop|computer|ai|coding)/i, blueprintId: 'laptop-ai', skipIfAction: ['working-laptop'] },
  { pattern: /(smartphone|mobile|phone)/i, blueprintId: 'smartphone' },
  { pattern: /(bar\s*chart|chart|graph|growth)/i, blueprintId: 'bar-chart' },
  { pattern: /(coins?|rupee|money|finance|saving)/i, blueprintId: 'money-finance' },
  { pattern: /(rocket|launch|startup)/i, blueprintId: 'rocket-launch' },
  { pattern: /(trophy|award|prize)/i, blueprintId: 'trophy-award' },
  { pattern: /(science\s*atom|atom)/i, blueprintId: 'science-atom' },
  { pattern: /(clock|alarm)/i, blueprintId: 'clock-time', skipIfAction: ['waking-up'] },
  { pattern: /(trees?|plant|forest)/i, blueprintId: 'tree-nature' },
  { pattern: /(house|home)/i, blueprintId: 'house', skipIfAction: ['waking-up', 'getting-ready', 'picking-up-bag'] },
  { pattern: /(car|vehicle)/i, blueprintId: 'car' },
  { pattern: /(lightbulb|bulb|idea)/i, blueprintId: 'lightbulb-idea' },
  { pattern: /(flowchart|process)/i, blueprintId: 'flowchart' },
];

export function extractShortVisualLabel(sentence: string): string {
  const cleaned = sentence.replace(/[।.,!?;:"'()\[\]]+/g, ' ').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length <= 5) return cleaned;
  return words.slice(0, 5).join(' ');
}

function resolveSecondaryPropAsset(
  draft: StoryboardLineDraft,
  style: HybridAnimationStyle,
  isDarkBoard: boolean
): AssetItem | undefined {
  if (draft.blueprintOverride) {
    const overridden = generateProceduralAsset(draft.blueprintOverride);
    return {
      ...overridden,
      projectId: draft.projectId,
      paths: applyHybridVisualTreatment(overridden.paths, style, isDarkBoard),
    };
  }

  for (const obj of draft.objectsInvolved) {
    for (const rule of OBJECT_TO_BLUEPRINT) {
      if (rule.skipIfAction?.includes(draft.mainAction)) continue;
      if (rule.pattern.test(obj)) {
        const bp = generateProceduralAsset(rule.blueprintId);
        return {
          ...bp,
          projectId: draft.projectId,
          paths: applyHybridVisualTreatment(bp.paths, style, isDarkBoard),
        };
      }
    }
  }
  return undefined;
}

/**
 * Compatibility helper used by single-line inspection tests and quick lookups.
 * Uses the semantic story analyzer + character pose engine instead of shallow keyword rules.
 */
export async function analyzeLineToVisualPlan(
  lineText: string,
  allowOnlineAssets = false
): Promise<StoryVisualPlan> {
  const { drafts, characterRegistry } = buildStoryboardDraftFromScript('temp-plan', lineText);
  const draft = drafts[0];
  if (!draft) {
    const diagram = generateProceduralAsset('flowchart');
    return {
      headline: extractShortVisualLabel(lineText),
      primaryConcept: 'unvisualized input',
      primaryAsset: diagram,
      validationStatus: 'needs-review',
      validationIssues: ['Empty sentence provided.'],
    };
  }

  const backdropAsset =
    generateEnvironmentAsset(draft.environmentId, draft.projectId, draft.visualTreatment) ??
    undefined;

  const mainChar = characterRegistry.find((c) => draft.characterIds.includes(c.id));
  const secondaryProp = resolveSecondaryPropAsset(draft, draft.visualTreatment, false);

  let primaryAsset: AssetItem;
  let secondaryAsset: AssetItem | undefined = secondaryProp;

  if (mainChar) {
    primaryAsset = generateCharacterPoseAsset(mainChar, draft.mainAction, draft.visualTreatment);
  } else if (secondaryProp) {
    primaryAsset = secondaryProp;
    secondaryAsset = undefined;
  } else {
    const discovered = await discoverAssets(
      draft.objectsInvolved[0] || extractShortVisualLabel(lineText),
      { allowOnline: allowOnlineAssets, autoGenerateIfEmpty: false }
    );
    if (discovered.items[0]) {
      primaryAsset = discovered.items[0];
    } else if (backdropAsset) {
      primaryAsset = backdropAsset;
    } else {
      const explicitMissing: AssetItem = {
        id: `needs-review-${draft.lineId}`,
        name: `Needs Review: ${extractShortVisualLabel(lineText)}`,
        tags: ['needs-review'],
        category: 'educational',
        source: 'procedural',
        license: 'MIT (KalamDraw Flag)',
        attribution: 'Requires manual illustration selection',
        sourceUrl: '',
        viewBox: { width: 220, height: 150 },
        paths: [
          {
            d: 'M20,24 L200,24 L200,126 L20,126 Z',
            stroke: '#dc2626',
            fill: '#fef2f2',
            strokeWidth: 3,
          },
          {
            d: 'M110,44 L110,82 M110,96 L110,104',
            stroke: '#dc2626',
            fill: 'none',
            strokeWidth: 4.5,
          },
        ],
      };
      primaryAsset = explicitMissing;
    }
  }

  return {
    headline: extractShortVisualLabel(lineText),
    backdropId: draft.environmentId !== 'none' ? draft.environmentId : undefined,
    primaryConcept: mainChar
      ? `${mainChar.name} ${draft.mainAction}`
      : draft.objectsInvolved[0] || draft.location,
    secondaryConcept: secondaryAsset?.name,
    primaryAsset,
    secondaryAsset,
    backdropAsset: primaryAsset === backdropAsset ? undefined : backdropAsset,
    validationStatus: draft.validationStatus,
    validationIssues: draft.validationIssues,
  };
}

/**
 * Stage B Builder: Converts a single reviewed Stage A StoryboardLineDraft into
 * animated CanvasElements strictly matching:
 * SCRIPT LINE -> VISUAL DESCRIPTION -> SKETCH -> ANIMATION -> AUDIO TIMING.
 */
export async function buildStageBElementsFromDraft(options: {
  draft: StoryboardLineDraft;
  characterRegistry: CharacterRegistryEntry[];
  sceneId: string;
  sceneDuration: number;
  cw: number;
  ch: number;
  backgroundType: BoardBackgroundType;
  handStyle: HandStyleId;
  toolStyle: DrawingToolStyle;
  allowOnlineAssets?: boolean;
}): Promise<{
  elements: CanvasElement[];
  createdAssets: AssetItem[];
  matchedOnlineCount: number;
  proceduralCount: number;
}> {
  const {
    draft,
    characterRegistry,
    sceneId,
    sceneDuration,
    cw,
    ch,
    backgroundType,
    handStyle,
    toolStyle,
    allowOnlineAssets = false,
  } = options;

  const isPortrait = ch > cw;
  const isDarkBoard = backgroundType === 'blackboard';
  const style = draft.visualTreatment;
  const inkColor =
    style === 'bw-cinematic'
      ? isDarkBoard
        ? '#f4f4f5'
        : '#09090b'
      : isDarkBoard
      ? '#f8fafc'
      : '#0f172a';

  const elements: CanvasElement[] = [];
  const createdAssets: AssetItem[] = [];
  let matchedOnlineCount = 0;
  let proceduralCount = 0;

  const headline = extractShortVisualLabel(draft.originalSentence);
  const titleFont = getRecommendedFontForText(headline);

  // Camera framing subtly driven by draft.cameraComposition & hybrid treatment
  const camZoom =
    draft.cameraComposition === 'close-up-focus'
      ? 1.08
      : draft.cameraComposition === 'wide-establishing'
      ? 1.03
      : 1.04;
  const camPanX =
    draft.cameraComposition === 'pan-follow'
      ? 18
      : style === 'bw-cinematic'
      ? 12
      : 0;

  // 1. Clean Top Visual Title (appears first so frame is never blank at t=0)
  elements.push({
    id: `el-title-${sceneId}`,
    sceneId,
    kind: 'text',
    name: headline.slice(0, 26),
    x: Math.round(cw * 0.06),
    y: Math.round(isPortrait ? ch * 0.05 : ch * 0.05),
    width: Math.round(cw * 0.88),
    height: Math.round(isPortrait ? ch * 0.11 : ch * 0.14),
    rotation: 0,
    opacity: 1,
    zIndex: 5,
    startTime: 0.0,
    drawDuration: Math.min(1.1, sceneDuration * 0.24),
    holdDuration: sceneDuration,
    eraseDuration: 0,
    toolStyle,
    handStyle,
    drawDirection: 'normal',
    strokeColor: inkColor,
    fillColor: 'none',
    strokeWidth: 3,
    roughness: 0,
    text: headline,
    fontFamily: titleFont,
    fontSize: isPortrait ? 42 : 38,
    fontWeight: '700',
    textAlign: 'center',
    textRevealMode: 'letter',
  });

  // 2. Environment / Room Backdrop Sketch (grounded strictly to draft.environmentId)
  let tCursor = 0.2;
  const backdropAsset = generateEnvironmentAsset(
    draft.environmentId,
    draft.projectId,
    style,
    isDarkBoard
  );
  if (backdropAsset) {
    createdAssets.push(backdropAsset);
    proceduralCount++;
    const bw = Math.round(cw * 0.88);
    const bh = Math.round(
      Math.min(
        ch * (isPortrait ? 0.34 : 0.56),
        bw * ((backdropAsset.viewBox.height || 170) / (backdropAsset.viewBox.width || 310))
      )
    );
    elements.push({
      id: `el-env-${sceneId}`,
      sceneId,
      kind: 'procedural',
      name: `${backdropAsset.name} [${draft.location}]`,
      x: Math.round((cw - bw) / 2),
      y: Math.round(isPortrait ? ch * 0.22 : ch * 0.22),
      width: bw,
      height: bh,
      rotation: 0,
      opacity: 1,
      zIndex: 1,
      startTime: tCursor,
      drawDuration: Math.min(1.2, sceneDuration * 0.26),
      holdDuration: sceneDuration,
      eraseDuration: 0,
      toolStyle,
      handStyle,
      drawDirection: 'normal',
      strokeColor: inkColor,
      fillColor: 'none',
      strokeWidth: 2.5,
      roughness: 0.08,
      svgViewBox: backdropAsset.viewBox,
      paths: backdropAsset.paths,
      assetId: backdropAsset.id,
      keyframes:
        camZoom > 1.03 || camPanX > 0
          ? [
              { timeOffset: 0, x: Math.round((cw - bw) / 2), scaleX: 1, scaleY: 1, easing: 'ease-in-out' },
              {
                timeOffset: sceneDuration,
                x: Math.round((cw - bw) / 2) - camPanX,
                scaleX: camZoom,
                scaleY: camZoom,
                easing: 'ease-in-out',
              },
            ]
          : undefined,
    });
    tCursor += 0.65;
  }

  // 3. Persistent Character Layer(s) in Exact Action Pose
  const matchedChars = characterRegistry.filter(
    (c) => draft.characterIds.includes(c.id) || draft.charactersInvolved.includes(c.name)
  );
  const secondaryProp = resolveSecondaryPropAsset(draft, style, isDarkBoard);

  if (matchedChars.length > 0) {
    const primaryChar = matchedChars[0];
    const charAsset = generateCharacterPoseAsset(
      primaryChar,
      draft.mainAction,
      style,
      isDarkBoard
    );
    createdAssets.push(charAsset);
    proceduralCount++;

    const hasRightSideProp = Boolean(secondaryProp) || matchedChars.length > 1;
    const pW = Math.round(
      hasRightSideProp
        ? isPortrait
          ? cw * 0.52
          : cw * 0.4
        : isPortrait
        ? cw * 0.68
        : cw * 0.46
    );
    const pRatio = (charAsset.viewBox.height || 220) / (charAsset.viewBox.width || 240);
    const pH = Math.round(Math.min(pW * pRatio, isPortrait ? ch * 0.4 : ch * 0.58));
    const pX = hasRightSideProp
      ? Math.round(isPortrait ? cw * 0.06 : cw * 0.08)
      : Math.round((cw - pW) / 2);
    const pY = Math.round(isPortrait ? ch * 0.28 : ch * 0.27);

    elements.push({
      id: `el-char-${primaryChar.id}-${sceneId}`,
      sceneId,
      kind: 'procedural',
      name: charAsset.name,
      x: pX,
      y: pY,
      width: pW,
      height: pH,
      rotation: 0,
      opacity: 1,
      zIndex: 3,
      startTime: Number(tCursor.toFixed(2)),
      drawDuration: Math.min(2.1, sceneDuration * 0.4),
      holdDuration: sceneDuration,
      eraseDuration: 0,
      toolStyle,
      handStyle,
      drawDirection: 'normal',
      strokeColor: inkColor,
      fillColor: 'none',
      strokeWidth: 3,
      roughness: 0.08,
      svgViewBox: charAsset.viewBox,
      paths: charAsset.paths,
      assetId: charAsset.id,
      keyframes:
        camZoom > 1.04
          ? [
              { timeOffset: 0, scaleX: 1, scaleY: 1, easing: 'ease-out' },
              { timeOffset: sceneDuration, scaleX: camZoom, scaleY: camZoom, easing: 'ease-out' },
            ]
          : undefined,
    });
    tCursor += 0.9;

    // Second character if scene involves two people
    if (matchedChars.length > 1) {
      const secondChar = matchedChars[1];
      const secondCharAsset = generateCharacterPoseAsset(
        secondChar,
        draft.mainAction,
        style,
        isDarkBoard
      );
      createdAssets.push(secondCharAsset);
      proceduralCount++;
      const c2W = Math.round(isPortrait ? cw * 0.42 : cw * 0.34);
      const c2H = Math.round(Math.min(c2W * pRatio, isPortrait ? ch * 0.36 : ch * 0.52));
      elements.push({
        id: `el-char2-${secondChar.id}-${sceneId}`,
        sceneId,
        kind: 'procedural',
        name: `${secondChar.name} — ${draft.mainAction.replace(/-/g, ' ')}`,
        x: Math.round(isPortrait ? cw * 0.52 : cw * 0.56),
        y: Math.round(isPortrait ? ch * 0.3 : ch * 0.28),
        width: c2W,
        height: c2H,
        rotation: 0,
        opacity: 1,
        zIndex: 3,
        startTime: Number(tCursor.toFixed(2)),
        drawDuration: Math.min(1.7, sceneDuration * 0.32),
        holdDuration: sceneDuration,
        eraseDuration: 0,
        toolStyle,
        handStyle,
        drawDirection: 'normal',
        strokeColor: inkColor,
        fillColor: 'none',
        strokeWidth: 3,
        roughness: 0.08,
        svgViewBox: secondCharAsset.viewBox,
        paths: secondCharAsset.paths,
        assetId: secondCharAsset.id,
      });
    }
  }

  // 4. Matched Secondary Object / Destination / Concept Prop
  if (secondaryProp) {
    createdAssets.push(secondaryProp);
    proceduralCount++;
    const placeCentered = matchedChars.length === 0;
    const sW = Math.round(
      placeCentered
        ? isPortrait
          ? cw * 0.62
          : cw * 0.44
        : isPortrait
        ? cw * 0.42
        : cw * 0.36
    );
    const sRatio = (secondaryProp.viewBox.height || 180) / (secondaryProp.viewBox.width || 220);
    const sH = Math.round(Math.min(sW * sRatio, isPortrait ? ch * 0.34 : ch * 0.5));
    const sX = placeCentered
      ? Math.round((cw - sW) / 2)
      : Math.round(isPortrait ? cw * 0.52 : cw * 0.56);
    const sY = Math.round(isPortrait ? ch * 0.32 : ch * 0.28);

    elements.push({
      id: `el-prop-${sceneId}`,
      sceneId,
      kind: secondaryProp.source === 'procedural' ? 'procedural' : 'svg',
      name: secondaryProp.name,
      x: sX,
      y: sY,
      width: sW,
      height: sH,
      rotation: 0,
      opacity: 1,
      zIndex: 2,
      startTime: Number(Math.min(tCursor, sceneDuration * 0.45).toFixed(2)),
      drawDuration: Math.min(1.8, sceneDuration * 0.34),
      holdDuration: sceneDuration,
      eraseDuration: 0,
      toolStyle,
      handStyle,
      drawDirection: 'normal',
      strokeColor: inkColor,
      fillColor: 'none',
      strokeWidth: 3,
      roughness: 0.1,
      svgViewBox: secondaryProp.viewBox,
      paths: secondaryProp.paths,
      assetId: secondaryProp.id,
    });
  } else if (matchedChars.length === 0 && !backdropAsset) {
    // Try explicit asset lookup ONLY matching the exact sentence nouns — never insert random lightbulb!
    const query = draft.objectsInvolved[0] || extractShortVisualLabel(draft.originalSentence);
    const discovered = await discoverAssets(query, {
      allowOnline: allowOnlineAssets,
      autoGenerateIfEmpty: false,
    });
    const matched = discovered.items[0];
    if (matched) {
      matchedOnlineCount++;
      const ownedMatched: AssetItem = {
        ...matched,
        projectId: draft.projectId,
        paths: applyHybridVisualTreatment(matched.paths, style, isDarkBoard),
      };
      createdAssets.push(ownedMatched);
      const mW = Math.round(isPortrait ? cw * 0.58 : cw * 0.42);
      const mH = Math.round(
        Math.min(
          mW * ((ownedMatched.viewBox.height || 160) / (ownedMatched.viewBox.width || 180)),
          isPortrait ? ch * 0.38 : ch * 0.52
        )
      );
      elements.push({
        id: `el-matched-${sceneId}`,
        sceneId,
        kind: ownedMatched.source === 'procedural' ? 'procedural' : 'svg',
        name: ownedMatched.name,
        x: Math.round((cw - mW) / 2),
        y: Math.round(isPortrait ? ch * 0.28 : ch * 0.26),
        width: mW,
        height: mH,
        rotation: 0,
        opacity: 1,
        zIndex: 2,
        startTime: Number(tCursor.toFixed(2)),
        drawDuration: Math.min(2.0, sceneDuration * 0.38),
        holdDuration: sceneDuration,
        eraseDuration: 0,
        toolStyle,
        handStyle,
        drawDirection: 'normal',
        strokeColor: inkColor,
        fillColor: 'none',
        strokeWidth: 3,
        roughness: 0.1,
        svgViewBox: ownedMatched.viewBox,
        paths: ownedMatched.paths,
        assetId: ownedMatched.id,
      });
    } else {
      // Explicit Needs-Review Visual Callout Card (Rule 8 & Final Rule: never fake an unrelated illustration)
      const cardAsset: AssetItem = {
        id: `review-callout-${draft.lineId}`,
        projectId: draft.projectId,
        name: `Needs Illustration: ${headline.slice(0, 22)}`,
        tags: ['needs-review'],
        category: 'educational',
        source: 'procedural',
        license: 'MIT',
        attribution: 'KalamDraw Visual Review Placeholder',
        sourceUrl: '',
        viewBox: { width: 260, height: 150 },
        paths: [
          {
            d: 'M14,18 L246,18 Q254,18 254,26 L254,124 Q254,132 246,132 L14,132 Q6,132 6,124 L6,26 Q6,18 14,18 Z',
            stroke: '#dc2626',
            fill: '#fef2f2',
            strokeWidth: 3,
          },
          {
            d: 'M42,54 L218,54 M42,82 L188,82 M42,106 L154,106',
            stroke: '#991b1b',
            fill: 'none',
            strokeWidth: 3,
          },
        ],
      };
      createdAssets.push(cardAsset);
      const cW = Math.round(cw * 0.56);
      const cH = Math.round(cW * (150 / 260));
      elements.push({
        id: `el-review-${sceneId}`,
        sceneId,
        kind: 'procedural',
        name: cardAsset.name,
        x: Math.round((cw - cW) / 2),
        y: Math.round(isPortrait ? ch * 0.3 : ch * 0.28),
        width: cW,
        height: cH,
        rotation: 0,
        opacity: 1,
        zIndex: 2,
        startTime: Number(tCursor.toFixed(2)),
        drawDuration: 1.2,
        holdDuration: sceneDuration,
        eraseDuration: 0,
        toolStyle,
        handStyle,
        drawDirection: 'normal',
        strokeColor: '#dc2626',
        fillColor: '#fef2f2',
        strokeWidth: 3,
        roughness: 0,
        svgViewBox: cardAsset.viewBox,
        paths: cardAsset.paths,
        assetId: cardAsset.id,
      });
    }
  }

  void containsDevanagari(headline);
  return { elements, createdAssets, matchedOnlineCount, proceduralCount };
}

/**
 * Legacy-compatible single-plan builder preserved for direct unit callers.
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

  let tCursor = 0.25;
  if (plan.backdropAsset) {
    const bw = Math.round(cw * 0.88);
    const bh = Math.round(
      Math.min(
        ch * (isPortrait ? 0.32 : 0.54),
        bw * ((plan.backdropAsset.viewBox.height || 160) / (plan.backdropAsset.viewBox.width || 300))
      )
    );
    elements.push({
      id: `el-bg-${sceneId}`,
      sceneId,
      kind: 'procedural',
      name: plan.backdropAsset.name,
      x: Math.round((cw - bw) / 2),
      y: Math.round(isPortrait ? ch * 0.24 : ch * 0.24),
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
    tCursor += 0.7;
  }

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
  const pY = Math.round(isPortrait ? ch * 0.26 : ch * 0.26);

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

  if (plan.secondaryAsset) {
    const sStart = Number((tCursor + Math.min(1.2, sceneDuration * 0.25)).toFixed(2));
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

  return elements;
}
