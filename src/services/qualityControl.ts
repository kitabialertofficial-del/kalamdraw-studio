import type { QcIssue, WhiteboardProject } from '../types/studio';
import { flattenSvgPath } from '../engine/svgPathEngine';
import { getProjectTotalDuration, renderSceneAtTime } from '../engine/sceneRenderer';
import { BUNDLED_FONTS } from './fonts';

export async function runProjectQualityAudit(project: WhiteboardProject): Promise<QcIssue[]> {
  const issues: QcIssue[] = [];
  const bundledNames = new Set(
    BUNDLED_FONTS.flatMap((f) =>
      f.family
        .split(',')
        .map((s) => s.replace(/["']/g, '').trim().toLowerCase())
    )
  );

  // 1. Scene & Element checks (Missing Assets, Broken SVG, Missing Fonts)
  project.scenes.forEach((scene, sIdx) => {
    if (scene.elements.length === 0) {
      issues.push({
        id: `qc-empty-scene-${scene.id}`,
        severity: 'warning',
        category: 'frame',
        sceneIndex: sIdx,
        message: `Scene ${sIdx + 1} ("${scene.title}") has no elements and may appear blank.`,
      });
    }

    for (const el of scene.elements) {
      if (el.kind === 'raster' && (!el.rasterDataUrl || !el.rasterDataUrl.startsWith('data:'))) {
        issues.push({
          id: `qc-missing-raster-${el.id}`,
          severity: 'error',
          category: 'asset',
          sceneIndex: sIdx,
          elementId: el.id,
          message: `Missing raster image data on "${el.name}" in Scene ${sIdx + 1}.`,
        });
      }

      if (el.kind === 'svg' || el.kind === 'procedural' || el.kind === 'freehand') {
        if (!el.paths || el.paths.length === 0) {
          issues.push({
            id: `qc-missing-svg-${el.id}`,
            severity: 'error',
            category: 'asset',
            sceneIndex: sIdx,
            elementId: el.id,
            message: `Element "${el.name}" in Scene ${sIdx + 1} has no vector paths.`,
          });
        } else {
          let validLen = 0;
          for (const p of el.paths) {
            if (!p.d || !p.d.trim()) continue;
            const flat = flattenSvgPath(p.d, 4);
            validLen += flat.totalLength;
          }
          if (validLen <= 0.5) {
            issues.push({
              id: `qc-broken-svg-${el.id}`,
              severity: 'warning',
              category: 'svg',
              sceneIndex: sIdx,
              elementId: el.id,
              message: `Broken or zero-length SVG path detected in "${el.name}" (Scene ${sIdx + 1}).`,
            });
          }
        }
      }

      if (el.kind === 'text' && el.fontFamily) {
        const primaryFont = el.fontFamily.split(',')[0].replace(/["']/g, '').trim().toLowerCase();
        const isBundled = bundledNames.has(primaryFont);
        const isLoaded =
          typeof document !== 'undefined' && document.fonts?.check
            ? document.fonts.check(`16px "${primaryFont}"`)
            : true;
        if (!isBundled && !isLoaded) {
          issues.push({
            id: `qc-missing-font-${el.id}`,
            severity: 'warning',
            category: 'font',
            sceneIndex: sIdx,
            elementId: el.id,
            message: `Custom font "${primaryFont}" on "${el.name}" may fall back if not installed.`,
          });
        }
      }
    }
  });

  // 2. Black Frame Detection on Canvas (when Canvas 2D is available)
  if (typeof document !== 'undefined') {
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 160;
    probeCanvas.height = 90;
    const pctx = probeCanvas.getContext('2d');
    if (pctx) {
      project.scenes.forEach((scene, sIdx) => {
        try {
          renderSceneAtTime(pctx, scene, scene.duration * 0.6, project.canvasWidth, project.canvasHeight);
          const data = pctx.getImageData(0, 0, 160, 90).data;
          let sumLuma = 0;
          for (let i = 0; i < data.length; i += 16) {
            sumLuma += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          }
          const avgLuma = sumLuma / (data.length / 16);
          if (avgLuma < 8 && scene.backgroundType !== 'transparent') {
            issues.push({
              id: `qc-black-frame-${scene.id}`,
              severity: 'warning',
              category: 'frame',
              sceneIndex: sIdx,
              message: `Near-black frame detected at 60% of Scene ${sIdx + 1} (avg luma ${avgLuma.toFixed(1)}).`,
            });
          }
        } catch {
          // ignore probe error in headless jsdom
        }
      });
    }
  }

  // 3. Audio Clipping Detection (scans WAV PCM peaks)
  for (const clip of project.audioClips) {
    if (clip.muted) continue;
    const peakGain = clip.volume;
    if (clip.dataUrl && clip.dataUrl.startsWith('data:audio/wav;base64,')) {
      try {
        const b64 = clip.dataUrl.split(',')[1];
        const bin = atob(b64);
        let maxAbs = 0;
        for (let i = 44; i + 1 < bin.length; i += 8) {
          const lo = bin.charCodeAt(i);
          const hi = bin.charCodeAt(i + 1);
          let val = (hi << 8) | lo;
          if (val >= 0x8000) val -= 0x10000;
          const norm = Math.abs(val / 32768) * peakGain;
          if (norm > maxAbs) maxAbs = norm;
        }
        if (maxAbs >= 0.98) {
          issues.push({
            id: `qc-audio-clip-${clip.id}`,
            severity: 'warning',
            category: 'audio',
            message: `Audio clipping risk on "${clip.name}" (peak ${(maxAbs * 100).toFixed(0)}%). Lower clip volume below ${(
              (0.9 / (maxAbs / peakGain || 1)) *
              100
            ).toFixed(0)}%.`,
          });
        }
      } catch {
        // skip
      }
    }
  }

  // 4. Export readiness checks
  const totalDur = getProjectTotalDuration(project);
  if (totalDur <= 0.2) {
    issues.push({
      id: 'qc-export-dur',
      severity: 'error',
      category: 'export',
      message: 'Project total duration is too short for video export.',
    });
  }

  return issues;
}
