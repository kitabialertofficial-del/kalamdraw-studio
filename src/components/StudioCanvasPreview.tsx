import React, { useEffect, useRef } from 'react';
import type { WhiteboardProject, WhiteboardScene } from '../types/studio';
import { renderSceneAtTime } from '../engine/sceneRenderer';

interface Props {
  project: WhiteboardProject;
  scene: WhiteboardScene;
  sceneTime: number;
  selectedElementId?: string | null;
  selectedElementIds?: string[];
  selectedSubtitleId?: string | null;
  showSelectionBox?: boolean;
  editorMode?: boolean;
  subtitleText?: string;
  subtitleCue?: {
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
  };
  previewScale?: number;
  className?: string;
  onPointerDown?: (e: React.PointerEvent<HTMLCanvasElement>, coords: { x: number; y: number }) => void;
  onPointerMove?: (e: React.PointerEvent<HTMLCanvasElement>, coords: { x: number; y: number }) => void;
  onPointerUp?: (e: React.PointerEvent<HTMLCanvasElement>, coords: { x: number; y: number }) => void;
  onContextMenu?: (e: React.MouseEvent<HTMLCanvasElement>, coords: { x: number; y: number }) => void;
}

export const StudioCanvasPreview: React.FC<Props> = ({
  project,
  scene,
  sceneTime,
  selectedElementId,
  selectedElementIds,
  selectedSubtitleId,
  showSelectionBox = false,
  editorMode = false,
  subtitleText,
  subtitleCue,
  previewScale = 1,
  className = '',
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onContextMenu,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const renderW = Math.max(320, Math.round(project.canvasWidth * previewScale));
  const renderH = Math.max(240, Math.round(project.canvasHeight * previewScale));
  const isPortrait = project.canvasHeight > project.canvasWidth;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderSceneAtTime(ctx, scene, sceneTime, project.canvasWidth, project.canvasHeight, {
      selectedElementId,
      selectedElementIds,
      selectedSubtitleId,
      showSelectionBox,
      editorMode,
      projectOverlays: editorMode ? project : undefined,
      showSubtitles: subtitleText,
      subtitleCue,
    });
  }, [
    project,
    scene,
    sceneTime,
    selectedElementId,
    selectedElementIds,
    selectedSubtitleId,
    showSelectionBox,
    editorMode,
    subtitleText,
    subtitleCue,
    renderW,
    renderH,
  ]);

  const toCanonicalCoords = (e: { clientX: number; clientY: number }) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / (rect.width || 1);
    const ry = (e.clientY - rect.top) / (rect.height || 1);
    return {
      x: rx * project.canvasWidth,
      y: ry * project.canvasHeight,
    };
  };

  return (
    <canvas
      ref={canvasRef}
      width={renderW}
      height={renderH}
      className={`studio-touch-canvas block mx-auto ${
        isPortrait ? 'h-full w-auto max-w-full max-h-full' : 'w-full h-auto max-w-full max-h-full'
      } rounded-xl shadow-lg border border-slate-300/60 dark:border-slate-700 ${className}`}
      style={{ aspectRatio: `${project.canvasWidth} / ${project.canvasHeight}` }}
      onPointerDown={(e) => onPointerDown?.(e, toCanonicalCoords(e))}
      onPointerMove={(e) => onPointerMove?.(e, toCanonicalCoords(e))}
      onPointerUp={(e) => onPointerUp?.(e, toCanonicalCoords(e))}
      onPointerCancel={(e) => onPointerUp?.(e, toCanonicalCoords(e))}
      onContextMenu={(e) => onContextMenu?.(e, toCanonicalCoords(e))}
    />
  );
};
