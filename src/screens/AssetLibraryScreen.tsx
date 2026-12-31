import React, { useEffect, useState } from 'react';
import {
  Download,
  Eye,
  FolderUp,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Wifi,
  X,
} from 'lucide-react';
import type { AssetItem, DownloadTask } from '../types/studio';
import { discoverAssets } from '../services/assetIntelligence';
import { generateProceduralByConcept } from '../engine/proceduralGenerator';
import { AssetPreviewSvg } from '../components/AssetPreviewSvg';
import { useStudioStore } from '../store/useStudioStore';
import { downloadManager } from '../services/downloadManager';
import { runBatchImport, type BatchImportProgress } from '../services/importManager';
import { storageEngine } from '../services/storage';
import { BUNDLED_FONTS } from '../services/fonts';

const CATEGORIES: Array<{ id: AssetItem['category'] | 'all' | 'favorites' | 'fonts'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'favorites', label: '★ Favorites' },
  { id: 'stationery', label: 'Stationery' },
  { id: 'objects', label: 'Objects' },
  { id: 'humans', label: 'Humans' },
  { id: 'educational', label: 'Educational' },
  { id: 'business', label: 'Business' },
  { id: 'technology', label: 'Technology' },
  { id: 'emoji', label: 'Stickers & Emoji' },
  { id: 'decorative', label: 'Icons & Shapes' },
  { id: 'backgrounds', label: 'Backgrounds' },
  { id: 'fonts', label: 'Fonts' },
];

const OPENMOJI_STARTER_PACK = [
  {
    title: 'OpenMoji Lightbulb (CC BY-SA 4.0)',
    query: 'bulb',
    url: 'https://cdn.jsdelivr.net/npm/openmoji@15.0.0/color/svg/1F4A1.svg',
    source: 'openmoji' as const,
    license: 'CC BY-SA 4.0',
    attribution: 'OpenMoji Project',
  },
  {
    title: 'OpenMoji Rocket (CC BY-SA 4.0)',
    query: 'rocket',
    url: 'https://cdn.jsdelivr.net/npm/openmoji@15.0.0/color/svg/1F680.svg',
    source: 'openmoji' as const,
    license: 'CC BY-SA 4.0',
    attribution: 'OpenMoji Project',
  },
  {
    title: 'OpenMoji Books (CC BY-SA 4.0)',
    query: 'books',
    url: 'https://cdn.jsdelivr.net/npm/openmoji@15.0.0/color/svg/1F4DA.svg',
    source: 'openmoji' as const,
    license: 'CC BY-SA 4.0',
    attribution: 'OpenMoji Project',
  },
];

export const AssetLibraryScreen: React.FC = () => {
  const {
    currentProject,
    settings,
    addElementToActiveScene,
    addAudioClip,
    importProject,
    toggleFavoriteAsset,
    setScreen,
    showToast,
  } = useStudioStore();
  const [tab, setTab] = useState<'library' | 'downloads' | 'import'>('library');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<AssetItem['category'] | 'all' | 'favorites' | 'fonts'>('all');
  const [allowOnline, setAllowOnline] = useState(false);
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [generatedNote, setGeneratedNote] = useState(false);
  const [loading, setLoading] = useState(false);
  const [downloadTasks, setDownloadTasks] = useState<DownloadTask[]>([]);
  const [customSvgUrl, setCustomSvgUrl] = useState('');
  const [importProgress, setImportProgress] = useState<BatchImportProgress | null>(null);
  const [traceImages, setTraceImages] = useState(false);
  const [previewAsset, setPreviewAsset] = useState<AssetItem | null>(null);

  const favSet = new Set(settings.favoriteAssetIds ?? []);

  const runSearch = async (
    q = query,
    cat: AssetItem['category'] | 'all' | 'favorites' | 'fonts' = category,
    online = allowOnline
  ) => {
    if (cat === 'fonts') {
      setAssets([]);
      return;
    }
    setLoading(true);
    try {
      const targetCat = cat === 'favorites' ? 'all' : cat;
      const res = await discoverAssets(q, {
        category: targetCat,
        allowOnline: online,
        autoGenerateIfEmpty: cat !== 'favorites',
      });
      const currentFavs = new Set(useStudioStore.getState().settings.favoriteAssetIds ?? []);
      const filtered = cat === 'favorites' ? res.items.filter((i) => currentFavs.has(i.id)) : res.items;
      setAssets(filtered);
      setGeneratedNote(res.generatedFallback);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runSearch('', 'all', false);
    void downloadManager.init();
    const unsub = downloadManager.subscribe(setDownloadTasks);
    return () => {
      unsub();
    };
  }, []);

  const handleAddToCanvas = (asset: AssetItem) => {
    if (!currentProject) {
      showToast('Create or open a project first');
      return;
    }
    const cw = currentProject.canvasWidth;
    const ch = currentProject.canvasHeight;
    const targetW = Math.min(cw * 0.35, 360);
    const targetH = targetW * ((asset.viewBox.height || 100) / (asset.viewBox.width || 100));

    addElementToActiveScene({
      kind: asset.source === 'procedural' ? 'procedural' : 'svg',
      name: asset.name,
      x: (cw - targetW) / 2,
      y: (ch - targetH) / 2,
      width: targetW,
      height: targetH,
      rotation: 0,
      opacity: 1,
      startTime: 0.4,
      drawDuration: 2.4,
      holdDuration: 4,
      eraseDuration: 0,
      toolStyle: currentProject.defaultToolStyle,
      handStyle: currentProject.defaultHandStyle,
      drawDirection: 'normal',
      strokeColor: '#0f172a',
      fillColor: 'none',
      strokeWidth: 3,
      roughness: 0.15,
      svgViewBox: asset.viewBox,
      paths: asset.paths,
      assetId: asset.id,
    });
    showToast(`Added "${asset.name}" to whiteboard`);
    setScreen('editor');
  };

  const handleBatchFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const cw = currentProject?.canvasWidth ?? 1280;
    const ch = currentProject?.canvasHeight ?? 720;
    const res = await runBatchImport(files, {
      canvasWidth: cw,
      canvasHeight: ch,
      imageMode: traceImages ? 'trace-svg' : 'raster',
      skipDuplicates: true,
      onProgress: setImportProgress,
    });
    for (const item of res.results) {
      if (item.status === 'imported') {
        if (item.elementDraft && currentProject) addElementToActiveScene(item.elementDraft);
        if (item.audioClip && currentProject) addAudioClip(item.audioClip);
        if (item.project) await importProject(item.project);
      }
    }
    showToast(
      `Batch import: ${res.results.filter((r) => r.status === 'imported').length} imported, ${res.duplicatesSkipped} duplicates skipped`
    );
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-5 pb-24 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Asset Intelligence, Downloads &amp; Batch Import</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Open-license vectors, resumable download queue, and multi-format batch importer.
          </p>
        </div>

        <div className="flex gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
          {(
            [
              { id: 'library', label: 'Asset Library' },
              { id: 'downloads', label: `Download Manager (${downloadTasks.length})` },
              { id: 'import', label: 'Batch Import' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                tab === t.id ? 'bg-white dark:bg-slate-700 shadow-xs' : ''
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'library' && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch();
            }}
            className="flex flex-wrap gap-2"
          >
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Hindi or English (e.g. किताब, house, rocket, teacher, chart)..."
                aria-label="Search assets"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 pl-10 pr-3.5 py-2.5 text-sm"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold px-4 py-2.5 text-sm cursor-pointer"
            >
              {loading ? 'Searching...' : 'Search'}
            </button>
            <button
              type="button"
              onClick={() => {
                const prompt = query.trim() || 'flow diagram';
                const generated = generateProceduralByConcept(prompt);
                setAssets((prev) => [generated, ...prev]);
                setGeneratedNote(true);
                showToast(`Procedurally generated "${generated.name}"`);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold px-4 py-2.5 text-sm cursor-pointer"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>Procedural Generate</span>
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCategory(c.id);
                    void runSearch(query, c.id, allowOnline);
                  }}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    category === c.id
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={allowOnline}
                onChange={(e) => {
                  setAllowOnline(e.target.checked);
                  void runSearch(query, category, e.target.checked);
                }}
              />
              <Wifi className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
              <span>Query Openverse &amp; Wikimedia online</span>
            </label>
          </div>

          {generatedNote && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
              Procedural SVG Engine created a custom editable vector illustration for your query.
            </div>
          )}

          {category === 'fonts' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {BUNDLED_FONTS.map((f) => (
                <div
                  key={f.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161a23] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-sky-400">{f.name}</span>
                    <span className="text-[10px] text-slate-400 uppercase">{f.supportsHindi ? 'HI + EN' : f.category}</span>
                  </div>
                  <p style={{ fontFamily: f.family }} className="text-lg">
                    नमस्ते भारत • Quick Brown Fox
                  </p>
                  <p className="text-[11px] text-slate-500">License: {f.license}</p>
                </div>
              ))}
            </div>
          ) : assets.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-400">
              {category === 'favorites'
                ? 'No favorites saved yet. Tap the star ★ on any asset card to bookmark it here.'
                : 'No matching assets found.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {assets.map((asset) => {
                const isFav = favSet.has(asset.id);
                return (
                  <div
                    key={asset.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-kalamdraw-asset', JSON.stringify(asset));
                    }}
                    className="group relative rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161a23] p-3 flex flex-col justify-between gap-2 cursor-grab active:cursor-grabbing hover:border-sky-500/50 transition-colors"
                  >
                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1 z-10">
                      <button
                        type="button"
                        onClick={() => setPreviewAsset(asset)}
                        aria-label={`Preview ${asset.name}`}
                        title="Preview Asset"
                        className="p-1.5 rounded-lg bg-slate-100/90 dark:bg-slate-800/90 hover:text-sky-400 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleFavoriteAsset(asset.id)}
                        aria-label={`${isFav ? 'Unfavorite' : 'Favorite'} ${asset.name}`}
                        title="Favorite Asset"
                        className="p-1.5 rounded-lg bg-slate-100/90 dark:bg-slate-800/90 hover:text-amber-400 cursor-pointer"
                      >
                        <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400 text-amber-400' : ''}`} aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center justify-center rounded-xl bg-slate-50 dark:bg-[#0e1118] p-3 h-28">
                      <AssetPreviewSvg asset={asset} className="w-20 h-20" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-xs truncate">{asset.name}</h3>
                      <p className="text-[11px] text-slate-500 truncate" title={asset.attribution}>
                        {asset.source} • {asset.license}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAddToCanvas(asset)}
                      className="w-full inline-flex items-center justify-center gap-1 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold py-2 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add to Scene</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === 'downloads' && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-sm">Offline Pack &amp; Custom Open-License SVG Downloads</h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void downloadManager.enqueueBatch(OPENMOJI_STARTER_PACK)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 text-white text-xs font-semibold px-3.5 py-2 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Batch Download OpenMoji Pack
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await storageEngine.clearAssetCache();
                    showToast('Cleared offline asset cache');
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold px-3 py-2 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Clear Cache
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="url"
                value={customSvgUrl}
                onChange={(e) => setCustomSvgUrl(e.target.value)}
                placeholder="Paste direct open-license .svg URL to queue download..."
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!customSvgUrl.trim()) return;
                  void downloadManager.enqueueDownload({
                    title: customSvgUrl.split('/').pop() || 'Custom SVG',
                    query: 'custom',
                    url: customSvgUrl.trim(),
                    source: 'custom-svg',
                    license: 'User Verified Open License',
                    attribution: customSvgUrl.trim(),
                  });
                  setCustomSvgUrl('');
                }}
                className="rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold px-4 py-2 cursor-pointer"
              >
                Queue SVG
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {downloadTasks.length === 0 ? (
              <p className="text-sm text-slate-500">No download tasks in queue yet.</p>
            ) : (
              downloadTasks.map((t) => (
                <div
                  key={t.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{t.title}</div>
                    <div className="text-slate-500">
                      {t.status.toUpperCase()} ({t.progress}%) • {t.license} • {t.attribution}
                      {t.error ? ` • ${t.error}` : ''}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {t.status === 'downloading' && (
                      <button
                        type="button"
                        onClick={() => void downloadManager.pauseDownload(t.id)}
                        className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 cursor-pointer"
                      >
                        <Pause className="w-3 h-3" /> Pause
                      </button>
                    )}
                    {t.status === 'paused' && (
                      <button
                        type="button"
                        onClick={() => void downloadManager.resumeDownload(t.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-sky-600 text-white px-2.5 py-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" /> Resume
                      </button>
                    )}
                    {t.status === 'failed' && (
                      <button
                        type="button"
                        onClick={() => void downloadManager.retryDownload(t.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-600 text-white px-2.5 py-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" /> Retry
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {tab === 'import' && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-5 space-y-4">
          <div>
            <h2 className="font-semibold text-base">Universal Batch Import System</h2>
            <p className="text-xs text-slate-500 mt-1">
              Supports JPG, PNG, WebP, GIF, BMP, SVG, MP3, WAV, AAC, M4A, OGG, FLAC, MP4, MOV, WebM, MKV, AVI, TXT, PDF, DOCX, TTF, OTF, WOFF, WOFF2, JSON &amp; ZIP with SHA-256 duplicate detection.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={traceImages}
              onChange={(e) => setTraceImages(e.target.checked)}
            />
            <span>Auto-trace imported raster images into hand-drawn SVG strokes</span>
          </label>

          <div className="flex flex-wrap gap-3">
            <label className="inline-flex items-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold px-4 py-2.5 cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>Select Multiple Files</span>
              <input
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp,.gif,.bmp,.svg,.mp3,.wav,.aac,.m4a,.ogg,.flac,.mp4,.mov,.webm,.mkv,.avi,.txt,.pdf,.docx,.ttf,.otf,.woff,.woff2,.json,.zip"
                onChange={(e) => void handleBatchFiles(e.target.files)}
                className="sr-only"
              />
            </label>

            <label className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-600 text-sm font-semibold px-4 py-2.5 cursor-pointer">
              <FolderUp className="w-4 h-4 text-amber-600" />
              <span>Import Entire Folder</span>
              <input
                type="file"
                multiple
                {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                onChange={(e) => void handleBatchFiles(e.target.files)}
                className="sr-only"
              />
            </label>
          </div>

          {importProgress && (
            <div className="space-y-2 border-t border-slate-200 dark:border-slate-700 pt-3 text-xs">
              <div className="flex justify-between font-semibold">
                <span>
                  Imported {importProgress.completed}/{importProgress.total} • Duplicates skipped: {importProgress.duplicatesSkipped}
                </span>
                <span>{Math.round((importProgress.completed / Math.max(1, importProgress.total)) * 100)}%</span>
              </div>
              <progress max={importProgress.total} value={importProgress.completed} className="w-full h-2" />
              <div className="max-h-40 overflow-y-auto space-y-1">
                {importProgress.results.map((r, i) => (
                  <div key={i} className="flex justify-between gap-2 py-0.5 border-b border-slate-100 dark:border-slate-700/50">
                    <span className="font-medium truncate">{r.fileName}</span>
                    <span
                      className={
                        r.status === 'imported'
                          ? 'text-emerald-600'
                          : r.status === 'duplicate'
                          ? 'text-amber-600'
                          : 'text-rose-600'
                      }
                    >
                      {r.message}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {previewAsset && (
        <dialog
          open
          closedby="any"
          onClose={() => setPreviewAsset(null)}
          aria-label={`Preview ${previewAsset.name}`}
          className="fixed inset-0 m-auto max-w-md w-[92vw] rounded-2xl border border-white/15 bg-[#151923] text-slate-100 p-5 shadow-2xl z-50 backdrop:bg-black/70"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-bold text-base truncate">{previewAsset.name}</h2>
            <button
              type="button"
              onClick={() => setPreviewAsset(null)}
              aria-label="Close Preview"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="rounded-xl bg-[#0b0d12] p-6 flex items-center justify-center h-52 mb-3 border border-white/10">
            <AssetPreviewSvg asset={previewAsset} className="w-36 h-36" />
          </div>
          <div className="text-xs text-slate-400 space-y-1 mb-4">
            <p><strong className="text-slate-200">Source:</strong> {previewAsset.source}</p>
            <p><strong className="text-slate-200">License:</strong> {previewAsset.license}</p>
            <p><strong className="text-slate-200">Attribution:</strong> {previewAsset.attribution}</p>
            <p><strong className="text-slate-200">Vector Strokes:</strong> {previewAsset.paths.length}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void toggleFavoriteAsset(previewAsset.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 px-3 py-2 text-xs font-semibold cursor-pointer"
            >
              <Star className={`w-4 h-4 ${favSet.has(previewAsset.id) ? 'fill-amber-400 text-amber-400' : ''}`} />
              <span>{favSet.has(previewAsset.id) ? 'Favorited' : 'Favorite'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                handleAddToCanvas(previewAsset);
                setPreviewAsset(null);
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 px-4 py-2 text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add to Scene
            </button>
          </div>
        </dialog>
      )}
    </div>
  );
};
