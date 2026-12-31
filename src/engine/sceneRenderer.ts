import type {
  BoardBackgroundType,
  CanvasElement,
  ClipMaskShape,
  VectorPathData,
  WhiteboardProject,
  WhiteboardScene,
} from '../types/studio';
import { drawAnimatedHand } from './handRenderer';
import {
  convertPathWithRoughJs,
  flattenSvgPath,
  getPointAtDistance,
  getToolStyleConfig,
  type FlattenedPath,
} from './svgPathEngine';
import { evaluateEasing } from './graphicsOps';
import { segmentGraphemes } from '../services/fonts';

// Cache flattened paths per element signature so playback & export run at 60fps smoothly
const pathCache = new Map<
  string,
  {
    paths: VectorPathData[];
    flattened: FlattenedPath[];
    totalLength: number;
  }
>();

// Cache raster ImageBitmap/HTMLImageElement so imported images paint synchronously in Canvas
const rasterCache = new Map<string, HTMLImageElement>();

function getOrLoadRasterImage(dataUrl: string): HTMLImageElement | null {
  if (!dataUrl || typeof Image === 'undefined') return null;
  let img = rasterCache.get(dataUrl);
  if (!img) {
    img = new Image();
    img.src = dataUrl;
    rasterCache.set(dataUrl, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function getPreparedElementPaths(el: CanvasElement): {
  paths: VectorPathData[];
  flattened: FlattenedPath[];
  totalLength: number;
} {
  const rawPaths = el.paths ?? [];
  const styleCfg = getToolStyleConfig(el.toolStyle);
  const effRoughness = Math.max(0, (el.roughness ?? 0) + styleCfg.roughnessBoost);
  const cacheKey = `${el.id}:${el.strokeColor}:${el.fillColor}:${effRoughness.toFixed(2)}:${rawPaths.map((p) => p.d).join('|')}`;
  const cached = pathCache.get(cacheKey);
  if (cached) return cached;

  const paths = effRoughness > 0.05 ? convertPathWithRoughJs(rawPaths, effRoughness, 42) : rawPaths;
  const flattened = paths.map((p) => flattenSvgPath(p.d, 14));
  const totalLength = flattened.reduce((acc, f) => acc + f.totalLength, 0);

  if (pathCache.size > 400) {
    const firstKey = pathCache.keys().next().value;
    if (firstKey) pathCache.delete(firstKey);
  }
  const entry = { paths, flattened, totalLength };
  pathCache.set(cacheKey, entry);
  return entry;
}

export function clearRenderCaches(): void {
  pathCache.clear();
  rasterCache.clear();
}

export function drawBoardBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  bgType: BoardBackgroundType,
  customColor: string,
  editorMode = false
): void {
  ctx.save();
  if (bgType === 'transparent') {
    ctx.clearRect(0, 0, w, h);
    if (editorMode) {
      // Subtle checkerboard indicator only in interactive editor preview
      const sz = 24;
      for (let y = 0; y < h; y += sz) {
        for (let x = 0; x < w; x += sz) {
          ctx.fillStyle = ((x / sz + y / sz) | 0) % 2 === 0 ? '#f1f5f9' : '#e2e8f0';
          ctx.fillRect(x, y, sz, sz);
        }
      }
    }
    ctx.restore();
    return;
  }

  if (bgType === 'blackboard') {
    ctx.fillStyle = '#16241d';
    ctx.fillRect(0, 0, w, h);
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.4, 20, w * 0.5, h * 0.5, w * 0.8);
    grad.addColorStop(0, 'rgba(255,255,255,0.05)');
    grad.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else if (bgType === 'notebook') {
    ctx.fillStyle = '#fffdf7';
    ctx.fillRect(0, 0, w, h);
    const lineGap = Math.max(24, Math.round(h / 18));
    ctx.strokeStyle = '#dbeafe';
    ctx.lineWidth = Math.max(1, w / 900);
    for (let y = lineGap * 2; y < h; y += lineGap) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    const marginX = Math.round(w * 0.08);
    ctx.strokeStyle = '#fca5a5';
    ctx.lineWidth = Math.max(1.5, w / 640);
    ctx.beginPath();
    ctx.moveTo(marginX, 0);
    ctx.lineTo(marginX, h);
    ctx.stroke();
  } else if (bgType === 'grid') {
    ctx.fillStyle = '#fcfcfd';
    ctx.fillRect(0, 0, w, h);
    const step = Math.max(24, Math.round(w / 32));
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  } else if (bgType === 'kraft') {
    ctx.fillStyle = '#f3e8d2';
    ctx.fillRect(0, 0, w, h);
  } else if (bgType === 'custom') {
    ctx.fillStyle = customColor || '#ffffff';
    ctx.fillRect(0, 0, w, h);
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function interpolateKeyframes(el: CanvasElement, relTime: number) {
  let x = el.x;
  let y = el.y;
  let scaleX = 1;
  let scaleY = 1;
  let rotation = el.rotation;
  let opacity = el.opacity;

  // Motion path evaluation overrides (x, y) smoothly along SVG curve
  if (el.motionPath && el.motionPath.trim()) {
    const flat = flattenSvgPath(el.motionPath, 16);
    if (flat.totalLength > 0) {
      const dur = Math.max(0.5, el.drawDuration + el.holdDuration * 0.5);
      const mp = Math.max(0, Math.min(1, relTime / dur));
      const pt = getPointAtDistance(flat, mp * flat.totalLength);
      if (pt) {
        x = pt.x - el.width / 2;
        y = pt.y - el.height / 2;
      }
    }
  }

  const kfs = el.keyframes;
  if (!kfs || kfs.length === 0) return { x, y, scaleX, scaleY, rotation, opacity };

  const sorted = [...kfs].sort((a, b) => a.timeOffset - b.timeOffset);
  if (relTime <= sorted[0].timeOffset) {
    const k = sorted[0];
    return {
      x: k.x ?? x,
      y: k.y ?? y,
      scaleX: k.scaleX ?? k.scale ?? scaleX,
      scaleY: k.scaleY ?? k.scale ?? scaleY,
      rotation: k.rotation ?? rotation,
      opacity: k.opacity ?? opacity,
    };
  }
  const last = sorted[sorted.length - 1];
  if (relTime >= last.timeOffset) {
    return {
      x: last.x ?? x,
      y: last.y ?? y,
      scaleX: last.scaleX ?? last.scale ?? scaleX,
      scaleY: last.scaleY ?? last.scale ?? scaleY,
      rotation: last.rotation ?? rotation,
      opacity: last.opacity ?? opacity,
    };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (relTime >= a.timeOffset && relTime <= b.timeOffset) {
      const span = b.timeOffset - a.timeOffset || 1;
      const rawT = (relTime - a.timeOffset) / span;
      const t = evaluateEasing(rawT, b.easing ?? a.easing ?? 'linear', b.bezier ?? a.bezier);
      const ax = a.x ?? x;
      const ay = a.y ?? y;
      const asx = a.scaleX ?? a.scale ?? scaleX;
      const asy = a.scaleY ?? a.scale ?? scaleY;
      const ar = a.rotation ?? rotation;
      const ao = a.opacity ?? opacity;
      return {
        x: ax + ((b.x ?? ax) - ax) * t,
        y: ay + ((b.y ?? ay) - ay) * t,
        scaleX: asx + ((b.scaleX ?? b.scale ?? asx) - asx) * t,
        scaleY: asy + ((b.scaleY ?? b.scale ?? asy) - asy) * t,
        rotation: ar + ((b.rotation ?? ar) - ar) * t,
        opacity: ao + ((b.opacity ?? ao) - ao) * t,
      };
    }
  }
  return { x, y, scaleX, scaleY, rotation, opacity };
}

function applyClipMask(ctx: CanvasRenderingContext2D, mask: ClipMaskShape | undefined, w: number, h: number) {
  if (!mask || mask === 'none') return;
  ctx.beginPath();
  if (mask === 'circle') {
    ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  } else if (mask === 'rounded-rect') {
    ctx.roundRect(0, 0, w, h, Math.min(w, h) * 0.16);
  } else if (mask === 'diamond') {
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w, h / 2);
    ctx.lineTo(w / 2, h);
    ctx.lineTo(0, h / 2);
    ctx.closePath();
  } else if (mask === 'star') {
    const cx = w / 2;
    const cy = h / 2;
    const outer = Math.min(w, h) / 2;
    const inner = outer * 0.44;
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = cx + Math.cos(ang) * r;
      const py = cy + Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
  ctx.clip();
}

export interface SubtitleCueRenderInput {
  id?: string;
  text: string;
  startTime: number;
  endTime: number;
  currentTime: number;
  x?: number;
  y?: number;
  fontSize?: number;
  fontFamily?: string;
  color?: string;
  bgColor?: string;
  highlightColor?: string;
  boxStyle?: 'pill' | 'card' | 'outline' | 'minimal';
}

export interface SceneRenderResult {
  activeHandTip?: {
    x: number;
    y: number;
    angle: number;
    element: CanvasElement;
  };
}

export function renderSceneAtTime(
  ctx: CanvasRenderingContext2D,
  scene: WhiteboardScene,
  sceneTime: number,
  canonicalWidth: number,
  canonicalHeight: number,
  options?: {
    selectedElementId?: string | null;
    selectedElementIds?: string[];
    selectedSubtitleId?: string | null;
    showSubtitles?: string;
    subtitleCue?: SubtitleCueRenderInput;
    showSelectionBox?: boolean;
    editorMode?: boolean;
    projectOverlays?: WhiteboardProject;
  }
): SceneRenderResult {
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  const sx = cw / canonicalWidth;
  const sy = ch / canonicalHeight;

  ctx.save();
  let sceneAlpha = 1;
  let slideOffsetY = 0;
  let zoomScale = 1;
  let clipRect: [number, number, number, number] | null = null;
  let eraseSweepProgress: number | null = null;

  if (scene.transitionIn !== 'none' && sceneTime < scene.transitionDuration && scene.transitionDuration > 0) {
    const tp = Math.max(0, Math.min(1, sceneTime / scene.transitionDuration));
    if (scene.transitionIn === 'fade' || scene.transitionIn === 'dissolve') sceneAlpha = tp;
    if (scene.transitionIn === 'wipe-left') clipRect = [0, 0, cw * tp, ch];
    if (scene.transitionIn === 'wipe-right') clipRect = [cw * (1 - tp), 0, cw * tp, ch];
    if (scene.transitionIn === 'erase-sweep') {
      clipRect = [0, 0, cw * tp, ch];
      eraseSweepProgress = tp;
    }
    if (scene.transitionIn === 'slide-up') slideOffsetY = (1 - tp) * ch * 0.2;
    if (scene.transitionIn === 'zoom-in') zoomScale = 0.72 + 0.28 * tp;
  }

  if (clipRect) {
    ctx.beginPath();
    ctx.rect(clipRect[0], clipRect[1], clipRect[2], clipRect[3]);
    ctx.clip();
  }
  ctx.globalAlpha = sceneAlpha;
  if (scene.effect && scene.effect !== 'none') {
    if (scene.effect === 'ink-contrast') ctx.filter = 'contrast(1.42) saturate(1.1)';
    else if (scene.effect === 'sepia-vintage') ctx.filter = 'sepia(0.85) contrast(1.06)';
    else if (scene.effect === 'grayscale') ctx.filter = 'grayscale(1)';
    else if (scene.effect === 'soft-glow') ctx.filter = 'brightness(1.06) saturate(1.15)';
    else if (scene.effect === 'chalk-grain') ctx.filter = 'contrast(1.18) brightness(1.04)';
  }
  if (zoomScale !== 1) {
    ctx.translate(cw / 2, ch / 2);
    ctx.scale(zoomScale, zoomScale);
    ctx.translate(-cw / 2, -ch / 2);
  }
  ctx.translate(0, slideOffsetY);

  drawBoardBackground(
    ctx,
    cw,
    ch,
    scene.backgroundType,
    scene.backgroundColor,
    options?.editorMode ?? false
  );

  // Optional editor grid overlay
  const proj = options?.projectOverlays;
  if (options?.editorMode && proj?.snapToGrid) {
    const step = Math.max(16, proj.gridSize ?? 32);
    ctx.save();
    ctx.strokeStyle = 'rgba(2, 132, 199, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x < canonicalWidth; x += step) {
      ctx.beginPath();
      ctx.moveTo(x * sx, 0);
      ctx.lineTo(x * sx, ch);
      ctx.stroke();
    }
    for (let y = 0; y < canonicalHeight; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y * sy);
      ctx.lineTo(cw, y * sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  const sortedElements = [...scene.elements]
    .filter((el) => el.visible !== false)
    .sort((a, b) => a.zIndex - b.zIndex);

  let activeHand: SceneRenderResult['activeHandTip'];
  const selectedIds = new Set<string>(options?.selectedElementIds ?? []);
  if (options?.selectedElementId) selectedIds.add(options.selectedElementId);

  for (const el of sortedElements) {
    const rawRel = sceneTime - el.startTime;
    if (rawRel < 0) continue;

    // Time remapping & loop support
    const speed = el.timeRemap && el.timeRemap > 0 ? el.timeRemap : 1;
    let relTime = rawRel * speed;
    const cycleDur = Math.max(0.4, el.drawDuration + el.holdDuration);
    if (el.loopMode && el.loopMode !== 'none' && el.keyframes && el.keyframes.length >= 2) {
      const kfSpan = Math.max(0.3, el.keyframes[el.keyframes.length - 1].timeOffset);
      const maxCycles = el.loopCount ?? 99;
      const cycleIdx = Math.floor(relTime / kfSpan);
      if (cycleIdx < maxCycles) {
        const mod = relTime % kfSpan;
        relTime = el.loopMode === 'pingpong' && cycleIdx % 2 === 1 ? kfSpan - mod : mod;
      }
    }

    const totalVisible = el.drawDuration + el.holdDuration + el.eraseDuration;
    if (el.holdDuration > 0 && el.eraseDuration > 0 && rawRel > totalVisible) continue;

    let drawProgress = 1;
    let eraseProgress = 0;
    if (el.drawDuration > 0) {
      const ratio = (rawRel * speed) / el.drawDuration;
      drawProgress = Math.max(rawRel >= 0 ? 0.06 : 0, Math.min(1, ratio));
    }
    if (el.eraseDuration > 0 && rawRel > el.drawDuration + el.holdDuration) {
      eraseProgress = Math.max(
        0,
        Math.min(1, (rawRel - el.drawDuration - el.holdDuration) / el.eraseDuration)
      );
    }

    if (drawProgress <= 0 && cycleDur > 0) continue;

    const kf = interpolateKeyframes(el, relTime);
    const toolCfg = getToolStyleConfig(el.toolStyle);

    ctx.save();
    ctx.scale(sx, sy);
    ctx.globalAlpha *= Math.max(0, Math.min(1, kf.opacity * toolCfg.alpha));
    if (el.blendMode && el.blendMode !== 'source-over') {
      ctx.globalCompositeOperation = el.blendMode;
    }
    if (el.effect && el.effect !== 'none') {
      if (el.effect === 'ink-contrast') ctx.filter = 'contrast(1.45)';
      else if (el.effect === 'sepia-vintage') ctx.filter = 'sepia(0.85) contrast(1.08)';
      else if (el.effect === 'grayscale') ctx.filter = 'grayscale(1)';
      else if (el.effect === 'soft-glow') ctx.filter = 'drop-shadow(0 0 8px rgba(56,189,248,0.65))';
      else if (el.effect === 'chalk-grain') ctx.filter = 'contrast(1.15) brightness(1.08)';
    }

    const cx = kf.x + el.width / 2;
    const cy = kf.y + el.height / 2;
    ctx.translate(cx, cy);
    ctx.rotate((kf.rotation * Math.PI) / 180);
    ctx.scale((el.flipX ? -1 : 1) * kf.scaleX, (el.flipY ? -1 : 1) * kf.scaleY);
    ctx.translate(-el.width / 2, -el.height / 2);

    ctx.save();
    if (el.crop) {
      ctx.beginPath();
      ctx.rect(
        el.crop.x * el.width,
        el.crop.y * el.height,
        el.crop.width * el.width,
        el.crop.height * el.height
      );
      ctx.clip();
    }
    applyClipMask(ctx, el.clipMask, el.width, el.height);

    if (el.kind === 'text') {
      const tip = renderTextElement(ctx, el, drawProgress, eraseProgress);
      if (tip && drawProgress > 0 && drawProgress < 1 && el.handStyle !== 'none') {
        activeHand = {
          x: (kf.x + tip.x) * sx,
          y: (kf.y + tip.y) * sy,
          angle: 0,
          element: el,
        };
      }
    } else if (el.kind === 'raster' && el.rasterDataUrl) {
      const tip = renderRasterElement(ctx, el, drawProgress, eraseProgress);
      if (tip && drawProgress > 0 && drawProgress < 1 && el.handStyle !== 'none') {
        activeHand = {
          x: (kf.x + tip.x) * sx,
          y: (kf.y + tip.y) * sy,
          angle: -0.2,
          element: el,
        };
      }
    } else {
      const tip = renderVectorElement(ctx, el, drawProgress, eraseProgress);
      if (tip && drawProgress > 0 && drawProgress < 1 && el.handStyle !== 'none') {
        const rad = (kf.rotation * Math.PI) / 180;
        const rx = tip.x - el.width / 2;
        const ry = tip.y - el.height / 2;
        const worldX = cx + (rx * Math.cos(rad) - ry * Math.sin(rad)) * kf.scaleX;
        const worldY = cy + (rx * Math.sin(rad) + ry * Math.cos(rad)) * kf.scaleY;
        activeHand = {
          x: worldX * sx,
          y: worldY * sy,
          angle: tip.angle + rad,
          element: el,
        };
      }
    }
    ctx.restore();

    // Editor selection highlight + corner handles
    if (options?.showSelectionBox && selectedIds.has(el.id)) {
      ctx.save();
      ctx.strokeStyle = el.locked ? '#d97706' : '#0284c7';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(-6, -6, el.width + 12, el.height + 12);
      ctx.setLineDash([]);
      ctx.fillStyle = el.locked ? '#d97706' : '#0284c7';
      const corners = [
        [-6, -6],
        [el.width + 6, -6],
        [el.width + 6, el.height + 6],
        [-6, el.height + 6],
      ];
      for (const [hx, hy] of corners) {
        ctx.fillRect(hx - 5, hy - 5, 10, 10);
      }
      // Rotation knob above center
      ctx.beginPath();
      ctx.moveTo(el.width / 2, -6);
      ctx.lineTo(el.width / 2, -24);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(el.width / 2, -26, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  ctx.filter = 'none';

  if (scene.effect && scene.effect !== 'none') {
    if (scene.effect === 'vignette') {
      const vg = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.28, cw / 2, ch / 2, Math.max(cw, ch) * 0.72);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.45)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, cw, ch);
    } else if (scene.effect === 'sepia-vintage') {
      ctx.fillStyle = 'rgba(180, 120, 40, 0.14)';
      ctx.fillRect(0, 0, cw, ch);
    } else if (scene.effect === 'soft-glow') {
      const glow = ctx.createRadialGradient(cw / 2, ch / 2, 10, cw / 2, ch / 2, Math.max(cw, ch) * 0.65);
      glow.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
      glow.addColorStop(1, 'rgba(56, 189, 248, 0.08)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, cw, ch);
    } else if (scene.effect === 'chalk-grain') {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      for (let gx = 12; gx < cw; gx += 38) {
        for (let gy = 14; gy < ch; gy += 34) {
          if (((gx * 13 + gy * 7) % 11) < 3) ctx.fillRect(gx, gy, 2, 2);
        }
      }
      ctx.restore();
    }
  }

  // Board Eraser Sweep bar transition
  if (eraseSweepProgress !== null && eraseSweepProgress > 0 && eraseSweepProgress < 1) {
    const sweepX = cw * eraseSweepProgress;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.fillRect(sweepX - 8, 0, 10, ch);
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(Math.max(0, sweepX - 18), ch * 0.35, 22, ch * 0.3, 6);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(Math.max(0, sweepX - 6), ch * 0.36, 8, ch * 0.28);
    ctx.restore();
  }

  // Hand overlay
  if (activeHand) {
    drawAnimatedHand({
      ctx,
      tipX: activeHand.x,
      tipY: activeHand.y,
      angleRad: activeHand.angle,
      handStyle: activeHand.element.handStyle,
      toolStyle: activeHand.element.toolStyle,
      strokeColor: activeHand.element.strokeColor,
      timeSec: sceneTime,
    });
  }

  // Editor Guides, Safe Areas, and Rulers
  if (options?.editorMode && proj) {
    renderEditorWorkspaceOverlays(ctx, cw, ch, sx, sy, canonicalWidth, canonicalHeight, proj);
  }

  // Animated Subtitle / Caption overlay
  if (options?.subtitleCue?.text || options?.showSubtitles) {
    const cue = options.subtitleCue ?? {
      text: options.showSubtitles!,
      startTime: 0,
      endTime: Math.max(1, scene.duration),
      currentTime: sceneTime,
    };
    const isSubSelected = Boolean(
      options?.showSelectionBox && cue.id && options?.selectedSubtitleId === cue.id
    );
    renderSubtitleOverlay(ctx, cw, ch, cue, sx, isSubSelected);
  }

  ctx.restore();
  return { activeHandTip: activeHand };
}

function renderEditorWorkspaceOverlays(
  ctx: CanvasRenderingContext2D,
  cw: number,
  ch: number,
  sx: number,
  sy: number,
  canonW: number,
  canonH: number,
  proj: WhiteboardProject
) {
  // Custom guides
  if (proj.guides?.length) {
    ctx.save();
    ctx.strokeStyle = '#06b6d4';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([5, 3]);
    for (const g of proj.guides) {
      ctx.beginPath();
      if (g.axis === 'x') {
        ctx.moveTo(g.position * sx, 0);
        ctx.lineTo(g.position * sx, ch);
      } else {
        ctx.moveTo(0, g.position * sy);
        ctx.lineTo(cw, g.position * sy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Safe Areas (Action Safe 95%, Title Safe 90%)
  if (proj.showSafeAreas) {
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cw * 0.05, ch * 0.05, cw * 0.9, ch * 0.9);
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.65)';
    ctx.strokeRect(cw * 0.1, ch * 0.1, cw * 0.8, ch * 0.8);
    ctx.restore();
  }

  // Rulers along top & left
  if (proj.showRulers) {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(0, 0, cw, 18);
    ctx.fillRect(0, 0, 22, ch);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '10px monospace';
    for (let x = 0; x <= canonW; x += 200) {
      const px = x * sx;
      ctx.fillRect(px, 12, 1, 6);
      if (x > 0) ctx.fillText(String(x), px + 2, 11);
    }
    for (let y = 0; y <= canonH; y += 200) {
      const py = y * sy;
      ctx.fillRect(16, py, 6, 1);
      if (y > 0) ctx.fillText(String(y), 2, py + 10);
    }
    ctx.restore();
  }
}

function renderRasterElement(
  ctx: CanvasRenderingContext2D,
  el: CanvasElement,
  drawProgress: number,
  eraseProgress: number
): { x: number; y: number } | null {
  const img = el.rasterDataUrl ? getOrLoadRasterImage(el.rasterDataUrl) : null;
  ctx.save();
  if (eraseProgress > 0) ctx.globalAlpha *= 1 - eraseProgress;

  // Progressive diagonal/horizontal hand reveal wipe
  if (drawProgress < 0.999) {
    ctx.beginPath();
    ctx.rect(0, 0, el.width * drawProgress, el.height);
    ctx.clip();
  }

  if (img) {
    if (el.crop && (el.crop.x > 0 || el.crop.y > 0 || el.crop.width < 1 || el.crop.height < 1)) {
      const iw = img.naturalWidth || img.width || el.width;
      const ih = img.naturalHeight || img.height || el.height;
      const sxCrop = Math.max(0, Math.min(0.9, el.crop.x)) * iw;
      const syCrop = Math.max(0, Math.min(0.9, el.crop.y)) * ih;
      const swCrop = Math.max(0.1, Math.min(1 - el.crop.x, el.crop.width)) * iw;
      const shCrop = Math.max(0.1, Math.min(1 - el.crop.y, el.crop.height)) * ih;
      ctx.drawImage(img, sxCrop, syCrop, swCrop, shCrop, 0, 0, el.width, el.height);
    } else {
      ctx.drawImage(img, 0, 0, el.width, el.height);
    }
  } else {
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, el.width, el.height);
    ctx.strokeStyle = '#64748b';
    ctx.strokeRect(0, 0, el.width, el.height);
  }
  ctx.restore();

  if (drawProgress < 0.999) {
    return {
      x: el.width * drawProgress,
      y: el.height * (0.3 + 0.4 * Math.abs(Math.sin(drawProgress * Math.PI * 6))),
    };
  }
  return null;
}

function renderVectorElement(
  ctx: CanvasRenderingContext2D,
  el: CanvasElement,
  drawProgress: number,
  eraseProgress: number
): { x: number; y: number; angle: number } | null {
  const prepared = getPreparedElementPaths(el);
  if (prepared.paths.length === 0) return null;

  const vb = el.svgViewBox ?? { width: 100, height: 100 };
  const scaleX = el.width / (vb.width || 100);
  const scaleY = el.height / (vb.height || 100);
  const toolCfg = getToolStyleConfig(el.toolStyle);

  ctx.save();
  ctx.scale(scaleX, scaleY);

  if (eraseProgress > 0) {
    ctx.globalAlpha *= 1 - eraseProgress;
  }

  const targetTotalDist =
    el.drawDirection === 'reverse'
      ? prepared.totalLength * (1 - drawProgress)
      : prepared.totalLength * drawProgress;

  if (drawProgress > 0.82) {
    const fillAlpha = Math.min(1, (drawProgress - 0.82) / 0.18);
    ctx.save();
    ctx.globalAlpha *= fillAlpha;
    for (const p of prepared.paths) {
      const effectiveFill =
        p.fill && p.fill !== 'none'
          ? p.fill
          : el.fillColor && el.fillColor !== 'none' && el.fillColor !== 'transparent'
          ? el.fillColor
          : null;
      if (effectiveFill && typeof Path2D !== 'undefined') {
        ctx.fillStyle = effectiveFill;
        ctx.fill(new Path2D(p.d));
      }
    }
    ctx.restore();
  }

  let accumulated = 0;
  let tip: { x: number; y: number; angle: number } | null = null;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < prepared.paths.length; i++) {
    const p = prepared.paths[i];
    const flat = prepared.flattened[i];
    const strokeClr = p.stroke && p.stroke !== 'none' ? p.stroke : el.strokeColor;
    const baseW = (p.strokeWidth ?? el.strokeWidth ?? 3) * toolCfg.widthMultiplier;
    const normScale = (scaleX + scaleY) / 2 || 1;
    ctx.strokeStyle = strokeClr;
    ctx.lineWidth = Math.max(0.8, baseW / normScale);

    if (toolCfg.chalkDust) {
      ctx.setLineDash([4, 1.5]);
    } else {
      ctx.setLineDash([]);
    }

    if (flat.points.length === 0) continue;

    if (drawProgress >= 0.999) {
      drawFlattenedSubset(ctx, flat.points, flat.totalLength);
    } else if (el.drawDirection === 'reverse') {
      const remaining = Math.max(0, prepared.totalLength - targetTotalDist);
      if (accumulated < remaining) {
        const localTarget = Math.min(flat.totalLength, remaining - accumulated);
        drawFlattenedSubset(ctx, flat.points, localTarget);
        const pt = getPointAtDistance(flat, localTarget);
        if (pt) tip = { x: pt.x * scaleX, y: pt.y * scaleY, angle: pt.angle };
      }
    } else {
      if (accumulated < targetTotalDist) {
        const localTarget = Math.min(flat.totalLength, targetTotalDist - accumulated);
        drawFlattenedSubset(ctx, flat.points, localTarget);
        if (accumulated + flat.totalLength >= targetTotalDist) {
          const pt = getPointAtDistance(flat, localTarget);
          if (pt) tip = { x: pt.x * scaleX, y: pt.y * scaleY, angle: pt.angle };
        }
      }
    }
    accumulated += flat.totalLength;
  }

  ctx.restore();
  return tip;
}

function drawFlattenedSubset(
  ctx: CanvasRenderingContext2D,
  points: FlattenedPath['points'],
  maxDist: number
): void {
  if (points.length === 0) return;
  ctx.beginPath();
  let started = false;
  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (pt.dist > maxDist && i > 0) {
      const prev = points[i - 1];
      if (!pt.moveBreak && pt.dist > prev.dist) {
        const t = (maxDist - prev.dist) / (pt.dist - prev.dist);
        ctx.lineTo(prev.x + (pt.x - prev.x) * t, prev.y + (pt.y - prev.y) * t);
      }
      break;
    }
    if (!started || pt.moveBreak) {
      ctx.moveTo(pt.x, pt.y);
      started = true;
    } else {
      ctx.lineTo(pt.x, pt.y);
    }
  }
  ctx.stroke();
}

function renderTextElement(
  ctx: CanvasRenderingContext2D,
  el: CanvasElement,
  drawProgress: number,
  eraseProgress: number
): { x: number; y: number } | null {
  const text = el.text ?? '';
  if (!text.trim()) return null;

  const fontSize = el.fontSize ?? 42;
  const fontWeight = el.fontWeight ?? '400';
  const fontFamily = el.fontFamily ?? '"Kalam", "Noto Sans Devanagari", sans-serif';
  const lineHeight = fontSize * 1.32;

  ctx.save();
  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  ctx.fillStyle = el.strokeColor || '#0f172a';
  ctx.textBaseline = 'top';
  if (eraseProgress > 0) {
    ctx.globalAlpha *= 1 - eraseProgress;
  }

  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = `${current} ${words[i]}`;
      if (ctx.measureText(test).width <= el.width - 8) {
        current = test;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }

  const align = el.textAlign ?? 'left';
  const getLineX = (lineWidth: number) => {
    if (align === 'center') return Math.max(0, (el.width - lineWidth) / 2);
    if (align === 'right') return Math.max(0, el.width - lineWidth);
    return 0;
  };

  const drawLineStyled = (lineStr: string, lx: number, ly: number) => {
    ctx.save();
    if (el.textShadowBlur && el.textShadowBlur > 0) {
      ctx.shadowColor = el.textShadowColor || 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = el.textShadowBlur;
      ctx.shadowOffsetY = Math.max(1, Math.round(el.textShadowBlur * 0.25));
    }
    if (el.textOutlineWidth && el.textOutlineWidth > 0) {
      ctx.strokeStyle = el.textOutlineColor || '#ffffff';
      ctx.lineWidth = el.textOutlineWidth * 2;
      ctx.lineJoin = 'round';
      ctx.strokeText(lineStr, lx, ly);
    }
    ctx.fillText(lineStr, lx, ly);
    ctx.restore();
  };

  const mode = el.textRevealMode ?? 'letter';
  if (mode === 'fade') {
    ctx.globalAlpha *= drawProgress;
    lines.forEach((line, idx) => {
      const lw = ctx.measureText(line).width;
      drawLineStyled(line, getLineX(lw), idx * lineHeight);
    });
    ctx.restore();
    return null;
  }

  if (mode === 'line') {
    const totalLines = lines.length || 1;
    const exactLine = drawProgress * totalLines;
    let tip: { x: number; y: number } | null = null;
    lines.forEach((line, idx) => {
      const lineP = Math.max(0, Math.min(1, exactLine - idx));
      if (lineP <= 0) return;
      const lw = ctx.measureText(line).width;
      const lx = getLineX(lw);
      const ly = idx * lineHeight;
      ctx.save();
      ctx.beginPath();
      ctx.rect(lx - 4, ly - 4, lw * lineP + 8, lineHeight + 8);
      ctx.clip();
      drawLineStyled(line, lx, ly);
      ctx.restore();
      if (lineP > 0 && lineP < 1) {
        tip = { x: lx + lw * lineP, y: ly + fontSize * 0.65 };
      }
    });
    ctx.restore();
    return tip;
  }

  const lineUnits = lines.map((line) => {
    const units = mode === 'word' ? line.split(/(\s+)/) : segmentGraphemes(line);
    return { line, units };
  });
  const totalUnits = Math.max(
    1,
    lineUnits.reduce((sum, item) => sum + item.units.length, 0)
  );
  const revealedCount = drawProgress * totalUnits;

  let cursor = 0;
  let tip: { x: number; y: number } | null = null;

  lineUnits.forEach(({ line, units }, idx) => {
    const lineLen = units.length;
    const ly = idx * lineHeight;
    const fullW = ctx.measureText(line).width;
    const lx = getLineX(fullW);

    if (cursor >= revealedCount) {
      cursor += lineLen;
      return;
    }

    if (cursor + lineLen <= revealedCount) {
      drawLineStyled(line, lx, ly);
      cursor += lineLen;
      return;
    }

    const localFloat = revealedCount - cursor;
    const wholeUnits = Math.floor(localFloat);
    const frac = localFloat - wholeUnits;
    const prefix = units.slice(0, wholeUnits).join('');
    const nextUnit = units.slice(0, wholeUnits + 1).join('');
    const w0 = ctx.measureText(prefix).width;
    const w1 = ctx.measureText(nextUnit).width;
    const revealW = w0 + (w1 - w0) * frac;

    ctx.save();
    ctx.beginPath();
    ctx.rect(lx - 4, ly - 4, revealW + 6, lineHeight + 8);
    ctx.clip();
    drawLineStyled(line, lx, ly);
    ctx.restore();

    tip = { x: lx + revealW, y: ly + fontSize * 0.62 };
    cursor += lineLen;
  });

  ctx.restore();
  return tip;
}

export function computeSubtitleHitBox(
  canonW: number,
  canonH: number,
  cue: Pick<SubtitleCueRenderInput, 'text' | 'startTime' | 'endTime' | 'x' | 'y' | 'fontSize'>,
  currentTime: number
): { x: number; y: number; width: number; height: number } | null {
  const subtitle = cue.text.trim();
  if (!subtitle) return null;
  const fontSize = Math.max(16, cue.fontSize ?? Math.round(canonH * 0.038));
  const words = subtitle.split(/\s+/).filter(Boolean);
  const cueDur = Math.max(0.4, cue.endTime - cue.startTime);
  const rel = Math.max(0, currentTime - cue.startTime);
  const progress = Math.max(0, Math.min(1, rel / cueDur));
  const activeWordIdx = Math.min(words.length - 1, Math.floor(progress * words.length));
  const maxWordsWindow = 7;
  const half = Math.floor(maxWordsWindow / 2);
  let winStart = Math.max(0, activeWordIdx - half);
  const winEnd = Math.min(words.length, winStart + maxWordsWindow);
  if (winEnd - winStart < maxWordsWindow) {
    winStart = Math.max(0, winEnd - maxWordsWindow);
  }
  const visibleWords = words.slice(winStart, winEnd);
  const approxTextW = visibleWords.reduce(
    (sum, w) => sum + w.length * fontSize * 0.56,
    Math.max(0, visibleWords.length - 1) * fontSize * 0.34
  );
  const padX = Math.round(fontSize * 1.1);
  const padY = Math.round(fontSize * 0.55);
  const boxW = Math.min(canonW * 0.92, Math.max(fontSize * 4, approxTextW + padX * 2));
  const boxH = fontSize + padY * 2;
  const cx = Math.max(boxW / 2 + 8, Math.min(canonW - boxW / 2 - 8, (cue.x ?? 0.5) * canonW));
  const cy = Math.max(boxH / 2 + 8, Math.min(canonH - boxH / 2 - 8, (cue.y ?? 0.9) * canonH));
  return {
    x: cx - boxW / 2,
    y: cy - boxH / 2,
    width: boxW,
    height: boxH,
  };
}

function renderSubtitleOverlay(
  ctx: CanvasRenderingContext2D,
  cw: number,
  ch: number,
  cue: SubtitleCueRenderInput,
  sx = 1,
  isSelected = false
): void {
  const subtitle = cue.text.trim();
  if (!subtitle) return;

  ctx.save();
  const cueDur = Math.max(0.4, cue.endTime - cue.startTime);
  const rel = Math.max(0, cue.currentTime - cue.startTime);
  const progress = Math.max(0, Math.min(1, rel / cueDur));
  // Smooth entrance animation over first 0.22s
  const enterT = Math.min(1, rel / 0.22);
  const slideOffset = (1 - enterT) * 12;
  ctx.globalAlpha *= 0.25 + 0.75 * enterT;

  const canonFontSize = Math.max(16, cue.fontSize ?? Math.round((ch / Math.max(0.1, sx)) * 0.038));
  const fontSize = Math.max(14, Math.round(canonFontSize * sx));
  const fontFamily = cue.fontFamily || '"Noto Sans Devanagari", "Kalam", "Inter", sans-serif';
  ctx.font = `700 ${fontSize}px ${fontFamily}`;
  ctx.textBaseline = 'middle';

  // Keep Devanagari conjuncts & matras completely intact by splitting on whitespace only
  const words = subtitle.split(/\s+/).filter(Boolean);
  const activeWordIdx = Math.min(
    words.length - 1,
    Math.floor(progress * words.length)
  );

  // Build visible single-line window (up to ~7 words around active word so captions never overflow)
  const maxWordsWindow = 7;
  const half = Math.floor(maxWordsWindow / 2);
  let winStart = Math.max(0, activeWordIdx - half);
  const winEnd = Math.min(words.length, winStart + maxWordsWindow);
  if (winEnd - winStart < maxWordsWindow) {
    winStart = Math.max(0, winEnd - maxWordsWindow);
  }
  const visibleWords = words.slice(winStart, winEnd);
  const localActiveIdx = activeWordIdx - winStart;

  const spaceW = Math.max(6, Math.round(fontSize * 0.34));
  const wordWidths = visibleWords.map((w) => ctx.measureText(w).width);
  const totalWordsW =
    wordWidths.reduce((sum, w) => sum + w, 0) +
    Math.max(0, visibleWords.length - 1) * spaceW;

  const padX = Math.round(fontSize * 1.0);
  const padY = Math.round(fontSize * 0.48);
  const maxBoxW = cw * 0.92;
  const boxW = Math.min(maxBoxW, totalWordsW + padX * 2);
  const boxH = fontSize + padY * 2;
  const centerX = Math.max(boxW / 2 + 8, Math.min(cw - boxW / 2 - 8, (cue.x ?? 0.5) * cw));
  const centerY = Math.max(boxH / 2 + 8, Math.min(ch - boxH / 2 - 8, (cue.y ?? 0.9) * ch)) + slideOffset;
  const x = centerX - boxW / 2;
  const y = centerY - boxH / 2;

  const boxStyle = cue.boxStyle ?? 'pill';
  const bgColor = cue.bgColor ?? 'rgba(11, 15, 25, 0.88)';
  const highlightColor = cue.highlightColor ?? '#0ea5e9';
  const baseTextColor = cue.color ?? (boxStyle === 'minimal' || boxStyle === 'outline' ? '#0f172a' : '#f8fafc');

  if (boxStyle === 'pill' || boxStyle === 'card') {
    ctx.fillStyle = bgColor;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, boxW, boxH, boxStyle === 'pill' ? Math.round(boxH / 2) : 10);
    ctx.fill();
    ctx.stroke();
  }

  // Render words inside caption box, clamping scale if needed
  const contentScale = totalWordsW > maxBoxW - padX * 2 ? (maxBoxW - padX * 2) / totalWordsW : 1;
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.scale(contentScale, contentScale);

  let drawX = -totalWordsW / 2;
  ctx.textAlign = 'left';
  for (let i = 0; i < visibleWords.length; i++) {
    const w = visibleWords[i];
    const ww = wordWidths[i];
    const isCurrent = i === localActiveIdx;
    const isSpoken = i < localActiveIdx;

    if (isCurrent) {
      ctx.fillStyle = highlightColor;
      ctx.beginPath();
      ctx.roundRect(drawX - 6, -fontSize * 0.62, ww + 12, fontSize * 1.24, 7);
      ctx.fill();
      ctx.fillStyle = '#090d16';
    } else {
      if (boxStyle === 'outline') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(3, fontSize * 0.16);
        ctx.lineJoin = 'round';
        ctx.strokeText(w, drawX, 1);
      }
      ctx.fillStyle = isSpoken
        ? baseTextColor
        : boxStyle === 'minimal' || boxStyle === 'outline'
          ? baseTextColor
          : '#cbd5e1';
    }

    ctx.fillText(w, drawX, 1);
    drawX += ww + spaceW;
  }
  ctx.restore();

  if (isSelected) {
    ctx.save();
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(x - 5, y - 5, boxW + 10, boxH + 10);
    ctx.setLineDash([]);
    ctx.fillStyle = '#22d3ee';
    for (const [hx, hy] of [
      [x - 5, y - 5],
      [x + boxW + 5, y - 5],
      [x + boxW + 5, y + boxH + 5],
      [x - 5, y + boxH + 5],
    ]) {
      ctx.fillRect(hx - 4, hy - 4, 8, 8);
    }
    ctx.restore();
  }

  ctx.restore();
}

export function getProjectTotalDuration(project: WhiteboardProject): number {
  return project.scenes.reduce((sum, s) => sum + Math.max(0.5, s.duration), 0);
}

export function resolveSceneAtGlobalTime(
  project: WhiteboardProject,
  globalTime: number
): { scene: WhiteboardScene; sceneIndex: number; sceneLocalTime: number } | null {
  let acc = 0;
  for (let i = 0; i < project.scenes.length; i++) {
    const s = project.scenes[i];
    if (globalTime <= acc + s.duration || i === project.scenes.length - 1) {
      return {
        scene: s,
        sceneIndex: i,
        sceneLocalTime: Math.max(0, globalTime - acc),
      };
    }
    acc += s.duration;
  }
  return null;
}
