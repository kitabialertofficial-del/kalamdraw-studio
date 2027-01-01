import initSqlJs, { type Database } from 'sql.js';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import JSZip from 'jszip';
import type {
  AssetItem,
  DownloadTask,
  ProjectSnapshot,
  RenderJobStatus,
  StudioSettings,
  WhiteboardProject,
} from '../types/studio';

const IDB_NAME = 'kalamdraw_studio_db';
const IDB_VERSION = 1;
const STORE_KV = 'kv_store';
const SQLITE_KEY = 'sqlite_binary_v1';
const SETTINGS_KEY = 'studio_settings_v1';
const DIRTY_SESSION_KEY = 'dirty_session_v1';

export const DEFAULT_SETTINGS: StudioSettings = {
  language: 'en',
  theme: 'dark',
  defaultResolution: '1080p',
  defaultFps: 30,
  defaultQuality: 'balanced',
  autoSaveIntervalSec: 8,
  previewScale: 'auto',
  backgroundRenderEnabled: true,
  batterySaverPauseThreshold: 12,
  localLlmEndpoint: '',
  localPiperEndpoint: '',
  installedVoicePacks: ['builtin-en-offline', 'builtin-hi-offline'],
  installedFonts: ['kalam', 'noto-devanagari', 'tiro-devanagari', 'yatra-one', 'patrick-hand', 'caveat'],
  workspaceCompactMode: false,
  lowStorageAlertMb: 120,
  favoriteAssetIds: [],
};

export function normalizeProject(raw: WhiteboardProject): WhiteboardProject {
  return {
    ...raw,
    audioClips: Array.isArray(raw.audioClips) ? raw.audioClips : [],
    subtitles: Array.isArray(raw.subtitles) ? raw.subtitles : [],
    guides: Array.isArray(raw.guides) ? raw.guides : [],
    markers: Array.isArray(raw.markers) ? raw.markers : [],
    artboards: Array.isArray(raw.artboards) ? raw.artboards : [],
    lockedTracks: Array.isArray(raw.lockedTracks) ? raw.lockedTracks : [],
    snapToGrid: raw.snapToGrid ?? false,
    gridSize: raw.gridSize ?? 32,
    showRulers: raw.showRulers ?? false,
    showSafeAreas: raw.showSafeAreas ?? false,
    duckingEnabled: raw.duckingEnabled ?? false,
    duckingAmount: raw.duckingAmount ?? 0.55,
    version: raw.version ?? 2,
    scenes: (raw.scenes ?? []).map((sc, idx) => ({
      ...sc,
      order: sc.order ?? idx,
      elements: (sc.elements ?? []).map((el) => ({
        ...el,
        visible: el.visible ?? true,
        locked: el.locked ?? false,
        blendMode: el.blendMode ?? 'source-over',
        clipMask: el.clipMask ?? 'none',
        loopMode: el.loopMode ?? 'none',
        loopCount: el.loopCount ?? 1,
        timeRemap: el.timeRemap ?? 1,
      })),
    })),
  };
}

class OfflineStorageEngine {
  private idbPromise: Promise<IDBDatabase> | null = null;
  private sqlDb: Database | null = null;
  private sqlInitPromise: Promise<Database | null> | null = null;
  private fallbackMemory = new Map<string, unknown>();

  private openIdb(): Promise<IDBDatabase> {
    if (this.idbPromise) return this.idbPromise;
    this.idbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.idbPromise;
  }

  private async idbGet<T>(key: string): Promise<T | null> {
    try {
      const db = await this.openIdb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_KV, 'readonly');
        const store = tx.objectStore(STORE_KV);
        const req = store.get(key);
        req.onsuccess = () => resolve((req.result as T) ?? null);
        req.onerror = () => reject(req.error);
      });
    } catch {
      return (this.fallbackMemory.get(key) as T) ?? null;
    }
  }

  private async idbSet(key: string, value: unknown): Promise<void> {
    this.fallbackMemory.set(key, value);
    try {
      const db = await this.openIdb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_KV, 'readwrite');
        const store = tx.objectStore(STORE_KV);
        const req = store.put(value, key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch {
      // Fallback already populated
    }
  }

  /**
   * Initializes SQLite WASM and runs safe additive schema migrations (v1 -> v2).
   * Never drops existing tables or overwrites user projects.
   */
  async initSqlite(): Promise<Database | null> {
    if (this.sqlDb) return this.sqlDb;
    if (this.sqlInitPromise) return this.sqlInitPromise;

    this.sqlInitPromise = (async () => {
      try {
        const SQL = await initSqlJs({
          locateFile: () =>
            typeof process !== 'undefined' && process.versions?.node
              ? `${process.cwd()}/public/wasm/sql-wasm.wasm`
              : './wasm/sql-wasm.wasm',
        });
        const savedBytes = await this.idbGet<Uint8Array>(SQLITE_KEY);
        const db = savedBytes ? new SQL.Database(savedBytes) : new SQL.Database();

        // v1 Core Tables (Preserved)
        db.run(`
          CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            language TEXT NOT NULL,
            updated_at INTEGER NOT NULL,
            created_at INTEGER NOT NULL,
            payload TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS asset_cache (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            source TEXT NOT NULL,
            cached_at INTEGER NOT NULL,
            payload TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS render_jobs (
            job_id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            status TEXT NOT NULL,
            updated_at INTEGER NOT NULL,
            payload TEXT NOT NULL
          );
        `);

        // Safe Additive v2 Tables & Migration Tracking
        db.run(`
          CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            applied_at INTEGER NOT NULL,
            description TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS version_history (
            snapshot_id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL,
            label TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            payload TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS download_queue (
            id TEXT PRIMARY KEY,
            status TEXT NOT NULL,
            updated_at INTEGER NOT NULL,
            payload TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS imported_hashes (
            hash TEXT PRIMARY KEY,
            file_name TEXT NOT NULL,
            imported_at INTEGER NOT NULL
          );
        `);

        const verRes = db.exec(`SELECT MAX(version) FROM schema_migrations`);
        const curVer = Number(verRes[0]?.values?.[0]?.[0] ?? 0);
        if (curVer < 2) {
          db.run(
            `INSERT OR IGNORE INTO schema_migrations (version, applied_at, description) VALUES (2, ?, 'Additive upgrade: version_history, download_queue, imported_hashes')`,
            [Date.now()]
          );
        }

        this.sqlDb = db;
        await this.persistSqlite();
        return db;
      } catch {
        return null;
      }
    })();

    return this.sqlInitPromise;
  }

  private async persistSqlite(): Promise<void> {
    if (!this.sqlDb) return;
    const data = this.sqlDb.export();
    await this.idbSet(SQLITE_KEY, data);
  }

  async saveProject(project: WhiteboardProject): Promise<void> {
    const normalized: WhiteboardProject = {
      ...normalizeProject(project),
      storyboardDraft: project.storyboardDraft,
      characterRegistry: project.characterRegistry,
      hybridStyle: project.hybridStyle,
      scriptWorkflowMode: project.scriptWorkflowMode,
      projectAssets: project.projectAssets,
    };
    const payload = JSON.stringify(normalized);
    const db = await this.initSqlite();
    if (db) {
      db.run(
        `INSERT OR REPLACE INTO projects (id, title, language, updated_at, created_at, payload) VALUES (?, ?, ?, ?, ?, ?)`,
        [
          normalized.id,
          normalized.title,
          normalized.language,
          normalized.updatedAt,
          normalized.createdAt,
          payload,
        ]
      );
      await this.persistSqlite();
    }

    const index = (await this.idbGet<Record<string, WhiteboardProject>>('projects_map_v1')) ?? {};
    index[normalized.id] = normalized;
    await this.idbSet('projects_map_v1', index);

    if (Capacitor.isNativePlatform()) {
      try {
        await Filesystem.writeFile({
          path: `kalamdraw/projects/${normalized.id}.json`,
          data: payload,
          directory: Directory.Data,
          encoding: Encoding.UTF8,
          recursive: true,
        });
      } catch {
        // Ignore if permission pending
      }
    }
  }

  async listProjects(): Promise<WhiteboardProject[]> {
    const preserveExtras = (p: WhiteboardProject): WhiteboardProject => ({
      ...normalizeProject(p),
      storyboardDraft: p.storyboardDraft,
      characterRegistry: p.characterRegistry,
      hybridStyle: p.hybridStyle,
      scriptWorkflowMode: p.scriptWorkflowMode,
      projectAssets: p.projectAssets,
    });
    const db = await this.initSqlite();
    if (db) {
      const res = db.exec(`SELECT payload FROM projects ORDER BY updated_at DESC`);
      if (res.length > 0 && res[0].values.length > 0) {
        return res[0].values
          .map((row) => {
            try {
              return preserveExtras(JSON.parse(String(row[0])) as WhiteboardProject);
            } catch {
              return null;
            }
          })
          .filter((p): p is WhiteboardProject => p !== null);
      }
    }
    const index = (await this.idbGet<Record<string, WhiteboardProject>>('projects_map_v1')) ?? {};
    return Object.values(index)
      .map(preserveExtras)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async getProject(id: string): Promise<WhiteboardProject | null> {
    const list = await this.listProjects();
    return list.find((p) => p.id === id) ?? null;
  }

  async deleteProject(id: string): Promise<void> {
    const db = await this.initSqlite();
    if (db) {
      db.run(`DELETE FROM projects WHERE id = ?`, [id]);
      await this.persistSqlite();
    }
    const index = (await this.idbGet<Record<string, WhiteboardProject>>('projects_map_v1')) ?? {};
    delete index[id];
    await this.idbSet('projects_map_v1', index);

    if (Capacitor.isNativePlatform()) {
      try {
        await Filesystem.deleteFile({
          path: `kalamdraw/projects/${id}.json`,
          directory: Directory.Data,
        });
      } catch {
        // ignore
      }
    }
  }

  // Version History (Snapshots)
  async saveProjectSnapshot(project: WhiteboardProject, label: string): Promise<ProjectSnapshot> {
    const snapshot: ProjectSnapshot = {
      snapshotId: `snap-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      projectId: project.id,
      label,
      createdAt: Date.now(),
      payload: normalizeProject(structuredClone(project)),
    };
    const db = await this.initSqlite();
    if (db) {
      db.run(
        `INSERT OR REPLACE INTO version_history (snapshot_id, project_id, label, created_at, payload) VALUES (?, ?, ?, ?, ?)`,
        [
          snapshot.snapshotId,
          snapshot.projectId,
          snapshot.label,
          snapshot.createdAt,
          JSON.stringify(snapshot.payload),
        ]
      );
      await this.persistSqlite();
    }
    const map = (await this.idbGet<Record<string, ProjectSnapshot[]>>('snapshots_map_v1')) ?? {};
    const list = [snapshot, ...(map[project.id] ?? [])].slice(0, 20);
    map[project.id] = list;
    await this.idbSet('snapshots_map_v1', map);
    return snapshot;
  }

  async listProjectSnapshots(projectId: string): Promise<ProjectSnapshot[]> {
    const db = await this.initSqlite();
    if (db) {
      const res = db.exec(
        `SELECT snapshot_id, project_id, label, created_at, payload FROM version_history WHERE project_id = '${projectId.replace(
          /'/g,
          "''"
        )}' ORDER BY created_at DESC LIMIT 20`
      );
      if (res.length > 0 && res[0].values.length > 0) {
        return res[0].values.map((r) => ({
          snapshotId: String(r[0]),
          projectId: String(r[1]),
          label: String(r[2]),
          createdAt: Number(r[3]),
          payload: normalizeProject(JSON.parse(String(r[4])) as WhiteboardProject),
        }));
      }
    }
    const map = (await this.idbGet<Record<string, ProjectSnapshot[]>>('snapshots_map_v1')) ?? {};
    return map[projectId] ?? [];
  }

  // Crash Recovery Session Flag
  async markDirtySession(project: WhiteboardProject | null): Promise<void> {
    if (!project) {
      await this.idbSet(DIRTY_SESSION_KEY, null);
      return;
    }
    await this.idbSet(DIRTY_SESSION_KEY, {
      projectId: project.id,
      title: project.title,
      savedAt: Date.now(),
      snapshot: project,
    });
  }

  async getCrashRecoverySession(): Promise<{
    projectId: string;
    title: string;
    savedAt: number;
    snapshot: WhiteboardProject;
  } | null> {
    return await this.idbGet(DIRTY_SESSION_KEY);
  }

  // Download Queue Persistence
  async saveDownloadTask(task: DownloadTask): Promise<void> {
    const db = await this.initSqlite();
    if (db) {
      db.run(
        `INSERT OR REPLACE INTO download_queue (id, status, updated_at, payload) VALUES (?, ?, ?, ?)`,
        [task.id, task.status, task.updatedAt, JSON.stringify(task)]
      );
      await this.persistSqlite();
    }
    const q = (await this.idbGet<Record<string, DownloadTask>>('download_queue_v1')) ?? {};
    q[task.id] = task;
    await this.idbSet('download_queue_v1', q);
  }

  async listDownloadTasks(): Promise<DownloadTask[]> {
    const db = await this.initSqlite();
    if (db) {
      const res = db.exec(`SELECT payload FROM download_queue ORDER BY updated_at DESC`);
      if (res.length > 0 && res[0].values.length > 0) {
        return res[0].values.map((r) => JSON.parse(String(r[0])) as DownloadTask);
      }
    }
    const q = (await this.idbGet<Record<string, DownloadTask>>('download_queue_v1')) ?? {};
    return Object.values(q).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  // Duplicate Import Hash Tracking
  async hasImportedHash(hash: string): Promise<string | null> {
    const db = await this.initSqlite();
    if (db) {
      const safe = hash.replace(/'/g, "''");
      const res = db.exec(`SELECT file_name FROM imported_hashes WHERE hash = '${safe}' LIMIT 1`);
      if (res.length > 0 && res[0].values.length > 0) {
        return String(res[0].values[0][0]);
      }
    }
    const map = (await this.idbGet<Record<string, string>>('imported_hashes_v1')) ?? {};
    return map[hash] ?? null;
  }

  async recordImportedHash(hash: string, fileName: string): Promise<void> {
    const db = await this.initSqlite();
    if (db) {
      db.run(
        `INSERT OR REPLACE INTO imported_hashes (hash, file_name, imported_at) VALUES (?, ?, ?)`,
        [hash, fileName, Date.now()]
      );
      await this.persistSqlite();
    }
    const map = (await this.idbGet<Record<string, string>>('imported_hashes_v1')) ?? {};
    map[hash] = fileName;
    await this.idbSet('imported_hashes_v1', map);
  }

  async cacheAsset(asset: AssetItem): Promise<void> {
    const payload = JSON.stringify(asset);
    const db = await this.initSqlite();
    if (db) {
      db.run(
        `INSERT OR REPLACE INTO asset_cache (id, name, category, source, cached_at, payload) VALUES (?, ?, ?, ?, ?, ?)`,
        [asset.id, asset.name, asset.category, asset.source, Date.now(), payload]
      );
      await this.persistSqlite();
    }
    const cache = (await this.idbGet<Record<string, AssetItem>>('asset_cache_v1')) ?? {};
    cache[asset.id] = { ...asset, cachedAt: Date.now() };
    await this.idbSet('asset_cache_v1', cache);
  }

  async getCachedAssets(): Promise<AssetItem[]> {
    const db = await this.initSqlite();
    if (db) {
      const res = db.exec(`SELECT payload FROM asset_cache ORDER BY cached_at DESC`);
      if (res.length > 0) {
        return res[0].values
          .map((r) => JSON.parse(String(r[0])) as AssetItem)
          .filter(Boolean);
      }
    }
    const cache = (await this.idbGet<Record<string, AssetItem>>('asset_cache_v1')) ?? {};
    return Object.values(cache);
  }

  async clearAssetCache(): Promise<void> {
    const db = await this.initSqlite();
    if (db) {
      db.run(`DELETE FROM asset_cache`);
      await this.persistSqlite();
    }
    await this.idbSet('asset_cache_v1', {});
  }

  async saveRenderJob(job: RenderJobStatus): Promise<void> {
    const payload = JSON.stringify(job);
    const db = await this.initSqlite();
    if (db) {
      db.run(
        `INSERT OR REPLACE INTO render_jobs (job_id, project_id, status, updated_at, payload) VALUES (?, ?, ?, ?, ?)`,
        [job.jobId, job.projectId, job.status, job.updatedAt, payload]
      );
      await this.persistSqlite();
    }
    const jobs = (await this.idbGet<Record<string, RenderJobStatus>>('render_jobs_v1')) ?? {};
    jobs[job.jobId] = job;
    await this.idbSet('render_jobs_v1', jobs);
  }

  async listRenderJobs(): Promise<RenderJobStatus[]> {
    const db = await this.initSqlite();
    if (db) {
      const res = db.exec(`SELECT payload FROM render_jobs ORDER BY updated_at DESC`);
      if (res.length > 0) {
        return res[0].values.map((r) => JSON.parse(String(r[0])) as RenderJobStatus);
      }
    }
    const jobs = (await this.idbGet<Record<string, RenderJobStatus>>('render_jobs_v1')) ?? {};
    return Object.values(jobs).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async loadSettings(): Promise<StudioSettings> {
    const saved = await this.idbGet<Partial<StudioSettings>>(SETTINGS_KEY);
    return { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
  }

  async saveSettings(settings: StudioSettings): Promise<void> {
    await this.idbSet(SETTINGS_KEY, settings);
  }

  async saveCustomFontBytes(id: string, name: string, bytes: ArrayBuffer): Promise<void> {
    const fonts = (await this.idbGet<Record<string, { name: string; bytes: ArrayBuffer }>>('custom_fonts_v1')) ?? {};
    fonts[id] = { name, bytes };
    await this.idbSet('custom_fonts_v1', fonts);
  }

  async getStorageStats(): Promise<{
    projectCount: number;
    cachedAssetCount: number;
    estimatedMb: number;
    quotaRemainingMb: number;
  }> {
    const projects = await this.listProjects();
    const assets = await this.getCachedAssets();
    let estimatedMb = 0;
    let quotaRemainingMb = 2048;
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      try {
        const est = await navigator.storage.estimate();
        estimatedMb = Number(((est.usage ?? 0) / (1024 * 1024)).toFixed(2));
        if (est.quota && est.usage !== undefined) {
          quotaRemainingMb = Math.max(0, Math.round((est.quota - est.usage) / (1024 * 1024)));
        }
      } catch {
        // ignore
      }
    }
    return {
      projectCount: projects.length,
      cachedAssetCount: assets.length,
      estimatedMb,
      quotaRemainingMb,
    };
  }

  async cleanupTempData(): Promise<{ removedJobs: number }> {
    const jobs = await this.listRenderJobs();
    const cutoff = Date.now() - 7 * 24 * 3600 * 1000;
    let removedJobs = 0;
    const kept: Record<string, RenderJobStatus> = {};
    for (const j of jobs) {
      if ((j.status === 'cancelled' || j.status === 'failed') && j.updatedAt < cutoff) {
        removedJobs++;
      } else {
        kept[j.jobId] = j;
      }
    }
    await this.idbSet('render_jobs_v1', kept);
    if (Capacitor.isNativePlatform()) {
      try {
        await Filesystem.rmdir({ path: 'kalamdraw/jobs', directory: Directory.Data, recursive: true });
      } catch {
        // ignore
      }
    }
    return { removedJobs };
  }

  async exportProjectZip(project: WhiteboardProject): Promise<Blob> {
    const zip = new JSZip();
    const sanitized: WhiteboardProject = {
      ...normalizeProject(project),
      storyboardDraft: project.storyboardDraft,
      characterRegistry: project.characterRegistry,
      hybridStyle: project.hybridStyle,
      scriptWorkflowMode: project.scriptWorkflowMode,
      projectAssets: project.projectAssets,
    };
    zip.file('project.json', JSON.stringify(sanitized, null, 2));
    zip.file(
      'README.txt',
      `KalamDraw Studio Project Archive\nTitle: ${sanitized.title}\nScenes: ${sanitized.scenes.length}\nLicense: User Owned\n`
    );
    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  }

  async exportFullWorkspaceBackup(): Promise<Blob> {
    const zip = new JSZip();
    const [projects, assets, settings] = await Promise.all([
      this.listProjects(),
      this.getCachedAssets(),
      this.loadSettings(),
    ]);
    zip.file('backup_meta.json', JSON.stringify({ version: 2, exportedAt: Date.now(), projectCount: projects.length }));
    zip.file('settings.json', JSON.stringify(settings, null, 2));
    zip.file('cached_assets.json', JSON.stringify(assets, null, 2));
    const folder = zip.folder('projects');
    for (const p of projects) {
      folder?.file(`${p.id}.json`, JSON.stringify(p, null, 2));
    }
    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  }

  async restoreFullWorkspaceBackup(file: File): Promise<{ restoredProjects: number; restoredAssets: number }> {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    let restoredProjects = 0;
    let restoredAssets = 0;

    for (const [path, entry] of Object.entries(zip.files)) {
      if (path.startsWith('projects/') && path.endsWith('.json') && !entry.dir) {
        const raw = await entry.async('string');
        const proj = this.validateImportedProject(JSON.parse(raw));
        await this.saveProject(proj);
        restoredProjects++;
      }
    }
    const assetsEntry = zip.file('cached_assets.json');
    if (assetsEntry) {
      const assets = JSON.parse(await assetsEntry.async('string')) as AssetItem[];
      for (const a of assets) {
        await this.cacheAsset(a);
        restoredAssets++;
      }
    }
    return { restoredProjects, restoredAssets };
  }

  async importProjectFile(file: File): Promise<WhiteboardProject> {
    if (file.name.toLowerCase().endsWith('.zip')) {
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const jsonFile = zip.file('project.json');
      if (!jsonFile) throw new Error('Invalid project ZIP: missing project.json');
      const raw = await jsonFile.async('string');
      return this.validateImportedProject(JSON.parse(raw));
    }
    const text = await file.text();
    return this.validateImportedProject(JSON.parse(text));
  }

  validateImportedProject(raw: unknown): WhiteboardProject {
    if (!raw || typeof raw !== 'object') {
      throw new Error('Invalid project structure');
    }
    const obj = raw as WhiteboardProject;
    if (!obj.title || !Array.isArray(obj.scenes)) {
      throw new Error('Missing required project title or scenes');
    }
    const migratedId = obj.id || `proj-${Date.now()}`;
    return {
      ...normalizeProject({
        ...obj,
        id: migratedId,
        updatedAt: Date.now(),
      }),
      storyboardDraft: obj.storyboardDraft?.map((d) => ({ ...d, projectId: migratedId })),
      characterRegistry: obj.characterRegistry?.map((c) => ({ ...c, projectId: migratedId })),
      hybridStyle: obj.hybridStyle,
      scriptWorkflowMode: obj.scriptWorkflowMode,
      projectAssets: obj.projectAssets?.map((a) => ({ ...a, projectId: migratedId })),
    };
  }
}

export const storageEngine = new OfflineStorageEngine();
