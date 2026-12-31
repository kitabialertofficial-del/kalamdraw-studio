import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Captions,
  Check,
  ChevronDown,
  Eraser,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Grid,
  ImagePlus,
  Layers,
  Lock,
  Music,
  Palette,
  PenTool,
  Plus,
  Shapes,
  Smile,
  Sparkles,
  Spline,
  Star,
  Trash2,
  Type,
  Unlock,
  Upload,
  Wand2,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';
import { BUNDLED_FONTS, getRecommendedFontForText } from '../../services/fonts';
import { getAllLocalAssets } from '../../services/assetIntelligence';
import { generateProceduralByConcept, PROCEDURAL_BLUEPRINTS } from '../../engine/proceduralGenerator';
import { runBatchImport } from '../../services/importManager';
import {
  synthesizeBackgroundMusicLoop,
  synthesizeOfflineNarrationWav,
  synthesizeSfxClip,
} from '../../services/voiceStudio';
import { buildAnimationPresetPatch, type AnimationPresetId } from '../../engine/graphicsOps';
import { traceImageDataToPaths } from '../../engine/svgPathEngine';
import type {
  AssetItem,
  BoardBackgroundType,
  DrawingToolStyle,
  EasingCurveType,
  HandStyleId,
  TextRevealMode,
  TransitionType,
  VisualEffectType,
} from '../../types/studio';

export type BottomToolId =
  | 'media'
  | 'audio'
  | 'text'
  | 'stickers'
  | 'elements'
  | 'draw'
  | 'animation'
  | 'effects'
  | 'transitions'
  | 'background'
  | 'captions'
  | 'layers';

const BOTTOM_TOOLS: Array<{ id: BottomToolId; label: string; icon: React.ReactNode }> = [
  { id: 'media', label: 'Media', icon: <ImagePlus className="w-4 h-4" aria-hidden="true" /> },
  { id: 'audio', label: 'Audio', icon: <Music className="w-4 h-4" aria-hidden="true" /> },
  { id: 'text', label: 'Text', icon: <Type className="w-4 h-4" aria-hidden="true" /> },
  { id: 'stickers', label: 'Stickers', icon: <Smile className="w-4 h-4" aria-hidden="true" /> },
  { id: 'elements', label: 'Elements', icon: <Shapes className="w-4 h-4" aria-hidden="true" /> },
  { id: 'draw', label: 'Draw', icon: <PenTool className="w-4 h-4" aria-hidden="true" /> },
  { id: 'animation', label: 'Animation', icon: <Sparkles className="w-4 h-4" aria-hidden="true" /> },
  { id: 'effects', label: 'Effects', icon: <Wand2 className="w-4 h-4" aria-hidden="true" /> },
  { id: 'transitions', label: 'Transitions', icon: <Film className="w-4 h-4" aria-hidden="true" /> },
  { id: 'background', label: 'Background', icon: <Palette className="w-4 h-4" aria-hidden="true" /> },
  { id: 'captions', label: 'Captions', icon: <Captions className="w-4 h-4" aria-hidden="true" /> },
  { id: 'layers', label: 'Layers', icon: <Layers className="w-4 h-4" aria-hidden="true" /> },
];

const DRAWING_STYLES: Array<{ id: DrawingToolStyle; label: string }> = [
  { id: 'black-marker', label: 'Black Marker' },
  { id: 'blue-marker', label: 'Blue Marker' },
  { id: 'red-marker', label: 'Red Marker' },
  { id: 'pencil', label: 'Pencil' },
  { id: 'pen', label: 'Fine Pen' },
  { id: 'brush', label: 'Brush' },
  { id: 'sketch', label: 'Sketch' },
  { id: 'chalk', label: 'Chalk' },
];

const VISUAL_EFFECTS: Array<{ id: VisualEffectType; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'ink-contrast', label: 'Ink Contrast' },
  { id: 'sepia-vintage', label: 'Sepia Paper' },
  { id: 'soft-glow', label: 'Soft Glow' },
  { id: 'chalk-grain', label: 'Chalk Grain' },
  { id: 'vignette', label: 'Vignette' },
  { id: 'grayscale', label: 'Monochrome' },
];

const TRANSITIONS: Array<{ id: TransitionType; label: string }> = [
  { id: 'none', label: 'Cut' },
  { id: 'wipe-left', label: 'Wipe Left' },
  { id: 'fade', label: 'Fade' },
  { id: 'erase-sweep', label: 'Board Erase' },
  { id: 'slide-up', label: 'Slide Up' },
  { id: 'zoom-in', label: 'Zoom In' },
  { id: 'dissolve', label: 'Dissolve' },
];

interface StudioBottomToolSheetsProps {
  activeTool: BottomToolId | null;
  onChangeTool: (tool: BottomToolId | null) => void;
  mode: 'select' | 'draw' | 'bezier';
  onChangeMode: (m: 'select' | 'draw' | 'bezier') => void;
  drawStyle: DrawingToolStyle;
  onChangeDrawStyle: (s: DrawingToolStyle) => void;
  drawColor: string;
  onChangeDrawColor: (c: string) => void;
  drawWidth: number;
  onChangeDrawWidth: (w: number) => void;
  handStyle: HandStyleId;
  onChangeHandStyle: (h: HandStyleId) => void;
  hidden?: boolean;
  onSelectSubtitle?: (id: string) => void;
}

export const StudioBottomToolSheets: React.FC<StudioBottomToolSheetsProps> = ({
  activeTool,
  onChangeTool,
  mode,
  onChangeMode,
  drawStyle,
  onChangeDrawStyle,
  drawColor,
  onChangeDrawColor,
  drawWidth,
  onChangeDrawWidth,
  handStyle,
  onChangeHandStyle,
  hidden = false,
  onSelectSubtitle,
}) => {
  const {
    currentProject,
    activeSceneId,
    selectedElementId,
    playhead,
    settings,
    setScreen,
    selectElement,
    addElementToActiveScene,
    updateElement,
    deleteElement,
    reorderElementZ,
    addAudioClip,
    addSubtitle,
    deleteSubtitle,
    updateCurrentProject,
    toggleFavoriteAsset,
    reframeCanvas,
    showToast,
  } = useStudioStore();

  const [newText, setNewText] = useState('नमस्ते भारत • Hello Studio');
  const [newFont, setNewFont] = useState(BUNDLED_FONTS[0].family);
  const [newReveal, setNewReveal] = useState<TextRevealMode>('letter');
  const [procQuery, setProcQuery] = useState('rocket');
  const [voiceLine, setVoiceLine] = useState('Welcome to KalamDraw Studio whiteboard explainer.');
  const [captionText, setCaptionText] = useState('New subtitle caption');
  const [kfOffset, setKfOffset] = useState(0.5);
  const [kfEasing, setKfEasing] = useState<EasingCurveType>('ease-out');

  const allLocalAssets = useMemo(() => getAllLocalAssets(), []);
  const stickerAssets = useMemo(
    () => allLocalAssets.filter((a) => a.category === 'emoji' || a.category === 'decorative'),
    [allLocalAssets]
  );

  if (hidden || !currentProject) return null;
  const activeScene =
    currentProject.scenes.find((s) => s.id === activeSceneId) ?? currentProject.scenes[0];
  const selectedEl = activeScene?.elements.find((e) => e.id === selectedElementId) ?? null;
  const favSet = new Set(settings.favoriteAssetIds ?? []);

  // Active scene start offset for scene-relative placement
  let sceneStart = 0;
  for (const sc of currentProject.scenes) {
    if (sc.id === activeScene.id) break;
    sceneStart += sc.duration;
  }
  const localTime = Math.max(0, Number((playhead - sceneStart).toFixed(2)));

  const handleInsertAsset = (asset: AssetItem) => {
    const w = currentProject.canvasWidth * 0.28;
    const h = w * (asset.viewBox.height / (asset.viewBox.width || 1));
    addElementToActiveScene({
      kind: asset.source === 'procedural' ? 'procedural' : 'svg',
      name: asset.name,
      x: Math.round((currentProject.canvasWidth - w) / 2),
      y: Math.round((currentProject.canvasHeight - h) / 2),
      width: Math.round(w),
      height: Math.round(h),
      rotation: 0,
      opacity: 1,
      startTime: Math.min(Math.max(0.1, localTime), Math.max(0.2, activeScene.duration - 1)),
      drawDuration: 1.6,
      holdDuration: activeScene.duration,
      eraseDuration: 0,
      toolStyle: drawStyle,
      handStyle,
      drawDirection: 'normal',
      strokeColor: asset.paths[0]?.stroke ?? '#0f172a',
      fillColor: asset.paths[0]?.fill ?? '#e2e8f0',
      strokeWidth: 2.5,
      roughness: 0.4,
      svgViewBox: asset.viewBox,
      paths: asset.paths,
      assetId: asset.id,
    });
    showToast(`Added "${asset.name}" to scene`);
  };

  const handleImportFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const progress = await runBatchImport(files, {
      canvasWidth: currentProject.canvasWidth,
      canvasHeight: currentProject.canvasHeight,
      imageMode: 'raster',
      skipDuplicates: false,
    });
    let addedCount = 0;
    for (const item of progress.results) {
      if (item.status === 'imported') {
        if (item.elementDraft) {
          addElementToActiveScene({
            ...item.elementDraft,
            startTime: localTime,
            holdDuration: activeScene.duration,
          });
          addedCount++;
        } else if (item.audioClip) {
          addAudioClip({ ...item.audioClip, startTime: Number(playhead.toFixed(2)) });
          addedCount++;
        }
      }
    }
    showToast(`Imported ${addedCount} media item(s)`);
    e.target.value = '';
  };

  const handleTraceRasterUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const bmp = await createImageBitmap(file);
      const off = document.createElement('canvas');
      off.width = Math.min(320, bmp.width);
      off.height = Math.max(1, Math.round((bmp.height / bmp.width) * off.width));
      const octx = off.getContext('2d');
      if (!octx) return;
      octx.drawImage(bmp, 0, 0, off.width, off.height);
      const imgData = octx.getImageData(0, 0, off.width, off.height);
      const traced = traceImageDataToPaths(imgData, 180, 62);
      if (traced.paths.length === 0) {
        showToast('No strong vector edges detected');
        return;
      }
      const w = currentProject.canvasWidth * 0.4;
      const h = w * (traced.viewBox.height / (traced.viewBox.width || 1));
      addElementToActiveScene({
        kind: 'svg',
        name: `Traced: ${file.name.slice(0, 14)}`,
        x: Math.round((currentProject.canvasWidth - w) / 2),
        y: Math.round((currentProject.canvasHeight - h) / 2),
        width: Math.round(w),
        height: Math.round(h),
        rotation: 0,
        opacity: 1,
        startTime: localTime,
        drawDuration: 2.8,
        holdDuration: activeScene.duration,
        eraseDuration: 0,
        toolStyle: drawStyle,
        handStyle,
        drawDirection: 'normal',
        strokeColor: drawColor,
        fillColor: 'none',
        strokeWidth: 2,
        roughness: 0,
        svgViewBox: traced.viewBox,
        paths: traced.paths,
      });
      showToast(`Traced ${traced.paths.length} vector strokes`);
    } catch {
      showToast('Failed to trace image');
    }
    e.target.value = '';
  };

  return (
    <div className="shrink-0 bg-[#131720] border-t border-white/10 text-slate-100 safe-pb z-30">
      {/* Expandable Bottom Sheet */}
      {activeTool && (
        <div
          role="region"
          aria-label={`${activeTool} Tool Sheet`}
          className="border-b border-white/10 bg-[#171b26] max-h-[220px] overflow-y-auto px-3 py-2.5 text-xs"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="font-bold uppercase tracking-wider text-[11px] text-sky-400">
              {BOTTOM_TOOLS.find((t) => t.id === activeTool)?.label}
            </span>
            <button
              type="button"
              onClick={() => onChangeTool(null)}
              aria-label="Collapse Tool Sheet"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-slate-300 text-[11px] cursor-pointer"
            >
              <span>Collapse</span>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* 1. MEDIA */}
          {activeTool === 'media' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 text-slate-950 px-3 py-2 font-bold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Import Media (IMG/SVG/Audio/Vid)</span>
                  <input
                    type="file"
                    multiple
                    accept="image/*,.svg,audio/*,video/*"
                    onChange={handleImportFiles}
                    className="hidden"
                  />
                </label>

                <label className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 px-3 py-2 font-semibold cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Trace Photo to Sketch</span>
                  <input type="file" accept="image/*" onChange={handleTraceRasterUpload} className="hidden" />
                </label>

                <button
                  type="button"
                  onClick={() => setScreen('assets')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 px-3 py-2 font-semibold cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                  <span>Open Full Media Library</span>
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Tip: Drag assets directly from the Media Library onto timeline tracks, or tap any quick item in Stickers/Elements.
              </p>
            </div>
          )}

          {/* 2. AUDIO */}
          {activeTool === 'audio' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={voiceLine}
                  onChange={(e) => setVoiceLine(e.target.value)}
                  placeholder="Enter narration line (Hindi or English)..."
                  className="flex-1 min-w-[200px] rounded-xl border border-white/15 bg-[#0e1118] px-3 py-1.5"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const lang = /[\u0900-\u097F]/.test(voiceLine) ? 'hi' : 'en';
                    const res = await synthesizeOfflineNarrationWav(voiceLine, {
                      language: lang,
                      voiceGender: 'female',
                      rate: 1,
                      pitch: 1,
                      piperEndpoint: settings.localPiperEndpoint,
                    });
                    addAudioClip({
                      id: `aud-vo-${Date.now()}`,
                      track: 'voice',
                      name: voiceLine.slice(0, 22),
                      sceneId: activeScene.id,
                      startTime: Number(playhead.toFixed(2)),
                      duration: res.duration,
                      trimStart: 0,
                      trimEnd: res.duration,
                      volume: 1,
                      fadeIn: 0.1,
                      fadeOut: 0.15,
                      sourceType: 'tts',
                      dataUrl: res.dataUrl,
                      waveform: res.waveform,
                      ttsMeta: {
                        text: voiceLine,
                        language: lang,
                        voiceName: lang === 'hi' ? 'Hindi Offline Voice' : 'English Offline Voice',
                        rate: 1,
                        pitch: 1,
                        engine: res.engine,
                      },
                    });
                    showToast(`Added voiceover clip (${res.duration}s)`);
                  }}
                  className="rounded-xl bg-indigo-500 text-white px-3 py-1.5 font-bold cursor-pointer"
                >
                  + Add Voiceover
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['calm-acoustic', 'upbeat-studio', 'focus-ambient'] as const).map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => {
                      const loop = synthesizeBackgroundMusicLoop(style, 8);
                      addAudioClip({
                        id: `aud-bgm-${Date.now()}`,
                        track: 'music',
                        name: loop.label,
                        startTime: Number(playhead.toFixed(2)),
                        duration: loop.duration,
                        trimStart: 0,
                        trimEnd: loop.duration,
                        volume: 0.45,
                        fadeIn: 0.5,
                        fadeOut: 0.8,
                        sourceType: 'synth-music',
                        dataUrl: loop.dataUrl,
                        waveform: loop.waveform,
                      });
                      showToast(`Added music track: ${loop.label}`);
                    }}
                    className="rounded-lg bg-pink-500/20 text-pink-200 hover:bg-pink-500/30 px-2.5 py-1.5 font-semibold cursor-pointer"
                  >
                    + Music: {style.replace('-', ' ')}
                  </button>
                ))}

                {(['pen-scratch', 'pop', 'chime', 'whoosh'] as const).map((sfx) => (
                  <button
                    key={sfx}
                    type="button"
                    onClick={() => {
                      const clip = synthesizeSfxClip(sfx);
                      addAudioClip({
                        id: `aud-sfx-${Date.now()}`,
                        track: 'sfx',
                        name: clip.label,
                        startTime: Number(playhead.toFixed(2)),
                        duration: clip.duration,
                        trimStart: 0,
                        trimEnd: clip.duration,
                        volume: 0.85,
                        fadeIn: 0.05,
                        fadeOut: 0.1,
                        sourceType: 'synth-sfx',
                        dataUrl: clip.dataUrl,
                        waveform: clip.waveform,
                      });
                      showToast(`Added SFX: ${clip.label}`);
                    }}
                    className="rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1.5 font-semibold cursor-pointer"
                  >
                    + SFX: {sfx}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => setScreen('voice')}
                  className="rounded-lg border border-sky-500/40 text-sky-300 px-2.5 py-1.5 font-semibold cursor-pointer ml-auto"
                >
                  Full Voice Studio →
                </button>
              </div>
            </div>
          )}

          {/* 3. TEXT */}
          {activeTool === 'text' && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newText}
                  onChange={(e) => {
                    setNewText(e.target.value);
                    setNewFont(getRecommendedFontForText(e.target.value));
                  }}
                  placeholder="Type Hindi / English handwriting text..."
                  className="flex-1 min-w-[180px] rounded-xl border border-white/15 bg-[#0e1118] px-3 py-1.5"
                />
                <select
                  value={newFont}
                  onChange={(e) => setNewFont(e.target.value)}
                  className="rounded-xl border border-white/15 bg-[#0e1118] px-2.5 py-1.5"
                >
                  {BUNDLED_FONTS.map((f) => (
                    <option key={f.id} value={f.family}>{f.name}</option>
                  ))}
                </select>
                <select
                  value={newReveal}
                  onChange={(e) => setNewReveal(e.target.value as TextRevealMode)}
                  className="rounded-xl border border-white/15 bg-[#0e1118] px-2.5 py-1.5"
                >
                  <option value="letter">Letter-by-Letter</option>
                  <option value="word">Word-by-Word</option>
                  <option value="line">Line-by-Line</option>
                  <option value="fade">Fade Reveal</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!newText.trim()) return;
                    const isDark = activeScene.backgroundType === 'blackboard';
                    const newId = addElementToActiveScene({
                      kind: 'text',
                      name: newText.slice(0, 20),
                      x: Math.round(currentProject.canvasWidth * 0.14),
                      y: Math.round(currentProject.canvasHeight * 0.25),
                      width: Math.round(currentProject.canvasWidth * 0.72),
                      height: Math.round(currentProject.canvasHeight * 0.24),
                      rotation: 0,
                      opacity: 1,
                      startTime: localTime,
                      drawDuration: 2.0,
                      holdDuration: activeScene.duration,
                      eraseDuration: 0,
                      toolStyle: drawStyle,
                      handStyle,
                      drawDirection: 'normal',
                      strokeColor: isDark ? '#f8fafc' : drawColor,
                      fillColor: 'none',
                      strokeWidth: 3,
                      roughness: 0,
                      text: newText,
                      fontFamily: newFont || getRecommendedFontForText(newText),
                      fontSize: 44,
                      fontWeight: '700',
                      textAlign: 'left',
                      textRevealMode: newReveal,
                    });
                    if (newId) {
                      selectElement(newId);
                      onChangeTool(null);
                    }
                    showToast('Added text layer at playhead');
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-violet-500 text-white px-3 py-1.5 font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Text
                </button>
              </div>
              {activeScene.elements.some((e) => e.kind === 'text') && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] text-slate-400">Tap to edit text:</span>
                  {activeScene.elements
                    .filter((e) => e.kind === 'text')
                    .map((tEl) => (
                      <button
                        key={tEl.id}
                        type="button"
                        onClick={() => {
                          selectElement(tEl.id);
                          onChangeTool(null);
                        }}
                        className="rounded-lg bg-violet-500/20 border border-violet-400/40 text-violet-200 hover:bg-violet-500/35 px-2.5 py-1 text-[11px] font-semibold truncate max-w-[200px] cursor-pointer"
                      >
                        ✏️ {tEl.text || tEl.name}
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* 4. STICKERS (Emoji / Decorative + Favorites + Drag to timeline) */}
          {activeTool === 'stickers' && (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {stickerAssets.map((item) => {
                const isFav = favSet.has(item.id);
                return (
                  <div
                    key={item.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-kalamdraw-asset', JSON.stringify(item));
                    }}
                    className="rounded-xl border border-white/10 bg-[#10141d] p-2 flex flex-col items-center gap-1 hover:border-sky-400 cursor-grab active:cursor-grabbing relative"
                  >
                    <button
                      type="button"
                      onClick={() => void toggleFavoriteAsset(item.id)}
                      aria-label={`Favorite ${item.name}`}
                      className="absolute top-1 right-1 p-0.5 text-slate-500 hover:text-amber-400 cursor-pointer"
                    >
                      <Star className={`w-3 h-3 ${isFav ? 'fill-amber-400 text-amber-400' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertAsset(item)}
                      className="w-full flex flex-col items-center gap-1 cursor-pointer"
                    >
                      <svg
                        viewBox={`0 0 ${item.viewBox.width} ${item.viewBox.height}`}
                        className="w-10 h-10 bg-white rounded-md p-1"
                      >
                        {item.paths.map((p, idx) => (
                          <path
                            key={idx}
                            d={p.d}
                            stroke={p.stroke ?? '#0f172a'}
                            strokeWidth={p.strokeWidth ?? 2}
                            fill={p.fill ?? 'none'}
                          />
                        ))}
                      </svg>
                      <span className="text-[10px] truncate w-full text-center">{item.name}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* 5. ELEMENTS (Procedural Generator + Blueprints) */}
          {activeTool === 'elements' && (
            <div className="space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={procQuery}
                  onChange={(e) => setProcQuery(e.target.value)}
                  placeholder="Describe any vector element (e.g. rocket, teacher, chart, lotus)..."
                  className="flex-1 rounded-xl border border-white/15 bg-[#0e1118] px-3 py-1.5"
                />
                <button
                  type="button"
                  onClick={() => {
                    const asset = generateProceduralByConcept(procQuery || 'idea');
                    handleInsertAsset(asset);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 text-slate-950 px-3 py-1.5 font-bold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Generate SVG
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PROCEDURAL_BLUEPRINTS.slice(0, 14).map((bp) => (
                  <button
                    key={bp.id}
                    type="button"
                    onClick={() => handleInsertAsset(generateProceduralByConcept(bp.id))}
                    className="rounded-lg bg-white/10 hover:bg-emerald-500/20 px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                  >
                    + {bp.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 6. DRAW */}
          {activeTool === 'draw' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeMode('select')}
                  className={`px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer ${
                    mode === 'select' ? 'bg-sky-500 text-slate-950' : 'bg-white/10'
                  }`}
                >
                  Select Tool
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMode('draw')}
                  className={`px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer ${
                    mode === 'draw' ? 'bg-amber-400 text-slate-950' : 'bg-white/10'
                  }`}
                >
                  Freehand Draw
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMode('bezier')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer ${
                    mode === 'bezier' ? 'bg-emerald-400 text-slate-950' : 'bg-white/10'
                  }`}
                >
                  <Spline className="w-3.5 h-3.5" /> Bezier Pen
                </button>

                <input
                  type="color"
                  aria-label="Brush Color"
                  value={drawColor}
                  onChange={(e) => onChangeDrawColor(e.target.value)}
                  className="w-8 h-8 rounded cursor-pointer ml-1"
                />

                <label className="flex items-center gap-1.5 bg-[#0e1118] px-2.5 py-1 rounded-lg">
                  <span>Size {drawWidth}</span>
                  <input
                    type="range"
                    min="1"
                    max="24"
                    value={drawWidth}
                    onChange={(e) => onChangeDrawWidth(Number(e.target.value))}
                    className="w-20 accent-amber-400"
                  />
                </label>

                <select
                  aria-label="Drawing Hand Style"
                  value={handStyle}
                  onChange={(e) => onChangeHandStyle(e.target.value as HandStyleId)}
                  className="rounded-lg border border-white/15 bg-[#0e1118] px-2 py-1.5"
                >
                  <option value="right-marker-hand">Right Marker Hand</option>
                  <option value="left-marker-hand">Left Marker Hand</option>
                  <option value="right-pencil-hand">Right Pencil Hand</option>
                  <option value="cursor-nib">Cursor Nib</option>
                  <option value="none">No Hand</option>
                </select>
              </div>

              <div className="flex flex-wrap gap-1">
                {DRAWING_STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      onChangeDrawStyle(st.id);
                      onChangeMode('draw');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      drawStyle === st.id ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 7. ANIMATION */}
          {activeTool === 'animation' && (
            <div className="space-y-2">
              {!selectedEl ? (
                <p className="text-slate-400">Tap any element on canvas or timeline to apply motion presets and keyframes.</p>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {(['typewriter-marker', 'bounce-pop', 'slide-sketch', 'dramatic-zoom', 'pulse-highlight', 'chalk-reveal'] as AnimationPresetId[]).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          updateElement(selectedEl.id, buildAnimationPresetPatch(preset, selectedEl));
                          showToast(`Applied ${preset} animation`);
                        }}
                        className="rounded-lg bg-sky-500/20 text-sky-300 hover:bg-sky-500/30 px-2.5 py-1 font-semibold cursor-pointer"
                      >
                        {preset.replace('-', ' ')}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1">
                      <span className="text-slate-400">Offset(s)</span>
                      <input
                        type="number"
                        step="0.2"
                        value={kfOffset}
                        onChange={(e) => setKfOffset(Number(e.target.value))}
                        className="w-16 rounded border border-white/15 bg-[#0e1118] px-1.5 py-1"
                      />
                    </label>
                    <select
                      value={kfEasing}
                      onChange={(e) => setKfEasing(e.target.value as EasingCurveType)}
                      className="rounded border border-white/15 bg-[#0e1118] px-2 py-1"
                    >
                      <option value="linear">Linear</option>
                      <option value="ease-out">Ease Out</option>
                      <option value="ease-in-out">Ease In-Out</option>
                      <option value="bounce">Bounce</option>
                      <option value="spring">Spring</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const prevKfs = selectedEl.keyframes ?? [];
                        updateElement(selectedEl.id, {
                          keyframes: [
                            ...prevKfs,
                            {
                              timeOffset: kfOffset,
                              x: selectedEl.x,
                              y: selectedEl.y,
                              rotation: selectedEl.rotation,
                              opacity: selectedEl.opacity,
                              easing: kfEasing,
                            },
                          ].sort((a, b) => a.timeOffset - b.timeOffset),
                        });
                        showToast(`Added keyframe at +${kfOffset}s`);
                      }}
                      className="rounded-lg bg-emerald-500 text-slate-950 font-bold px-2.5 py-1 cursor-pointer"
                    >
                      + Keyframe
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateElement(selectedEl.id, {
                          drawDirection: selectedEl.drawDirection === 'reverse' ? 'normal' : 'reverse',
                        })
                      }
                      className="rounded-lg bg-white/10 px-2.5 py-1 cursor-pointer"
                    >
                      Direction: {selectedEl.drawDirection}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateElement(selectedEl.id, {
                          loopMode: selectedEl.loopMode === 'pingpong' ? 'none' : 'pingpong',
                        })
                      }
                      className="rounded-lg bg-white/10 px-2.5 py-1 cursor-pointer"
                    >
                      Loop: {selectedEl.loopMode ?? 'none'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* 8. EFFECTS */}
          {activeTool === 'effects' && (
            <div className="space-y-2">
              <div className="text-[11px] text-slate-400">
                {selectedEl ? `Applying filter to "${selectedEl.name}"` : `Applying filter to scene "${activeScene.title}"`}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {VISUAL_EFFECTS.map((ef) => {
                  const active = selectedEl
                    ? (selectedEl.effect ?? 'none') === ef.id
                    : (activeScene.effect ?? 'none') === ef.id;
                  return (
                    <button
                      key={ef.id}
                      type="button"
                      onClick={() => {
                        if (selectedEl) {
                          updateElement(selectedEl.id, { effect: ef.id, effectIntensity: 0.7 });
                        } else {
                          updateCurrentProject((p) => ({
                            ...p,
                            scenes: p.scenes.map((s) => (s.id === activeScene.id ? { ...s, effect: ef.id } : s)),
                          }));
                        }
                        showToast(`Applied effect: ${ef.label}`);
                      }}
                      className={`px-3 py-1.5 rounded-xl font-semibold cursor-pointer ${
                        active ? 'bg-sky-500 text-slate-950 font-bold' : 'bg-white/10 text-slate-200 hover:bg-white/15'
                      }`}
                    >
                      {ef.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 9. TRANSITIONS */}
          {activeTool === 'transitions' && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {TRANSITIONS.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => {
                      updateCurrentProject((p) => ({
                        ...p,
                        scenes: p.scenes.map((s) =>
                          s.id === activeScene.id ? { ...s, transitionIn: tr.id } : s
                        ),
                      }));
                      showToast(`Scene transition set to ${tr.label}`);
                    }}
                    className={`px-2.5 py-1.5 rounded-xl font-semibold cursor-pointer ${
                      activeScene.transitionIn === tr.id
                        ? 'bg-sky-500 text-slate-950 font-bold'
                        : 'bg-white/10 text-slate-200'
                    }`}
                  >
                    {tr.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2">
                  <span className="text-slate-400">Duration ({activeScene.transitionDuration.toFixed(1)}s)</span>
                  <input
                    type="range"
                    min="0.1"
                    max="2"
                    step="0.1"
                    value={activeScene.transitionDuration}
                    onChange={(e) => {
                      const d = Number(e.target.value);
                      updateCurrentProject((p) => ({
                        ...p,
                        scenes: p.scenes.map((s) =>
                          s.id === activeScene.id ? { ...s, transitionDuration: d } : s
                        ),
                      }));
                    }}
                    className="w-28 accent-sky-400"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    updateCurrentProject((p) => ({
                      ...p,
                      scenes: p.scenes.map((s) => ({
                        ...s,
                        transitionIn: activeScene.transitionIn,
                        transitionDuration: activeScene.transitionDuration,
                      })),
                    }));
                    showToast('Applied transition to all scenes');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 px-2.5 py-1 font-semibold cursor-pointer ml-auto"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-400" /> Apply to All
                </button>
              </div>
            </div>
          )}

          {/* 10. BACKGROUND */}
          {activeTool === 'background' && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {(['whiteboard', 'notebook', 'blackboard', 'grid', 'kraft', 'transparent'] as BoardBackgroundType[]).map((bg) => (
                  <button
                    key={bg}
                    type="button"
                    onClick={() => {
                      const defaultColor =
                        bg === 'blackboard'
                          ? '#143326'
                          : bg === 'notebook'
                            ? '#fffdf7'
                            : bg === 'kraft'
                              ? '#f3e8d2'
                              : bg === 'transparent'
                                ? 'transparent'
                                : '#ffffff';
                      updateCurrentProject((p) => ({
                        ...p,
                        scenes: p.scenes.map((s) =>
                          s.id === activeScene.id
                            ? { ...s, backgroundType: bg, backgroundColor: defaultColor }
                            : s
                        ),
                      }));
                      showToast(`Background set to ${bg}`);
                    }}
                    className={`px-2.5 py-1.5 rounded-xl font-semibold capitalize cursor-pointer ${
                      activeScene.backgroundType === bg
                        ? 'bg-sky-500 text-slate-950 font-bold'
                        : 'bg-white/10 text-slate-200'
                    }`}
                  >
                    {bg}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <span>Color</span>
                  <input
                    type="color"
                    value={activeScene.backgroundColor === 'transparent' ? '#ffffff' : activeScene.backgroundColor}
                    onChange={(e) => {
                      const col = e.target.value;
                      updateCurrentProject((p) => ({
                        ...p,
                        scenes: p.scenes.map((s) =>
                          s.id === activeScene.id ? { ...s, backgroundColor: col } : s
                        ),
                      }));
                    }}
                    className="w-7 h-7 rounded cursor-pointer"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => updateCurrentProject((p) => ({ ...p, snapToGrid: !p.snapToGrid }))}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 cursor-pointer ${
                    currentProject.snapToGrid ? 'bg-sky-500/25 text-sky-300' : 'bg-white/10'
                  }`}
                >
                  <Grid className="w-3.5 h-3.5" /> Snap Grid
                </button>
                <button
                  type="button"
                  onClick={() => updateCurrentProject((p) => ({ ...p, showSafeAreas: !p.showSafeAreas }))}
                  className={`rounded-lg px-2.5 py-1 cursor-pointer ${
                    currentProject.showSafeAreas ? 'bg-amber-500/25 text-amber-300' : 'bg-white/10'
                  }`}
                >
                  Safe Areas
                </button>
                <button
                  type="button"
                  onClick={() => reframeCanvas(currentProject.aspectRatio === '9:16' ? '16:9' : '9:16')}
                  className="rounded-lg bg-white/10 px-2.5 py-1 cursor-pointer"
                >
                  Smart Flip {currentProject.aspectRatio === '9:16' ? '16:9' : '9:16'}
                </button>
              </div>
            </div>
          )}

          {/* 11. CAPTIONS */}
          {activeTool === 'captions' && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={captionText}
                  onChange={(e) => setCaptionText(e.target.value)}
                  placeholder="Subtitle cue text..."
                  className="flex-1 min-w-[160px] rounded-xl border border-white/15 bg-[#0e1118] px-3 py-1.5"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!captionText.trim()) return;
                    const newSubId = addSubtitle({
                      sceneId: activeScene.id,
                      startTime: Number(playhead.toFixed(2)),
                      endTime: Number((playhead + 2.5).toFixed(2)),
                      text: captionText.trim(),
                      language: /[\u0900-\u097F]/.test(captionText) ? 'hi' : 'en',
                    });
                    if (newSubId) {
                      onSelectSubtitle?.(newSubId);
                      onChangeTool(null);
                    }
                    showToast('Added caption cue (drag anywhere on canvas to move)');
                  }}
                  className="rounded-xl bg-cyan-500 text-slate-950 font-bold px-3 py-1.5 cursor-pointer"
                >
                  + Add Caption
                </button>
                <button
                  type="button"
                  onClick={() => {
                    let t = 0;
                    let count = 0;
                    for (const sc of currentProject.scenes) {
                      if (sc.narrationText.trim()) {
                        addSubtitle({
                          sceneId: sc.id,
                          startTime: Number(t.toFixed(2)),
                          endTime: Number((t + Math.max(1.5, sc.duration - 0.2)).toFixed(2)),
                          text: sc.narrationText.trim(),
                          language: /[\u0900-\u097F]/.test(sc.narrationText) ? 'hi' : 'en',
                        });
                        count++;
                      }
                      t += sc.duration;
                    }
                    showToast(
                      count > 0
                        ? `Generated ${count} caption cues from scene narration`
                        : 'Add scene narration scripts first to auto-generate captions'
                    );
                  }}
                  className="rounded-xl bg-white/10 hover:bg-white/15 px-2.5 py-1.5 font-semibold cursor-pointer"
                >
                  Auto-Caption Scenes
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(currentProject.subtitles ?? []).length === 0 ? (
                  <p className="text-[11px] text-slate-400">
                    Tap any caption on the video screen, timeline, or add one above to customize font, position, and colors.
                  </p>
                ) : (
                  (currentProject.subtitles ?? []).map((cue) => (
                    <div
                      key={cue.id}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0e1118] border border-cyan-500/30 hover:border-cyan-400 px-2 py-1 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSubtitle?.(cue.id);
                          onChangeTool(null);
                        }}
                        className="inline-flex items-center gap-1.5 text-left cursor-pointer"
                        title="Edit Caption"
                      >
                        <span className="text-cyan-400 font-mono">{cue.startTime.toFixed(1)}s</span>
                        <span className="truncate max-w-[140px] font-medium">{cue.text}</span>
                        <span className="text-[10px] text-cyan-300 font-semibold">Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSubtitle(cue.id)}
                        aria-label="Delete subtitle cue"
                        className="text-rose-400 hover:text-rose-300 cursor-pointer ml-0.5"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 12. LAYERS */}
          {activeTool === 'layers' && (
            <div className="space-y-1.5">
              {activeScene.elements.length === 0 ? (
                <p className="text-slate-400">No layers in {activeScene.title} yet.</p>
              ) : (
                [...activeScene.elements]
                  .sort((a, b) => b.zIndex - a.zIndex)
                  .map((el) => (
                    <div
                      key={el.id}
                      onClick={() => selectElement(el.id)}
                      className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 border cursor-pointer ${
                        selectedElementId === el.id
                          ? 'border-sky-400 bg-sky-500/15'
                          : 'border-white/10 bg-[#10141d]'
                      }`}
                    >
                      <span className="font-semibold truncate flex-1">
                        {el.name} <span className="text-[10px] text-slate-400">({el.kind})</span>
                      </span>
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => updateElement(el.id, { visible: el.visible === false })}
                          title="Toggle Visibility"
                          className="p-1 rounded hover:bg-white/10 cursor-pointer"
                        >
                          {el.visible === false ? <EyeOff className="w-3.5 h-3.5 text-slate-500" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateElement(el.id, { locked: !el.locked })}
                          title="Toggle Lock"
                          className="p-1 rounded hover:bg-white/10 cursor-pointer"
                        >
                          {el.locked ? <Lock className="w-3.5 h-3.5 text-amber-400" /> : <Unlock className="w-3.5 h-3.5 text-slate-400" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => reorderElementZ(el.id, 'up')}
                          title="Move Forward"
                          className="p-1 rounded hover:bg-white/10 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => reorderElementZ(el.id, 'down')}
                          title="Move Backward"
                          className="p-1 rounded hover:bg-white/10 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateElement(el.id, { eraseDuration: el.eraseDuration > 0 ? 0 : 1 })}
                          title="Toggle Erase"
                          className="p-1 rounded hover:bg-white/10 cursor-pointer"
                        >
                          <Eraser className={`w-3.5 h-3.5 ${el.eraseDuration > 0 ? 'text-amber-400' : 'text-slate-400'}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteElement(el.id)}
                          title="Delete Layer"
                          className="p-1 rounded hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
              )}
            </div>
          )}
        </div>
      )}

      {/* Horizontal 12-Tool Scrollable Editing Strip */}
      <nav
        aria-label="Bottom Editing Toolbar"
        className="flex items-center gap-1 px-2 py-1.5 overflow-x-auto no-scrollbar"
      >
        {BOTTOM_TOOLS.map((tool) => {
          const isOpen = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onChangeTool(isOpen ? null : tool.id)}
              aria-pressed={isOpen}
              className={`flex flex-col items-center justify-center gap-0.5 min-w-[62px] min-h-[50px] px-2 rounded-xl text-[10px] font-semibold shrink-0 cursor-pointer transition-all ${
                isOpen
                  ? 'bg-sky-500 text-slate-950 font-bold shadow-md shadow-sky-500/20'
                  : 'bg-[#1a1f2c] text-slate-300 hover:bg-[#23293a] hover:text-white'
              }`}
            >
              {tool.icon}
              <span>{tool.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
