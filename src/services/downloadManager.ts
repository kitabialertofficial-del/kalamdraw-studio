import type { AssetItem, DownloadTask } from '../types/studio';
import { parseSvgMarkupToPaths } from '../engine/svgPathEngine';
import { storageEngine } from './storage';

type Listener = (tasks: DownloadTask[]) => void;

class AssetDownloadManager {
  private tasks: DownloadTask[] = [];
  private controllers = new Map<string, AbortController>();
  private listeners = new Set<Listener>();
  private loaded = false;

  async init(): Promise<DownloadTask[]> {
    if (!this.loaded) {
      this.tasks = await storageEngine.listDownloadTasks();
      this.loaded = true;
    }
    return this.tasks;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn([...this.tasks]);
    return () => this.listeners.delete(fn);
  }

  private notify() {
    const snap = [...this.tasks].sort((a, b) => b.updatedAt - a.updatedAt);
    this.listeners.forEach((fn) => fn(snap));
  }

  async enqueueDownload(spec: {
    title: string;
    query: string;
    url: string;
    source: DownloadTask['source'];
    license: string;
    attribution: string;
  }): Promise<DownloadTask> {
    await this.init();
    const task: DownloadTask = {
      id: `dl-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      title: spec.title,
      query: spec.query,
      url: spec.url,
      source: spec.source,
      license: spec.license,
      attribution: spec.attribution,
      status: 'queued',
      progress: 0,
      bytesLoaded: 0,
      bytesTotal: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.tasks = [task, ...this.tasks];
    await storageEngine.saveDownloadTask(task);
    this.notify();
    void this.runTask(task.id);
    return task;
  }

  async enqueueBatch(
    items: Array<{
      title: string;
      query: string;
      url: string;
      source: DownloadTask['source'];
      license: string;
      attribution: string;
    }>
  ): Promise<DownloadTask[]> {
    const created: DownloadTask[] = [];
    for (const item of items) {
      created.push(await this.enqueueDownload(item));
    }
    return created;
  }

  async pauseDownload(id: string): Promise<void> {
    const ctrl = this.controllers.get(id);
    ctrl?.abort('paused');
    await this.patchTask(id, { status: 'paused' });
  }

  async resumeDownload(id: string): Promise<void> {
    const task = this.tasks.find((t) => t.id === id);
    if (!task) return;
    await this.patchTask(id, { status: 'queued', error: undefined });
    void this.runTask(id);
  }

  async retryDownload(id: string): Promise<void> {
    await this.resumeDownload(id);
  }

  private async patchTask(id: string, patch: Partial<DownloadTask>): Promise<void> {
    this.tasks = this.tasks.map((t) =>
      t.id === id ? { ...t, ...patch, updatedAt: Date.now() } : t
    );
    const updated = this.tasks.find((t) => t.id === id);
    if (updated) await storageEngine.saveDownloadTask(updated);
    this.notify();
  }

  private async runTask(id: string): Promise<void> {
    const task = this.tasks.find((t) => t.id === id);
    if (!task || task.status === 'paused' || task.status === 'completed') return;

    const ctrl = new AbortController();
    this.controllers.set(id, ctrl);
    await this.patchTask(id, { status: 'downloading', progress: 10 });

    try {
      const resp = await fetch(task.url, { signal: ctrl.signal });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const contentLen = Number(resp.headers.get('content-length') ?? '0');
      const svgText = await resp.text();
      const parsed = parseSvgMarkupToPaths(svgText);
      if (parsed.paths.length === 0) throw new Error('Downloaded file contained no SVG vectors');

      const assetId = `dl-asset-${id}`;
      const asset: AssetItem = {
        id: assetId,
        name: task.title,
        tags: [task.query, task.source, 'downloaded'],
        category: 'objects',
        source: task.source === 'custom-svg' ? 'builtin' : task.source,
        license: task.license,
        attribution: task.attribution,
        sourceUrl: task.url,
        viewBox: parsed.viewBox,
        paths: parsed.paths.slice(0, 180),
        svgMarkup: svgText,
      };
      await storageEngine.cacheAsset(asset);
      await this.patchTask(id, {
        status: 'completed',
        progress: 100,
        bytesLoaded: svgText.length,
        bytesTotal: contentLen || svgText.length,
        assetId,
      });
    } catch (err) {
      if (ctrl.signal.aborted && ctrl.signal.reason === 'paused') {
        await this.patchTask(id, { status: 'paused' });
      } else {
        await this.patchTask(id, {
          status: 'failed',
          error: err instanceof Error ? err.message : 'Download failed',
        });
      }
    } finally {
      this.controllers.delete(id);
    }
  }
}

export const downloadManager = new AssetDownloadManager();
