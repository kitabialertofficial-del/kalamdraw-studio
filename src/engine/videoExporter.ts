import JSZip from 'jszip';
import { ArrayBufferTarget, Muxer as Mp4Muxer } from 'mp4-muxer';
import { ArrayBufferTarget as WebmTarget, Muxer as WebmMuxer } from 'webm-muxer';
import type {
  AudioCodecOption,
  AudioSampleRateOption,
  CompressionPreset,
  ExportFormat,
  FpsOption,
  RenderJobStatus,
  RenderQualityPreset,
  ResolutionPreset,
  VideoCodecOption,
  WhiteboardProject,
} from '../types/studio';
import { getProjectTotalDuration, renderSceneAtTime, resolveSceneAtGlobalTime } from './sceneRenderer';
import { mixProjectAudioToBuffer } from '../services/voiceStudio';
import { storageEngine } from '../services/storage';

export function resolveExportDimensions(
  project: WhiteboardProject,
  resolution: ResolutionPreset
): { width: number; height: number } {
  const shortSideMap: Record<ResolutionPreset, number> = {
    '720p': 720,
    '1080p': 1080,
    '1440p': 1440,
    '4k': 2160,
  };
  const targetShort = shortSideMap[resolution];
  const ratio = project.canvasWidth / project.canvasHeight;
  let w: number;
  let h: number;
  if (ratio >= 1) {
    h = targetShort;
    w = Math.round(h * ratio);
  } else {
    w = targetShort;
    h = Math.round(w / ratio);
  }
  return {
    width: w % 2 === 0 ? w : w + 1,
    height: h % 2 === 0 ? h : h + 1,
  };
}

export function resolveCompressionBitrateMbps(
  width: number,
  height: number,
  preset: CompressionPreset,
  customBitrateMbps?: number
): number {
  if (customBitrateMbps && customBitrateMbps > 0) {
    return customBitrateMbps;
  }
  const mp = (width * height) / (1280 * 720);
  const base =
    preset === 'ultra-compact'
      ? 1.2
      : preset === 'web-social'
      ? 2.4
      : preset === 'studio-master'
      ? 7.5
      : 4.0;
  return Number(Math.max(0.8, base * Math.sqrt(mp)).toFixed(2));
}

export function estimateExportFileSizeBytes(
  durationSec: number,
  videoBitrateMbps: number,
  audioBitrateKbps = 128
): number {
  const totalBps = videoBitrateMbps * 1_000_000 + audioBitrateKbps * 1_000;
  return Math.round((totalBps / 8) * Math.max(1, durationSec));
}

export interface DesktopExportCallbacks {
  onProgress: (job: RenderJobStatus) => void;
  shouldPause: () => boolean;
  shouldCancel: () => boolean;
}

export interface AdvancedExportOptions {
  format: ExportFormat;
  resolution: ResolutionPreset;
  fps: FpsOption;
  quality: RenderQualityPreset;
  includeSubtitles: boolean;
  videoCodec?: VideoCodecOption;
  audioCodec?: AudioCodecOption;
  audioSampleRate?: AudioSampleRateOption;
  compressionPreset?: CompressionPreset;
  customBitrateMbps?: number;
  rangeMode?: 'full' | 'selected-scene' | 'custom-range';
  selectedSceneIndex?: number;
  rangeStartSec?: number;
  rangeEndSec?: number;
}

function resolveTimeWindow(project: WhiteboardProject, options: AdvancedExportOptions): { start: number; end: number } {
  const total = Math.max(1, getProjectTotalDuration(project));
  if (options.rangeMode === 'selected-scene') {
    const idx = Math.max(0, Math.min(project.scenes.length - 1, options.selectedSceneIndex ?? 0));
    let acc = 0;
    for (let i = 0; i < idx; i++) acc += project.scenes[i].duration;
    const dur = project.scenes[idx]?.duration ?? total;
    return { start: acc, end: Math.min(total, acc + dur) };
  }
  if (options.rangeMode === 'custom-range') {
    const s = Math.max(0, Math.min(total - 0.5, options.rangeStartSec ?? 0));
    const e = Math.max(s + 0.5, Math.min(total, options.rangeEndSec ?? total));
    return { start: s, end: e };
  }
  return { start: 0, end: total };
}

function findActiveSubtitleCue(project: WhiteboardProject, globalTime: number) {
  const cue = project.subtitles.find((s) => globalTime >= s.startTime && globalTime <= s.endTime);
  return cue
    ? {
        id: cue.id,
        text: cue.text,
        startTime: cue.startTime,
        endTime: cue.endTime,
        currentTime: globalTime,
        x: cue.x,
        y: cue.y,
        fontSize: cue.fontSize,
        fontFamily: cue.fontFamily,
        color: cue.color,
        bgColor: cue.bgColor,
        highlightColor: cue.highlightColor,
        boxStyle: cue.boxStyle,
      }
    : undefined;
}

async function waitWhilePaused(cb: DesktopExportCallbacks): Promise<boolean> {
  while (cb.shouldPause()) {
    if (cb.shouldCancel()) return false;
    await new Promise((r) => setTimeout(r, 150));
  }
  return !cb.shouldCancel();
}

export async function generateProjectThumbnail(
  project: WhiteboardProject,
  timeSec = 1.5,
  width = 640
): Promise<{ blob: Blob; dataUrl: string }> {
  const height = Math.max(180, Math.round((width * project.canvasHeight) / project.canvasWidth));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const resolved = resolveSceneAtGlobalTime(project, timeSec);
  if (resolved) {
    renderSceneAtTime(ctx, resolved.scene, resolved.sceneLocalTime, project.canvasWidth, project.canvasHeight);
  }
  const blob = await new Promise<Blob>((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error('Thumbnail encode failed'))), 'image/png')
  );
  return { blob, dataUrl: canvas.toDataURL('image/png') };
}

export async function saveBlobToChosenFolder(blob: Blob, fileName: string): Promise<boolean> {
  const w = window as unknown as {
    showDirectoryPicker?: () => Promise<{
      getFileHandle: (name: string, opts: { create: boolean }) => Promise<{
        createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
      }>;
    }>;
  };
  if (typeof w.showDirectoryPicker !== 'function') return false;
  const dirHandle = await w.showDirectoryPicker();
  const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
  return true;
}

export async function exportIndividualScenesZip(
  project: WhiteboardProject,
  options: AdvancedExportOptions,
  callbacks: DesktopExportCallbacks
): Promise<{ blob: Blob; fileName: string }> {
  const zip = new JSZip();
  const safeTitle = project.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32) || 'KalamDraw';

  for (let i = 0; i < project.scenes.length; i++) {
    if (callbacks.shouldCancel()) throw new Error('Export cancelled');
    const singleRes = await exportProjectOnDesktop(
      project,
      { ...options, rangeMode: 'selected-scene', selectedSceneIndex: i },
      callbacks
    );
    const ext = singleRes.fileName.split('.').pop() || 'mp4';
    zip.file(`${safeTitle}_scene_${String(i + 1).padStart(2, '0')}.${ext}`, singleRes.blob);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  return { blob, fileName: `${safeTitle}_all_scenes.zip` };
}

export async function exportProjectOnDesktop(
  project: WhiteboardProject,
  options: AdvancedExportOptions,
  callbacks: DesktopExportCallbacks
): Promise<{ blob: Blob; fileName: string; job: RenderJobStatus }> {
  const jobId = `webjob-${Date.now()}`;
  const windowRange = resolveTimeWindow(project, options);
  const renderDuration = Math.max(0.5, windowRange.end - windowRange.start);
  const { width, height } = resolveExportDimensions(project, options.resolution);
  const fps = options.fps;
  const totalFrames = Math.max(1, Math.round(renderDuration * fps));
  const startedAt = Date.now();
  const bitrateMbps = resolveCompressionBitrateMbps(
    width,
    height,
    options.compressionPreset ?? 'balanced',
    options.customBitrateMbps
  );
  const bitrateBps = Math.round(bitrateMbps * 1_000_000);
  const sampleRate = options.audioSampleRate ?? 44100;
  const estBytes = estimateExportFileSizeBytes(renderDuration, bitrateMbps);

  const baseStatus: RenderJobStatus = {
    jobId,
    projectId: project.id,
    projectTitle: project.title,
    status: 'running',
    progress: 0,
    currentFrame: 0,
    totalFrames,
    currentSceneIndex: 0,
    etaSeconds: Math.round(renderDuration),
    outputFormat: options.format,
    estimatedFileSizeBytes: estBytes,
    startedAt,
    updatedAt: startedAt,
    nativeBackground: false,
  };

  const emit = (patch: Partial<RenderJobStatus>) => {
    const next = { ...baseStatus, ...patch, updatedAt: Date.now() };
    Object.assign(baseStatus, next);
    callbacks.onProgress(next);
  };

  const safeTitle =
    project.title.replace(/[^a-zA-Z0-9_\-\u0900-\u097F]+/g, '_').slice(0, 40) || 'KalamDraw';

  if (options.format === 'project-json') {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    emit({ status: 'completed', progress: 100, currentFrame: totalFrames, etaSeconds: 0, actualFileSizeBytes: blob.size });
    return { blob, fileName: `${safeTitle}.kalam.json`, job: baseStatus };
  }

  if (options.format === 'project-zip') {
    const blob = await storageEngine.exportProjectZip(project);
    emit({ status: 'completed', progress: 100, currentFrame: totalFrames, etaSeconds: 0, actualFileSizeBytes: blob.size });
    return { blob, fileName: `${safeTitle}.kalam.zip`, job: baseStatus };
  }

  if (options.format === 'svg') {
    const svgSlides = project.scenes
      .map((s, idx) => {
        const els = s.elements
          .map((el) => {
            if (el.kind === 'text') {
              return `<text x="${el.x}" y="${el.y + (el.fontSize ?? 36)}" font-size="${el.fontSize ?? 36}" fill="${el.strokeColor}">${escapeXml(el.text ?? '')}</text>`;
            }
            const vb = el.svgViewBox ?? { width: 100, height: 100 };
            const sx = el.width / (vb.width || 100);
            const sy = el.height / (vb.height || 100);
            const paths = (el.paths ?? [])
              .map(
                (p) =>
                  `<path d="${p.d}" stroke="${p.stroke ?? el.strokeColor}" fill="${p.fill ?? 'none'}" stroke-width="${p.strokeWidth ?? el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`
              )
              .join('');
            return `<g transform="translate(${el.x},${el.y}) scale(${sx},${sy})">${paths}</g>`;
          })
          .join('\n');
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${project.canvasWidth} ${project.canvasHeight}" data-scene="${idx + 1}"><rect width="100%" height="100%" fill="${s.backgroundColor}"/>${els}</svg>`;
      })
      .join('\n<!-- SCENE BREAK -->\n');
    const blob = new Blob([svgSlides], { type: 'image/svg+xml' });
    emit({ status: 'completed', progress: 100, currentFrame: totalFrames, etaSeconds: 0, actualFileSizeBytes: blob.size });
    return { blob, fileName: `${safeTitle}_scenes.svg`, job: baseStatus };
  }

  const hasTransparentScene = project.scenes.some((s) => s.backgroundType === 'transparent');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: hasTransparentScene });
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  if (options.format === 'png-sequence') {
    const zip = new JSZip();
    const stepFrames = Math.max(1, Math.min(totalFrames, Math.round(renderDuration * 6)));
    for (let f = 0; f < stepFrames; f++) {
      if (!(await waitWhilePaused(callbacks))) {
        emit({ status: 'cancelled' });
        throw new Error('Export cancelled');
      }
      const t = windowRange.start + (f / stepFrames) * renderDuration;
      const resolved = resolveSceneAtGlobalTime(project, t);
      if (resolved) {
        const subCue = options.includeSubtitles ? findActiveSubtitleCue(project, t) : undefined;
        renderSceneAtTime(ctx, resolved.scene, resolved.sceneLocalTime, project.canvasWidth, project.canvasHeight, {
          showSubtitles: subCue?.text,
          subtitleCue: subCue,
        });
      }
      const pngBlob = await new Promise<Blob>((res, rej) =>
        canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG encode failed'))), 'image/png')
      );
      zip.file(`frame_${String(f + 1).padStart(4, '0')}.png`, pngBlob);
      emit({
        progress: Math.round(((f + 1) / stepFrames) * 95),
        currentFrame: f + 1,
        totalFrames: stepFrames,
        currentSceneIndex: resolved?.sceneIndex ?? 0,
      });
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    emit({ status: 'completed', progress: 100, actualFileSizeBytes: blob.size });
    return { blob, fileName: `${safeTitle}_frames.zip`, job: baseStatus };
  }

  const mixedAudio = await mixProjectAudioToBuffer(project.audioClips, windowRange.end, sampleRate, {
    enabled: project.duckingEnabled,
    amount: project.duckingAmount,
  });

  const hasWebCodecs = typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
  const wantedCodec = options.videoCodec ?? (options.format === 'webm' ? 'vp9' : 'h264');

  if (options.format === 'mp4' && hasWebCodecs) {
    const av1Ok =
      wantedCodec === 'av1'
        ? await VideoEncoder.isConfigSupported({
            codec: 'av01.0.04M.08',
            width,
            height,
            bitrate: bitrateBps,
            framerate: fps,
          }).catch(() => ({ supported: false }))
        : { supported: false };

    const h264Ok = await VideoEncoder.isConfigSupported({
      codec: 'avc1.42001f',
      width,
      height,
      bitrate: bitrateBps,
      framerate: fps,
    }).catch(() => ({ supported: false }));

    if (av1Ok.supported || h264Ok.supported) {
      const useAv1 = av1Ok.supported && wantedCodec === 'av1';
      const blob = await renderWithMp4WebCodecs(
        project,
        ctx,
        canvas,
        width,
        height,
        fps,
        totalFrames,
        windowRange,
        bitrateBps,
        sampleRate,
        useAv1 ? 'av01.0.04M.08' : 'avc1.42001f',
        useAv1 ? 'av1' : 'avc',
        options.includeSubtitles,
        mixedAudio,
        emit,
        callbacks
      );
      return { blob, fileName: `${safeTitle}.mp4`, job: baseStatus };
    }
  }

  if (hasWebCodecs && (options.format === 'webm' || options.format === 'mp4')) {
    const vp9Ok =
      wantedCodec === 'vp9'
        ? await VideoEncoder.isConfigSupported({
            codec: 'vp09.00.10.08',
            width,
            height,
            bitrate: bitrateBps,
            framerate: fps,
          }).catch(() => ({ supported: false }))
        : { supported: false };

    const vp8Ok = await VideoEncoder.isConfigSupported({
      codec: 'vp8',
      width,
      height,
      bitrate: bitrateBps,
      framerate: fps,
    }).catch(() => ({ supported: false }));

    if (vp9Ok.supported || vp8Ok.supported) {
      const useVp9 = vp9Ok.supported;
      const blob = await renderWithWebmWebCodecs(
        project,
        ctx,
        canvas,
        width,
        height,
        fps,
        totalFrames,
        windowRange,
        bitrateBps,
        useVp9 ? 'vp09.00.10.08' : 'vp8',
        useVp9 ? 'V_VP9' : 'V_VP8',
        options.includeSubtitles,
        emit,
        callbacks
      );
      return { blob, fileName: `${safeTitle}.webm`, job: baseStatus };
    }
  }

  const blob = await renderWithMediaRecorderFallback(
    project,
    ctx,
    canvas,
    fps,
    windowRange,
    options.includeSubtitles,
    emit,
    callbacks
  );
  const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
  return { blob, fileName: `${safeTitle}.${ext}`, job: baseStatus };
}

async function renderWithMp4WebCodecs(
  project: WhiteboardProject,
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  fps: number,
  totalFrames: number,
  windowRange: { start: number; end: number },
  bitrateBps: number,
  sampleRate: number,
  codecStr: string,
  muxerCodec: 'avc' | 'av1',
  includeSubtitles: boolean,
  mixedAudio: AudioBuffer | null,
  emit: (p: Partial<RenderJobStatus>) => void,
  callbacks: DesktopExportCallbacks
): Promise<Blob> {
  const target = new ArrayBufferTarget();
  let audioConfig: { codec: 'aac'; numberOfChannels: number; sampleRate: number } | undefined;
  let audioEncoder: AudioEncoder | null = null;

  if (mixedAudio && typeof AudioEncoder !== 'undefined') {
    const aacSupport = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      numberOfChannels: 2,
      sampleRate,
      bitrate: 128_000,
    }).catch(() => ({ supported: false }));
    if (aacSupport.supported) {
      audioConfig = { codec: 'aac', numberOfChannels: 2, sampleRate };
    }
  }

  const muxer = new Mp4Muxer({
    target,
    video: { codec: muxerCodec, width, height },
    audio: audioConfig,
    fastStart: 'in-memory',
  });

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      throw err;
    },
  });

  videoEncoder.configure({
    codec: codecStr,
    width,
    height,
    bitrate: bitrateBps,
    framerate: fps,
  });

  if (audioConfig && mixedAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => console.warn('AAC audio encode warning:', err),
    });
    audioEncoder.configure({
      codec: 'mp4a.40.2',
      numberOfChannels: 2,
      sampleRate,
      bitrate: 128_000,
    });
  }

  const frameDurationUs = Math.round(1_000_000 / fps);
  const startWall = performance.now();
  const renderSpan = windowRange.end - windowRange.start;

  for (let f = 0; f < totalFrames; f++) {
    if (!(await waitWhilePaused(callbacks))) {
      videoEncoder.close();
      audioEncoder?.close();
      emit({ status: 'cancelled' });
      throw new Error('Export cancelled');
    }

    const t = windowRange.start + (f / totalFrames) * renderSpan;
    const resolved = resolveSceneAtGlobalTime(project, t);
    if (resolved) {
      renderSceneAtTime(ctx, resolved.scene, resolved.sceneLocalTime, project.canvasWidth, project.canvasHeight, {
        subtitleCue: includeSubtitles ? findActiveSubtitleCue(project, t) : undefined,
      });
    }

    const vf = new VideoFrame(canvas, { timestamp: f * frameDurationUs, duration: frameDurationUs });
    videoEncoder.encode(vf, { keyFrame: f % (fps * 2) === 0 });
    vf.close();

    if (videoEncoder.encodeQueueSize > 8) {
      await videoEncoder.flush();
    }

    if (f % 4 === 0 || f === totalFrames - 1) {
      const elapsedSec = (performance.now() - startWall) / 1000;
      const rate = (f + 1) / Math.max(0.05, elapsedSec);
      const eta = Math.max(0, Math.round((totalFrames - f - 1) / rate));
      emit({
        progress: Math.min(95, Math.round(((f + 1) / totalFrames) * 95)),
        currentFrame: f + 1,
        currentSceneIndex: resolved?.sceneIndex ?? 0,
        etaSeconds: eta,
      });
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  if (audioEncoder && mixedAudio && typeof AudioData !== 'undefined') {
    const startSample = Math.floor(windowRange.start * sampleRate);
    const endSample = Math.min(mixedAudio.length, Math.floor(windowRange.end * sampleRate));
    const ch0 = mixedAudio.getChannelData(0).subarray(startSample, endSample);
    const ch1 = (mixedAudio.numberOfChannels > 1 ? mixedAudio.getChannelData(1) : mixedAudio.getChannelData(0)).subarray(
      startSample,
      endSample
    );
    const chunkSamples = 4096;
    for (let offset = 0; offset < ch0.length; offset += chunkSamples) {
      const len = Math.min(chunkSamples, ch0.length - offset);
      const planar = new Float32Array(len * 2);
      planar.set(ch0.subarray(offset, offset + len), 0);
      planar.set(ch1.subarray(offset, offset + len), len);
      const ad = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: len,
        numberOfChannels: 2,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(ad);
      ad.close();
    }
    await audioEncoder.flush();
    audioEncoder.close();
  }

  await videoEncoder.flush();
  videoEncoder.close();
  muxer.finalize();

  const blob = new Blob([target.buffer], { type: 'video/mp4' });
  if (blob.size < 512) {
    throw new Error('MP4 muxer produced an empty output file');
  }
  emit({
    status: 'completed',
    progress: 100,
    currentFrame: totalFrames,
    etaSeconds: 0,
    actualFileSizeBytes: blob.size,
  });
  return blob;
}

async function renderWithWebmWebCodecs(
  project: WhiteboardProject,
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  fps: number,
  totalFrames: number,
  windowRange: { start: number; end: number },
  bitrateBps: number,
  codecStr: string,
  muxerCodec: 'V_VP8' | 'V_VP9',
  includeSubtitles: boolean,
  emit: (p: Partial<RenderJobStatus>) => void,
  callbacks: DesktopExportCallbacks
): Promise<Blob> {
  const target = new WebmTarget();
  const muxer = new WebmMuxer({
    target,
    video: { codec: muxerCodec, width, height },
  });
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      throw err;
    },
  });
  encoder.configure({
    codec: codecStr,
    width,
    height,
    bitrate: bitrateBps,
    framerate: fps,
  });

  const frameDurationUs = Math.round(1_000_000 / fps);
  const renderSpan = windowRange.end - windowRange.start;
  for (let f = 0; f < totalFrames; f++) {
    if (!(await waitWhilePaused(callbacks))) {
      encoder.close();
      emit({ status: 'cancelled' });
      throw new Error('Export cancelled');
    }
    const t = windowRange.start + (f / totalFrames) * renderSpan;
    const resolved = resolveSceneAtGlobalTime(project, t);
    if (resolved) {
      renderSceneAtTime(ctx, resolved.scene, resolved.sceneLocalTime, project.canvasWidth, project.canvasHeight, {
        subtitleCue: includeSubtitles ? findActiveSubtitleCue(project, t) : undefined,
      });
    }
    const vf = new VideoFrame(canvas, { timestamp: f * frameDurationUs, duration: frameDurationUs });
    encoder.encode(vf, { keyFrame: f % fps === 0 });
    vf.close();
    if (f % 4 === 0) {
      emit({ progress: Math.min(96, Math.round(((f + 1) / totalFrames) * 96)), currentFrame: f + 1 });
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  await encoder.flush();
  encoder.close();
  muxer.finalize();
  const blob = new Blob([target.buffer], { type: 'video/webm' });
  emit({
    status: 'completed',
    progress: 100,
    currentFrame: totalFrames,
    etaSeconds: 0,
    actualFileSizeBytes: blob.size,
  });
  return blob;
}

async function renderWithMediaRecorderFallback(
  project: WhiteboardProject,
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  fps: number,
  windowRange: { start: number; end: number },
  includeSubtitles: boolean,
  emit: (p: Partial<RenderJobStatus>) => void,
  callbacks: DesktopExportCallbacks
): Promise<Blob> {
  if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
    throw new Error('Neither WebCodecs nor MediaRecorder is available in this browser environment');
  }
  const stream = canvas.captureStream(fps);
  const mime = MediaRecorder.isTypeSupported('video/mp4')
    ? 'video/mp4'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  const recorder = new MediaRecorder(stream, { mimeType: mime });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  recorder.start(250);
  const renderSpan = windowRange.end - windowRange.start;
  const start = performance.now();
  while (true) {
    if (!(await waitWhilePaused(callbacks))) {
      recorder.stop();
      throw new Error('Export cancelled');
    }
    const elapsed = (performance.now() - start) / 1000;
    const t = Math.min(windowRange.end, windowRange.start + elapsed);
    const resolved = resolveSceneAtGlobalTime(project, t);
    if (resolved) {
      renderSceneAtTime(ctx, resolved.scene, resolved.sceneLocalTime, project.canvasWidth, project.canvasHeight, {
        subtitleCue: includeSubtitles ? findActiveSubtitleCue(project, t) : undefined,
      });
    }
    emit({
      progress: Math.min(98, Math.round((elapsed / renderSpan) * 98)),
      currentFrame: Math.round(elapsed * fps),
      etaSeconds: Math.max(0, Math.round(renderSpan - elapsed)),
    });
    if (elapsed >= renderSpan) break;
    await new Promise((r) => setTimeout(r, 1000 / fps));
  }

  const blob = await new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
    recorder.stop();
  });
  emit({ status: 'completed', progress: 100, etaSeconds: 0, actualFileSizeBytes: blob.size });
  return blob;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
