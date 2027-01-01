import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BatteryCharging,
  CheckCircle2,
  Download,
  Film,
  FolderOutput,
  Image as ImageIcon,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import {
  estimateExportFileSizeBytes,
  exportIndividualScenesZip,
  exportProjectOnDesktop,
  generateProjectThumbnail,
  resolveCompressionBitrateMbps,
  resolveExportDimensions,
  saveBlobToChosenFolder,
} from '../engine/videoExporter';
import {
  BackgroundRenderer,
  isNativeAndroid,
  launchNativeAndroidRender,
  type NativeDeviceHealth,
} from '../services/nativeBackgroundRenderer';
import { runProjectQualityAudit } from '../services/qualityControl';
import type {
  AudioCodecOption,
  AudioSampleRateOption,
  CompressionPreset,
  ExportFormat,
  FpsOption,
  QcIssue,
  RenderJobStatus,
  RenderQualityPreset,
  ResolutionPreset,
  VideoCodecOption,
} from '../types/studio';
import { getProjectTotalDuration } from '../engine/sceneRenderer';

export const ExportStudioScreen: React.FC = () => {
  const { currentProject, activeSceneId, settings, renderJobs, upsertRenderJob, showToast } =
    useStudioStore();

  const [format, setFormat] = useState<ExportFormat>('mp4');
  const [videoCodec, setVideoCodec] = useState<VideoCodecOption>('h264');
  const [audioCodec, setAudioCodec] = useState<AudioCodecOption>('aac');
  const [audioSampleRate, setAudioSampleRate] = useState<AudioSampleRateOption>(44100);
  const [resolution, setResolution] = useState<ResolutionPreset>(settings.defaultResolution);
  const [fps, setFps] = useState<FpsOption>(settings.defaultFps);
  const [quality, setQuality] = useState<RenderQualityPreset>(settings.defaultQuality);
  const [compressionPreset, setCompressionPreset] = useState<CompressionPreset>('balanced');
  const [customBitrateMbps, setCustomBitrateMbps] = useState<number>(0);
  const [rangeMode, setRangeMode] = useState<'full' | 'selected-scene' | 'custom-range'>('full');
  const [rangeStartSec, setRangeStartSec] = useState(0);
  const [rangeEndSec, setRangeEndSec] = useState(5);
  const [includeSubtitles, setIncludeSubtitles] = useState(true);

  const projectActiveJob =
    renderJobs.find(
      (j) =>
        j.projectId === currentProject?.id &&
        (j.status === 'running' || j.status === 'paused')
    ) ?? null;

  const [activeJob, setActiveJob] = useState<RenderJobStatus | null>(projectActiveJob);
  const [downloadBlob, setDownloadBlob] = useState<Blob | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadName, setDownloadName] = useState<string>('');
  const [downloadMime, setDownloadMime] = useState<string>('');
  const [thumbDataUrl, setThumbDataUrl] = useState<string | null>(null);
  const [qcIssues, setQcIssues] = useState<QcIssue[] | null>(null);
  const [health, setHealth] = useState<NativeDeviceHealth | null>(null);

  const pauseFlagRef = useRef(false);
  const cancelFlagRef = useRef(false);
  const nativeAndroid = isNativeAndroid();

  useEffect(() => {
    const curJob =
      renderJobs.find(
        (j) =>
          j.projectId === currentProject?.id &&
          (j.status === 'running' || j.status === 'paused')
      ) ?? null;
    setActiveJob(curJob);
    setDownloadBlob(null);
    setDownloadUrl(null);
    setDownloadName('');
    setDownloadMime('');
    setThumbDataUrl(null);
    setQcIssues(null);
  }, [currentProject?.id]);

  useEffect(() => {
    if (!nativeAndroid) return;
    void BackgroundRenderer.getDeviceHealth().then(setHealth).catch(() => {});
    void BackgroundRenderer.getActiveJobs()
      .then((res) => {
        const running = res.jobs.find(
          (j) =>
            j.projectId === currentProject?.id &&
            (j.status === 'running' || j.status === 'paused')
        );
        if (running) setActiveJob(running);
      })
      .catch(() => {});
  }, [nativeAndroid, currentProject?.id]);

  if (!currentProject) {
    return <div className="p-6 text-center">Create or open a project first.</div>;
  }

  const dims = resolveExportDimensions(currentProject, resolution);
  const totalDuration = getProjectTotalDuration(currentProject);
  const selectedSceneIdx = Math.max(
    0,
    currentProject.scenes.findIndex((s) => s.id === activeSceneId)
  );
  const estDuration =
    rangeMode === 'selected-scene'
      ? currentProject.scenes[selectedSceneIdx]?.duration ?? totalDuration
      : rangeMode === 'custom-range'
      ? Math.max(0.5, rangeEndSec - rangeStartSec)
      : totalDuration;

  const estBitrateMbps = resolveCompressionBitrateMbps(
    dims.width,
    dims.height,
    compressionPreset,
    customBitrateMbps
  );
  const estSizeMb = (estimateExportFileSizeBytes(estDuration, estBitrateMbps) / (1024 * 1024)).toFixed(2);

  const handleRunQc = async () => {
    const issues = await runProjectQualityAudit(currentProject);
    setQcIssues(issues);
    showToast(
      issues.length === 0
        ? 'Quality Control passed: 0 issues detected!'
        : `QC found ${issues.length} notice(s) to review`
    );
  };

  const handleGenerateThumbnail = async () => {
    try {
      const thumb = await generateProjectThumbnail(currentProject, 1.5, 640);
      setThumbDataUrl(thumb.dataUrl);
      showToast('Generated cover thumbnail PNG');
    } catch {
      showToast('Thumbnail generation failed');
    }
  };

  const handleStartExport = async () => {
    setDownloadUrl(null);
    setDownloadBlob(null);
    pauseFlagRef.current = false;
    cancelFlagRef.current = false;

    if (nativeAndroid && format === 'mp4' && settings.backgroundRenderEnabled && rangeMode === 'full') {
      try {
        const job = await launchNativeAndroidRender(currentProject, {
          width: dims.width,
          height: dims.height,
          fps: fps as 24 | 30 | 60,
          quality,
          batteryThreshold: settings.batterySaverPauseThreshold,
        });
        setActiveJob(job);
        await upsertRenderJob(job);
        showToast('Background render service started! You may safely switch apps.');
        return;
      } catch (err) {
        showToast(`Native render failed to start: ${err instanceof Error ? err.message : 'Error'}`);
      }
    }

    try {
      const result = await exportProjectOnDesktop(
        currentProject,
        {
          format,
          resolution,
          fps,
          quality,
          includeSubtitles,
          videoCodec,
          audioCodec,
          audioSampleRate,
          compressionPreset,
          customBitrateMbps: customBitrateMbps > 0 ? customBitrateMbps : undefined,
          rangeMode,
          selectedSceneIndex: selectedSceneIdx,
          rangeStartSec,
          rangeEndSec,
        },
        {
          onProgress: (job) => setActiveJob({ ...job }),
          shouldPause: () => pauseFlagRef.current,
          shouldCancel: () => cancelFlagRef.current,
        }
      );
      await upsertRenderJob(result.job);
      const url = URL.createObjectURL(result.blob);
      setDownloadBlob(result.blob);
      setDownloadUrl(url);
      setDownloadName(result.fileName);
      setDownloadMime(result.blob.type);
      showToast(`Export complete: ${result.fileName} (${(result.blob.size / 1024).toFixed(0)} KB)`);
    } catch (err) {
      if (cancelFlagRef.current) {
        showToast('Export cancelled');
      } else {
        showToast(`Export error: ${err instanceof Error ? err.message : 'Unknown error'}`);
      }
    }
  };

  const handleBatchScenesZip = async () => {
    setDownloadUrl(null);
    pauseFlagRef.current = false;
    cancelFlagRef.current = false;
    try {
      const res = await exportIndividualScenesZip(
        currentProject,
        {
          format: format === 'webm' ? 'webm' : 'mp4',
          resolution,
          fps,
          quality,
          includeSubtitles,
          videoCodec,
          audioCodec,
          audioSampleRate,
          compressionPreset,
        },
        {
          onProgress: (job) => setActiveJob({ ...job }),
          shouldPause: () => pauseFlagRef.current,
          shouldCancel: () => cancelFlagRef.current,
        }
      );
      setDownloadBlob(res.blob);
      setDownloadUrl(URL.createObjectURL(res.blob));
      setDownloadName(res.fileName);
      setDownloadMime('application/zip');
      showToast(`Exported ${currentProject.scenes.length} individual scene videos!`);
    } catch (err) {
      showToast(`Batch export error: ${err instanceof Error ? err.message : 'Unknown'}`);
    }
  };

  const handlePauseToggle = async () => {
    if (!activeJob) return;
    const nextPaused = activeJob.status !== 'paused';
    pauseFlagRef.current = nextPaused;
    if (nativeAndroid && activeJob.nativeBackground) {
      if (nextPaused) await BackgroundRenderer.pauseRenderJob({ jobId: activeJob.jobId });
      else await BackgroundRenderer.resumeRenderJob({ jobId: activeJob.jobId });
    }
    setActiveJob({ ...activeJob, status: nextPaused ? 'paused' : 'running' });
  };

  const handleCancel = async () => {
    if (!activeJob) return;
    cancelFlagRef.current = true;
    if (nativeAndroid && activeJob.nativeBackground) {
      await BackgroundRenderer.cancelRenderJob({ jobId: activeJob.jobId });
    }
    const cancelled: RenderJobStatus = { ...activeJob, status: 'cancelled' };
    setActiveJob(cancelled);
    await upsertRenderJob(cancelled);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-5 pb-24 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Video Export, Compression &amp; QC</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {nativeAndroid
              ? 'Uses Android Foreground Service + WorkManager recovery + MediaCodec/MediaMuxer.'
              : 'Uses client-side WebCodecs H.264/VP9/AV1 + MP4/WebM Muxer directly on your device.'}
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleRunQc()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-600 px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 text-emerald-600" /> Run Pre-Flight QC
          </button>
          <button
            type="button"
            onClick={() => void handleGenerateThumbnail()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-600 px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            <ImageIcon className="w-4 h-4 text-sky-600" /> Thumbnail
          </button>
        </div>
      </div>

      {/* Quality Control Results */}
      {qcIssues !== null && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-4 space-y-2 text-xs">
          <div className="font-semibold flex items-center justify-between">
            <span>Pre-Flight Quality Control ({qcIssues.length} findings)</span>
            <button type="button" onClick={() => setQcIssues(null)} className="text-slate-400 cursor-pointer">Dismiss</button>
          </div>
          {qcIssues.length === 0 ? (
            <p className="text-emerald-600 font-medium">All assets, fonts, SVGs, frames, and audio levels passed QC!</p>
          ) : (
            <ul className="space-y-1 max-h-36 overflow-y-auto">
              {qcIssues.map((iss) => (
                <li key={iss.id} className={iss.severity === 'error' ? 'text-rose-600 font-semibold' : 'text-amber-600'}>
                  • [{iss.category.toUpperCase()}] {iss.message}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Thumbnail Preview */}
      {thumbDataUrl && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-4 flex flex-wrap items-center justify-between gap-3">
          <img src={thumbDataUrl} alt="Generated video thumbnail" className="w-44 rounded-lg border" />
          <a
            href={thumbDataUrl}
            download={`${currentProject.title.replace(/\s+/g, '_')}_thumb.png`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 text-white text-xs font-semibold px-3.5 py-2"
          >
            <Download className="w-3.5 h-3.5" /> Save Cover PNG
          </a>
        </section>
      )}

      {/* Android Device Health & WorkManager Recovery */}
      {nativeAndroid && (
        <section className="rounded-2xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <BatteryCharging className="w-4 h-4 text-sky-600" aria-hidden="true" />
              <span>Android Background Execution &amp; WorkManager Recovery</span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void BackgroundRenderer.recoverInterruptedJobs()}
                className="inline-flex items-center gap-1 rounded-xl bg-sky-600 text-white text-xs font-semibold px-3 py-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Recover Queued Jobs
              </button>
              {health && !health.ignoringBatteryOptimizations && (
                <button
                  type="button"
                  onClick={() => void BackgroundRenderer.requestBatteryOptimizationExemption()}
                  className="rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold px-3 py-1.5 cursor-pointer"
                >
                  Battery Exemption
                </button>
              )}
            </div>
          </div>
          {health && (
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-xl bg-white/80 dark:bg-slate-900/60 p-2.5">
                <div className="text-slate-500">Battery</div>
                <div className="font-bold">{health.batteryLevel}% {health.isCharging ? '(Charging)' : ''}</div>
              </div>
              <div className="rounded-xl bg-white/80 dark:bg-slate-900/60 p-2.5">
                <div className="text-slate-500">Thermal</div>
                <div className="font-bold">{health.thermalStatus}</div>
              </div>
              <div className="rounded-xl bg-white/80 dark:bg-slate-900/60 p-2.5">
                <div className="text-slate-500">Free Storage</div>
                <div className="font-bold">{health.availableStorageMb} MB</div>
              </div>
            </div>
          )}
          <p className="text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" aria-hidden="true" />
            <span>
              Renders continue in the background with a persistent notification when switching apps. Android OS terminates services on manual Force Stop or device power-off.
            </span>
          </p>
        </section>
      )}

      {/* Export Config */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-5 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div>
            <label htmlFor="exp-format" className="block text-xs font-semibold mb-1">Format</label>
            <select
              id="exp-format"
              value={format}
              onChange={(e) => {
                const f = e.target.value as ExportFormat;
                setFormat(f);
                if (f === 'webm') setVideoCodec('vp9');
                else if (f === 'mp4') setVideoCodec('h264');
              }}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2"
            >
              <option value="mp4">MP4 Video</option>
              <option value="webm">WebM Video</option>
              <option value="png-sequence">PNG Sequence (ZIP)</option>
              <option value="svg">Animated SVG Scenes</option>
              <option value="project-zip">Project Archive (.kalam.zip)</option>
              <option value="project-json">Project JSON (.kalam.json)</option>
            </select>
          </div>

          <div>
            <label htmlFor="exp-codec" className="block text-xs font-semibold mb-1">Video Codec</label>
            <select
              id="exp-codec"
              value={videoCodec}
              onChange={(e) => setVideoCodec(e.target.value as VideoCodecOption)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2"
            >
              <option value="h264">H.264 (AVC)</option>
              <option value="vp9">VP9 (WebM)</option>
              <option value="vp8">VP8 (Legacy WebM)</option>
              <option value="av1">AV1 (Where Supported)</option>
            </select>
          </div>

          <div>
            <label htmlFor="exp-res" className="block text-xs font-semibold mb-1">Resolution</label>
            <select
              id="exp-res"
              value={resolution}
              onChange={(e) => setResolution(e.target.value as ResolutionPreset)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2"
            >
              <option value="720p">720p HD</option>
              <option value="1080p">1080p Full HD</option>
              <option value="1440p">1440p QHD</option>
              <option value="4k">4K UHD</option>
            </select>
          </div>

          <div>
            <label htmlFor="exp-fps" className="block text-xs font-semibold mb-1">Frame Rate</label>
            <select
              id="exp-fps"
              value={fps}
              onChange={(e) => setFps(Number(e.target.value) as FpsOption)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2"
            >
              <option value={24}>24 FPS</option>
              <option value={25}>25 FPS (PAL)</option>
              <option value={30}>30 FPS</option>
              <option value={50}>50 FPS (PAL)</option>
              <option value={60}>60 FPS</option>
            </select>
          </div>
        </div>

        {/* Compression, Audio Codec, Range */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Compression Preset</label>
            <select
              value={compressionPreset}
              onChange={(e) => setCompressionPreset(e.target.value as CompressionPreset)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-2"
            >
              <option value="ultra-compact">Ultra Compact (~1.2 Mbps)</option>
              <option value="web-social">Web / WhatsApp (~2.4 Mbps)</option>
              <option value="balanced">Balanced (~4.0 Mbps)</option>
              <option value="studio-master">Studio Master (~7.5 Mbps)</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold mb-1">Custom Bitrate (Mbps, 0=Auto)</label>
            <input
              type="number"
              min={0}
              max={40}
              step={0.5}
              value={customBitrateMbps}
              onChange={(e) => setCustomBitrateMbps(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent px-2.5 py-2"
            />
          </div>

          <div>
            <label className="block font-semibold mb-1">Audio Codec &amp; Rate</label>
            <div className="flex gap-1">
              <select
                value={audioCodec}
                onChange={(e) => setAudioCodec(e.target.value as AudioCodecOption)}
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-2"
              >
                <option value="aac">AAC</option>
                <option value="opus">Opus</option>
              </select>
              <select
                value={audioSampleRate}
                onChange={(e) => setAudioSampleRate(Number(e.target.value) as AudioSampleRateOption)}
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-2"
              >
                <option value={44100}>44.1kHz</option>
                <option value={48000}>48kHz</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1">Export Range</label>
            <select
              value={rangeMode}
              onChange={(e) => setRangeMode(e.target.value as 'full' | 'selected-scene' | 'custom-range')}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-2"
            >
              <option value="full">Full Project ({totalDuration.toFixed(1)}s)</option>
              <option value="selected-scene">Selected Scene #{selectedSceneIdx + 1}</option>
              <option value="custom-range">Custom Time Range</option>
            </select>
          </div>
        </div>

        {rangeMode === 'custom-range' && (
          <div className="flex items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5">
              Start(s)
              <input
                type="number"
                min={0}
                max={totalDuration}
                step={0.5}
                value={rangeStartSec}
                onChange={(e) => setRangeStartSec(Number(e.target.value))}
                className="w-20 rounded border border-slate-300 dark:border-slate-600 bg-transparent px-2 py-1"
              />
            </label>
            <label className="flex items-center gap-1.5">
              End(s)
              <input
                type="number"
                min={0.5}
                max={totalDuration}
                step={0.5}
                value={rangeEndSec}
                onChange={(e) => setRangeEndSec(Number(e.target.value))}
                className="w-20 rounded border border-slate-300 dark:border-slate-600 bg-transparent px-2 py-1"
              />
            </label>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={includeSubtitles}
              onChange={(e) => setIncludeSubtitles(e.target.checked)}
            />
            <span>Burn in Hindi/English subtitles</span>
          </label>
          <span className="text-xs font-mono text-slate-500">
            {dims.width}×{dims.height} • {estDuration.toFixed(1)}s • {fps}fps • {estBitrateMbps} Mbps • Est. ~{estSizeMb} MB
          </span>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={activeJob?.status === 'running'}
            onClick={() => void handleStartExport()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-semibold px-6 py-3 cursor-pointer"
          >
            <Film className="w-4 h-4" aria-hidden="true" />
            <span>
              {activeJob?.status === 'running'
                ? 'Rendering in Progress...'
                : `Export ${format.toUpperCase()} Now`}
            </span>
          </button>

          <button
            type="button"
            disabled={activeJob?.status === 'running'}
            onClick={() => void handleBatchScenesZip()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-600 font-semibold px-4 py-3 text-sm cursor-pointer"
          >
            <span>Export Each Scene Individually (ZIP)</span>
          </button>
        </div>
      </section>

      {/* Active Render Progress Card */}
      {activeJob && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="font-semibold text-sm flex items-center gap-2">
              {activeJob.status === 'completed' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
              ) : activeJob.status === 'failed' ? (
                <AlertTriangle className="w-4 h-4 text-rose-600" aria-hidden="true" />
              ) : null}
              <span>Status: {activeJob.status.toUpperCase()} ({activeJob.progress}%)</span>
            </div>
            <span className="text-xs font-mono text-slate-500">
              Frame {activeJob.currentFrame}/{activeJob.totalFrames} • ETA {activeJob.etaSeconds}s
              {activeJob.actualFileSizeBytes
                ? ` • Actual: ${(activeJob.actualFileSizeBytes / (1024 * 1024)).toFixed(2)} MB`
                : ''}
            </span>
          </div>

          <progress max={100} value={activeJob.progress} className="w-full h-3 rounded-full overflow-hidden" />

          {(activeJob.status === 'running' || activeJob.status === 'paused') && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handlePauseToggle()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-600 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                {activeJob.status === 'paused' ? <><Play className="w-3.5 h-3.5" /> Resume</> : <><Pause className="w-3.5 h-3.5" /> Pause</>}
              </button>
              <button
                type="button"
                onClick={() => void handleCancel()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 text-white px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" /> Cancel
              </button>
            </div>
          )}

          {activeJob.outputPath && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-xl">
              <span className="truncate font-mono">Saved to Gallery: {activeJob.outputPath}</span>
              {nativeAndroid && (
                <button
                  type="button"
                  onClick={() => void BackgroundRenderer.openExportedVideo({ filePath: activeJob.outputPath! })}
                  className="rounded-lg bg-emerald-600 text-white px-3 py-1.5 font-semibold cursor-pointer"
                >
                  Open Video
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* Desktop Inline Video Preview, Save & Custom Folder */}
      {downloadUrl && (
        <section className="rounded-2xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-base">Ready to Download</h2>
              <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                {downloadName} {downloadBlob ? `(${(downloadBlob.size / (1024 * 1024)).toFixed(2)} MB)` : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={downloadUrl}
                download={downloadName}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2.5 text-sm"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Save {downloadName}</span>
              </a>
              {downloadBlob && (
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await saveBlobToChosenFolder(downloadBlob, downloadName);
                    showToast(
                      ok
                        ? `Saved ${downloadName} to chosen folder`
                        : 'Folder picker not supported in this browser; use Save button'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 text-emerald-700 dark:text-emerald-300 font-semibold px-3.5 py-2.5 text-sm cursor-pointer"
                >
                  <FolderOutput className="w-4 h-4" /> Save to Custom Folder
                </button>
              )}
            </div>
          </div>
          {downloadMime.startsWith('video/') && (
            <video controls src={downloadUrl} className="w-full max-h-80 rounded-xl bg-black" />
          )}
        </section>
      )}
    </div>
  );
};
