import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Captions,
  Copy,
  Film,
  Image as ImageIcon,
  Lock,
  Magnet,
  Music,
  PenTool,
  Plus,
  Scissors,
  Trash2,
  Type,
  Unlock,
  Volume2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import { getProjectTotalDuration } from '../../engine/sceneRenderer';
import type { AssetItem, AudioClip, CanvasElement, SubtitleCue, WhiteboardScene } from '../../types/studio';

export interface SelectedAudioOrSub {
  type: 'audio' | 'subtitle' | 'scene';
  id: string;
}

interface StudioMultiTrackTimelineProps {
  selectedTrackItem: SelectedAudioOrSub | null;
  onSelectTrackItem: (item: SelectedAudioOrSub | null) => void;
  onOpenTransitionPicker?: (sceneId: string) => void;
}

export const StudioMultiTrackTimeline: React.FC<StudioMultiTrackTimelineProps> = ({
  selectedTrackItem,
  onSelectTrackItem,
  onOpenTransitionPicker,
}) => {
  const {
    currentProject,
    activeSceneId,
    selectedElementId,
    playhead,
    timelineZoom,
    frameSnapping,
    setPlayhead,
    setTimelineZoom,
    setFrameSnapping,
    setActiveScene,
    selectElement,
    addScene,
    reorderScene,
    rippleDeleteScene,
    updateCurrentProject,
    updateElement,
    deleteElement,
    duplicateElement,
    splitElementAtPlayhead,
    addElementToActiveScene,
    addAudioClip,
    updateAudioClip,
    duplicateAudioClip,
    rippleDeleteAudioClip,
    addSubtitle,
    updateSubtitle,
    deleteSubtitle,
    toggleLockTrack,
    showToast,
  } = useStudioStore();

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pinchRef = useRef<{ dist: number; startZoom: number } | null>(null);
  const [dragState, setDragState] = useState<{
    kind: 'element' | 'audio' | 'subtitle';
    id: string;
    sceneId?: string;
    startClientX: number;
    origStart: number;
  } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const pxPerSec = Math.round(48 * timelineZoom);

  const sceneOffsets = useMemo(() => {
    if (!currentProject) return [];
    let acc = 0;
    return currentProject.scenes.map((sc) => {
      const start = acc;
      acc += Math.max(0.5, sc.duration);
      return { scene: sc, start, end: acc };
    });
  }, [currentProject]);

  if (!currentProject) return null;

  const totalDur = Math.max(10, getProjectTotalDuration(currentProject));
  const timelineWidthPx = Math.max(640, Math.ceil((totalDur + 4) * pxPerSec));
  const locked = new Set(currentProject.lockedTracks ?? []);
  const fps = currentProject.fps || 30;

  const snapTime = (t: number) => {
    const safe = Math.max(0, t);
    return frameSnapping ? Number((Math.round(safe * fps) / fps).toFixed(2)) : Number(safe.toFixed(2));
  };

  // Gather active scene elements grouped by CapCut track type
  const sceneElementClips = useMemo(() => {
    const freehand: Array<{ el: CanvasElement; globalStart: number; scene: WhiteboardScene }> = [];
    const media: Array<{ el: CanvasElement; globalStart: number; scene: WhiteboardScene }> = [];
    const texts: Array<{ el: CanvasElement; globalStart: number; scene: WhiteboardScene }> = [];

    for (const item of sceneOffsets) {
      for (const el of item.scene.elements) {
        const entry = {
          el,
          globalStart: item.start + el.startTime,
          scene: item.scene,
        };
        if (el.kind === 'freehand') freehand.push(entry);
        else if (el.kind === 'text') texts.push(entry);
        else media.push(entry);
      }
    }
    return { freehand, media, texts };
  }, [sceneOffsets]);

  const voiceClips = currentProject.audioClips.filter((c) => c.track === 'voice');
  const musicClips = currentProject.audioClips.filter((c) => c.track !== 'voice');

  const seekFromClientX = (clientX: number, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, clientX - rect.left + el.scrollLeft);
    setPlayhead(x / pxPerSec);
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState) return;
    const dx = e.clientX - dragState.startClientX;
    const dt = dx / pxPerSec;
    const nextStart = snapTime(dragState.origStart + dt);

    if (dragState.kind === 'element' && dragState.sceneId) {
      const offsetObj = sceneOffsets.find((o) => o.scene.id === dragState.sceneId);
      const localStart = Math.max(0, Number((nextStart - (offsetObj?.start ?? 0)).toFixed(2)));
      updateElement(dragState.id, { startTime: localStart }, false);
    } else if (dragState.kind === 'audio') {
      updateAudioClip(dragState.id, { startTime: nextStart });
    } else if (dragState.kind === 'subtitle') {
      const cue = (currentProject.subtitles ?? []).find((s) => s.id === dragState.id);
      if (cue) {
        const dur = Math.max(0.4, cue.endTime - cue.startTime);
        updateSubtitle(cue.id, { startTime: nextStart, endTime: Number((nextStart + dur).toFixed(2)) });
      }
    }
  };

  const handleTrackPointerUp = () => {
    if (dragState) setDragState(null);
  };

  // Split selected element, audio clip, or active scene at playhead
  const handleSplitAtPlayhead = () => {
    if (selectedElementId) {
      const match = sceneOffsets.find((o) => o.scene.elements.some((e) => e.id === selectedElementId));
      if (match) {
        const localTime = playhead - match.start;
        splitElementAtPlayhead(selectedElementId, localTime);
        return;
      }
    }

    if (selectedTrackItem?.type === 'audio') {
      const target = currentProject.audioClips.find((c) => c.id === selectedTrackItem.id);
      if (target) {
        const len = (target.trimEnd - target.trimStart) || target.duration;
        const clipEnd = target.startTime + len;
        if (playhead <= target.startTime + 0.1 || playhead >= clipEnd - 0.1) {
          showToast('Move playhead inside audio clip to split');
          return;
        }
        const splitOffset = playhead - target.startTime;
        const splitSourceAt = target.trimStart + splitOffset;
        updateAudioClip(target.id, { trimEnd: Number(splitSourceAt.toFixed(2)) });
        addAudioClip({
          ...target,
          id: `aud-${Date.now()}`,
          name: `${target.name} (2)`,
          startTime: Number(playhead.toFixed(2)),
          trimStart: Number(splitSourceAt.toFixed(2)),
          trimEnd: target.trimEnd || target.duration,
        });
        showToast('Split audio clip at playhead');
        return;
      }
    }

    // Fallback: Split active scene at playhead
    const activeOffset = sceneOffsets.find((o) => playhead > o.start + 0.4 && playhead < o.end - 0.4);
    if (activeOffset) {
      const leftDur = Number((playhead - activeOffset.start).toFixed(2));
      const rightDur = Number((activeOffset.end - playhead).toFixed(2));
      const rightScene: WhiteboardScene = {
        ...activeOffset.scene,
        id: `scene-${Date.now()}`,
        title: `${activeOffset.scene.title} (Part 2)`,
        order: activeOffset.scene.order + 1,
        duration: rightDur,
        elements: activeOffset.scene.elements.map((e, i) => ({
          ...e,
          id: `${e.id}-s2-${i}`,
        })),
      };
      updateCurrentProject((p) => {
        const idx = p.scenes.findIndex((s) => s.id === activeOffset.scene.id);
        const next = [...p.scenes];
        next[idx] = { ...next[idx], duration: leftDur };
        next.splice(idx + 1, 0, rightScene);
        return { ...p, scenes: next.map((s, i) => ({ ...s, order: i })) };
      });
      setActiveScene(rightScene.id);
      showToast('Split scene at playhead');
      return;
    }

    showToast('Select a clip or move playhead inside a scene to split');
  };

  const handleDuplicateSelected = () => {
    if (selectedElementId) {
      duplicateElement(selectedElementId);
      return;
    }
    if (selectedTrackItem?.type === 'audio') {
      duplicateAudioClip(selectedTrackItem.id);
      return;
    }
    const activeSc = currentProject.scenes.find((s) => s.id === activeSceneId) ?? currentProject.scenes[0];
    if (activeSc) {
      addScene({
        title: `${activeSc.title} (Copy)`,
        narrationText: activeSc.narrationText,
        duration: activeSc.duration,
        backgroundType: activeSc.backgroundType,
        backgroundColor: activeSc.backgroundColor,
        transitionIn: activeSc.transitionIn,
        elements: activeSc.elements.map((el, i) => ({ ...el, id: `${el.id}-cp-${i}` })),
      });
      showToast(`Duplicated scene ${activeSc.title}`);
    }
  };

  const handleDeleteSelected = () => {
    if (selectedElementId) {
      deleteElement(selectedElementId);
      return;
    }
    if (selectedTrackItem?.type === 'audio') {
      rippleDeleteAudioClip(selectedTrackItem.id);
      onSelectTrackItem(null);
      return;
    }
    if (selectedTrackItem?.type === 'subtitle') {
      deleteSubtitle(selectedTrackItem.id);
      onSelectTrackItem(null);
      return;
    }
    if (activeSceneId && currentProject.scenes.length > 1) {
      rippleDeleteScene(activeSceneId);
    }
  };

  const handleDropAsset = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const raw = e.dataTransfer.getData('application/x-kalamdraw-asset');
    if (!raw) return;
    try {
      const asset = JSON.parse(raw) as AssetItem;
      const scroller = scrollRef.current;
      let dropTime = playhead;
      if (scroller) {
        const rect = scroller.getBoundingClientRect();
        const x = Math.max(0, e.clientX - rect.left + scroller.scrollLeft);
        dropTime = snapTime(x / pxPerSec);
      }

      const targetOffset =
        sceneOffsets.find((o) => dropTime >= o.start && dropTime <= o.end) ?? sceneOffsets[0];
      if (!targetOffset) return;
      setActiveScene(targetOffset.scene.id);
      const localStart = Math.max(0, Number((dropTime - targetOffset.start).toFixed(2)));

      const w = currentProject.canvasWidth * 0.28;
      const h = asset.paths ? w : w * 0.75;
      addElementToActiveScene({
        kind: asset.paths?.length ? 'svg' : 'raster',
        name: asset.name,
        x: Math.round((currentProject.canvasWidth - w) / 2),
        y: Math.round((currentProject.canvasHeight - h) / 2),
        width: Math.round(w),
        height: Math.round(h),
        rotation: 0,
        opacity: 1,
        startTime: localStart,
        drawDuration: 1.6,
        holdDuration: targetOffset.scene.duration,
        eraseDuration: 0,
        toolStyle: 'black-marker',
        handStyle: currentProject.scenes[0]?.elements[0]?.handStyle ?? 'right-marker-hand',
        drawDirection: 'normal',
        strokeColor: asset.paths?.[0]?.stroke ?? '#0f172a',
        fillColor: asset.paths?.[0]?.fill ?? '#e2e8f0',
        strokeWidth: 2.5,
        roughness: 0.4,
        svgViewBox: asset.viewBox ?? { width: 100, height: 100 },
        paths: asset.paths,
        assetId: asset.id,
      });
      setPlayhead(dropTime);
      showToast(`Dropped "${asset.name}" onto timeline at ${dropTime.toFixed(1)}s`);
    } catch {
      // ignore invalid drag payload
    }
  };

  // Touch pinch zoom handler
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      pinchRef.current = { dist, startZoom: timelineZoom };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const ratio = dist / (pinchRef.current.dist || 1);
      setTimelineZoom(Number((pinchRef.current.startZoom * ratio).toFixed(2)));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) pinchRef.current = null;
  };

  const renderWaveformBars = (clip: AudioClip) => {
    const peaks =
      clip.waveform && clip.waveform.length > 0
        ? clip.waveform.slice(0, 28)
        : Array.from({ length: 18 }, (_, i) => 0.25 + ((Math.sin(i * 1.4 + clip.name.length) + 1) / 2) * 0.65);
    return (
      <div className="flex items-center gap-[2px] h-4 px-1 opacity-75 pointer-events-none" aria-hidden="true">
        {peaks.map((p, idx) => (
          <span
            key={idx}
            className="w-[2px] rounded-full bg-current"
            style={{ height: `${Math.max(18, Math.round(p * 100))}%` }}
          />
        ))}
      </div>
    );
  };

  const renderTrackHeader = (
    id: string,
    label: string,
    icon: React.ReactNode,
    colorClass: string,
    onQuickAdd?: () => void
  ) => {
    const isLocked = locked.has(id);
    return (
      <div className="h-9 flex items-center justify-between gap-1 px-2 border-b border-white/5 bg-[#12161f] text-[11px] font-medium shrink-0">
        <div className="flex items-center gap-1.5 min-w-0 truncate">
          <span className={colorClass}>{icon}</span>
          <span className="truncate text-slate-300">{label}</span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {onQuickAdd && (
            <button
              type="button"
              onClick={onQuickAdd}
              aria-label={`Add ${label} at playhead`}
              title={`Add ${label}`}
              className="p-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/40 text-cyan-300 cursor-pointer"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => toggleLockTrack(id)}
            aria-label={`${isLocked ? 'Unlock' : 'Lock'} ${label} track`}
            title={isLocked ? `Unlock ${label}` : `Lock ${label}`}
            className={`p-1 rounded cursor-pointer ${
              isLocked ? 'text-amber-400 bg-amber-500/15' : 'text-slate-500 hover:text-slate-200'
            }`}
          >
            {isLocked ? <Lock className="w-3 h-3" aria-hidden="true" /> : <Unlock className="w-3 h-3" aria-hidden="true" />}
          </button>
        </div>
      </div>
    );
  };

  const tickStep = timelineZoom >= 1.8 ? 1 : timelineZoom >= 0.9 ? 2 : 5;
  const ticks = [];
  for (let t = 0; t <= Math.ceil(totalDur + 2); t += tickStep) ticks.push(t);

  const selectedSceneIdx = currentProject.scenes.findIndex((s) => s.id === activeSceneId);

  return (
    <section
      aria-label="Multi-Track Timeline"
      className="flex flex-col flex-1 min-h-0 bg-[#0d1017] text-slate-200 select-none"
      onPointerMove={handleTrackPointerMove}
      onPointerUp={handleTrackPointerUp}
      onPointerCancel={handleTrackPointerUp}
    >
      {/* Timeline Action Bar */}
      <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 border-b border-white/10 bg-[#141822] overflow-x-auto no-scrollbar shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleSplitAtPlayhead}
            aria-label="Split Clip at Playhead"
            className="inline-flex items-center gap-1 rounded-lg bg-white/5 hover:bg-sky-500/20 hover:text-sky-300 px-2.5 min-h-[34px] text-[11px] font-semibold cursor-pointer"
          >
            <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Split</span>
          </button>

          <button
            type="button"
            onClick={handleDuplicateSelected}
            aria-label="Duplicate Selected"
            className="inline-flex items-center gap-1 rounded-lg bg-white/5 hover:bg-white/10 px-2.5 min-h-[34px] text-[11px] font-semibold cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Duplicate</span>
          </button>

          <button
            type="button"
            onClick={handleDeleteSelected}
            aria-label="Delete Selected Clip"
            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 text-rose-300 hover:bg-rose-500/30 px-2.5 min-h-[34px] text-[11px] font-semibold cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Delete</span>
          </button>

          <button
            type="button"
            onClick={() => addScene()}
            aria-label="Add Scene"
            className="inline-flex items-center gap-1 rounded-lg bg-sky-500/20 text-sky-300 hover:bg-sky-500/30 px-2.5 min-h-[34px] text-[11px] font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Scene</span>
          </button>

          {selectedSceneIdx >= 0 && currentProject.scenes.length > 1 && (
            <div className="hidden sm:flex items-center gap-0.5 ml-1">
              <button
                type="button"
                disabled={selectedSceneIdx === 0}
                onClick={() => reorderScene(selectedSceneIdx, selectedSceneIdx - 1)}
                title="Move Scene Earlier"
                className="p-1.5 rounded bg-white/5 disabled:opacity-30 cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                disabled={selectedSceneIdx === currentProject.scenes.length - 1}
                onClick={() => reorderScene(selectedSceneIdx, selectedSceneIdx + 1)}
                title="Move Scene Later"
                className="p-1.5 rounded bg-white/5 disabled:opacity-30 cursor-pointer"
              >
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setFrameSnapping(!frameSnapping)}
            aria-pressed={frameSnapping}
            title="Frame Snapping"
            className={`inline-flex items-center gap-1 rounded-lg px-2 min-h-[34px] text-[11px] font-semibold cursor-pointer ${
              frameSnapping ? 'bg-sky-500 text-slate-950' : 'bg-white/5 text-slate-300'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Snap</span>
          </button>

          <button
            type="button"
            onClick={() => setTimelineZoom(timelineZoom - 0.25)}
            aria-label="Zoom Out Timeline"
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 cursor-pointer min-h-[34px] min-w-[34px] flex items-center justify-center"
          >
            <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <span className="text-[10px] font-mono text-slate-400 w-9 text-center">
            {timelineZoom.toFixed(1)}x
          </span>
          <button
            type="button"
            onClick={() => setTimelineZoom(timelineZoom + 0.25)}
            aria-label="Zoom In Timeline"
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 cursor-pointer min-h-[34px] min-w-[34px] flex items-center justify-center"
          >
            <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Scrollable Track Grid */}
      <div
        className={`flex flex-1 min-h-0 overflow-hidden transition-colors ${
          isDragOver ? 'ring-2 ring-inset ring-sky-400 bg-sky-950/20' : ''
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDropAsset}
      >
        {/* Fixed Left Track Header Column */}
        <div className="w-[88px] sm:w-[116px] shrink-0 border-r border-white/10 bg-[#11151e] flex flex-col">
          <div className="h-6 border-b border-white/10 px-2 flex items-center text-[10px] font-mono text-slate-500">
            TRACKS
          </div>
          <div className="flex-1 overflow-y-auto no-scrollbar">
            {renderTrackHeader('video', 'Video', <Film className="w-3.5 h-3.5" />, 'text-sky-400')}
            {renderTrackHeader('drawing', 'Draw', <PenTool className="w-3.5 h-3.5" />, 'text-amber-400')}
            {renderTrackHeader('image', 'Media', <ImageIcon className="w-3.5 h-3.5" />, 'text-emerald-400')}
            {renderTrackHeader('text', 'Text', <Type className="w-3.5 h-3.5" />, 'text-violet-400')}
            {renderTrackHeader('captions', 'Captions', <Captions className="w-3.5 h-3.5" />, 'text-cyan-400', () => {
              const targetScene =
                currentProject.scenes.find((s) => s.id === activeSceneId) ?? currentProject.scenes[0];
              if (!targetScene) return;
              const newId = addSubtitle({
                sceneId: targetScene.id,
                startTime: Number(playhead.toFixed(2)),
                endTime: Number((playhead + 3.0).toFixed(2)),
                text: currentProject.language === 'en' ? 'New editable caption' : 'यहाँ अपना कैप्शन लिखें',
                language: currentProject.language === 'en' ? 'en' : 'hi',
              });
              selectElement(null);
              onSelectTrackItem({ type: 'subtitle', id: newId });
              showToast('Added caption at playhead — drag or edit below');
            })}
            {renderTrackHeader('voiceover', 'Voice', <Volume2 className="w-3.5 h-3.5" />, 'text-indigo-400')}
            {renderTrackHeader('music', 'Music', <Music className="w-3.5 h-3.5" />, 'text-pink-400')}
          </div>
        </div>

        {/* Horizontally Scrollable Clips Viewport */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-auto relative touch-pan-x"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <div style={{ width: `${timelineWidthPx}px` }} className="relative min-h-full">
            {/* Time Ruler */}
            <div
              role="slider"
              aria-label="Timeline Scrub Ruler"
              aria-valuemin={0}
              aria-valuemax={totalDur}
              aria-valuenow={Number(playhead.toFixed(2))}
              tabIndex={0}
              onPointerDown={(e) => {
                if (scrollRef.current) seekFromClientX(e.clientX, scrollRef.current);
              }}
              className="h-6 border-b border-white/10 bg-[#151923] relative cursor-pointer sticky top-0 z-20"
            >
              {ticks.map((t) => (
                <div
                  key={t}
                  style={{ left: `${t * pxPerSec}px` }}
                  className="absolute top-0 bottom-0 border-l border-white/15 pl-1 text-[10px] font-mono text-slate-400 flex items-center"
                >
                  {t}s
                </div>
              ))}
            </div>

            {/* Playhead Cursor Line */}
            <div
              style={{ left: `${playhead * pxPerSec}px` }}
              className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-sky-400 z-30 shadow-[0_0_8px_rgba(56,189,248,0.8)]"
            >
              <div className="w-3 h-3 -ml-[5px] bg-sky-400 rotate-45 rounded-[2px]" />
            </div>

            {/* 1. Video / Scene Track */}
            <div className="h-9 border-b border-white/5 relative bg-[#10141c]">
              {sceneOffsets.map(({ scene, start }) => {
                const isSelected = scene.id === activeSceneId;
                const widthPx = Math.max(44, scene.duration * pxPerSec);
                return (
                  <div
                    key={scene.id}
                    style={{ left: `${start * pxPerSec}px`, width: `${widthPx}px` }}
                    onClick={() => {
                      setActiveScene(scene.id);
                      selectElement(null);
                      setPlayhead(start + 0.05);
                      onSelectTrackItem({ type: 'scene', id: scene.id });
                    }}
                    className={`absolute top-1 bottom-1 rounded-lg px-2 flex items-center justify-between gap-1 text-[11px] font-semibold cursor-pointer overflow-hidden border transition-all ${
                      isSelected
                        ? 'bg-sky-500/30 border-sky-400 text-white'
                        : 'bg-sky-900/30 border-sky-500/30 text-sky-200 hover:border-sky-400/60'
                    }`}
                  >
                    <span className="truncate">{scene.title}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[9px] font-mono opacity-75">{scene.duration.toFixed(1)}s</span>
                      {onOpenTransitionPicker && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveScene(scene.id);
                            onOpenTransitionPicker(scene.id);
                          }}
                          title={`Transition: ${scene.transitionIn}`}
                          className="w-4 h-4 rounded bg-white/15 hover:bg-sky-400 hover:text-slate-950 text-[9px] flex items-center justify-center font-bold"
                        >
                          ⇄
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 2. Drawing / Hand Strokes Track */}
            <div className="h-9 border-b border-white/5 relative">
              {sceneElementClips.freehand.map(({ el, globalStart, scene }) => {
                const isSel = selectedElementId === el.id;
                const dur = Math.max(0.4, el.drawDuration + el.holdDuration * 0.25);
                return (
                  <div
                    key={el.id}
                    style={{ left: `${globalStart * pxPerSec}px`, width: `${Math.max(38, dur * pxPerSec)}px` }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setActiveScene(scene.id);
                      selectElement(el.id);
                      onSelectTrackItem(null);
                      if (!locked.has('drawing')) {
                        setDragState({
                          kind: 'element',
                          id: el.id,
                          sceneId: scene.id,
                          startClientX: e.clientX,
                          origStart: globalStart,
                        });
                      }
                    }}
                    className={`absolute top-1 bottom-1 rounded-md px-1.5 flex items-center text-[10px] font-semibold cursor-grab active:cursor-grabbing truncate border ${
                      isSel
                        ? 'bg-amber-500 text-slate-950 border-white'
                        : 'bg-amber-500/25 border-amber-400/40 text-amber-200'
                    }`}
                  >
                    ✏️ {el.name}
                  </div>
                );
              })}
            </div>

            {/* 3. Image / SVG Elements Track */}
            <div className="h-9 border-b border-white/5 relative">
              {sceneElementClips.media.map(({ el, globalStart, scene }) => {
                const isSel = selectedElementId === el.id;
                const dur = Math.max(0.5, el.drawDuration + Math.min(scene.duration, el.holdDuration * 0.35));
                return (
                  <div
                    key={el.id}
                    style={{ left: `${globalStart * pxPerSec}px`, width: `${Math.max(40, dur * pxPerSec)}px` }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setActiveScene(scene.id);
                      selectElement(el.id);
                      onSelectTrackItem(null);
                      if (!locked.has('image')) {
                        setDragState({
                          kind: 'element',
                          id: el.id,
                          sceneId: scene.id,
                          startClientX: e.clientX,
                          origStart: globalStart,
                        });
                      }
                    }}
                    className={`absolute top-1 bottom-1 rounded-md px-1.5 flex items-center text-[10px] font-semibold cursor-grab active:cursor-grabbing truncate border ${
                      isSel
                        ? 'bg-emerald-500 text-slate-950 border-white'
                        : 'bg-emerald-500/25 border-emerald-400/40 text-emerald-200'
                    }`}
                  >
                    🎨 {el.name}
                  </div>
                );
              })}
            </div>

            {/* 4. Text / Handwriting Track */}
            <div className="h-9 border-b border-white/5 relative">
              {sceneElementClips.texts.map(({ el, globalStart, scene }) => {
                const isSel = selectedElementId === el.id;
                const dur = Math.max(0.5, el.drawDuration + Math.min(scene.duration, el.holdDuration * 0.4));
                return (
                  <div
                    key={el.id}
                    style={{ left: `${globalStart * pxPerSec}px`, width: `${Math.max(42, dur * pxPerSec)}px` }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setActiveScene(scene.id);
                      selectElement(el.id);
                      onSelectTrackItem(null);
                      if (!locked.has('text')) {
                        setDragState({
                          kind: 'element',
                          id: el.id,
                          sceneId: scene.id,
                          startClientX: e.clientX,
                          origStart: globalStart,
                        });
                      }
                    }}
                    className={`absolute top-1 bottom-1 rounded-md px-1.5 flex items-center text-[10px] font-semibold cursor-grab active:cursor-grabbing truncate border ${
                      isSel
                        ? 'bg-violet-500 text-white border-white'
                        : 'bg-violet-500/25 border-violet-400/40 text-violet-200'
                    }`}
                  >
                    T {el.text || el.name}
                  </div>
                );
              })}
            </div>

            {/* 5. Captions / Subtitles Track */}
            <div className="h-9 border-b border-white/5 relative">
              {(currentProject.subtitles ?? []).map((cue: SubtitleCue) => {
                const isSel = selectedTrackItem?.type === 'subtitle' && selectedTrackItem.id === cue.id;
                const dur = Math.max(0.5, cue.endTime - cue.startTime);
                return (
                  <div
                    key={cue.id}
                    style={{ left: `${cue.startTime * pxPerSec}px`, width: `${Math.max(40, dur * pxPerSec)}px` }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      selectElement(null);
                      onSelectTrackItem({ type: 'subtitle', id: cue.id });
                      if (!locked.has('captions')) {
                        setDragState({
                          kind: 'subtitle',
                          id: cue.id,
                          startClientX: e.clientX,
                          origStart: cue.startTime,
                        });
                      }
                    }}
                    className={`absolute top-1 bottom-1 rounded-md px-1.5 flex items-center text-[10px] font-semibold cursor-grab truncate border ${
                      isSel
                        ? 'bg-cyan-400 text-slate-950 border-white'
                        : 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200'
                    }`}
                  >
                    💬 {cue.text}
                  </div>
                );
              })}
            </div>

            {/* 6. Voiceover Track */}
            <div className="h-9 border-b border-white/5 relative">
              {voiceClips.map((clip) => {
                const isSel = selectedTrackItem?.type === 'audio' && selectedTrackItem.id === clip.id;
                const len = Math.max(0.5, (clip.trimEnd - clip.trimStart) || clip.duration);
                return (
                  <div
                    key={clip.id}
                    style={{ left: `${clip.startTime * pxPerSec}px`, width: `${Math.max(48, len * pxPerSec)}px` }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      selectElement(null);
                      onSelectTrackItem({ type: 'audio', id: clip.id });
                      if (!locked.has('voiceover')) {
                        setDragState({
                          kind: 'audio',
                          id: clip.id,
                          startClientX: e.clientX,
                          origStart: clip.startTime,
                        });
                      }
                    }}
                    className={`absolute top-1 bottom-1 rounded-md px-1.5 flex items-center justify-between gap-1 text-[10px] font-semibold cursor-grab truncate border ${
                      isSel
                        ? 'bg-indigo-500 text-white border-white'
                        : 'bg-indigo-500/25 border-indigo-400/40 text-indigo-200'
                    }`}
                  >
                    <span className="truncate">🎙 {clip.name}</span>
                    {renderWaveformBars(clip)}
                  </div>
                );
              })}
            </div>

            {/* 7. Music & SFX Track */}
            <div className="h-9 border-b border-white/5 relative">
              {musicClips.map((clip) => {
                const isSel = selectedTrackItem?.type === 'audio' && selectedTrackItem.id === clip.id;
                const len = Math.max(0.5, (clip.trimEnd - clip.trimStart) || clip.duration);
                return (
                  <div
                    key={clip.id}
                    style={{ left: `${clip.startTime * pxPerSec}px`, width: `${Math.max(48, len * pxPerSec)}px` }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      selectElement(null);
                      onSelectTrackItem({ type: 'audio', id: clip.id });
                      if (!locked.has('music')) {
                        setDragState({
                          kind: 'audio',
                          id: clip.id,
                          startClientX: e.clientX,
                          origStart: clip.startTime,
                        });
                      }
                    }}
                    className={`absolute top-1 bottom-1 rounded-md px-1.5 flex items-center justify-between gap-1 text-[10px] font-semibold cursor-grab truncate border ${
                      isSel
                        ? 'bg-pink-500 text-white border-white'
                        : 'bg-pink-500/25 border-pink-400/40 text-pink-200'
                    }`}
                  >
                    <span className="truncate">🎵 {clip.name}</span>
                    {renderWaveformBars(clip)}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
