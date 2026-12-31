import React, { useState } from 'react';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import type {
  AspectRatioPreset,
  BoardBackgroundType,
  DrawingToolStyle,
  FpsOption,
  HandStyleId,
} from '../types/studio';

export const NewProjectScreen: React.FC = () => {
  const { createNewProject, setScreen, settings } = useStudioStore();
  const [title, setTitle] = useState('New Whiteboard Story');
  const [language, setLanguage] = useState<'hi' | 'en' | 'bilingual'>('bilingual');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioPreset>('16:9');
  const [customW, setCustomW] = useState(1280);
  const [customH, setCustomH] = useState(720);
  const [fps, setFps] = useState<FpsOption>(settings.defaultFps);
  const [bgType, setBgType] = useState<BoardBackgroundType>('whiteboard');
  const [handStyle, setHandStyle] = useState<HandStyleId>('right-marker-hand');
  const [toolStyle, setToolStyle] = useState<DrawingToolStyle>('black-marker');
  const [goToScript, setGoToScript] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await createNewProject({
      title,
      language,
      aspectRatio,
      customWidth: customW,
      customHeight: customH,
      fps,
      backgroundType: bgType,
      handStyle,
      toolStyle,
    });
    if (goToScript) {
      setScreen('script');
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-5 pb-24">
      <h1 className="text-2xl font-bold mb-1">Create New Project</h1>
      <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
        Stored locally in SQLite + IndexedDB. Works 100% offline.
      </p>

      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-5"
      >
        <div>
          <label htmlFor="proj-title" className="block text-sm font-semibold mb-1.5">
            Project Title
          </label>
          <input
            id="proj-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., विज्ञान और तकनीक (Science Explainer)"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent px-3.5 py-2.5 text-base"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="proj-lang" className="block text-sm font-semibold mb-1.5">
              Primary Language
            </label>
            <select
              id="proj-lang"
              value={language}
              onChange={(e) => setLanguage(e.target.value as 'hi' | 'en' | 'bilingual')}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2.5"
            >
              <option value="bilingual">Hindi + English (Devanagari + Latin)</option>
              <option value="hi">Hindi (हिन्दी / Devanagari)</option>
              <option value="en">English</option>
            </select>
          </div>

          <div>
            <label htmlFor="proj-fps" className="block text-sm font-semibold mb-1.5">
              Frame Rate (FPS)
            </label>
            <select
              id="proj-fps"
              value={fps}
              onChange={(e) => setFps(Number(e.target.value) as 24 | 25 | 30 | 50 | 60)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2.5"
            >
              <option value={24}>24 FPS (Cinematic)</option>
              <option value={25}>25 FPS (PAL Broadcast)</option>
              <option value={30}>30 FPS (Standard Mobile)</option>
              <option value={50}>50 FPS (PAL Smooth)</option>
              <option value={60}>60 FPS (Ultra Smooth)</option>
            </select>
          </div>
        </div>

        {/* Aspect Ratio */}
        <div>
          <span className="block text-sm font-semibold mb-2">Aspect Ratio</span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {(
              [
                { id: '16:9', label: '16:9 YouTube', sub: '1280×720' },
                { id: '9:16', label: '9:16 Reels/Shorts', sub: '720×1280' },
                { id: '1:1', label: '1:1 Square', sub: '1080×1080' },
                { id: '4:5', label: '4:5 Social Feed', sub: '1080×1350' },
                { id: '4:3', label: '4:3 Presentation', sub: '1280×960' },
                { id: 'custom', label: 'Custom', sub: 'Any Size' },
              ] as const
            ).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setAspectRatio(r.id)}
                className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                  aspectRatio === r.id
                    ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-100'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="font-semibold text-sm">{r.label}</div>
                <div className="text-xs opacity-70">{r.sub}</div>
              </button>
            ))}
          </div>
          {aspectRatio === 'custom' && (
            <div className="grid grid-cols-2 gap-3 mt-3">
              <input
                type="number"
                min={320}
                max={3840}
                step={2}
                value={customW}
                onChange={(e) => setCustomW(Number(e.target.value))}
                aria-label="Custom width"
                className="rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent px-3 py-2"
              />
              <input
                type="number"
                min={320}
                max={3840}
                step={2}
                value={customH}
                onChange={(e) => setCustomH(Number(e.target.value))}
                aria-label="Custom height"
                className="rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent px-3 py-2"
              />
            </div>
          )}
        </div>

        {/* Board surface & Hand */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="proj-bg" className="block text-sm font-semibold mb-1.5">
              Board Surface
            </label>
            <select
              id="proj-bg"
              value={bgType}
              onChange={(e) => setBgType(e.target.value as BoardBackgroundType)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2.5"
            >
              <option value="whiteboard">Clean Whiteboard</option>
              <option value="blackboard">Green Blackboard</option>
              <option value="notebook">Ruled Notebook</option>
              <option value="grid">Engineering Grid</option>
              <option value="kraft">Warm Kraft Paper</option>
              <option value="transparent">Transparent Alpha</option>
            </select>
          </div>

          <div>
            <label htmlFor="proj-hand" className="block text-sm font-semibold mb-1.5">
              Drawing Hand
            </label>
            <select
              id="proj-hand"
              value={handStyle}
              onChange={(e) => setHandStyle(e.target.value as HandStyleId)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2.5"
            >
              <option value="right-marker-hand">Right Hand (Marker)</option>
              <option value="left-marker-hand">Left Hand (Marker)</option>
              <option value="right-pencil-hand">Right Hand (Pencil)</option>
              <option value="right-chalk-hand">Right Hand (Chalk)</option>
              <option value="stylus-cursor">Stylus Nib Cursor</option>
              <option value="none">No Hand</option>
            </select>
          </div>

          <div>
            <label htmlFor="proj-tool" className="block text-sm font-semibold mb-1.5">
              Default Pen Style
            </label>
            <select
              id="proj-tool"
              value={toolStyle}
              onChange={(e) => setToolStyle(e.target.value as DrawingToolStyle)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2.5"
            >
              <option value="black-marker">Black Marker</option>
              <option value="blue-marker">Blue Marker</option>
              <option value="red-marker">Red Marker</option>
              <option value="pencil">Graphite Pencil</option>
              <option value="pen">Fine Pen</option>
              <option value="brush">Calligraphy Brush</option>
              <option value="sketch">Rough Sketch</option>
              <option value="chalk">Chalk</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="submit"
            onClick={() => setGoToScript(false)}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold py-3 px-4 cursor-pointer"
          >
            <span>Create &amp; Open Canvas</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="submit"
            onClick={() => setGoToScript(true)}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold py-3 px-4 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>Create &amp; Write AI Script</span>
          </button>
        </div>
      </form>
    </div>
  );
};
