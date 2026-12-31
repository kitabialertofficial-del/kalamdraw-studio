import React, { useEffect, useState } from 'react';
import {
  FileText,
  Film,
  FolderKanban,
  Home,
  Layers,
  Mic,
  PenTool,
  Settings,
  SlidersHorizontal,
} from 'lucide-react';
import { App as CapApp } from '@capacitor/app';
import { useStudioStore } from './store/useStudioStore';
import { BackgroundRenderer, isNativeAndroid } from './services/nativeBackgroundRenderer';
import { HomeScreen } from './screens/HomeScreen';
import { NewProjectScreen } from './screens/NewProjectScreen';
import { ScriptStudioScreen } from './screens/ScriptStudioScreen';
import { WhiteboardEditorScreen } from './screens/WhiteboardEditorScreen';
import { AssetLibraryScreen } from './screens/AssetLibraryScreen';
import { VoiceStudioScreen } from './screens/VoiceStudioScreen';
import { TimelineEditorScreen } from './screens/TimelineEditorScreen';
import { ExportStudioScreen } from './screens/ExportStudioScreen';
import { ProjectManagerScreen } from './screens/ProjectManagerScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { StudioAppHeader } from './components/StudioAppHeader';
import { GlobalSearchModal, ShortcutsModal } from './components/GlobalProductivityModals';
import type { StudioScreen } from './types/studio';

const NAV_ITEMS: Array<{ id: StudioScreen; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'script', label: 'Script', icon: FileText },
  { id: 'editor', label: 'Canvas', icon: PenTool },
  { id: 'assets', label: 'Assets', icon: Layers },
  { id: 'voice', label: 'Voice', icon: Mic },
  { id: 'timeline', label: 'Timeline', icon: SlidersHorizontal },
  { id: 'export', label: 'Export', icon: Film },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const App: React.FC = () => {
  const {
    initialized,
    screen,
    setScreen,
    initialize,
    settings,
    toastMessage,
    upsertRenderJob,
    undo,
    redo,
    copySelectedElement,
    pasteElement,
    deleteElement,
    selectedElementId,
    saveNow,
    setIsPlaying,
    isPlaying,
    stepFrames,
  } = useStudioStore();

  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', settings.theme);
    const prefersDark =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = settings.theme === 'dark' || (settings.theme === 'system' && prefersDark);
    root.classList.toggle('dark', isDark);
  }, [settings.theme]);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveNow();
        return;
      }
      if (inInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        copySelectedElement();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        pasteElement();
      } else if (e.key === 'Delete' && selectedElementId) {
        deleteElement(selectedElementId);
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying(!isPlaying);
      } else if (e.key === 'ArrowLeft') {
        stepFrames(-1);
      } else if (e.key === 'ArrowRight') {
        stepFrames(1);
      } else if (e.key === '?') {
        setShortcutsOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo, copySelectedElement, pasteElement, deleteElement, selectedElementId, saveNow, setIsPlaying, isPlaying, stepFrames]);

  useEffect(() => {
    if (!isNativeAndroid()) return;
    let active = true;

    const setupNativeListeners = async () => {
      const h1 = await BackgroundRenderer.addListener('renderProgress', (job) => {
        if (active) void upsertRenderJob(job);
      });
      const h2 = await BackgroundRenderer.addListener('renderCompleted', (job) => {
        if (active) void upsertRenderJob(job);
      });
      const h3 = await BackgroundRenderer.addListener('renderFailed', (job) => {
        if (active) void upsertRenderJob(job);
      });
      const appHandle = await CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          void BackgroundRenderer.getActiveJobs()
            .then((res) => res.jobs.forEach((j) => void upsertRenderJob(j)))
            .catch(() => {});
        }
      });
      return () => {
        void h1.remove();
        void h2.remove();
        void h3.remove();
        void appHandle.remove();
      };
    };

    const cleanupPromise = setupNativeListeners();
    return () => {
      active = false;
      void cleanupPromise.then((fn) => fn());
    };
  }, [upsertRenderJob]);

  if (!initialized) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-4 border-sky-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-500">Loading KalamDraw Studio...</p>
        </div>
      </div>
    );
  }

  const isEditorWorkspace = screen === 'editor';
  const isNleFullHeight = isEditorWorkspace || screen === 'timeline';
  const showMobileBottomNav = !isEditorWorkspace && screen !== 'script';

  return (
    <div
      className={`${
        isNleFullHeight ? 'h-dvh overflow-hidden' : 'min-h-dvh'
      } flex flex-col bg-[var(--bg-app)] text-[var(--fg-primary)]`}
    >
      {/* Unified 3-Zone Studio Header (Left: Export & Options, Center: Analysis & Generate, Right: Studio Workflow) */}
      <StudioAppHeader
        onOpenSearch={() => setSearchOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      <main className="flex-1 min-h-0 flex flex-col">
        {screen === 'home' && <HomeScreen />}
        {screen === 'new-project' && <NewProjectScreen />}
        {screen === 'script' && <ScriptStudioScreen />}
        {screen === 'editor' && <WhiteboardEditorScreen />}
        {screen === 'assets' && <AssetLibraryScreen />}
        {screen === 'voice' && <VoiceStudioScreen />}
        {screen === 'timeline' && <TimelineEditorScreen />}
        {screen === 'export' && <ExportStudioScreen />}
        {screen === 'projects' && <ProjectManagerScreen />}
        {screen === 'settings' && <SettingsScreen />}
      </main>

      {/* Mobile-First Bottom Navigation Bar (hidden inside Editor & focused Script Studio) */}
      {showMobileBottomNav && (
        <nav
          aria-label="Mobile Bottom Navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-panel)]/95 backdrop-blur-md safe-pb"
        >
          <div className="flex items-center overflow-x-auto px-1 py-1 gap-0.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = screen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScreen(item.id)}
                  className={`flex-1 min-w-[60px] flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-[10px] font-semibold cursor-pointer ${
                    active ? 'text-sky-400 bg-sky-500/15' : 'opacity-75'
                  }`}
                >
                  <Icon className="w-4 h-4 mb-0.5" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] text-center rounded-xl border border-sky-500/40 bg-[#181d28]/95 text-slate-100 px-3.5 py-2 text-xs sm:text-sm font-medium shadow-xl backdrop-blur-md"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
};

export default App;
