import { create } from 'zustand';
import type {
  AspectRatioPreset,
  AudioClip,
  BoardBackgroundType,
  CanvasElement,
  DrawingToolStyle,
  FpsOption,
  HandStyleId,
  ProjectSnapshot,
  RenderJobStatus,
  StudioScreen,
  StudioSettings,
  SubtitleCue,
  WhiteboardProject,
  WhiteboardScene,
} from '../types/studio';
import { DEFAULT_SETTINGS, normalizeProject, storageEngine } from '../services/storage';
import { clearRenderCaches, getProjectTotalDuration } from '../engine/sceneRenderer';
import { BUILTIN_ASSETS } from '../services/assetIntelligence';
import { getRecommendedFontForText } from '../services/fonts';
import {
  alignElementsInScene,
  distributeElementsInScene,
  getDimensionsForAspect,
  smartReframeProject,
  type AlignMode,
} from '../engine/graphicsOps';

export function getCanonicalDimensions(ratio: AspectRatioPreset, customW = 1280, customH = 720) {
  return getDimensionsForAspect(ratio, customW, customH);
}

export function createStarterProject(
  title = 'AI Whiteboard Explainer',
  language: 'hi' | 'en' | 'bilingual' = 'bilingual',
  aspectRatio: AspectRatioPreset = '16:9'
): WhiteboardProject {
  const dims = getCanonicalDimensions(aspectRatio);
  const now = Date.now();
  const uid = `${now}-${Math.random().toString(36).slice(2, 6)}`;
  const sceneId = `scene-${uid}-0`;
  const bookAsset = BUILTIN_ASSETS.find((a) => a.id === 'builtin-pen') ?? BUILTIN_ASSETS[0];
  const headline = language === 'hi' ? 'कलामड्रॉ स्टूडियो में स्वागत है' : 'Welcome to KalamDraw Studio';
  const starterNarration =
    language === 'hi'
      ? 'यह पूरी तरह मुफ़्त और ऑफ़लाइन एआई व्हाइटबोर्ड स्टूडियो है।'
      : 'Create hand-drawn whiteboard animations completely free and offline.';

  return normalizeProject({
    id: `proj-${uid}`,
    title,
    language,
    aspectRatio,
    canvasWidth: dims.width,
    canvasHeight: dims.height,
    fps: 30,
    defaultHandStyle: 'right-marker-hand',
    defaultToolStyle: 'black-marker',
    scriptSource: starterNarration,
    createdAt: now,
    updatedAt: now,
    scenes: [
      {
        id: sceneId,
        order: 0,
        title: 'Scene 1: Introduction',
        narrationText: starterNarration,
        duration: 6.0,
        backgroundType: 'whiteboard',
        backgroundColor: '#ffffff',
        transitionIn: 'none',
        transitionDuration: 0.4,
        elements: [
          {
            id: `el-title-${uid}`,
            sceneId,
            kind: 'text',
            name: 'Title Text',
            x: dims.width * 0.08,
            y: dims.height * 0.14,
            width: dims.width * 0.5,
            height: dims.height * 0.25,
            rotation: 0,
            opacity: 1,
            zIndex: 1,
            startTime: 0.2,
            drawDuration: 2.2,
            holdDuration: 6,
            eraseDuration: 0,
            toolStyle: 'black-marker',
            handStyle: 'right-marker-hand',
            drawDirection: 'normal',
            strokeColor: '#0f172a',
            fillColor: 'none',
            strokeWidth: 3,
            roughness: 0,
            text: headline,
            fontFamily: getRecommendedFontForText(headline),
            fontSize: dims.height > dims.width ? 48 : 44,
            fontWeight: '700',
            textAlign: 'left',
            textRevealMode: 'letter',
          },
          {
            id: `el-art-${uid}`,
            sceneId,
            kind: 'svg',
            name: bookAsset.name,
            x: dims.width * 0.6,
            y: dims.height * 0.25,
            width: dims.width * 0.28,
            height: dims.width * 0.28,
            rotation: 0,
            opacity: 1,
            zIndex: 2,
            startTime: 1.5,
            drawDuration: 2.4,
            holdDuration: 6,
            eraseDuration: 0,
            toolStyle: 'blue-marker',
            handStyle: 'right-marker-hand',
            drawDirection: 'normal',
            strokeColor: '#0284c7',
            fillColor: 'none',
            strokeWidth: 3,
            roughness: 0.2,
            svgViewBox: bookAsset.viewBox,
            paths: bookAsset.paths,
            assetId: bookAsset.id,
          },
        ],
      },
    ],
    audioClips: [],
    subtitles: [
      {
        id: `sub-${uid}`,
        sceneId,
        startTime: 0,
        endTime: 6.0,
        text: starterNarration,
        language: language === 'hi' ? 'hi' : 'en',
      },
    ],
  });
}

interface StudioState {
  initialized: boolean;
  screen: StudioScreen;
  projects: WhiteboardProject[];
  currentProject: WhiteboardProject | null;
  activeSceneId: string | null;
  selectedElementId: string | null;
  multiSelectedIds: string[];
  clipboardElement: CanvasElement | null;
  playhead: number;
  isPlaying: boolean;
  timelineZoom: number;
  frameSnapping: boolean;
  settings: StudioSettings;
  renderJobs: RenderJobStatus[];
  undoStack: WhiteboardProject[];
  redoStack: WhiteboardProject[];
  toastMessage: string | null;
  saveStatus: 'saved' | 'saving';
  crashRecoveryCandidate: { projectId: string; title: string; savedAt: number; snapshot: WhiteboardProject } | null;

  initialize: () => Promise<void>;
  setScreen: (screen: StudioScreen) => void;
  showToast: (msg: string) => void;
  createNewProject: (opts: {
    title: string;
    language: 'hi' | 'en' | 'bilingual';
    aspectRatio: AspectRatioPreset;
    customWidth?: number;
    customHeight?: number;
    fps?: FpsOption;
    backgroundType?: BoardBackgroundType;
    handStyle?: HandStyleId;
    toolStyle?: DrawingToolStyle;
  }) => Promise<WhiteboardProject>;
  openProject: (id: string) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  importProject: (project: WhiteboardProject) => Promise<void>;
  saveAsProject: (newTitle: string) => Promise<WhiteboardProject | null>;
  saveSnapshot: (label: string) => Promise<ProjectSnapshot | null>;
  restoreSnapshot: (snapshot: ProjectSnapshot) => Promise<void>;
  recoverCrashSession: () => Promise<void>;
  dismissCrashSession: () => Promise<void>;
  reframeCanvas: (ratio: AspectRatioPreset, customW?: number, customH?: number) => void;
  updateCurrentProject: (
    updater: (proj: WhiteboardProject) => WhiteboardProject,
    recordHistory?: boolean
  ) => void;
  undo: () => void;
  redo: () => void;
  setActiveScene: (sceneId: string) => void;
  addScene: (scene?: Partial<WhiteboardScene>) => void;
  deleteScene: (sceneId: string) => void;
  rippleDeleteScene: (sceneId: string) => void;
  reorderScene: (fromIdx: number, toIdx: number) => void;
  selectElement: (elementId: string | null, additive?: boolean) => void;
  addElementToActiveScene: (el: Omit<CanvasElement, 'id' | 'sceneId' | 'zIndex'>) => string;
  updateElement: (elementId: string, patch: Partial<CanvasElement>, recordHistory?: boolean) => void;
  deleteElement: (elementId: string) => void;
  reorderElementZ: (elementId: string, dir: 'up' | 'down' | 'top' | 'bottom') => void;
  groupSelectedElements: () => void;
  ungroupSelectedElements: () => void;
  alignSelected: (mode: AlignMode) => void;
  distributeSelected: (axis: 'horizontal' | 'vertical') => void;
  copySelectedElement: () => void;
  pasteElement: () => void;
  duplicateElement: (elementId: string) => string | null;
  splitElementAtPlayhead: (elementId: string, sceneLocalTime: number) => void;
  addAudioClip: (clip: AudioClip) => void;
  updateAudioClip: (clipId: string, patch: Partial<AudioClip>) => void;
  deleteAudioClip: (clipId: string) => void;
  duplicateAudioClip: (clipId: string) => string | null;
  rippleDeleteAudioClip: (clipId: string) => void;
  addSubtitle: (cue: Omit<SubtitleCue, 'id'>) => string;
  updateSubtitle: (id: string, patch: Partial<SubtitleCue>) => void;
  deleteSubtitle: (id: string) => void;
  toggleFavoriteAsset: (assetId: string) => Promise<void>;
  toggleLockTrack: (trackId: string) => void;
  addTimelineMarker: (time: number, label: string, color?: string) => void;
  deleteTimelineMarker: (id: string) => void;
  addCanvasGuide: (axis: 'x' | 'y', position: number) => void;
  deleteCanvasGuide: (id: string) => void;
  addArtboard: (name: string, width: number, height: number) => void;
  setPlayhead: (t: number) => void;
  stepFrames: (deltaFrames: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setTimelineZoom: (z: number) => void;
  setFrameSnapping: (snap: boolean) => void;
  updateSettings: (patch: Partial<StudioSettings>) => Promise<void>;
  upsertRenderJob: (job: RenderJobStatus) => Promise<void>;
  saveNow: () => Promise<void>;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function cancelPendingAutosave() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
}

function scheduleAutosave(project: WhiteboardProject, delayMs: number, onSaved?: () => void) {
  void storageEngine.markDirtySession(project);
  cancelPendingAutosave();
  saveTimer = setTimeout(async () => {
    await storageEngine.saveProject(project);
    await storageEngine.markDirtySession(null);
    onSaved?.();
  }, delayMs);
}

export const useStudioStore = create<StudioState>((set, get) => ({
  initialized: false,
  screen: 'home',
  projects: [],
  currentProject: null,
  activeSceneId: null,
  selectedElementId: null,
  multiSelectedIds: [],
  clipboardElement: null,
  playhead: 0,
  isPlaying: false,
  timelineZoom: 1,
  frameSnapping: true,
  settings: DEFAULT_SETTINGS,
  renderJobs: [],
  undoStack: [],
  redoStack: [],
  toastMessage: null,
  saveStatus: 'saved',
  crashRecoveryCandidate: null,

  initialize: async () => {
    if (get().initialized) return;
    await storageEngine.initSqlite();
    const [projects, settings, renderJobs, dirty] = await Promise.all([
      storageEngine.listProjects(),
      storageEngine.loadSettings(),
      storageEngine.listRenderJobs(),
      storageEngine.getCrashRecoverySession(),
    ]);

    let activeList = projects;
    if (activeList.length === 0) {
      const starter = createStarterProject('Hindi + English AI Demo', 'bilingual', '16:9');
      await storageEngine.saveProject(starter);
      activeList = [starter];
    }

    const first = activeList[0];
    set({
      initialized: true,
      projects: activeList,
      currentProject: first,
      activeSceneId: first.scenes[0]?.id ?? null,
      settings,
      renderJobs,
      crashRecoveryCandidate: dirty && dirty.snapshot ? dirty : null,
    });
  },

  setScreen: (screen) => set({ screen, isPlaying: false }),

  showToast: (msg) => {
    set({ toastMessage: msg });
    setTimeout(() => {
      if (get().toastMessage === msg) set({ toastMessage: null });
    }, 3400);
  },

  createNewProject: async (opts) => {
    cancelPendingAutosave();
    clearRenderCaches();
    await storageEngine.markDirtySession(null);

    const dims = getCanonicalDimensions(opts.aspectRatio, opts.customWidth, opts.customHeight);
    const now = Date.now();
    const uid = `${now}-${Math.random().toString(36).slice(2, 6)}`;
    const sceneId = `scene-${uid}-0`;
    const project = normalizeProject({
      id: `proj-${uid}`,
      title: opts.title.trim() || 'Untitled Whiteboard Video',
      language: opts.language,
      aspectRatio: opts.aspectRatio,
      canvasWidth: dims.width,
      canvasHeight: dims.height,
      fps: opts.fps ?? get().settings.defaultFps,
      defaultHandStyle: opts.handStyle ?? 'right-marker-hand',
      defaultToolStyle: opts.toolStyle ?? 'black-marker',
      scriptSource: '',
      createdAt: now,
      updatedAt: now,
      scenes: [
        {
          id: sceneId,
          order: 0,
          title: 'Scene 1',
          narrationText: '',
          duration: 5.0,
          backgroundType: opts.backgroundType ?? 'whiteboard',
          backgroundColor:
            opts.backgroundType === 'blackboard'
              ? '#16241d'
              : opts.backgroundType === 'transparent'
              ? 'transparent'
              : '#ffffff',
          transitionIn: 'none',
          transitionDuration: 0.4,
          elements: [],
        },
      ],
      audioClips: [],
      subtitles: [],
      guides: [],
      markers: [],
      artboards: [],
      lockedTracks: [],
    });
    await storageEngine.saveProject(project);
    set((s) => ({
      projects: [project, ...s.projects.filter((p) => p.id !== project.id)],
      currentProject: project,
      activeSceneId: sceneId,
      selectedElementId: null,
      multiSelectedIds: [],
      clipboardElement: null,
      playhead: 0,
      isPlaying: false,
      undoStack: [],
      redoStack: [],
      saveStatus: 'saved',
      screen: 'editor',
    }));
    return project;
  },

  openProject: async (id) => {
    cancelPendingAutosave();
    clearRenderCaches();
    await storageEngine.markDirtySession(null);

    const found = get().projects.find((p) => p.id === id) ?? (await storageEngine.getProject(id));
    if (!found) return;
    const cloned = normalizeProject(structuredClone(found));
    set({
      currentProject: cloned,
      activeSceneId: cloned.scenes[0]?.id ?? null,
      selectedElementId: null,
      multiSelectedIds: [],
      clipboardElement: null,
      playhead: 0,
      isPlaying: false,
      undoStack: [],
      redoStack: [],
      saveStatus: 'saved',
      screen: 'editor',
    });
  },

  deleteProject: async (id) => {
    await storageEngine.deleteProject(id);
    set((s) => {
      const remaining = s.projects.filter((p) => p.id !== id);
      const nextCurrent = s.currentProject?.id === id ? remaining[0] ?? null : s.currentProject;
      return {
        projects: remaining,
        currentProject: nextCurrent,
        activeSceneId: nextCurrent?.scenes[0]?.id ?? null,
      };
    });
  },

  importProject: async (project) => {
    cancelPendingAutosave();
    clearRenderCaches();
    const norm = normalizeProject(structuredClone(project));
    await storageEngine.saveProject(norm);
    set((s) => ({
      projects: [norm, ...s.projects.filter((p) => p.id !== norm.id)],
      currentProject: norm,
      activeSceneId: norm.scenes[0]?.id ?? null,
      selectedElementId: null,
      multiSelectedIds: [],
      clipboardElement: null,
      playhead: 0,
      isPlaying: false,
      undoStack: [],
      redoStack: [],
      saveStatus: 'saved',
      screen: 'editor',
    }));
  },

  saveAsProject: async (newTitle) => {
    const cur = get().currentProject;
    if (!cur) return null;
    const now = Date.now();
    const copy = normalizeProject({
      ...structuredClone(cur),
      id: `proj-${now}`,
      title: newTitle.trim() || `${cur.title} (Copy)`,
      createdAt: now,
      updatedAt: now,
    });
    await storageEngine.saveProject(copy);
    set((s) => ({
      projects: [copy, ...s.projects],
      currentProject: copy,
      activeSceneId: copy.scenes[0]?.id ?? null,
    }));
    get().showToast(`Saved As "${copy.title}"`);
    return copy;
  },

  saveSnapshot: async (label) => {
    const cur = get().currentProject;
    if (!cur) return null;
    const snap = await storageEngine.saveProjectSnapshot(cur, label);
    get().showToast(`Snapshot saved: ${label}`);
    return snap;
  },

  restoreSnapshot: async (snapshot) => {
    const restored = normalizeProject({
      ...structuredClone(snapshot.payload),
      updatedAt: Date.now(),
    });
    await storageEngine.saveProject(restored);
    set((s) => ({
      currentProject: restored,
      activeSceneId: restored.scenes[0]?.id ?? null,
      projects: s.projects.map((p) => (p.id === restored.id ? restored : p)),
      selectedElementId: null,
      multiSelectedIds: [],
    }));
    get().showToast(`Restored snapshot "${snapshot.label}"`);
  },

  recoverCrashSession: async () => {
    const cand = get().crashRecoveryCandidate;
    if (!cand) return;
    const recovered = normalizeProject(cand.snapshot);
    await storageEngine.saveProject(recovered);
    await storageEngine.markDirtySession(null);
    set((s) => ({
      currentProject: recovered,
      activeSceneId: recovered.scenes[0]?.id ?? null,
      projects: [recovered, ...s.projects.filter((p) => p.id !== recovered.id)],
      crashRecoveryCandidate: null,
      screen: 'editor',
    }));
    get().showToast(`Recovered unsaved edits for "${recovered.title}"`);
  },

  dismissCrashSession: async () => {
    await storageEngine.markDirtySession(null);
    set({ crashRecoveryCandidate: null });
  },

  reframeCanvas: (ratio, customW, customH) => {
    const dims = getCanonicalDimensions(ratio, customW, customH);
    get().updateCurrentProject((p) => smartReframeProject(p, ratio, dims.width, dims.height));
    get().showToast(`Smart Reframed canvas to ${dims.width}×${dims.height} (${ratio})`);
  },

  updateCurrentProject: (updater, recordHistory = true) => {
    const prev = get().currentProject;
    if (!prev) return;
    const next = { ...updater(prev), updatedAt: Date.now() };
    set((s) => ({
      currentProject: next,
      projects: s.projects.map((p) => (p.id === next.id ? next : p)),
      undoStack: recordHistory ? [...s.undoStack.slice(-30), prev] : s.undoStack,
      redoStack: recordHistory ? [] : s.redoStack,
      saveStatus: 'saving',
    }));
    scheduleAutosave(next, (get().settings.autoSaveIntervalSec || 6) * 500, () => {
      if (get().currentProject?.id === next.id) {
        set({ saveStatus: 'saved' });
      }
    });
  },

  undo: () => {
    const { undoStack, currentProject, redoStack } = get();
    if (undoStack.length === 0 || !currentProject) return;
    const prev = undoStack[undoStack.length - 1];
    set({
      currentProject: prev,
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack, currentProject],
      projects: get().projects.map((p) => (p.id === prev.id ? prev : p)),
    });
    void storageEngine.saveProject(prev);
  },

  redo: () => {
    const { redoStack, currentProject, undoStack } = get();
    if (redoStack.length === 0 || !currentProject) return;
    const next = redoStack[redoStack.length - 1];
    set({
      currentProject: next,
      redoStack: redoStack.slice(0, -1),
      undoStack: [...undoStack, currentProject],
      projects: get().projects.map((p) => (p.id === next.id ? next : p)),
    });
    void storageEngine.saveProject(next);
  },

  setActiveScene: (sceneId) =>
    set({ activeSceneId: sceneId, selectedElementId: null, multiSelectedIds: [] }),

  addScene: (scenePatch) => {
    const proj = get().currentProject;
    if (!proj) return;
    const newId = `scene-${Date.now()}`;
    const newScene: WhiteboardScene = {
      id: newId,
      order: proj.scenes.length,
      title: scenePatch?.title ?? `Scene ${proj.scenes.length + 1}`,
      narrationText: scenePatch?.narrationText ?? '',
      duration: scenePatch?.duration ?? 5.0,
      backgroundType: scenePatch?.backgroundType ?? 'whiteboard',
      backgroundColor: scenePatch?.backgroundColor ?? '#ffffff',
      transitionIn: scenePatch?.transitionIn ?? 'wipe-left',
      transitionDuration: 0.4,
      elements: scenePatch?.elements ?? [],
    };
    get().updateCurrentProject((p) => ({
      ...p,
      scenes: [...p.scenes, newScene],
    }));
    set({ activeSceneId: newId, selectedElementId: null, multiSelectedIds: [] });
  },

  deleteScene: (sceneId) => {
    const proj = get().currentProject;
    if (!proj || proj.scenes.length <= 1) return;
    get().updateCurrentProject((p) => {
      const filtered = p.scenes.filter((s) => s.id !== sceneId).map((s, idx) => ({ ...s, order: idx }));
      return { ...p, scenes: filtered };
    });
    const updated = get().currentProject;
    if (updated && get().activeSceneId === sceneId) {
      set({ activeSceneId: updated.scenes[0]?.id ?? null, selectedElementId: null, multiSelectedIds: [] });
    }
  },

  rippleDeleteScene: (sceneId) => {
    const proj = get().currentProject;
    if (!proj || proj.scenes.length <= 1) return;
    let removedStart = 0;
    let removedDur = 0;
    for (const sc of proj.scenes) {
      if (sc.id === sceneId) {
        removedDur = sc.duration;
        break;
      }
      removedStart += sc.duration;
    }

    get().updateCurrentProject((p) => {
      const filtered = p.scenes.filter((s) => s.id !== sceneId).map((s, idx) => ({ ...s, order: idx }));
      const shiftedClips = p.audioClips
        .filter((c) => c.sceneId !== sceneId)
        .map((c) =>
          c.startTime >= removedStart + removedDur
            ? { ...c, startTime: Math.max(0, Number((c.startTime - removedDur).toFixed(2))) }
            : c
        );
      const shiftedSubs = p.subtitles
        .filter((sub) => sub.sceneId !== sceneId)
        .map((sub) =>
          sub.startTime >= removedStart + removedDur
            ? {
                ...sub,
                startTime: Math.max(0, Number((sub.startTime - removedDur).toFixed(2))),
                endTime: Math.max(0.5, Number((sub.endTime - removedDur).toFixed(2))),
              }
            : sub
        );
      return { ...p, scenes: filtered, audioClips: shiftedClips, subtitles: shiftedSubs };
    });

    const updated = get().currentProject;
    if (updated && get().activeSceneId === sceneId) {
      set({ activeSceneId: updated.scenes[0]?.id ?? null, selectedElementId: null, multiSelectedIds: [] });
    }
    get().showToast('Ripple deleted scene & shifted downstream audio/subtitles');
  },

  reorderScene: (fromIdx, toIdx) => {
    get().updateCurrentProject((p) => {
      const arr = [...p.scenes];
      const [moved] = arr.splice(fromIdx, 1);
      arr.splice(toIdx, 0, moved);
      return { ...p, scenes: arr.map((s, idx) => ({ ...s, order: idx })) };
    });
  },

  selectElement: (elementId, additive = false) => {
    if (!elementId) {
      set({ selectedElementId: null, multiSelectedIds: [] });
      return;
    }
    if (!additive) {
      set({ selectedElementId: elementId, multiSelectedIds: [elementId] });
      return;
    }
    const prev = get().multiSelectedIds;
    const exists = prev.includes(elementId);
    const next = exists ? prev.filter((id) => id !== elementId) : [...prev, elementId];
    set({
      multiSelectedIds: next,
      selectedElementId: next[next.length - 1] ?? null,
    });
  },

  addElementToActiveScene: (el) => {
    const { currentProject, activeSceneId } = get();
    if (!currentProject) return '';
    const targetSceneId = activeSceneId ?? currentProject.scenes[0]?.id;
    if (!targetSceneId) return '';
    const id = `el-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    get().updateCurrentProject((p) => ({
      ...p,
      scenes: p.scenes.map((s) => {
        if (s.id !== targetSceneId) return s;
        const maxZ = s.elements.reduce((m, e) => Math.max(m, e.zIndex), 0);
        const full: CanvasElement = {
          ...el,
          id,
          sceneId: targetSceneId,
          zIndex: maxZ + 1,
          visible: el.visible ?? true,
          locked: el.locked ?? false,
        };
        return { ...s, elements: [...s.elements, full] };
      }),
    }));
    set({ selectedElementId: id, multiSelectedIds: [id] });
    return id;
  },

  updateElement: (elementId, patch, recordHistory = true) => {
    get().updateCurrentProject(
      (p) => ({
        ...p,
        scenes: p.scenes.map((s) => ({
          ...s,
          elements: s.elements.map((el) => (el.id === elementId ? { ...el, ...patch } : el)),
        })),
      }),
      recordHistory
    );
  },

  deleteElement: (elementId) => {
    get().updateCurrentProject((p) => ({
      ...p,
      scenes: p.scenes.map((s) => ({
        ...s,
        elements: s.elements.filter((el) => el.id !== elementId),
      })),
    }));
    set((s) => ({
      selectedElementId: s.selectedElementId === elementId ? null : s.selectedElementId,
      multiSelectedIds: s.multiSelectedIds.filter((id) => id !== elementId),
    }));
  },

  reorderElementZ: (elementId, dir) => {
    get().updateCurrentProject((p) => ({
      ...p,
      scenes: p.scenes.map((s) => {
        const idx = s.elements.findIndex((e) => e.id === elementId);
        if (idx === -1) return s;
        const sorted = [...s.elements].sort((a, b) => a.zIndex - b.zIndex);
        const pos = sorted.findIndex((e) => e.id === elementId);
        if (dir === 'up' && pos < sorted.length - 1) {
          [sorted[pos], sorted[pos + 1]] = [sorted[pos + 1], sorted[pos]];
        } else if (dir === 'down' && pos > 0) {
          [sorted[pos], sorted[pos - 1]] = [sorted[pos - 1], sorted[pos]];
        } else if (dir === 'top') {
          const [item] = sorted.splice(pos, 1);
          sorted.push(item);
        } else if (dir === 'bottom') {
          const [item] = sorted.splice(pos, 1);
          sorted.unshift(item);
        }
        return {
          ...s,
          elements: sorted.map((el, i) => ({ ...el, zIndex: i + 1 })),
        };
      }),
    }));
  },

  groupSelectedElements: () => {
    const ids = get().multiSelectedIds;
    if (ids.length < 2) {
      get().showToast('Select 2+ elements (Multi-Select) to group');
      return;
    }
    const gid = `grp-${Date.now()}`;
    get().updateCurrentProject((p) => ({
      ...p,
      scenes: p.scenes.map((s) => ({
        ...s,
        elements: s.elements.map((el) => (ids.includes(el.id) ? { ...el, groupId: gid } : el)),
      })),
    }));
    get().showToast(`Grouped ${ids.length} elements`);
  },

  ungroupSelectedElements: () => {
    const { selectedElementId, multiSelectedIds, currentProject } = get();
    if (!currentProject) return;
    const targetIds = new Set(multiSelectedIds);
    if (selectedElementId) targetIds.add(selectedElementId);
    const groupIds = new Set<string>();
    for (const sc of currentProject.scenes) {
      for (const el of sc.elements) {
        if (targetIds.has(el.id) && el.groupId) groupIds.add(el.groupId);
      }
    }
    if (groupIds.size === 0) return;
    get().updateCurrentProject((p) => ({
      ...p,
      scenes: p.scenes.map((s) => ({
        ...s,
        elements: s.elements.map((el) =>
          el.groupId && groupIds.has(el.groupId) ? { ...el, groupId: undefined } : el
        ),
      })),
    }));
    get().showToast('Ungrouped elements');
  },

  alignSelected: (mode) => {
    const { currentProject, activeSceneId, selectedElementId, multiSelectedIds } = get();
    if (!currentProject) return;
    const ids = multiSelectedIds.length > 0 ? multiSelectedIds : selectedElementId ? [selectedElementId] : [];
    if (ids.length === 0) return;
    const targetSceneId = activeSceneId ?? currentProject.scenes[0]?.id;
    get().updateCurrentProject((p) => ({
      ...p,
      scenes: p.scenes.map((s) =>
        s.id === targetSceneId
          ? alignElementsInScene(s, ids, mode, p.canvasWidth, p.canvasHeight)
          : s
      ),
    }));
  },

  distributeSelected: (axis) => {
    const { currentProject, activeSceneId, multiSelectedIds } = get();
    if (!currentProject || multiSelectedIds.length < 3) {
      get().showToast('Select 3+ elements to distribute');
      return;
    }
    const targetSceneId = activeSceneId ?? currentProject.scenes[0]?.id;
    get().updateCurrentProject((p) => ({
      ...p,
      scenes: p.scenes.map((s) =>
        s.id === targetSceneId ? distributeElementsInScene(s, multiSelectedIds, axis) : s
      ),
    }));
  },

  copySelectedElement: () => {
    const { currentProject, selectedElementId } = get();
    if (!currentProject || !selectedElementId) return;
    for (const s of currentProject.scenes) {
      const found = s.elements.find((e) => e.id === selectedElementId);
      if (found) {
        set({ clipboardElement: structuredClone(found) });
        get().showToast('Element copied');
        return;
      }
    }
  },

  pasteElement: () => {
    const { clipboardElement } = get();
    if (!clipboardElement) return;
    const { id: _id, sceneId: _sid, zIndex: _z, ...rest } = clipboardElement;
    get().addElementToActiveScene({
      ...rest,
      x: rest.x + 28,
      y: rest.y + 28,
      name: `${rest.name} (Copy)`,
    });
  },

  duplicateElement: (elementId) => {
    const proj = get().currentProject;
    if (!proj) return null;
    for (const s of proj.scenes) {
      const target = s.elements.find((el) => el.id === elementId);
      if (target) {
        const id = `el-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        get().updateCurrentProject((p) => ({
          ...p,
          scenes: p.scenes.map((sc) => {
            if (sc.id !== s.id) return sc;
            const maxZ = sc.elements.reduce((m, e) => Math.max(m, e.zIndex), 0);
            const copy: CanvasElement = {
              ...target,
              id,
              zIndex: maxZ + 1,
              x: target.x + 24,
              y: target.y + 24,
              name: `${target.name} (Copy)`,
            };
            return { ...sc, elements: [...sc.elements, copy] };
          }),
        }));
        set({ selectedElementId: id, multiSelectedIds: [id], activeSceneId: s.id });
        get().showToast(`Duplicated ${target.name}`);
        return id;
      }
    }
    return null;
  },

  splitElementAtPlayhead: (elementId, sceneLocalTime) => {
    const proj = get().currentProject;
    if (!proj) return;
    for (const s of proj.scenes) {
      const target = s.elements.find((el) => el.id === elementId);
      if (target) {
        const start = target.startTime;
        const totalSpan = Math.max(0.4, target.drawDuration + target.holdDuration);
        const end = start + totalSpan;
        if (sceneLocalTime <= start + 0.1 || sceneLocalTime >= end - 0.1) {
          get().showToast('Move playhead inside element range to split');
          return;
        }
        const firstSpan = Number((sceneLocalTime - start).toFixed(2));
        const secondSpan = Number((end - sceneLocalTime).toFixed(2));
        const firstDraw = Math.min(target.drawDuration, Number((firstSpan * 0.5).toFixed(2)));
        const firstHold = Math.max(0.1, Number((firstSpan - firstDraw).toFixed(2)));
        const secondId = `el-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        get().updateCurrentProject((p) => ({
          ...p,
          scenes: p.scenes.map((sc) => {
            if (sc.id !== s.id) return sc;
            const maxZ = sc.elements.reduce((m, e) => Math.max(m, e.zIndex), 0);
            const updatedFirst: CanvasElement = {
              ...target,
              drawDuration: firstDraw,
              holdDuration: firstHold,
            };
            const secondHalf: CanvasElement = {
              ...target,
              id: secondId,
              name: `${target.name} (Part 2)`,
              startTime: Number(sceneLocalTime.toFixed(2)),
              drawDuration: 0.2,
              holdDuration: Math.max(0.2, Number((secondSpan - 0.2).toFixed(2))),
              zIndex: maxZ + 1,
            };
            return {
              ...sc,
              elements: sc.elements.map((el) => (el.id === elementId ? updatedFirst : el)).concat(secondHalf),
            };
          }),
        }));
        set({ selectedElementId: secondId, multiSelectedIds: [secondId] });
        get().showToast(`Split "${target.name}" at ${sceneLocalTime.toFixed(2)}s`);
        return;
      }
    }
  },

  addAudioClip: (clip) => {
    get().updateCurrentProject((p) => ({
      ...p,
      audioClips: [...p.audioClips, clip],
    }));
  },

  updateAudioClip: (clipId, patch) => {
    get().updateCurrentProject((p) => ({
      ...p,
      audioClips: p.audioClips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
    }));
  },

  deleteAudioClip: (clipId) => {
    get().updateCurrentProject((p) => ({
      ...p,
      audioClips: p.audioClips.filter((c) => c.id !== clipId),
    }));
  },

  duplicateAudioClip: (clipId) => {
    const proj = get().currentProject;
    const target = proj?.audioClips.find((c) => c.id === clipId);
    if (!target) return null;
    const newId = `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const clipLen = Math.max(0.2, (target.trimEnd - target.trimStart) || target.duration);
    const copy: AudioClip = {
      ...target,
      id: newId,
      name: `${target.name} (Copy)`,
      startTime: Number((target.startTime + clipLen).toFixed(2)),
    };
    get().updateCurrentProject((p) => ({
      ...p,
      audioClips: [...p.audioClips, copy],
    }));
    get().showToast(`Duplicated ${target.name}`);
    return newId;
  },

  rippleDeleteAudioClip: (clipId) => {
    const proj = get().currentProject;
    const target = proj?.audioClips.find((c) => c.id === clipId);
    if (!target) return;
    const gap = Math.max(0.1, (target.trimEnd - target.trimStart) || target.duration);
    get().updateCurrentProject((p) => ({
      ...p,
      audioClips: p.audioClips
        .filter((c) => c.id !== clipId)
        .map((c) =>
          c.track === target.track && c.startTime > target.startTime
            ? { ...c, startTime: Math.max(0, Number((c.startTime - gap).toFixed(2))) }
            : c
        ),
    }));
    get().showToast('Ripple deleted audio clip');
  },

  addSubtitle: (cue) => {
    const id = `sub-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    get().updateCurrentProject((p) => ({
      ...p,
      subtitles: [...(p.subtitles ?? []), { ...cue, id }].sort((a, b) => a.startTime - b.startTime),
    }));
    return id;
  },

  updateSubtitle: (id, patch) => {
    get().updateCurrentProject((p) => ({
      ...p,
      subtitles: (p.subtitles ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  },

  deleteSubtitle: (id) => {
    get().updateCurrentProject((p) => ({
      ...p,
      subtitles: (p.subtitles ?? []).filter((s) => s.id !== id),
    }));
  },

  toggleFavoriteAsset: async (assetId) => {
    const prev = get().settings.favoriteAssetIds ?? [];
    const next = prev.includes(assetId) ? prev.filter((id) => id !== assetId) : [...prev, assetId];
    await get().updateSettings({ favoriteAssetIds: next });
  },

  toggleLockTrack: (trackId) => {
    get().updateCurrentProject((p) => {
      const cur = p.lockedTracks ?? [];
      const next = cur.includes(trackId) ? cur.filter((t) => t !== trackId) : [...cur, trackId];
      return { ...p, lockedTracks: next };
    });
  },

  addTimelineMarker: (time, label, color = '#f59e0b') => {
    get().updateCurrentProject((p) => ({
      ...p,
      markers: [
        ...(p.markers ?? []),
        { id: `mk-${Date.now()}`, time: Number(time.toFixed(2)), label, color },
      ],
    }));
  },

  deleteTimelineMarker: (id) => {
    get().updateCurrentProject((p) => ({
      ...p,
      markers: (p.markers ?? []).filter((m) => m.id !== id),
    }));
  },

  addCanvasGuide: (axis, position) => {
    get().updateCurrentProject((p) => ({
      ...p,
      guides: [...(p.guides ?? []), { id: `gd-${Date.now()}`, axis, position: Math.round(position) }],
    }));
  },

  deleteCanvasGuide: (id) => {
    get().updateCurrentProject((p) => ({
      ...p,
      guides: (p.guides ?? []).filter((g) => g.id !== id),
    }));
  },

  addArtboard: (name, width, height) => {
    get().updateCurrentProject((p) => {
      const artId = `ab-${Date.now()}`;
      const existing = p.artboards ?? [];
      return {
        ...p,
        artboards: [...existing, { id: artId, name, x: 0, y: 0, width, height }],
      };
    });
    get().addScene({ title: name });
  },

  setPlayhead: (t) => {
    const proj = get().currentProject;
    const max = proj ? getProjectTotalDuration(proj) : 10;
    const fps = proj?.fps || 30;
    const val = get().frameSnapping ? Math.round(t * fps) / fps : t;
    set({ playhead: Math.max(0, Math.min(max, val)) });
  },

  stepFrames: (deltaFrames) => {
    const proj = get().currentProject;
    const fps = proj?.fps || 30;
    const step = deltaFrames / fps;
    get().setPlayhead(get().playhead + step);
  },

  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setTimelineZoom: (z) => set({ timelineZoom: Math.max(0.4, Math.min(4, z)) }),
  setFrameSnapping: (snap) => set({ frameSnapping: snap }),

  updateSettings: async (patch) => {
    const next = { ...get().settings, ...patch };
    set({ settings: next });
    await storageEngine.saveSettings(next);
  },

  upsertRenderJob: async (job) => {
    await storageEngine.saveRenderJob(job);
    set((s) => ({
      renderJobs: [job, ...s.renderJobs.filter((j) => j.jobId !== job.jobId)],
    }));
  },

  saveNow: async () => {
    const proj = get().currentProject;
    if (!proj) return;
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    set({ saveStatus: 'saving' });
    await storageEngine.saveProject(proj);
    await storageEngine.markDirtySession(null);
    set({ saveStatus: 'saved' });
    get().showToast('Project saved offline');
  },
}));
