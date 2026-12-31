import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import type { RenderJobStatus, RenderQualityPreset, WhiteboardProject } from '../types/studio';

export interface NativeDeviceHealth {
  batteryLevel: number;
  isCharging: boolean;
  thermalStatus: string;
  availableStorageMb: number;
  ignoringBatteryOptimizations: boolean;
}

export interface BackgroundRendererPlugin {
  startRenderJob(options: {
    jobId: string;
    projectId: string;
    projectTitle: string;
    jobConfigPath: string;
    outputFileName: string;
    width: number;
    height: number;
    fps: number;
    quality: RenderQualityPreset;
    batteryThreshold: number;
  }): Promise<{ started: boolean; jobId: string }>;

  pauseRenderJob(options: { jobId: string }): Promise<{ paused: boolean }>;
  resumeRenderJob(options: { jobId: string }): Promise<{ resumed: boolean }>;
  cancelRenderJob(options: { jobId: string }): Promise<{ cancelled: boolean }>;
  getActiveJobs(): Promise<{ jobs: RenderJobStatus[] }>;
  getDeviceHealth(): Promise<NativeDeviceHealth>;
  requestBatteryOptimizationExemption(): Promise<{ opened: boolean }>;
  requestNotificationPermission(): Promise<{ granted: boolean }>;
  openExportedVideo(options: { filePath: string }): Promise<{ opened: boolean }>;
  recoverInterruptedJobs(): Promise<{ scheduled: boolean }>;
  cleanupTempFiles(): Promise<{ deletedCount: number }>;

  addListener(
    eventName: 'renderProgress' | 'renderCompleted' | 'renderFailed',
    listenerFunc: (data: RenderJobStatus) => void
  ): Promise<PluginListenerHandle>;
}

export const BackgroundRenderer = registerPlugin<BackgroundRendererPlugin>('BackgroundRenderer');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

/**
 * Serializes project + decoded WAV audio files to Capacitor app storage
 * so the native Android ForegroundService owns the entire render job
 * completely independently of the WebView/React lifecycle.
 */
export async function launchNativeAndroidRender(
  project: WhiteboardProject,
  options: {
    width: number;
    height: number;
    fps: 24 | 30 | 60;
    quality: RenderQualityPreset;
    batteryThreshold: number;
  }
): Promise<RenderJobStatus> {
  const jobId = `job-${Date.now()}`;
  const jobDir = `kalamdraw/jobs/${jobId}`;

  // Request Android 13+ notification permission so persistent progress notification shows
  try {
    await BackgroundRenderer.requestNotificationPermission();
  } catch {
    // Non-fatal on older Android
  }

  // Persist audio clips as raw WAV files in the job directory for native MediaExtractor/AudioMixer
  const nativeAudioClips = [];
  for (let i = 0; i < project.audioClips.length; i++) {
    const clip = project.audioClips[i];
    let audioFilePath = '';
    if (clip.dataUrl && clip.dataUrl.includes('base64,')) {
      const b64 = clip.dataUrl.split('base64,')[1];
      const relPath = `${jobDir}/audio_${i}.wav`;
      const written = await Filesystem.writeFile({
        path: relPath,
        data: b64,
        directory: Directory.Data,
        recursive: true,
      });
      audioFilePath = written.uri;
    }
    nativeAudioClips.push({
      id: clip.id,
      track: clip.track,
      startTime: clip.startTime,
      duration: clip.duration,
      trimStart: clip.trimStart,
      trimEnd: clip.trimEnd,
      volume: clip.volume,
      fadeIn: clip.fadeIn,
      fadeOut: clip.fadeOut,
      filePath: audioFilePath,
    });
  }

  const jobSpec = {
    jobId,
    projectId: project.id,
    projectTitle: project.title,
    canvasWidth: project.canvasWidth,
    canvasHeight: project.canvasHeight,
    outputWidth: options.width,
    outputHeight: options.height,
    fps: options.fps,
    quality: options.quality,
    scenes: project.scenes,
    subtitles: project.subtitles,
    audioClips: nativeAudioClips,
  };

  const configWrite = await Filesystem.writeFile({
    path: `${jobDir}/render_job.json`,
    data: JSON.stringify(jobSpec),
    directory: Directory.Data,
    encoding: 'utf8' as never,
    recursive: true,
  });

  const safeName =
    project.title
      .replace(/[^a-zA-Z0-9_\-\u0900-\u097F]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'KalamDraw_Video';
  const outputFileName = `${safeName}_${Date.now()}.mp4`;

  await BackgroundRenderer.startRenderJob({
    jobId,
    projectId: project.id,
    projectTitle: project.title,
    jobConfigPath: configWrite.uri,
    outputFileName,
    width: options.width,
    height: options.height,
    fps: options.fps,
    quality: options.quality,
    batteryThreshold: options.batteryThreshold,
  });

  const totalDuration = project.scenes.reduce((s, sc) => s + sc.duration, 0);
  return {
    jobId,
    projectId: project.id,
    projectTitle: project.title,
    status: 'running',
    progress: 0,
    currentFrame: 0,
    totalFrames: Math.max(1, Math.round(totalDuration * options.fps)),
    currentSceneIndex: 0,
    etaSeconds: Math.round(totalDuration * 0.8),
    outputFormat: 'mp4',
    startedAt: Date.now(),
    updatedAt: Date.now(),
    nativeBackground: true,
  };
}
