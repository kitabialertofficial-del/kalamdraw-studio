import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CloudUpload,
  Loader2,
  Maximize2,
  Minimize2,
  Redo2,
  Undo2,
} from 'lucide-react';
import { useStudioStore } from '../../store/useStudioStore';

interface StudioTopBarProps {
  isFullscreenPreview: boolean;
  onToggleFullscreen: () => void;
  onBack?: () => void;
}

export const StudioTopBar: React.FC<StudioTopBarProps> = ({
  isFullscreenPreview,
  onToggleFullscreen,
  onBack,
}) => {
  const {
    currentProject,
    undoStack,
    redoStack,
    saveStatus,
    undo,
    redo,
    saveNow,
    updateCurrentProject,
    setScreen,
  } = useStudioStore();

  const [editingName, setEditingName] = useState(false);
  const [draftTitle, setDraftTitle] = useState(currentProject?.title ?? '');

  useEffect(() => {
    setDraftTitle(currentProject?.title ?? '');
  }, [currentProject?.id, currentProject?.title]);

  if (!currentProject) return null;

  const commitTitle = () => {
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== currentProject.title) {
      updateCurrentProject((p) => ({ ...p, title: trimmed }));
    } else {
      setDraftTitle(currentProject.title);
    }
    setEditingName(false);
  };

  return (
    <header
      aria-label="Studio Top Navigation"
      className="flex items-center justify-between gap-2 px-2.5 sm:px-4 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--fg-primary)] safe-pt shrink-0 select-none z-30"
    >
      {/* Left: Back + Editable Project Name */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <button
          type="button"
          onClick={() => (onBack ? onBack() : setScreen('home'))}
          aria-label="Back to Home"
          title="Back to Home"
          className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-xl bg-[var(--bg-elevated)] hover:bg-slate-700/60 border border-[var(--border-subtle)] cursor-pointer transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        </button>

        {editingName ? (
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTitle();
              if (e.key === 'Escape') {
                setDraftTitle(currentProject.title);
                setEditingName(false);
              }
            }}
            autoFocus
            aria-label="Project Name"
            className="min-w-0 max-w-[180px] sm:max-w-[260px] rounded-lg border border-sky-500 bg-[var(--bg-elevated)] px-2.5 py-1 text-xs sm:text-sm font-semibold focus:outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditingName(true)}
            title="Tap to rename project"
            className="min-w-0 text-left px-2 py-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors truncate"
          >
            <span className="block text-xs sm:text-sm font-bold truncate">
              {currentProject.title}
            </span>
            <span className="block text-[10px] text-[var(--fg-muted)]">
              {currentProject.aspectRatio} • {currentProject.fps}fps
            </span>
          </button>
        )}
      </div>

      {/* Center/Right: Undo, Redo, Autosave, Fullscreen Preview, Export */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={undo}
          disabled={undoStack.length === 0}
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
          className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] disabled:opacity-35 hover:bg-slate-700/50 cursor-pointer transition-colors"
        >
          <Undo2 className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={redo}
          disabled={redoStack.length === 0}
          aria-label="Redo"
          title="Redo (Ctrl+Y)"
          className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] disabled:opacity-35 hover:bg-slate-700/50 cursor-pointer transition-colors"
        >
          <Redo2 className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => void saveNow()}
          title="Autosave status — click to save now"
          aria-label={`Autosave status: ${saveStatus}`}
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 min-h-[40px] rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-medium hover:border-sky-500/50 cursor-pointer transition-colors"
        >
          {saveStatus === 'saving' ? (
            <>
              <Loader2 className="w-3.5 h-3.5 text-amber-400 animate-spin" aria-hidden="true" />
              <span className="text-amber-300">Saving…</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span className="text-emerald-400">Saved</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={isFullscreenPreview ? 'Exit Fullscreen Preview' : 'Preview Fullscreen'}
          title={isFullscreenPreview ? 'Exit Fullscreen Preview' : 'Fullscreen Preview'}
          className="inline-flex items-center gap-1.5 px-2.5 min-h-[40px] rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-semibold hover:bg-slate-700/50 cursor-pointer transition-colors"
        >
          {isFullscreenPreview ? (
            <Minimize2 className="w-4 h-4 text-sky-400" aria-hidden="true" />
          ) : (
            <Maximize2 className="w-4 h-4 text-sky-400" aria-hidden="true" />
          )}
          <span className="hidden md:inline">{isFullscreenPreview ? 'Exit' : 'Preview'}</span>
        </button>

        <button
          type="button"
          onClick={() => setScreen('export')}
          aria-label="Export Video"
          className="inline-flex items-center gap-1.5 px-3 sm:px-4 min-h-[40px] rounded-xl bg-gradient-to-r from-sky-500 to-cyan-500 hover:from-sky-400 hover:to-cyan-400 text-slate-950 text-xs sm:text-sm font-bold shadow-md shadow-sky-500/20 cursor-pointer transition-all"
        >
          <CloudUpload className="w-4 h-4" aria-hidden="true" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};
