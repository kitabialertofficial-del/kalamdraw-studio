import React, { useRef, useState } from 'react';
import {
  Archive,
  Copy,
  Download,
  FolderOpen,
  History,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { storageEngine } from '../services/storage';
import { getProjectTotalDuration } from '../engine/sceneRenderer';
import type { ProjectSnapshot, WhiteboardProject } from '../types/studio';

export const ProjectManagerScreen: React.FC = () => {
  const {
    currentProject,
    projects,
    openProject,
    deleteProject,
    importProject,
    saveAsProject,
    saveSnapshot,
    restoreSnapshot,
    setScreen,
    showToast,
  } = useStudioStore();

  const [pendingDelete, setPendingDelete] = useState<WhiteboardProject | null>(null);
  const [snapshots, setSnapshots] = useState<ProjectSnapshot[]>([]);
  const [snapshotProjectTitle, setSnapshotProjectTitle] = useState('');
  const [saveAsName, setSaveAsName] = useState('');
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const historyDialogRef = useRef<HTMLDialogElement | null>(null);

  const requestDelete = (project: WhiteboardProject) => {
    setPendingDelete(project);
    dialogRef.current?.showModal();
  };

  const confirmDelete = async () => {
    if (pendingDelete) {
      await deleteProject(pendingDelete.id);
      showToast(`Deleted "${pendingDelete.title}"`);
      setPendingDelete(null);
    }
    dialogRef.current?.close();
  };

  const openVersionHistory = async (project: WhiteboardProject) => {
    const snaps = await storageEngine.listProjectSnapshots(project.id);
    setSnapshots(snaps);
    setSnapshotProjectTitle(project.title);
    historyDialogRef.current?.showModal();
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.name.endsWith('.kalam-backup.zip')) {
        const res = await storageEngine.restoreFullWorkspaceBackup(file);
        showToast(`Restored ${res.restoredProjects} projects & ${res.restoredAssets} assets!`);
        window.location.reload();
        return;
      }
      const proj = await storageEngine.importProjectFile(file);
      await importProject(proj);
      showToast(`Imported "${proj.title}"`);
    } catch (err) {
      showToast(`Import failed: ${err instanceof Error ? err.message : 'Invalid file'}`);
    }
  };

  const handleFullBackup = async () => {
    const blob = await storageEngine.exportFullWorkspaceBackup();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `KalamDraw_FullBackup_${new Date().toISOString().slice(0, 10)}.kalam-backup.zip`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded full workspace backup!');
  };

  const handleDuplicate = async (p: WhiteboardProject) => {
    const copy: WhiteboardProject = {
      ...structuredClone(p),
      id: `proj-${Date.now()}`,
      title: `${p.title} (Copy)`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await importProject(copy);
    showToast(`Duplicated "${p.title}"`);
  };

  const handleDownloadZip = async (p: WhiteboardProject) => {
    const blob = await storageEngine.exportProjectZip(p);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${p.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.kalam.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-5 pb-24 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Project Manager, Version History &amp; Backups</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Safe SQLite + IndexedDB storage with snapshots, Save As, and full workspace backups.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleFullBackup()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-600 px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            <Archive className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            <span>Full Backup</span>
          </button>
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-600 px-3 py-2 text-xs font-semibold cursor-pointer">
            <Upload className="w-4 h-4 text-sky-600" aria-hidden="true" />
            <span>Import / Restore</span>
            <input type="file" accept=".json,.zip" onChange={handleImport} className="sr-only" />
          </label>
          <button
            type="button"
            onClick={() => setScreen('new-project')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 text-white px-3.5 py-2 text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>New</span>
          </button>
        </div>
      </div>

      {/* Save As & Snapshot bar for current project */}
      {currentProject && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 flex-1 min-w-[200px]">
            <input
              type="text"
              value={saveAsName}
              onChange={(e) => setSaveAsName(e.target.value)}
              placeholder={`Save As copy of "${currentProject.title}"...`}
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent px-3 py-2"
            />
            <button
              type="button"
              onClick={async () => {
                await saveAsProject(saveAsName || `${currentProject.title} v2`);
                setSaveAsName('');
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold px-3 py-2 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" /> Save As
            </button>
          </div>
          <button
            type="button"
            onClick={() => void saveSnapshot(`Manual Snapshot (${new Date().toLocaleTimeString()})`)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 text-white font-semibold px-3 py-2 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" /> Create Version Snapshot
          </button>
        </section>
      )}

      <div className="space-y-3">
        {projects.map((p) => (
          <div
            key={p.id}
            className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-4 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="space-y-0.5 min-w-0">
              <h2 className="font-semibold text-base truncate">{p.title}</h2>
              <p className="text-xs text-slate-500">
                {p.scenes.length} scenes • {getProjectTotalDuration(p).toFixed(1)}s • {p.aspectRatio} •{' '}
                Updated {new Date(p.updatedAt).toLocaleString()}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void openProject(p.id)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold px-3.5 py-2 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" /> Open
              </button>
              <button
                type="button"
                onClick={() => void openVersionHistory(p)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold px-3 py-2 cursor-pointer"
              >
                <History className="w-3.5 h-3.5" aria-hidden="true" /> Versions
              </button>
              <button
                type="button"
                onClick={() => void handleDuplicate(p)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold px-3 py-2 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" /> Copy
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadZip(p)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold px-3 py-2 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" /> ZIP
              </button>
              <button
                type="button"
                onClick={() => requestDelete(p)}
                aria-label={`Delete ${p.title}`}
                className="inline-flex items-center gap-1 rounded-xl bg-rose-600 text-white text-xs font-semibold px-3 py-2 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Delete
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Native <dialog> delete confirmation modal */}
      <dialog ref={dialogRef} aria-labelledby="delete-proj-title" closedby="any">
        <div className="p-5 space-y-4">
          <h1 id="delete-proj-title" className="text-lg font-bold">Delete Project?</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Are you sure you want to permanently delete <strong>{pendingDelete?.title}</strong> from local storage?
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" autoFocus onClick={() => dialogRef.current?.close()} className="rounded-xl border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm font-semibold cursor-pointer">
              Cancel
            </button>
            <button type="button" onClick={() => void confirmDelete()} className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-sm font-semibold cursor-pointer">
              Delete Permanently
            </button>
          </div>
        </div>
      </dialog>

      {/* Native <dialog> Version History Modal */}
      <dialog ref={historyDialogRef} aria-labelledby="history-title" closedby="any" className="w-full">
        <div className="p-5 space-y-4">
          <h1 id="history-title" className="text-base font-bold">
            Version History — {snapshotProjectTitle}
          </h1>
          {snapshots.length === 0 ? (
            <p className="text-xs text-slate-500">No snapshots saved for this project yet.</p>
          ) : (
            <div className="max-h-64 overflow-y-auto space-y-2 text-xs">
              {snapshots.map((snap) => (
                <div key={snap.snapshotId} className="flex items-center justify-between gap-2 rounded-xl border p-2.5">
                  <div>
                    <div className="font-semibold">{snap.label}</div>
                    <div className="text-slate-500">{new Date(snap.createdAt).toLocaleString()}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await restoreSnapshot(snap);
                      historyDialogRef.current?.close();
                    }}
                    className="rounded-lg bg-sky-600 text-white font-semibold px-3 py-1.5 cursor-pointer"
                  >
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-end">
            <button type="button" onClick={() => historyDialogRef.current?.close()} className="rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer">
              Close
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
};
