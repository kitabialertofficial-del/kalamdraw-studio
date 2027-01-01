import React, { useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { StudioCanvasPreview } from '../StudioCanvasPreview';
import { getProjectTotalDuration, resolveSceneAtGlobalTime } from '../../engine/sceneRenderer';
import type { AspectRatioPreset, WhiteboardProject } from '../../types/studio';

const ASPECT_RATIOS: AspectRatioPreset[] = ['16:9', '9:16', '1:1', '4:5', '4:3'];

export function formatSmpte(seconds: number, fps: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const frames = Math.floor((safe - Math.floor(safe)) * fps);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(mins)}:${pad(secs)}:${pad(frames)}`;
}

interface StudioPreviewStageProps {
  project: WhiteboardProject;
  playhead: number;
  isPlaying: boolean;
  zoom: number;
  isFullscreen: boolean;
  selectedElementId: string | null;
  selectedElementIds: string[];
  selectedSubtitleId?: string | null;
  mode: 'select' | 'draw' | 'bezier';
  liveStroke: Array<{ x: number; y: number }>;
  bezierAnchors: Array<{ x: number; y: number }>;
  previewScale: number;
  onTogglePlay: () => void;
  onStepFrames: (delta: number) => void;
  onSetZoom: (z: number) => void;
  onToggleFullscreen: () => void;
  onChangeAspectRatio: (ratio: AspectRatioPreset) => void;
  onCommitBezier?: (closed: boolean) => void;
  onClearBezier?: () => void;
  onQuickAddCaption?: () => void;
  onPointerDown: (e: React.PointerEvent<HTMLCanvasElement>, coords: { x: number; y: number }) => void;
  onPointerMove: (e: React.PointerEvent<HTMLCanvasElement>, coords: { x: number; y: number }) => void;
  onPointerUp: (e: React.PointerEvent<HTMLCanvasElement>) => void;
  onContextMenu: (e: React.MouseEvent<HTMLCanvasElement>) => void;
}

export const StudioPreviewStage: React.FC<StudioPreviewStageProps> = ({
  project,
  playhead,
  isPlaying,
  zoom,
  isFullscreen,
  selectedElementId,
  selectedElementIds,
  selectedSubtitleId,
  mode,
  liveStroke,
  bezierAnchors,
  previewScale,
  onTogglePlay,
  onStepFrames,
  onSetZoom,
  onToggleFullscreen,
  onChangeAspectRatio,
  onCommitBezier,
  onClearBezier,
  onQuickAddCaption,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onContextMenu,
}) => {
  const totalDur = useMemo(() => getProjectTotalDuration(project), [project]);
  const resolved = useMemo(
    () =>
      resolveSceneAtGlobalTime(project, playhead) ?? {
        scene: project.scenes[0],
        sceneIndex: 0,
        sceneLocalTime: 0,
      },
    [project, playhead]
  );

  const activeSubCue = useMemo(() => {
    const cue = (project.subtitles ?? []).find(
      (s) => playhead >= s.startTime && playhead <= s.endTime
    );
    return cue
      ? {
          id: cue.id,
          text: cue.text,
          startTime: cue.startTime,
          endTime: cue.endTime,
          currentTime: playhead,
          x: cue.x,
          y: cue.y,
          fontSize: cue.fontSize,
          fontFamily: cue.fontFamily,
          color: cue.color,
          bgColor: cue.bgColor,
          highlightColor: cue.highlightColor,
          boxStyle: cue.boxStyle,
        }
      : undefined;
  }, [project.subtitles, playhead]);

  const isPortrait = project.canvasHeight > project.canvasWidth;

  return (
    <section
      aria-label="Video Preview Stage"
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex flex-col bg-[#08090c] text-slate-100'
          : 'relative flex flex-col bg-[#090b0f] border-b border-[var(--border-subtle)] shrink-0'
      }
    >
      {/* Top Preview Mini-Controls: Aspect Ratio + Add Caption + Zoom */}
      <div className="flex items-center justify-between gap-2 px-2.5 sm:px-4 py-1.5 border-b border-white/5 bg-[#10131a]/90 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1" role="group" aria-label="Aspect Ratio Switcher">
          {ASPECT_RATIOS.map((ratio) => {
            const active = project.aspectRatio === ratio;
            return (
              <button
                key={ratio}
                type="button"
                onClick={() => onChangeAspectRatio(ratio)}
                aria-pressed={active}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors min-h-[28px] ${
                  active
                    ? 'bg-sky-500 text-slate-950 font-bold'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                {ratio}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onQuickAddCaption && !isPlaying && (
            <button
              type="button"
              onClick={onQuickAddCaption}
              aria-label="Quick Add Caption"
              title="Add Editable Caption at Playhead"
              className="px-2 py-1 rounded-md bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-300 text-[11px] font-bold cursor-pointer mr-1"
            >
              + Caption
            </button>
          )}
          <button
            type="button"
            onClick={() => onSetZoom(Math.max(0.5, Number((zoom - 0.15).toFixed(2))))}
            aria-label="Zoom Out Canvas"
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onSetZoom(1)}
            title="Reset Canvas Zoom"
            className="px-1.5 py-0.5 rounded text-[11px] font-mono text-slate-300 hover:bg-white/10 cursor-pointer"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => onSetZoom(Math.min(2.5, Number((zoom + 0.15).toFixed(2))))}
            aria-label="Zoom In Canvas"
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Minimize Preview' : 'Fullscreen Preview'}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-sky-400 cursor-pointer ml-1"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Main Canvas Viewport (perfectly centered for both 16:9 and 9:16) */}
      <div
        className={`relative flex-1 flex items-center justify-center overflow-auto p-2 sm:p-3 ${
          isFullscreen
            ? 'min-h-0'
            : isPortrait
              ? 'h-[300px] sm:h-[340px] lg:h-[380px]'
              : 'h-[210px] sm:h-[260px] lg:h-[320px]'
        }`}
      >
        <div
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'center center',
            aspectRatio: `${project.canvasWidth} / ${project.canvasHeight}`,
          }}
          className={`relative mx-auto flex items-center justify-center transition-transform duration-75 shadow-2xl shadow-black/80 rounded-lg overflow-hidden ring-1 ring-white/10 ${
            isFullscreen
              ? 'max-h-[75dvh] max-w-[94vw] h-full'
              : isPortrait
                ? 'h-full max-h-[282px] sm:max-h-[320px] lg:max-h-[358px] max-w-full'
                : 'w-full max-w-[540px] max-h-[188px] sm:max-h-[236px] lg:max-h-[296px]'
          }`}
        >
          <StudioCanvasPreview
            project={project}
            scene={resolved.scene}
            sceneTime={resolved.sceneLocalTime}
            selectedElementId={mode === 'select' ? selectedElementId : null}
            selectedElementIds={mode === 'select' ? selectedElementIds : []}
            selectedSubtitleId={mode === 'select' ? selectedSubtitleId : null}
            showSelectionBox={!isPlaying && mode === 'select'}
            editorMode={!isPlaying && !isFullscreen}
            subtitleCue={activeSubCue}
            previewScale={previewScale}
            className={`w-full h-full ${mode !== 'select' ? 'cursor-crosshair' : 'cursor-grab'}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onContextMenu={onContextMenu}
          />

          {/* Live Freehand Stroke Overlay */}
          {liveStroke.length > 1 && (
            <svg
              viewBox={`0 0 ${project.canvasWidth} ${project.canvasHeight}`}
              className="pointer-events-none absolute inset-0 w-full h-full"
            >
              <polyline
                fill="none"
                stroke="#0ea5e9"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={liveStroke.map((p) => `${p.x},${p.y}`).join(' ')}
              />
            </svg>
          )}

          {/* Bezier Anchor Preview Overlay */}
          {mode === 'bezier' && bezierAnchors.length > 0 && (
            <svg
              viewBox={`0 0 ${project.canvasWidth} ${project.canvasHeight}`}
              className="pointer-events-none absolute inset-0 w-full h-full"
            >
              <polyline
                fill="none"
                stroke="#0ea5e9"
                strokeWidth="3"
                strokeDasharray="6 4"
                points={bezierAnchors.map((a) => `${a.x},${a.y}`).join(' ')}
              />
              {bezierAnchors.map((a, idx) => (
                <circle
                  key={idx}
                  cx={a.x}
                  cy={a.y}
                  r="6"
                  fill="#ffffff"
                  stroke="#0ea5e9"
                  strokeWidth="2.5"
                />
              ))}
            </svg>
          )}
        </div>

        {/* Floating Bezier Commit Bar */}
        {mode === 'bezier' && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-full bg-slate-900/95 border border-sky-500/50 px-3 py-1.5 shadow-xl text-xs">
            <span className="text-sky-300 font-semibold">
              Pen: {bezierAnchors.length} pts
            </span>
            {bezierAnchors.length >= 2 && (
              <>
                <button
                  type="button"
                  onClick={() => onCommitBezier?.(false)}
                  className="rounded-full bg-emerald-500 text-slate-950 font-bold px-2.5 py-0.5 cursor-pointer"
                >
                  Open Path
                </button>
                <button
                  type="button"
                  onClick={() => onCommitBezier?.(true)}
                  className="rounded-full bg-sky-500 text-slate-950 font-bold px-2.5 py-0.5 cursor-pointer"
                >
                  Close Shape
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => onClearBezier?.()}
              className="rounded-full bg-white/10 text-slate-200 px-2 py-0.5 cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}
      </div>

      {/* Transport Bar directly under Preview */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#11141c] border-t border-white/5 text-xs">
        <div className="flex items-center gap-1.5 font-mono text-[11px] sm:text-xs">
          <span className="text-sky-400 font-bold" data-testid="preview-timecode">
            {formatSmpte(playhead, project.fps)}
          </span>
          <span className="text-slate-500">/</span>
          <span className="text-slate-400">{formatSmpte(totalDur, project.fps)}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onStepFrames(-1)}
            aria-label="Previous Frame"
            title="Step -1 Frame"
            className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause Playback' : 'Play Playback'}
            className="inline-flex items-center justify-center min-w-[44px] min-h-[40px] rounded-full bg-white text-slate-950 hover:bg-sky-400 font-bold shadow cursor-pointer transition-colors"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onStepFrames(1)}
            aria-label="Next Frame"
            title="Step +1 Frame"
            className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="text-[11px] text-slate-400 truncate max-w-[110px] sm:max-w-[180px] text-right">
          {resolved.scene.title}
        </div>
      </div>
    </section>
  );
};
