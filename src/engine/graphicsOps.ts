import type {
  AspectRatioPreset,
  CanvasElement,
  EasingCurveType,
  WhiteboardProject,
  WhiteboardScene,
} from '../types/studio';

export function evaluateEasing(
  tIn: number,
  easing: EasingCurveType = 'linear',
  bezier: [number, number, number, number] = [0.25, 0.1, 0.25, 1]
): number {
  const t = Math.max(0, Math.min(1, tIn));
  switch (easing) {
    case 'ease-in':
      return t * t * t;
    case 'ease-out':
      return 1 - Math.pow(1 - t, 3);
    case 'ease-in-out':
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    case 'spring': {
      const c4 = (2 * Math.PI) / 3;
      return t === 0 || t === 1
        ? t
        : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
    }
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (t < 1 / d1) return n1 * t * t;
      if (t < 2 / d1) {
        const u = t - 1.5 / d1;
        return n1 * u * u + 0.75;
      }
      if (t < 2.5 / d1) {
        const u = t - 2.25 / d1;
        return n1 * u * u + 0.9375;
      }
      const u = t - 2.625 / d1;
      return n1 * u * u + 0.984375;
    }
    case 'cubic-bezier': {
      const [, y1, , y2] = bezier;
      const mt = 1 - t;
      return 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t;
    }
    case 'linear':
    default:
      return t;
  }
}

export function getDimensionsForAspect(
  ratio: AspectRatioPreset,
  customW = 1280,
  customH = 720
): { width: number; height: number } {
  switch (ratio) {
    case '16:9':
      return { width: 1280, height: 720 };
    case '9:16':
      return { width: 720, height: 1280 };
    case '1:1':
      return { width: 1080, height: 1080 };
    case '4:5':
      return { width: 1080, height: 1350 };
    case '4:3':
      return { width: 1280, height: 960 };
    case 'custom':
      return {
        width: Math.max(320, Math.round(customW / 2) * 2),
        height: Math.max(320, Math.round(customH / 2) * 2),
      };
  }
}

/**
 * Smart Reframe: Proportionally scales and recenters every element across all scenes
 * when changing canvas dimensions or aspect ratios (e.g., 16:9 -> 9:16 or 4:5).
 */
export function smartReframeProject(
  project: WhiteboardProject,
  newRatio: AspectRatioPreset,
  targetWidth: number,
  targetHeight: number
): WhiteboardProject {
  const isPortraitTarget = targetHeight > targetWidth;
  const safeW = targetWidth * (isPortraitTarget ? 0.88 : 0.84);
  const safeH = targetHeight * (isPortraitTarget ? 0.66 : 0.78);
  const safeLeft = (targetWidth - safeW) / 2;
  const safeTop = isPortraitTarget ? targetHeight * 0.14 : (targetHeight - safeH) / 2;

  return {
    ...project,
    aspectRatio: newRatio,
    canvasWidth: targetWidth,
    canvasHeight: targetHeight,
    updatedAt: Date.now(),
    scenes: project.scenes.map((sc) => {
      if (sc.elements.length === 0) return sc;
      const minX = Math.min(...sc.elements.map((e) => e.x));
      const minY = Math.min(...sc.elements.map((e) => e.y));
      const maxX = Math.max(...sc.elements.map((e) => e.x + Math.max(24, e.width)));
      const maxY = Math.max(...sc.elements.map((e) => e.y + Math.max(24, e.height)));
      const contentW = Math.max(120, maxX - minX);
      const contentH = Math.max(120, maxY - minY);

      const fitScale = Math.min(safeW / contentW, safeH / contentH);
      const scaledW = contentW * fitScale;
      const scaledH = contentH * fitScale;
      const originX = safeLeft + (safeW - scaledW) / 2;
      const originY = safeTop + (safeH - scaledH) / 2;

      return {
        ...sc,
        elements: sc.elements.map((el) => {
          const nextW = Math.max(28, Math.round(el.width * fitScale));
          const nextH = Math.max(28, Math.round(el.height * fitScale));
          const nextX = Math.round((el.x - minX) * fitScale + originX);
          const nextY = Math.round((el.y - minY) * fitScale + originY);
          const nextFontSize = el.fontSize
            ? Math.max(isPortraitTarget ? 28 : 26, Math.min(96, Math.round(el.fontSize * fitScale)))
            : el.fontSize;
          return {
            ...el,
            x: nextX,
            y: nextY,
            width: nextW,
            height: nextH,
            fontSize: nextFontSize,
            keyframes: el.keyframes?.map((kf) => ({
              ...kf,
              x: kf.x !== undefined ? Math.round((kf.x - minX) * fitScale + originX) : undefined,
              y: kf.y !== undefined ? Math.round((kf.y - minY) * fitScale + originY) : undefined,
            })),
          };
        }),
      };
    }),
  };
}

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export function alignElementsInScene(
  scene: WhiteboardScene,
  targetIds: string[],
  mode: AlignMode,
  canvasWidth: number,
  canvasHeight: number
): WhiteboardScene {
  const targets = scene.elements.filter((e) => targetIds.includes(e.id) && !e.locked);
  if (targets.length === 0) return scene;

  // If single element selected, align relative to canvas; if multiple, align relative to selection bounds
  const single = targets.length === 1;
  const minX = single ? 0 : Math.min(...targets.map((e) => e.x));
  const maxX = single ? canvasWidth : Math.max(...targets.map((e) => e.x + e.width));
  const minY = single ? 0 : Math.min(...targets.map((e) => e.y));
  const maxY = single ? canvasHeight : Math.max(...targets.map((e) => e.y + e.height));
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  return {
    ...scene,
    elements: scene.elements.map((el) => {
      if (!targetIds.includes(el.id) || el.locked) return el;
      switch (mode) {
        case 'left':
          return { ...el, x: Math.round(minX) };
        case 'center':
          return { ...el, x: Math.round(midX - el.width / 2) };
        case 'right':
          return { ...el, x: Math.round(maxX - el.width) };
        case 'top':
          return { ...el, y: Math.round(minY) };
        case 'middle':
          return { ...el, y: Math.round(midY - el.height / 2) };
        case 'bottom':
          return { ...el, y: Math.round(maxY - el.height) };
      }
    }),
  };
}

export function distributeElementsInScene(
  scene: WhiteboardScene,
  targetIds: string[],
  axis: 'horizontal' | 'vertical'
): WhiteboardScene {
  const targets = scene.elements
    .filter((e) => targetIds.includes(e.id) && !e.locked)
    .sort((a, b) => (axis === 'horizontal' ? a.x - b.x : a.y - b.y));
  if (targets.length < 3) return scene;

  const first = targets[0];
  const last = targets[targets.length - 1];
  const updates = new Map<string, Partial<CanvasElement>>();

  if (axis === 'horizontal') {
    const totalElW = targets.reduce((s, e) => s + e.width, 0);
    const totalSpan = last.x + last.width - first.x;
    const gap = (totalSpan - totalElW) / (targets.length - 1);
    let cursor = first.x;
    for (const el of targets) {
      updates.set(el.id, { x: Math.round(cursor) });
      cursor += el.width + gap;
    }
  } else {
    const totalElH = targets.reduce((s, e) => s + e.height, 0);
    const totalSpan = last.y + last.height - first.y;
    const gap = (totalSpan - totalElH) / (targets.length - 1);
    let cursor = first.y;
    for (const el of targets) {
      updates.set(el.id, { y: Math.round(cursor) });
      cursor += el.height + gap;
    }
  }

  return {
    ...scene,
    elements: scene.elements.map((el) => (updates.has(el.id) ? { ...el, ...updates.get(el.id) } : el)),
  };
}

export type AnimationPresetId =
  | 'typewriter-marker'
  | 'bounce-pop'
  | 'slide-sketch'
  | 'dramatic-zoom'
  | 'pulse-highlight'
  | 'chalk-reveal';

export function buildAnimationPresetPatch(
  preset: AnimationPresetId,
  el: CanvasElement
): Partial<CanvasElement> {
  switch (preset) {
    case 'bounce-pop':
      return {
        animationPreset: preset,
        drawDuration: 1.2,
        keyframes: [
          { timeOffset: 0, scale: 0.2, opacity: 0.1, easing: 'bounce' },
          { timeOffset: 0.8, scale: 1.08, opacity: 1, easing: 'bounce' },
          { timeOffset: 1.2, scale: 1.0, opacity: 1, easing: 'ease-out' },
        ],
      };
    case 'slide-sketch':
      return {
        animationPreset: preset,
        drawDuration: 2.0,
        keyframes: [
          { timeOffset: 0, x: Math.max(0, el.x - 120), opacity: 0.2, easing: 'ease-out' },
          { timeOffset: 1.0, x: el.x, opacity: 1, easing: 'ease-out' },
        ],
      };
    case 'dramatic-zoom':
      return {
        animationPreset: preset,
        keyframes: [
          { timeOffset: 0, scale: 0.65, rotation: -6, opacity: 0.3, easing: 'ease-in-out' },
          { timeOffset: 1.4, scale: 1.05, rotation: 0, opacity: 1, easing: 'ease-out' },
          { timeOffset: 2.4, scale: 1.0, rotation: 0, opacity: 1, easing: 'linear' },
        ],
      };
    case 'pulse-highlight':
      return {
        animationPreset: preset,
        loopMode: 'pingpong',
        loopCount: 3,
        keyframes: [
          { timeOffset: 0, scale: 1.0, easing: 'ease-in-out' },
          { timeOffset: 0.7, scale: 1.08, easing: 'ease-in-out' },
        ],
      };
    case 'chalk-reveal':
      return {
        animationPreset: preset,
        toolStyle: 'chalk',
        handStyle: 'right-chalk-hand',
        roughness: 0.8,
        drawDuration: 2.4,
      };
    case 'typewriter-marker':
    default:
      return {
        animationPreset: 'typewriter-marker',
        toolStyle: 'black-marker',
        textRevealMode: 'letter',
        drawDuration: 2.2,
      };
  }
}
