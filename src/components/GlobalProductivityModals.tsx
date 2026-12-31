import React, { useMemo, useRef, useState } from 'react';
import { Keyboard, Search, Sparkles, X } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { getAllLocalAssets } from '../services/assetIntelligence';
import { generateStoryboardFromScript } from '../services/scriptAutomation';
import type { AspectRatioPreset, BoardBackgroundType } from '../types/studio';

export const PROJECT_TEMPLATES: Array<{
  id: string;
  name: string;
  desc: string;
  aspectRatio: AspectRatioPreset;
  backgroundType: BoardBackgroundType;
  language: 'hi' | 'en' | 'bilingual';
  script: string;
}> = [
  {
    id: 'tpl-hindi-lesson',
    name: 'Hindi Education Lesson (16:9)',
    desc: 'Notebook paper, Hindi calligraphy & synced narration',
    aspectRatio: '16:9',
    backgroundType: 'notebook',
    language: 'hi',
    script:
      'आज हम विज्ञान और किताबों से सीखने की कला समझेंगे।\nसही समय और ध्यान से हर कठिन विषय आसान बन जाता है।',
  },
  {
    id: 'tpl-reels-promo',
    name: 'Reels / Shorts Vertical Promo (9:16)',
    desc: 'Portrait 9:16 high-impact marker animation',
    aspectRatio: '9:16',
    backgroundType: 'whiteboard',
    language: 'en',
    script:
      'Stop wasting money on expensive video subscriptions.\nLaunch your ideas fast like a rocket with free open-source tools!',
  },
  {
    id: 'tpl-ig-square',
    name: 'Instagram Feed Carousel (4:5)',
    desc: '4:5 social ratio with growth charts & icons',
    aspectRatio: '4:5',
    backgroundType: 'grid',
    language: 'en',
    script:
      'Track your business growth chart every week.\nSmart technology saves time and builds lasting success.',
  },
  {
    id: 'tpl-chalk-lecture',
    name: 'Blackboard Chalk Lecture (16:9)',
    desc: 'Classic green chalkboard with chalk hand animation',
    aspectRatio: '16:9',
    backgroundType: 'blackboard',
    language: 'bilingual',
    script:
      'परमाणु और विज्ञान की दुनिया बहुत रोचक है।\nEvery great discovery starts with curiosity and a sharp question.',
  },
];

export const GlobalSearchModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const { projects, openProject, setScreen, setActiveScene, showToast } = useStudioStore();
  const [query, setQuery] = useState('');
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  React.useEffect(() => {
    if (open) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const assets = getAllLocalAssets();
    const projMatches = projects
      .filter((p) => !q || p.title.toLowerCase().includes(q))
      .slice(0, 5);
    const sceneMatches = projects
      .flatMap((p) => p.scenes.map((s) => ({ project: p, scene: s })))
      .filter(
        ({ scene }) =>
          !q ||
          scene.title.toLowerCase().includes(q) ||
          scene.narrationText.toLowerCase().includes(q)
      )
      .slice(0, 5);
    const assetMatches = assets
      .filter((a) => !q || `${a.name} ${a.tags.join(' ')}`.toLowerCase().includes(q))
      .slice(0, 6);

    return { projMatches, sceneMatches, assetMatches };
  }, [query, projects]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="global-search-title"
      closedby="any"
      onClose={onClose}
      className="w-full"
    >
      <div className="p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h1 id="global-search-title" className="text-base font-bold flex items-center gap-2">
            <Search className="w-4 h-4 text-sky-600" aria-hidden="true" />
            <span>Global Studio Search (Ctrl+K)</span>
          </h1>
          <button type="button" onClick={onClose} aria-label="Close search" className="p-1.5 rounded-lg cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          type="search"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search projects, scenes, Hindi scripts, or vector assets..."
          className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent px-3.5 py-2.5 text-sm"
        />

        <div className="max-h-72 overflow-y-auto space-y-3 text-xs">
          {results.projMatches.length > 0 && (
            <div>
              <div className="font-bold uppercase tracking-wider text-slate-400 mb-1">Projects</div>
              {results.projMatches.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    void openProject(p.id);
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex justify-between cursor-pointer"
                >
                  <span className="font-semibold">{p.title}</span>
                  <span className="opacity-60">{p.aspectRatio}</span>
                </button>
              ))}
            </div>
          )}

          {results.sceneMatches.length > 0 && (
            <div>
              <div className="font-bold uppercase tracking-wider text-slate-400 mb-1">Scenes</div>
              {results.sceneMatches.map(({ project, scene }) => (
                <button
                  key={scene.id}
                  type="button"
                  onClick={async () => {
                    await openProject(project.id);
                    setActiveScene(scene.id);
                    onClose();
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <div className="font-semibold">{scene.title}</div>
                  <div className="opacity-60 truncate">{scene.narrationText}</div>
                </button>
              ))}
            </div>
          )}

          {results.assetMatches.length > 0 && (
            <div>
              <div className="font-bold uppercase tracking-wider text-slate-400 mb-1">Assets</div>
              <div className="flex flex-wrap gap-1.5">
                {results.assetMatches.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setScreen('assets');
                      showToast(`Found "${a.name}" in Asset Library`);
                      onClose();
                    }}
                    className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 font-medium cursor-pointer"
                  >
                    {a.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
};

export const ShortcutsModal: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  React.useEffect(() => {
    if (open) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [open]);

  const shortcuts = [
    ['Ctrl/Cmd + K', 'Open Global Search'],
    ['Ctrl/Cmd + Z', 'Undo'],
    ['Ctrl/Cmd + Y / Shift+Z', 'Redo'],
    ['Ctrl/Cmd + C / V', 'Copy / Paste Element'],
    ['Ctrl/Cmd + S', 'Manual Save Now'],
    ['Space', 'Play / Pause Timeline'],
    ['Arrow Left / Right', 'Step -1 / +1 Frame'],
    ['Delete / Backspace', 'Delete Selected Element'],
    ['?', 'Show Keyboard Shortcuts'],
  ];

  return (
    <dialog ref={dialogRef} aria-labelledby="shortcuts-title" closedby="any" onClose={onClose}>
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h1 id="shortcuts-title" className="text-base font-bold flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-sky-600" aria-hidden="true" />
            <span>Studio Keyboard Shortcuts</span>
          </h1>
          <button type="button" onClick={onClose} aria-label="Close shortcuts" className="p-1.5 rounded-lg cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-700 text-xs">
          {shortcuts.map(([k, desc]) => (
            <div key={k} className="flex items-center justify-between py-2 gap-4">
              <span>{desc}</span>
              <kbd className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-1 font-mono font-semibold">
                {k}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </dialog>
  );
};

export async function createProjectFromTemplate(tplId: string) {
  const tpl = PROJECT_TEMPLATES.find((t) => t.id === tplId) ?? PROJECT_TEMPLATES[0];
  const store = useStudioStore.getState();
  const proj = await store.createNewProject({
    title: tpl.name,
    language: tpl.language,
    aspectRatio: tpl.aspectRatio,
    backgroundType: tpl.backgroundType,
    toolStyle: tpl.backgroundType === 'blackboard' ? 'chalk' : 'black-marker',
    handStyle: tpl.backgroundType === 'blackboard' ? 'right-chalk-hand' : 'right-marker-hand',
  });
  const res = await generateStoryboardFromScript(proj, tpl.script, {
    backgroundType: tpl.backgroundType,
    generateVoiceover: true,
    allowOnlineAssets: false,
  });
  store.updateCurrentProject((p) => ({
    ...p,
    scriptSource: tpl.script,
    scenes: res.scenes,
    subtitles: res.subtitles,
    audioClips: res.audioClips,
  }));
  if (res.scenes[0]) store.setActiveScene(res.scenes[0].id);
  store.showToast(`Loaded template: ${tpl.name}`);
}
