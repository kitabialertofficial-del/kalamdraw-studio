import React, { useEffect, useRef, useState } from 'react';
import { Copy, Eraser, Layers, Lock, Sparkles, Trash2 } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { computeSubtitleHitBox, getProjectTotalDuration } from '../engine/sceneRenderer';
import { anchorsToBezierPath } from '../engine/svgPathEngine';
import { decodeAudioClipToBuffer, scheduleSpeechForAudioClips } from '../services/voiceStudio';
import { StudioTopBar } from '../components/studio/StudioTopBar';
import { StudioPreviewStage } from '../components/studio/StudioPreviewStage';
import {
  StudioMultiTrackTimeline,
  type SelectedAudioOrSub,
} from '../components/studio/StudioMultiTrackTimeline';
import { ContextualInspectorSheet } from '../components/studio/ContextualInspectorSheet';
import {
  StudioBottomToolSheets,
  type BottomToolId,
} from '../components/studio/StudioBottomToolSheets';
import type { DrawingToolStyle, HandStyleId } from '../types/studio';

export const WhiteboardEditorScreen: React.FC = () => {
  const {
    currentProject,
    activeSceneId,
    selectedElementId,
    multiSelectedIds,
    playhead,
    isPlaying,
    settings,
    setPlayhead,
    stepFrames,
    setIsPlaying,
    setActiveScene,
    selectElement,
    addElementToActiveScene,
    updateElement,
    deleteElement,
    duplicateElement,
    reorderElementZ,
    copySelectedElement,
    pasteElement,
    clipboardElement,
    addSubtitle,
    updateSubtitle,
    reframeCanvas,
    showToast,
  } = useStudioStore();

  const [mode, setMode] = useState<'select' | 'draw' | 'bezier'>('select');
  const [activeTool, setActiveTool] = useState<BottomToolId | null>(null);
  const [zoom, setZoom] = useState(1);
  const [isFullscreenPreview, setIsFullscreenPreview] = useState(false);
  const [selectedTrackItem, setSelectedTrackItem] = useState<SelectedAudioOrSub | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  // Freehand & Bezier state
  const [drawStyle, setDrawStyle] = useState<DrawingToolStyle>('black-marker');
  const [drawColor, setDrawColor] = useState('#0f172a');
  const [drawWidth, setDrawWidth] = useState(5);
  const [handStyle, setHandStyle] = useState<HandStyleId>('right-marker-hand');
  const strokePointsRef = useRef<Array<{ x: number; y: number; pressure: number }>>([]);
  const [liveStroke, setLiveStroke] = useState<Array<{ x: number; y: number }>>([]);
  const [bezierAnchors, setBezierAnchors] = useState<Array<{ x: number; y: number }>>([]);

  const dragActionRef = useRef<
    | {
        type: 'move' | 'resize';
        id: string;
        startX: number;
        startY: number;
        origX: number;
        origY: number;
        origW: number;
        origH: number;
      }
    | {
        type: 'move-subtitle';
        id: string;
        startX: number;
        startY: number;
        origNormX: number;
        origNormY: number;
      }
    | {
        type: 'resize-subtitle';
        id: string;
        startX: number;
        startY: number;
        origFontSize: number;
      }
    | null
  >(null);
  const pinchRef = useRef<{ dist: number; startZoom: number } | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Synchronized Timeline & Audio Playback Loop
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
        // Skip synthetic cadence placeholder tones if real Web Speech API is speaking this clip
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
        const clipLen = (clip.trimEnd - clip.trimStart) || clip.duration;
        const clipEnd = clip.startTime + clipLen;
        if (clipEnd <= startPlayhead) continue;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const gain = ctx.createGain();
        gain.gain.value = clip.volume;
        src.connect(gain);
        gain.connect(ctx.destination);
        const offsetInClip = Math.max(0, startPlayhead - clip.startTime);
        const when = clip.startTime > startPlayhead ? ctx.currentTime + (clip.startTime - startPlayhead) : ctx.currentTime;
        src.start(when, clip.trimStart + offsetInClip, Math.max(0.1, clipLen - offsetInClip));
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

  // Selecting an element from Timeline collapses unrelated drawers so ONLY its inspector shows
  useEffect(() => {
    if (selectedElementId) {
      if (isPlaying) setIsPlaying(false);
      if (activeTool && activeTool !== 'animation' && activeTool !== 'effects' && activeTool !== 'layers') {
        setActiveTool(null);
      }
    }
  }, [selectedElementId]);

  // Reset all local editor transient state when switching or creating a new project
  useEffect(() => {
    setSelectedTrackItem(null);
    setActiveTool(null);
    setMode('select');
    setZoom(1);
    setLiveStroke([]);
    setBezierAnchors([]);
    setContextMenu(null);
    dragActionRef.current = null;
  }, [currentProject?.id]);

  if (!currentProject) {
    return <div className="p-6 text-center text-slate-300">No active project loaded.</div>;
  }

  const activeScene =
    currentProject.scenes.find((s) => s.id === activeSceneId) ?? currentProject.scenes[0];
  const selectedElement =
    activeScene?.elements.find((e) => e.id === selectedElementId) ?? null;

  const previewScale =
    settings.previewScale === 'auto' ? 0.85 : parseFloat(settings.previewScale) || 0.85;

  const snapCoord = (v: number) => {
    if (!currentProject.snapToGrid) return Math.round(v);
    const g = currentProject.gridSize || 32;
    return Math.round(v / g) * g;
  };

  // Active scene start time offset so newly drawn elements appear immediately at playhead
  let activeSceneStart = 0;
  for (const s of currentProject.scenes) {
    if (s.id === activeScene.id) break;
    activeSceneStart += s.duration;
  }
  const sceneLocalPlayhead = Math.max(0, Number((playhead - activeSceneStart).toFixed(2)));

  const commitBezierPath = (closed = false) => {
    if (bezierAnchors.length < 2) {
      setBezierAnchors([]);
      return;
    }
    const xs = bezierAnchors.map((a) => a.x);
    const ys = bezierAnchors.map((a) => a.y);
    const bx = Math.min(...xs) - 10;
    const by = Math.min(...ys) - 10;
    const bw = Math.max(30, Math.max(...xs) - bx + 10);
    const bh = Math.max(30, Math.max(...ys) - by + 10);
    const relAnchors = bezierAnchors.map((a) => ({ x: a.x - bx, y: a.y - by }));
    const d = anchorsToBezierPath(relAnchors, closed);

    addElementToActiveScene({
      kind: 'svg',
      name: `Bezier Curve ${activeScene.elements.length + 1}`,
      x: Math.round(bx),
      y: Math.round(by),
      width: Math.round(bw),
      height: Math.round(bh),
      rotation: 0,
      opacity: 1,
      startTime: Math.min(sceneLocalPlayhead, Math.max(0, activeScene.duration - 0.5)),
      drawDuration: 2.0,
      holdDuration: activeScene.duration,
      eraseDuration: 0,
      toolStyle: drawStyle,
      handStyle,
      drawDirection: 'normal',
      strokeColor: drawColor,
      fillColor: 'none',
      strokeWidth: drawWidth,
      roughness: 0,
      svgViewBox: { width: bw, height: bh },
      paths: [{ d, stroke: drawColor, strokeWidth: drawWidth, fill: 'none' }],
    });
    setBezierAnchors([]);
    setMode('select');
    showToast('Created smooth Bezier curve');
  };

  const handlePointerDown = (
    e: React.PointerEvent<HTMLCanvasElement>,
    coords: { x: number; y: number }
  ) => {
    setContextMenu(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchRef.current = { dist, startZoom: zoom };
      strokePointsRef.current = [];
      setLiveStroke([]);
      return;
    }

    if (mode === 'bezier') {
      setBezierAnchors((prev) => [...prev, { x: snapCoord(coords.x), y: snapCoord(coords.y) }]);
      return;
    }

    if (mode === 'draw') {
      strokePointsRef.current = [{ x: coords.x, y: coords.y, pressure: e.pressure || 0.5 }];
      setLiveStroke([{ x: coords.x, y: coords.y }]);
      return;
    }

    // 1. Check active caption / subtitle overlay box first (allows tapping, free-dragging, & corner-resizing captions directly on screen!)
    const activeSub = (currentProject.subtitles ?? []).find(
      (s) => playhead >= s.startTime && playhead <= s.endTime
    );
    if (activeSub) {
      const subBox = computeSubtitleHitBox(
        currentProject.canvasWidth,
        currentProject.canvasHeight,
        activeSub,
        playhead
      );
      if (subBox) {
        const chx = subBox.x + subBox.width + 5;
        const chy = subBox.y + subBox.height + 5;
        if (
          selectedTrackItem?.type === 'subtitle' &&
          selectedTrackItem.id === activeSub.id &&
          Math.hypot(coords.x - chx, coords.y - chy) <= 22
        ) {
          dragActionRef.current = {
            type: 'resize-subtitle',
            id: activeSub.id,
            startX: coords.x,
            startY: coords.y,
            origFontSize:
              activeSub.fontSize ?? Math.max(18, Math.round(currentProject.canvasHeight * 0.038)),
          };
          return;
        }
        if (
          coords.x >= subBox.x - 14 &&
          coords.x <= subBox.x + subBox.width + 14 &&
          coords.y >= subBox.y - 14 &&
          coords.y <= subBox.y + subBox.height + 14
        ) {
          if (isPlaying) setIsPlaying(false);
          setActiveTool(null);
          selectElement(null);
          setSelectedTrackItem({ type: 'subtitle', id: activeSub.id });
          dragActionRef.current = {
            type: 'move-subtitle',
            id: activeSub.id,
            startX: coords.x,
            startY: coords.y,
            origNormX: activeSub.x ?? 0.5,
            origNormY: activeSub.y ?? 0.9,
          };
          return;
        }
      }
    }

    // 2. Check resize handle on selected element
    if (selectedElement && !selectedElement.locked) {
      const hx = selectedElement.x + selectedElement.width + 6;
      const hy = selectedElement.y + selectedElement.height + 6;
      if (Math.hypot(coords.x - hx, coords.y - hy) <= 22) {
        dragActionRef.current = {
          type: 'resize',
          id: selectedElement.id,
          startX: coords.x,
          startY: coords.y,
          origX: selectedElement.x,
          origY: selectedElement.y,
          origW: selectedElement.width,
          origH: selectedElement.height,
        };
        return;
      }
    }

    const hit = [...activeScene.elements]
      .filter((el) => el.visible !== false)
      .sort((a, b) => b.zIndex - a.zIndex)
      .find(
        (el) =>
          coords.x >= el.x - 12 &&
          coords.x <= el.x + el.width + 12 &&
          coords.y >= el.y - 12 &&
          coords.y <= el.y + el.height + 12
      );

    if (hit) {
      if (isPlaying) setIsPlaying(false);
      setActiveTool(null);
      selectElement(hit.id, e.shiftKey);
      setSelectedTrackItem(null);
      if (!hit.locked) {
        dragActionRef.current = {
          type: 'move',
          id: hit.id,
          startX: coords.x,
          startY: coords.y,
          origX: hit.x,
          origY: hit.y,
          origW: hit.width,
          origH: hit.height,
        };
      }
    } else {
      selectElement(null);
      setSelectedTrackItem(null);
      setActiveTool(null);
    }
  };

  const handlePointerMove = (
    e: React.PointerEvent<HTMLCanvasElement>,
    coords: { x: number; y: number }
  ) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (activePointersRef.current.size === 2 && pinchRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const ratio = dist / (pinchRef.current.dist || 1);
      setZoom(Math.max(0.5, Math.min(2.5, Number((pinchRef.current.startZoom * ratio).toFixed(2)))));
      return;
    }

    if (mode === 'draw' && strokePointsRef.current.length > 0) {
      const last = strokePointsRef.current[strokePointsRef.current.length - 1];
      if (Math.hypot(coords.x - last.x, coords.y - last.y) >= 2.5) {
        strokePointsRef.current.push({ x: coords.x, y: coords.y, pressure: e.pressure || 0.5 });
        setLiveStroke((prev) => [...prev, { x: coords.x, y: coords.y }]);
      }
      return;
    }

    if (mode === 'select' && dragActionRef.current) {
      const d = dragActionRef.current;
      const dx = coords.x - d.startX;
      const dy = coords.y - d.startY;
      if (d.type === 'resize-subtitle') {
        const nextSize = Math.max(18, Math.min(76, Math.round(d.origFontSize + (dx + dy) * 0.14)));
        updateSubtitle(d.id, { fontSize: nextSize });
        return;
      }
      if (d.type === 'move-subtitle') {
        const nextNormX = Math.max(0.08, Math.min(0.92, d.origNormX + dx / (currentProject.canvasWidth || 1280)));
        const nextNormY = Math.max(0.08, Math.min(0.94, d.origNormY + dy / (currentProject.canvasHeight || 720)));
        updateSubtitle(d.id, {
          x: Number(nextNormX.toFixed(3)),
          y: Number(nextNormY.toFixed(3)),
        });
        return;
      }
      if (d.type === 'move') {
        updateElement(d.id, { x: snapCoord(d.origX + dx), y: snapCoord(d.origY + dy) }, false);
      } else {
        updateElement(
          d.id,
          {
            width: Math.max(24, Math.round(d.origW + dx)),
            height: Math.max(24, Math.round(d.origH + dy)),
          },
          false
        );
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) pinchRef.current = null;

    if (mode === 'draw' && strokePointsRef.current.length >= 2) {
      const pts = strokePointsRef.current;
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const p of pts) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const pad = 6;
      const bx = minX - pad;
      const by = minY - pad;
      const bw = Math.max(24, maxX - minX + pad * 2);
      const bh = Math.max(24, maxY - minY + pad * 2);

      const dParts = [`M${(pts[0].x - bx).toFixed(1)},${(pts[0].y - by).toFixed(1)}`];
      for (let i = 1; i < pts.length; i++) {
        dParts.push(`L${(pts[i].x - bx).toFixed(1)},${(pts[i].y - by).toFixed(1)}`);
      }
      const avgPressure = pts.reduce((a, p) => a + p.pressure, 0) / pts.length || 0.5;
      const effWidth = Math.max(2, Math.round(drawWidth * (0.65 + avgPressure * 0.7)));

      addElementToActiveScene({
        kind: 'freehand',
        name: `Hand Sketch ${activeScene.elements.length + 1}`,
        x: Math.round(bx),
        y: Math.round(by),
        width: Math.round(bw),
        height: Math.round(bh),
        rotation: 0,
        opacity: 1,
        startTime: Math.min(sceneLocalPlayhead, Math.max(0, activeScene.duration - 0.5)),
        drawDuration: 1.6,
        holdDuration: activeScene.duration,
        eraseDuration: 0,
        toolStyle: drawStyle,
        handStyle,
        drawDirection: 'normal',
        strokeColor: drawColor,
        fillColor: 'none',
        strokeWidth: effWidth,
        roughness: drawStyle === 'sketch' ? 0.8 : 0,
        svgViewBox: { width: bw, height: bh },
        paths: [{ d: dParts.join(' '), stroke: drawColor, strokeWidth: effWidth, fill: 'none' }],
      });
      setMode('select');
    }
    strokePointsRef.current = [];
    setLiveStroke([]);
    dragActionRef.current = null;
  };

  return (
    <div className="flex flex-col flex-1 h-full min-h-0 overflow-hidden bg-[var(--bg-app)] text-[var(--fg-primary)]">
      {/* 1. CapCut / Filmora Studio Top Navigation */}
      <StudioTopBar
        isFullscreenPreview={isFullscreenPreview}
        onToggleFullscreen={() => setIsFullscreenPreview((v) => !v)}
      />

      {/* 2. Adaptive Workspace: Preview Top + Timeline Bottom (and Contextual Dock on Desktop Right) */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden relative">
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <StudioPreviewStage
            project={currentProject}
            playhead={playhead}
            isPlaying={isPlaying}
            zoom={zoom}
            isFullscreen={isFullscreenPreview}
            selectedElementId={selectedElementId}
            selectedElementIds={multiSelectedIds}
            selectedSubtitleId={selectedTrackItem?.type === 'subtitle' ? selectedTrackItem.id : null}
            mode={mode}
            liveStroke={liveStroke}
            bezierAnchors={bezierAnchors}
            previewScale={previewScale}
            onTogglePlay={() => {
              const nextPlay = !isPlaying;
              if (nextPlay) {
                setActiveTool(null);
                selectElement(null);
                setSelectedTrackItem(null);
              }
              setIsPlaying(nextPlay);
            }}
            onStepFrames={(delta) => stepFrames(delta)}
            onSetZoom={setZoom}
            onToggleFullscreen={() => setIsFullscreenPreview((v) => !v)}
            onChangeAspectRatio={(ratio) => reframeCanvas(ratio)}
            onCommitBezier={commitBezierPath}
            onClearBezier={() => setBezierAnchors([])}
            onQuickAddCaption={() => {
              if (isPlaying) setIsPlaying(false);
              setActiveTool(null);
              selectElement(null);
              const subId = addSubtitle({
                sceneId: activeScene.id,
                startTime: Number(playhead.toFixed(2)),
                endTime: Number((playhead + 3.0).toFixed(2)),
                text: currentProject.language === 'en' ? 'New editable caption' : 'यहाँ अपना कैप्शन लिखें',
                language: currentProject.language === 'en' ? 'en' : 'hi',
              });
              setSelectedTrackItem({ type: 'subtitle', id: subId });
              showToast('Caption added — drag on screen or edit below');
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onContextMenu={(e) => {
              e.preventDefault();
              setContextMenu({ x: e.clientX, y: e.clientY });
            }}
          />

          <StudioMultiTrackTimeline
            selectedTrackItem={selectedTrackItem}
            onSelectTrackItem={(item) => {
              if (item) {
                if (isPlaying) setIsPlaying(false);
                setActiveTool(null);
              }
              setSelectedTrackItem(item);
            }}
            onOpenTransitionPicker={(sceneId) => {
              if (isPlaying) setIsPlaying(false);
              setActiveScene(sceneId);
              setSelectedTrackItem(null);
              setActiveTool('transitions');
            }}
          />
        </div>

        {/* 3. Contextual Editing Panel (hidden during playback preview or while bottom tool drawer is open) */}
        <ContextualInspectorSheet
          selectedTrackItem={selectedTrackItem}
          hidden={isPlaying || activeTool !== null}
          onClearSelection={() => {
            selectElement(null);
            setSelectedTrackItem(null);
          }}
          onSwitchDrawTool={(tool) => setDrawStyle(tool)}
        />

        {/* Canvas Right-Click Context Menu */}
        {contextMenu && (
          <div
            style={{ top: Math.min(contextMenu.y, window.innerHeight - 240), left: Math.min(contextMenu.x, window.innerWidth - 180) }}
            className="fixed z-50 w-44 rounded-xl border border-white/15 bg-[#191e2b] shadow-2xl py-1.5 text-xs text-slate-100"
          >
            {selectedElement ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    copySelectedElement();
                    setContextMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-sky-500/20 flex items-center gap-2 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    duplicateElement(selectedElement.id);
                    setContextMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-sky-500/20 flex items-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Duplicate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    reorderElementZ(selectedElement.id, 'up');
                    setContextMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-sky-500/20 flex items-center gap-2 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" /> Bring Forward
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateElement(selectedElement.id, { locked: !selectedElement.locked });
                    setContextMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-sky-500/20 flex items-center gap-2 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" /> {selectedElement.locked ? 'Unlock' : 'Lock Layer'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateElement(selectedElement.id, {
                      eraseDuration: selectedElement.eraseDuration > 0 ? 0 : 1,
                    });
                    setContextMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-sky-500/20 flex items-center gap-2 cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5" /> Toggle Erase
                </button>
                <button
                  type="button"
                  onClick={() => {
                    deleteElement(selectedElement.id);
                    setContextMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-rose-400 hover:bg-rose-500/20 flex items-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              </>
            ) : (
              clipboardElement && (
                <button
                  type="button"
                  onClick={() => {
                    pasteElement();
                    setContextMenu(null);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-sky-500/20 flex items-center gap-2 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Paste Element
                </button>
              )
            )}
          </div>
        )}
      </div>

      {/* 4. CapCut/Filmora 12-Item Bottom Editing Toolbar (hidden cleanly during active playback preview) */}
      <StudioBottomToolSheets
        activeTool={activeTool}
        hidden={isPlaying}
        onChangeTool={(nextTool) => {
          if (nextTool) {
            if (isPlaying) setIsPlaying(false);
            setSelectedTrackItem(null);
          }
          setActiveTool(nextTool);
        }}
        onSelectSubtitle={(subId) => {
          if (isPlaying) setIsPlaying(false);
          selectElement(null);
          setActiveTool(null);
          const cue = (currentProject.subtitles ?? []).find((s) => s.id === subId);
          if (cue) setPlayhead(Number((cue.startTime + 0.1).toFixed(2)));
          setSelectedTrackItem({ type: 'subtitle', id: subId });
        }}
        mode={mode}
        onChangeMode={setMode}
        drawStyle={drawStyle}
        onChangeDrawStyle={setDrawStyle}
        drawColor={drawColor}
        onChangeDrawColor={setDrawColor}
        drawWidth={drawWidth}
        onChangeDrawWidth={setDrawWidth}
        handStyle={handStyle}
        onChangeHandStyle={setHandStyle}
      />
    </div>
  );
};
