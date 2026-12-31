import React, { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Copy,
  Crop,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Link2,
  Scissors,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import { BUNDLED_FONTS } from '../../services/fonts';
import { smoothSvgPath } from '../../engine/svgPathEngine';
import { buildAnimationPresetPatch, type AnimationPresetId } from '../../engine/graphicsOps';
import { detectSilenceRegionsFromWav } from '../../services/voiceStudio';
import type { SelectedAudioOrSub } from './StudioMultiTrackTimeline';
import type {
  BlendModeType,
  ClipMaskShape,
  DrawingToolStyle,
  HandStyleId,
  TextRevealMode,
} from '../../types/studio';

interface ContextualInspectorSheetProps {
  selectedTrackItem: SelectedAudioOrSub | null;
  onClearSelection: () => void;
  onSwitchDrawTool?: (tool: DrawingToolStyle) => void;
}

const DRAWING_TOOLS: Array<{ id: DrawingToolStyle; label: string }> = [
  { id: 'black-marker', label: 'Black Marker' },
  { id: 'blue-marker', label: 'Blue Marker' },
  { id: 'red-marker', label: 'Red Marker' },
  { id: 'pencil', label: 'Pencil' },
  { id: 'pen', label: 'Fine Pen' },
  { id: 'brush', label: 'Brush' },
  { id: 'sketch', label: 'Sketch' },
  { id: 'chalk', label: 'Chalk' },
];

export const ContextualInspectorSheet: React.FC<ContextualInspectorSheetProps> = ({
  selectedTrackItem,
  onClearSelection,
  onSwitchDrawTool,
}) => {
  const {
    currentProject,
    activeSceneId,
    selectedElementId,
    playhead,
    updateElement,
    deleteElement,
    duplicateElement,
    reorderElementZ,
    alignSelected,
    updateAudioClip,
    duplicateAudioClip,
    rippleDeleteAudioClip,
    updateSubtitle,
    deleteSubtitle,
    showToast,
  } = useStudioStore();

  const [subTab, setSubTab] = useState<'style' | 'crop' | 'animate'>('style');

  if (!currentProject) return null;
  const activeScene =
    currentProject.scenes.find((s) => s.id === activeSceneId) ?? currentProject.scenes[0];
  const selectedEl = activeScene?.elements.find((e) => e.id === selectedElementId) ?? null;

  const selectedAudio =
    selectedTrackItem?.type === 'audio'
      ? currentProject.audioClips.find((c) => c.id === selectedTrackItem.id) ?? null
      : null;

  const selectedSub =
    selectedTrackItem?.type === 'subtitle'
      ? (currentProject.subtitles ?? []).find((s) => s.id === selectedTrackItem.id) ?? null
      : null;

  if (!selectedEl && !selectedAudio && !selectedSub) return null;

  // Compute active scene global offset for audio synchronization
  let sceneGlobalStart = 0;
  for (const s of currentProject.scenes) {
    if (s.id === activeScene?.id) break;
    sceneGlobalStart += s.duration;
  }

  return (
    <aside
      aria-label="Contextual Editing Inspector"
      className="border-t border-white/10 bg-[#151923] text-slate-100 max-h-[240px] lg:max-h-full lg:w-[320px] lg:border-t-0 lg:border-l overflow-y-auto shrink-0 z-20"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/10 bg-[#191e2a] sticky top-0 z-10">
        <div className="min-w-0">
          <span className="text-[10px] uppercase tracking-wider text-sky-400 font-bold block">
            {selectedAudio
              ? 'Audio Controls'
              : selectedSub
                ? 'Caption Controls'
                : selectedEl?.kind === 'text'
                  ? 'Text Inspector'
                  : selectedEl?.kind === 'freehand'
                    ? 'Drawing Inspector'
                    : 'Media & Vector Inspector'}
          </span>
          <span className="text-xs font-semibold truncate block">
            {selectedAudio?.name ?? selectedSub?.text ?? selectedEl?.name}
          </span>
        </div>

        <button
          type="button"
          onClick={onClearSelection}
          aria-label="Close Contextual Panel"
          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* AUDIO INSPECTOR */}
      {selectedAudio && (
        <div className="p-3 space-y-3 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => updateAudioClip(selectedAudio.id, { muted: !selectedAudio.muted })}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold cursor-pointer ${
                selectedAudio.muted ? 'bg-rose-500/20 text-rose-300' : 'bg-white/10 text-slate-100'
              }`}
            >
              {selectedAudio.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span>{selectedAudio.muted ? 'Muted' : `${Math.round(selectedAudio.volume * 100)}%`}</span>
            </button>

            <input
              type="range"
              min="0"
              max="1.5"
              step="0.05"
              aria-label="Audio Volume"
              value={selectedAudio.volume}
              onChange={(e) => updateAudioClip(selectedAudio.id, { volume: Number(e.target.value) })}
              className="flex-1 accent-sky-400"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[10px] text-slate-400">Trim Start ({selectedAudio.trimStart.toFixed(1)}s)</span>
              <input
                type="range"
                min="0"
                max={Math.max(0.2, selectedAudio.duration - 0.3)}
                step="0.1"
                value={selectedAudio.trimStart}
                onChange={(e) => updateAudioClip(selectedAudio.id, { trimStart: Number(e.target.value) })}
                className="w-full accent-sky-400"
              />
            </label>
            <label className="block">
              <span className="text-[10px] text-slate-400">Trim End ({selectedAudio.trimEnd.toFixed(1)}s)</span>
              <input
                type="range"
                min={selectedAudio.trimStart + 0.2}
                max={Math.max(1, selectedAudio.duration)}
                step="0.1"
                value={selectedAudio.trimEnd || selectedAudio.duration}
                onChange={(e) => updateAudioClip(selectedAudio.id, { trimEnd: Number(e.target.value) })}
                className="w-full accent-sky-400"
              />
            </label>
            <label className="block">
              <span className="text-[10px] text-slate-400">Fade In ({selectedAudio.fadeIn.toFixed(1)}s)</span>
              <input
                type="range"
                min="0"
                max="5"
                step="0.1"
                value={selectedAudio.fadeIn}
                onChange={(e) => updateAudioClip(selectedAudio.id, { fadeIn: Number(e.target.value) })}
                className="w-full accent-emerald-400"
              />
            </label>
            <label className="block">
              <span className="text-[10px] text-slate-400">Fade Out ({selectedAudio.fadeOut.toFixed(1)}s)</span>
              <input
                type="range"
                min="0"
                max="5"
                step="0.1"
                value={selectedAudio.fadeOut}
                onChange={(e) => updateAudioClip(selectedAudio.id, { fadeOut: Number(e.target.value) })}
                className="w-full accent-emerald-400"
              />
            </label>
          </div>

          {/* Synchronization & Silence Tools */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                updateAudioClip(selectedAudio.id, { startTime: Number(sceneGlobalStart.toFixed(2)) });
                showToast(`Synced audio to "${activeScene?.title}" (${sceneGlobalStart.toFixed(1)}s)`);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-500/20 text-sky-300 px-2.5 py-1.5 font-semibold cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sync to Scene</span>
            </button>

            <button
              type="button"
              onClick={() => {
                updateAudioClip(selectedAudio.id, { startTime: Number(playhead.toFixed(2)) });
                showToast(`Moved audio start to ${playhead.toFixed(2)}s`);
              }}
              className="rounded-lg bg-white/10 px-2.5 py-1.5 font-semibold cursor-pointer"
            >
              Align to Playhead
            </button>

            {selectedAudio.dataUrl?.startsWith('data:audio/wav;base64,') && (
              <button
                type="button"
                onClick={() => {
                  const gaps = detectSilenceRegionsFromWav(selectedAudio.dataUrl!);
                  showToast(
                    gaps.length > 0
                      ? `Detected ${gaps.length} silence gap(s) starting at ${gaps[0].start.toFixed(1)}s`
                      : 'No silence gaps found in waveform'
                  );
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 text-amber-300 px-2.5 py-1.5 font-semibold cursor-pointer"
              >
                <Scissors className="w-3 h-3" />
                <span>Detect Silence</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => duplicateAudioClip(selectedAudio.id)}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1.5 cursor-pointer"
            >
              <Copy className="w-3 h-3" /> Copy
            </button>
            <button
              type="button"
              onClick={() => {
                rippleDeleteAudioClip(selectedAudio.id);
                onClearSelection();
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 text-rose-300 px-2 py-1.5 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" /> Delete
            </button>
          </div>
        </div>
      )}

      {/* SUBTITLE / CAPTION INSPECTOR */}
      {selectedSub && (
        <div className="p-3 space-y-2.5 text-xs">
          <textarea
            rows={2}
            value={selectedSub.text}
            onChange={(e) => updateSubtitle(selectedSub.id, { text: e.target.value })}
            aria-label="Caption Text"
            className="w-full rounded-lg border border-white/15 bg-[#0e1118] px-2.5 py-1.5 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <label>
              <span className="text-[10px] text-slate-400">Start (s)</span>
              <input
                type="number"
                step="0.1"
                min="0"
                value={selectedSub.startTime}
                onChange={(e) => updateSubtitle(selectedSub.id, { startTime: Number(e.target.value) })}
                className="w-full rounded border border-white/15 bg-[#0e1118] px-2 py-1"
              />
            </label>
            <label>
              <span className="text-[10px] text-slate-400">End (s)</span>
              <input
                type="number"
                step="0.1"
                min={selectedSub.startTime + 0.2}
                value={selectedSub.endTime}
                onChange={(e) => updateSubtitle(selectedSub.id, { endTime: Number(e.target.value) })}
                className="w-full rounded border border-white/15 bg-[#0e1118] px-2 py-1"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => {
              deleteSubtitle(selectedSub.id);
              onClearSelection();
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 text-rose-300 px-3 py-1.5 font-semibold cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Remove Caption
          </button>
        </div>
      )}

      {/* CANVAS ELEMENT INSPECTOR (Text / Drawing / Image / SVG) */}
      {selectedEl && (
        <div className="p-3 space-y-3 text-xs">
          {/* Sub-tabs */}
          <div className="flex items-center gap-1 bg-[#0e1118] p-1 rounded-lg">
            {(['style', 'crop', 'animate'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSubTab(t)}
                className={`flex-1 py-1 rounded-md text-[11px] font-semibold capitalize cursor-pointer ${
                  subTab === t ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t === 'crop' ? 'Transform & Crop' : t}
              </button>
            ))}
          </div>

          {/* TAB 1: STYLE (tailored for Text vs Drawing vs Image/SVG) */}
          {subTab === 'style' && selectedEl.kind === 'text' && (
            <div className="space-y-2.5">
              <textarea
                rows={2}
                value={selectedEl.text ?? ''}
                onChange={(e) => updateElement(selectedEl.id, { text: e.target.value })}
                aria-label="Edit Selected Text"
                className="w-full rounded-lg border border-white/15 bg-[#0e1118] px-2.5 py-1.5 text-sm"
              />

              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Font Family"
                  value={selectedEl.fontFamily ?? BUNDLED_FONTS[0].family}
                  onChange={(e) => updateElement(selectedEl.id, { fontFamily: e.target.value })}
                  className="rounded-lg border border-white/15 bg-[#0e1118] px-2 py-1.5"
                >
                  {BUNDLED_FONTS.map((f) => (
                    <option key={f.id} value={f.family}>{f.name}</option>
                  ))}
                </select>

                <select
                  aria-label="Reveal Animation"
                  value={selectedEl.textRevealMode ?? 'letter'}
                  onChange={(e) => updateElement(selectedEl.id, { textRevealMode: e.target.value as TextRevealMode })}
                  className="rounded-lg border border-white/15 bg-[#0e1118] px-2 py-1.5"
                >
                  <option value="letter">Letter by Letter</option>
                  <option value="word">Word by Word</option>
                  <option value="line">Line by Line</option>
                  <option value="fade">Smooth Fade</option>
                </select>
              </div>

              {/* Font Size + Color + Alignment */}
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 flex-1 min-w-[120px]">
                  <span className="text-[10px] text-slate-400">Size {selectedEl.fontSize ?? 42}</span>
                  <input
                    type="range"
                    min="18"
                    max="120"
                    value={selectedEl.fontSize ?? 42}
                    onChange={(e) => updateElement(selectedEl.id, { fontSize: Number(e.target.value) })}
                    className="flex-1 accent-sky-400"
                  />
                </label>

                <input
                  type="color"
                  aria-label="Text Color"
                  value={selectedEl.strokeColor}
                  onChange={(e) => updateElement(selectedEl.id, { strokeColor: e.target.value })}
                  className="w-8 h-8 rounded cursor-pointer bg-transparent"
                />

                <div className="flex items-center gap-0.5 bg-[#0e1118] rounded-lg p-0.5">
                  <button
                    type="button"
                    aria-label="Align Text Left"
                    onClick={() => updateElement(selectedEl.id, { textAlign: 'left' })}
                    className={`p-1.5 rounded cursor-pointer ${selectedEl.textAlign !== 'center' && selectedEl.textAlign !== 'right' ? 'bg-sky-500 text-slate-950' : ''}`}
                  >
                    <AlignLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Align Text Center"
                    onClick={() => updateElement(selectedEl.id, { textAlign: 'center' })}
                    className={`p-1.5 rounded cursor-pointer ${selectedEl.textAlign === 'center' ? 'bg-sky-500 text-slate-950' : ''}`}
                  >
                    <AlignCenter className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Align Text Right"
                    onClick={() => updateElement(selectedEl.id, { textAlign: 'right' })}
                    className={`p-1.5 rounded cursor-pointer ${selectedEl.textAlign === 'right' ? 'bg-sky-500 text-slate-950' : ''}`}
                  >
                    <AlignRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Outline & Shadow */}
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/10">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-slate-400">Outline ({selectedEl.textOutlineWidth ?? 0}px)</span>
                    <input
                      type="color"
                      aria-label="Outline Color"
                      value={selectedEl.textOutlineColor ?? '#000000'}
                      onChange={(e) => updateElement(selectedEl.id, { textOutlineColor: e.target.value })}
                      className="w-5 h-5 rounded cursor-pointer"
                    />
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="10"
                    step="0.5"
                    aria-label="Outline Width"
                    value={selectedEl.textOutlineWidth ?? 0}
                    onChange={(e) => updateElement(selectedEl.id, { textOutlineWidth: Number(e.target.value) })}
                    className="w-full accent-sky-400"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-slate-400">Shadow ({selectedEl.textShadowBlur ?? 0}px)</span>
                    <input
                      type="color"
                      aria-label="Shadow Color"
                      value={selectedEl.textShadowColor ?? '#000000'}
                      onChange={(e) => updateElement(selectedEl.id, { textShadowColor: e.target.value })}
                      className="w-5 h-5 rounded cursor-pointer"
                    />
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="24"
                    step="1"
                    aria-label="Shadow Blur"
                    value={selectedEl.textShadowBlur ?? 0}
                    onChange={(e) => updateElement(selectedEl.id, { textShadowBlur: Number(e.target.value) })}
                    className="w-full accent-sky-400"
                  />
                </div>
              </div>
            </div>
          )}

          {subTab === 'style' && selectedEl.kind === 'freehand' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1">
                {DRAWING_TOOLS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      updateElement(selectedEl.id, { toolStyle: t.id });
                      onSwitchDrawTool?.(t.id);
                    }}
                    className={`px-2 py-1 rounded-md text-[10px] font-semibold cursor-pointer ${
                      selectedEl.toolStyle === t.id ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <label className="flex-1">
                  <span className="text-[10px] text-slate-400">Brush Size ({selectedEl.strokeWidth}px)</span>
                  <input
                    type="range"
                    min="1"
                    max="24"
                    value={selectedEl.strokeWidth}
                    onChange={(e) => {
                      const sw = Number(e.target.value);
                      const nextPaths = selectedEl.paths?.map((p) => ({ ...p, strokeWidth: sw }));
                      updateElement(selectedEl.id, { strokeWidth: sw, paths: nextPaths });
                    }}
                    className="w-full accent-amber-400"
                  />
                </label>

                <input
                  type="color"
                  aria-label="Stroke Color"
                  value={selectedEl.strokeColor}
                  onChange={(e) => {
                    const col = e.target.value;
                    const nextPaths = selectedEl.paths?.map((p) => ({ ...p, stroke: col }));
                    updateElement(selectedEl.id, { strokeColor: col, paths: nextPaths });
                  }}
                  className="w-8 h-8 rounded cursor-pointer"
                />
              </div>

              {selectedEl.paths && selectedEl.paths.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const smoothed = selectedEl.paths!.map((p) => ({ ...p, d: smoothSvgPath(p.d, 2) }));
                    updateElement(selectedEl.id, { paths: smoothed });
                    showToast('Smoothed drawing strokes');
                  }}
                  className="w-full rounded-lg bg-emerald-500/20 text-emerald-300 py-1.5 font-semibold cursor-pointer"
                >
                  Smooth Hand Strokes
                </button>
              )}
            </div>
          )}

          {subTab === 'style' && selectedEl.kind !== 'text' && selectedEl.kind !== 'freehand' && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <label className="flex-1">
                  <span className="text-[10px] text-slate-400">Opacity {Math.round(selectedEl.opacity * 100)}%</span>
                  <input
                    type="range"
                    min="0.1"
                    max="1"
                    step="0.05"
                    value={selectedEl.opacity}
                    onChange={(e) => updateElement(selectedEl.id, { opacity: Number(e.target.value) })}
                    className="w-full accent-sky-400"
                  />
                </label>
                {selectedEl.kind === 'svg' && (
                  <>
                    <input
                      type="color"
                      title="Stroke Color"
                      value={selectedEl.strokeColor}
                      onChange={(e) => updateElement(selectedEl.id, { strokeColor: e.target.value })}
                      className="w-7 h-7 rounded cursor-pointer"
                    />
                    <input
                      type="color"
                      title="Fill Color"
                      value={selectedEl.fillColor === 'none' ? '#e2e8f0' : selectedEl.fillColor}
                      onChange={(e) => updateElement(selectedEl.id, { fillColor: e.target.value })}
                      className="w-7 h-7 rounded cursor-pointer"
                    />
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Blend Mode"
                  value={selectedEl.blendMode ?? 'source-over'}
                  onChange={(e) => updateElement(selectedEl.id, { blendMode: e.target.value as BlendModeType })}
                  className="rounded-lg border border-white/15 bg-[#0e1118] px-2 py-1.5"
                >
                  <option value="source-over">Normal Blend</option>
                  <option value="multiply">Multiply</option>
                  <option value="screen">Screen</option>
                  <option value="overlay">Overlay</option>
                  <option value="darken">Darken</option>
                </select>
                <select
                  aria-label="Clip Mask"
                  value={selectedEl.clipMask ?? 'none'}
                  onChange={(e) => updateElement(selectedEl.id, { clipMask: e.target.value as ClipMaskShape })}
                  className="rounded-lg border border-white/15 bg-[#0e1118] px-2 py-1.5"
                >
                  <option value="none">No Mask</option>
                  <option value="circle">Circle Mask</option>
                  <option value="rounded-rect">Rounded Mask</option>
                  <option value="star">Star Mask</option>
                  <option value="diamond">Diamond Mask</option>
                </select>
              </div>
            </div>
          )}

          {/* TAB 2: TRANSFORM & CROP */}
          {subTab === 'crop' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <label>
                  <span className="text-[10px] text-slate-400">Scale W ({Math.round(selectedEl.width)}px)</span>
                  <input
                    type="range"
                    min="40"
                    max={currentProject.canvasWidth}
                    value={selectedEl.width}
                    onChange={(e) => {
                      const nextW = Number(e.target.value);
                      const ratio = selectedEl.height / Math.max(1, selectedEl.width);
                      updateElement(selectedEl.id, { width: nextW, height: Math.round(nextW * ratio) });
                    }}
                    className="w-full accent-sky-400"
                  />
                </label>
                <label>
                  <span className="text-[10px] text-slate-400">Rotate ({Math.round(selectedEl.rotation)}°)</span>
                  <input
                    type="range"
                    min="-180"
                    max="180"
                    value={selectedEl.rotation}
                    onChange={(e) => updateElement(selectedEl.id, { rotation: Number(e.target.value) })}
                    className="w-full accent-sky-400"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label>
                  <span className="text-[10px] text-slate-400">X ({Math.round(selectedEl.x)})</span>
                  <input
                    type="range"
                    min="0"
                    max={currentProject.canvasWidth - 40}
                    value={selectedEl.x}
                    onChange={(e) => updateElement(selectedEl.id, { x: Number(e.target.value) })}
                    className="w-full accent-sky-400"
                  />
                </label>
                <label>
                  <span className="text-[10px] text-slate-400">Y ({Math.round(selectedEl.y)})</span>
                  <input
                    type="range"
                    min="0"
                    max={currentProject.canvasHeight - 40}
                    value={selectedEl.y}
                    onChange={(e) => updateElement(selectedEl.id, { y: Number(e.target.value) })}
                    className="w-full accent-sky-400"
                  />
                </label>
              </div>

              {selectedEl.kind === 'raster' && (
                <div className="pt-1.5 border-t border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold text-sky-400 inline-flex items-center gap-1">
                      <Crop className="w-3 h-3" /> Image Crop
                    </span>
                    <button
                      type="button"
                      onClick={() => updateElement(selectedEl.id, { crop: { x: 0, y: 0, width: 1, height: 1 } })}
                      className="text-[10px] text-slate-400 hover:text-white cursor-pointer"
                    >
                      Reset Crop
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label>
                      <span className="text-[10px] text-slate-400">Left {Math.round((selectedEl.crop?.x ?? 0) * 100)}%</span>
                      <input
                        type="range"
                        min="0"
                        max="0.5"
                        step="0.05"
                        value={selectedEl.crop?.x ?? 0}
                        onChange={(e) =>
                          updateElement(selectedEl.id, {
                            crop: {
                              x: Number(e.target.value),
                              y: selectedEl.crop?.y ?? 0,
                              width: selectedEl.crop?.width ?? 1,
                              height: selectedEl.crop?.height ?? 1,
                            },
                          })
                        }
                        className="w-full accent-sky-400"
                      />
                    </label>
                    <label>
                      <span className="text-[10px] text-slate-400">Width {Math.round((selectedEl.crop?.width ?? 1) * 100)}%</span>
                      <input
                        type="range"
                        min="0.3"
                        max="1"
                        step="0.05"
                        value={selectedEl.crop?.width ?? 1}
                        onChange={(e) =>
                          updateElement(selectedEl.id, {
                            crop: {
                              x: selectedEl.crop?.x ?? 0,
                              y: selectedEl.crop?.y ?? 0,
                              width: Number(e.target.value),
                              height: selectedEl.crop?.height ?? 1,
                            },
                          })
                        }
                        className="w-full accent-sky-400"
                      />
                    </label>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-1 pt-1">
                <button
                  type="button"
                  onClick={() => updateElement(selectedEl.id, { flipX: !selectedEl.flipX })}
                  className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-1 cursor-pointer"
                >
                  <FlipHorizontal2 className="w-3 h-3" /> Flip X
                </button>
                <button
                  type="button"
                  onClick={() => updateElement(selectedEl.id, { flipY: !selectedEl.flipY })}
                  className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-1 cursor-pointer"
                >
                  <FlipVertical2 className="w-3 h-3" /> Flip Y
                </button>
                <button
                  type="button"
                  onClick={() => alignSelected('center')}
                  className="rounded bg-white/10 px-2 py-1 cursor-pointer"
                >
                  Center
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: ANIMATION */}
          {subTab === 'animate' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <label>
                  <span className="text-[10px] text-slate-400">Draw Speed ({selectedEl.drawDuration.toFixed(1)}s)</span>
                  <input
                    type="range"
                    min="0.3"
                    max="8"
                    step="0.1"
                    value={selectedEl.drawDuration}
                    onChange={(e) => updateElement(selectedEl.id, { drawDuration: Number(e.target.value) })}
                    className="w-full accent-sky-400"
                  />
                </label>

                <label>
                  <span className="text-[10px] text-slate-400">Hand Style</span>
                  <select
                    value={selectedEl.handStyle}
                    onChange={(e) => updateElement(selectedEl.id, { handStyle: e.target.value as HandStyleId })}
                    className="w-full rounded border border-white/15 bg-[#0e1118] px-1.5 py-1"
                  >
                    <option value="right-marker-hand">Right Marker Hand</option>
                    <option value="left-marker-hand">Left Marker Hand</option>
                    <option value="right-pencil-hand">Right Pencil Hand</option>
                    <option value="cursor-nib">Pen Cursor Nib</option>
                    <option value="none">No Hand</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['typewriter-marker', 'bounce-pop', 'slide-sketch', 'dramatic-zoom', 'pulse-highlight', 'chalk-reveal'] as AnimationPresetId[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      updateElement(selectedEl.id, buildAnimationPresetPatch(preset, selectedEl));
                      showToast(`Applied ${preset}`);
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-white/10 hover:bg-sky-500/20 px-2 py-1 text-[10px] font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 text-sky-400" />
                    {preset.replace('-', ' ')}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Persistent Quick Footer Actions */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => reorderElementZ(selectedEl.id, 'up')}
              title="Layer Forward"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15 cursor-pointer"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => reorderElementZ(selectedEl.id, 'down')}
              title="Layer Backward"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/15 cursor-pointer"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => updateElement(selectedEl.id, { eraseDuration: selectedEl.eraseDuration > 0 ? 0 : 1.0 })}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 cursor-pointer ${
                selectedEl.eraseDuration > 0 ? 'bg-amber-500/20 text-amber-300' : 'bg-white/10'
              }`}
            >
              <Eraser className="w-3 h-3" /> {selectedEl.eraseDuration > 0 ? 'Erase On' : 'Erase'}
            </button>
            <button
              type="button"
              onClick={() => duplicateElement(selectedEl.id)}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" /> Copy
            </button>
            <button
              type="button"
              onClick={() => deleteElement(selectedEl.id)}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 text-rose-300 px-2 py-1 ml-auto cursor-pointer"
            >
              <Trash2 className="w-3 h-3" /> Delete
            </button>
          </div>
        </div>
      )}
    </aside>
  );
};
