import React, { useEffect, useState } from 'react';
import { FileUp, Play, Sparkles, Wand2 } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { generateStoryboardFromScript, parseScriptFile } from '../services/scriptAutomation';
import type { BoardBackgroundType, HandStyleId } from '../types/studio';

const SAMPLE_STORY_SCRIPT = `रोहन रोजाना साइकिल से अपने स्कूल जाता है।
रास्ते में हरे पेड़ और सुनहरी धूप चमकती है।
स्कूल पहुंचकर वह किताबें पढ़ता है और मन लगाकर सीखता है।`;

const SAMPLE_HINDI_SCRIPT = `शिक्षा और किताबें हमारे जीवन की सबसे बड़ी शक्ति हैं।
एक अच्छा विचार बल्ब की तरह अंधेरे में रोशनी दिखाता है।
लैपटॉप और एआई तकनीक से आज हर छात्र घर बैठे सीख सकता है।
सही समय प्रबंधन और मेहनत से सफलता का रॉकेट ऊँचाई छूता है।`;

const SAMPLE_ENGLISH_SCRIPT = `Every big business idea starts with a single bright lightbulb moment.
Modern laptops and AI software help students learn faster from home.
Track your growth chart every week and manage your time wisely.
Stay consistent and launch your goal like a rocket!`;

export const ScriptStudioScreen: React.FC = () => {
  const {
    currentProject,
    createNewProject,
    updateCurrentProject,
    setActiveScene,
    setScreen,
    settings,
    showToast,
  } = useStudioStore();

  const [script, setScript] = useState(
    currentProject?.scriptSource ?? ''
  );
  const [boardType, setBoardType] = useState<BoardBackgroundType>(
    currentProject?.scenes[0]?.backgroundType ?? 'whiteboard'
  );
  const [handStyle, setHandStyle] = useState<HandStyleId>(
    currentProject?.defaultHandStyle ?? 'right-marker-hand'
  );
  const [generateVoice, setGenerateVoice] = useState(true);
  const [allowOnlineAssets, setAllowOnlineAssets] = useState(false);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);

  useEffect(() => {
    setScript(currentProject?.scriptSource ?? '');
    setBoardType(currentProject?.scenes[0]?.backgroundType ?? 'whiteboard');
    setHandStyle(currentProject?.defaultHandStyle ?? 'right-marker-hand');
    setSummary(null);
  }, [currentProject?.id]);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await parseScriptFile(file);
      setScript(text);
      showToast(`Imported script from ${file.name}`);
    } catch (err) {
      showToast(`Failed to read file: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  };

  const handleGenerate = async () => {
    if (!script.trim()) return;
    setBusy(true);
    try {
      let proj = currentProject;
      if (!proj) {
        proj = await createNewProject({
          title: 'AI Generated Whiteboard',
          language: 'bilingual',
          aspectRatio: '16:9',
        });
      }

      const result = await generateStoryboardFromScript(proj, script, {
        backgroundType: boardType,
        handStyle,
        generateVoiceover: generateVoice,
        allowOnlineAssets,
        localLlmEndpoint: settings.localLlmEndpoint,
      });

      updateCurrentProject((p) => ({
        ...p,
        scriptSource: script,
        scenes: result.scenes,
        subtitles: result.subtitles,
        audioClips: [
          ...p.audioClips.filter((c) => c.track !== 'voice'),
          ...result.audioClips,
        ],
      }));

      if (result.scenes[0]) {
        setActiveScene(result.scenes[0].id);
      }

      setSummary(
        `Generated ${result.scenes.length} storyboard scenes (${result.assetSummary.matched} library SVGs, ${result.assetSummary.procedurallyGenerated} procedural illustrations, ${result.subtitles.length} synced subtitles).`
      );
      showToast(`Created ${result.scenes.length} animated scenes!`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-5 pb-24 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">AI Script-to-Video Studio</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            100% offline rule-based + optional local Ollama AI. Supports Hindi (देवनागरी), English, TXT &amp; DOCX.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm font-medium cursor-pointer">
          <FileUp className="w-4 h-4 text-sky-600" aria-hidden="true" />
          <span>Import TXT / DOCX</span>
          <input
            type="file"
            accept=".txt,.md,.docx"
            onChange={handleImportFile}
            className="sr-only"
          />
        </label>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Quick Sample Scripts:
          </span>
          <button
            type="button"
            onClick={() => setScript(SAMPLE_STORY_SCRIPT)}
            className="rounded-lg bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-400/30 hover:bg-sky-500/25 px-3 py-1.5 text-xs font-semibold cursor-pointer"
          >
            रोहन स्कूल कहानी (Story)
          </button>
          <button
            type="button"
            onClick={() => setScript(SAMPLE_HINDI_SCRIPT)}
            className="rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 px-3 py-1.5 text-xs font-semibold cursor-pointer"
          >
            Hindi Explainer (हिन्दी)
          </button>
          <button
            type="button"
            onClick={() => setScript(SAMPLE_ENGLISH_SCRIPT)}
            className="rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 px-3 py-1.5 text-xs font-semibold cursor-pointer"
          >
            English Business Story
          </button>
        </div>

        <textarea
          rows={7}
          value={script}
          onChange={(e) => setScript(e.target.value)}
          placeholder="Paste or type your Hindi or English narration script here (one idea per sentence or line)..."
          aria-label="Video Narration Script"
          className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent p-3.5 text-base leading-relaxed font-sans"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="script-board" className="block text-xs font-semibold mb-1">
              Board Style
            </label>
            <select
              id="script-board"
              value={boardType}
              onChange={(e) => setBoardType(e.target.value as BoardBackgroundType)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            >
              <option value="whiteboard">Whiteboard</option>
              <option value="blackboard">Blackboard (Chalk)</option>
              <option value="notebook">Notebook Paper</option>
              <option value="grid">Grid Paper</option>
              <option value="kraft">Kraft Paper</option>
            </select>
          </div>

          <div>
            <label htmlFor="script-hand" className="block text-xs font-semibold mb-1">
              Drawing Hand
            </label>
            <select
              id="script-hand"
              value={handStyle}
              onChange={(e) => setHandStyle(e.target.value as HandStyleId)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
            >
              <option value="right-marker-hand">Right Hand (Marker)</option>
              <option value="left-marker-hand">Left Hand (Marker)</option>
              <option value="right-pencil-hand">Right Hand (Pencil)</option>
              <option value="cursor-pen">Minimal Pen Pointer</option>
            </select>
          </div>

          <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={generateVoice}
              onChange={(e) => setGenerateVoice(e.target.checked)}
              className="w-4 h-4"
            />
            <span className="text-sm font-medium">Auto-generate offline voiceover</span>
          </label>

          <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={allowOnlineAssets}
              onChange={(e) => setAllowOnlineAssets(e.target.checked)}
              className="w-4 h-4"
            />
            <span className="text-sm font-medium">Also search Openverse/Wiki online</span>
          </label>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy || !script.trim()}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold px-5 py-3 cursor-pointer"
          >
            <Wand2 className="w-4 h-4" aria-hidden="true" />
            <span>{busy ? 'Generating Storyboard...' : 'Generate Storyboard & Scenes'}</span>
          </button>

          {currentProject && currentProject.scenes.length > 0 && (
            <button
              type="button"
              onClick={() => setScreen('editor')}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-600 font-semibold px-4 py-3 cursor-pointer"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              <span>Open Whiteboard Editor</span>
            </button>
          )}
        </div>

        {summary && (
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3.5 text-sm text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{summary}</span>
          </div>
        )}
      </div>

      {/* Generated Storyboard Cards */}
      {currentProject && currentProject.scenes.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Generated Storyboard ({currentProject.scenes.length} Scenes)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {currentProject.scenes.map((scene, idx) => (
              <div
                key={scene.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 p-4 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-sky-600">
                    Scene {idx + 1} • {scene.duration}s • {scene.transitionIn}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveScene(scene.id);
                      setScreen('editor');
                    }}
                    className="text-xs font-semibold text-sky-600 hover:underline cursor-pointer"
                  >
                    Edit Scene
                  </button>
                </div>
                <p className="text-sm font-medium">{scene.narrationText || scene.title}</p>
                <p className="text-xs text-slate-500">
                  {scene.elements.length} animated layers:{' '}
                  {scene.elements.map((e) => e.name).join(', ')}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
