import React, { useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Trash2 } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { getProjectTotalDuration } from '../engine/sceneRenderer';
import { decodeAudioClipToBuffer } from '../services/voiceStudio';
import { StudioTopBar } from '../components/studio/StudioTopBar';
import { StudioPreviewStage } from '../components/studio/StudioPreviewStage';
import {
  StudioMultiTrackTimeline,
  type SelectedAudioOrSub,
} from '../components/studio/StudioMultiTrackTimeline';
import { ContextualInspectorSheet } from '../components/studio/ContextualInspectorSheet';

export const TimelineEditorScreen: React.FC = () => {
  const {
    currentProject,
    selectedElementId,
    multiSelectedIds,
    playhead,
    isPlaying,
    setPlayhead,
    stepFrames,
    setIsPlaying,
    selectElement,
    reframeCanvas,
    addTimelineMarker,
    deleteTimelineMarker,
    setScreen,
  } = useStudioStore();

  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedTrackItem, setSelectedTrackItem] = useState<SelectedAudioOrSub | null>(null);
  const [markerLabel, setMarkerLabel] = useState('Beat');
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);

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

    const startAudio = async () => {
      if (typeof AudioContext === 'undefined' || currentProject.audioClips.length === 0) return;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const startPlayhead = useStudioStore.getState().playhead;
      for (const clip of currentProject.audioClips) {
        if (clip.muted) continue;
        const buf = await decodeAudioClipToBuffer(ctx, clip);
        if (!buf || audioCtxRef.current !== ctx) continue;
        const len = (clip.trimEnd - clip.trimStart) || clip.duration;
        const clipEnd = clip.startTime + len;
        if (clipEnd <= startPlayhead) continue;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const gain = ctx.createGain();
        gain.gain.value = clip.volume;
        src.connect(gain);
        gain.connect(ctx.destination);
        const offsetInClip = Math.max(0, startPlayhead - clip.startTime);
        const when = clip.startTime > startPlayhead ? ctx.currentTime + (clip.startTime - startPlayhead) : ctx.currentTime;
        src.start(when, clip.trimStart + offsetInClip, Math.max(0.1, len - offsetInClip));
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
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
        audioCtxRef.current = null;
      }
    };
  }, [isPlaying, currentProject?.id]);

  if (!currentProject) {
    return <div className="p-6 text-center text-slate-300">Open a project first to use the timeline.</div>;
  }

  return (
    <div className="flex flex-col flex-1 h-full min-h-0 overflow-hidden bg-[var(--bg-app)] text-[var(--fg-primary)]">
      <StudioTopBar
        isFullscreenPreview={isFullscreen}
        onToggleFullscreen={() => setIsFullscreen((v) => !v)}
        onBack={() => setScreen('editor')}
      />

      {/* Markers Ribbon */}
      <div className="flex items-center gap-2 px-3 py-1.5 bg-[#12161f] border-b border-white/10 text-xs overflow-x-auto shrink-0">
        <span className="text-[11px] font-semibold text-amber-400">Markers:</span>
        <input
          type="text"
          value={markerLabel}
          onChange={(e) => setMarkerLabel(e.target.value)}
          aria-label="Scene Marker Label"
          className="w-24 rounded-md border border-white/15 bg-[#0d1017] px-2 py-0.5 text-[11px]"
        />
        <button
          type="button"
          onClick={() => addTimelineMarker(playhead, markerLabel || 'Beat')}
          className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 text-amber-300 px-2 py-1 text-[11px] font-semibold cursor-pointer"
        >
          <BookmarkPlus className="w-3 h-3" /> Add Marker
        </button>

        {(currentProject.markers ?? []).map((mk) => (
          <div
            key={mk.id}
            className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2 py-0.5 text-[11px]"
          >
            <button
              type="button"
              onClick={() => setPlayhead(mk.time)}
              className="text-amber-300 font-medium cursor-pointer"
            >
              {mk.label} ({mk.time.toFixed(1)}s)
            </button>
            <button
              type="button"
              onClick={() => deleteTimelineMarker(mk.id)}
              aria-label={`Remove marker ${mk.label}`}
              className="text-rose-400 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>

      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <StudioPreviewStage
            project={currentProject}
            playhead={playhead}
            isPlaying={isPlaying}
            zoom={zoom}
            isFullscreen={isFullscreen}
            selectedElementId={selectedElementId}
            selectedElementIds={multiSelectedIds}
            mode="select"
            liveStroke={[]}
            bezierAnchors={[]}
            previewScale={0.85}
            onTogglePlay={() => setIsPlaying(!isPlaying)}
            onStepFrames={(delta) => stepFrames(delta)}
            onSetZoom={setZoom}
            onToggleFullscreen={() => setIsFullscreen((v) => !v)}
            onChangeAspectRatio={(ratio) => reframeCanvas(ratio)}
            onPointerDown={() => undefined}
            onPointerMove={() => undefined}
            onPointerUp={() => undefined}
            onContextMenu={(e) => e.preventDefault()}
          />

          <StudioMultiTrackTimeline
            selectedTrackItem={selectedTrackItem}
            onSelectTrackItem={setSelectedTrackItem}
          />
        </div>

        <ContextualInspectorSheet
          selectedTrackItem={selectedTrackItem}
          onClearSelection={() => {
            selectElement(null);
            setSelectedTrackItem(null);
          }}
        />
      </div>
    </div>
  );
};
