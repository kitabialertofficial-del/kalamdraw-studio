export type StudioScreen =
  | 'home'
  | 'new-project'
  | 'script'
  | 'editor'
  | 'assets'
  | 'voice'
  | 'timeline'
  | 'export'
  | 'projects'
  | 'settings';

export type AspectRatioPreset = '16:9' | '9:16' | '1:1' | '4:5' | '4:3' | 'custom';
export type ResolutionPreset = '720p' | '1080p' | '1440p' | '4k';
export type RenderQualityPreset = 'fast' | 'balanced' | 'high';
export type CompressionPreset = 'ultra-compact' | 'web-social' | 'balanced' | 'studio-master';
export type VideoCodecOption = 'h264' | 'vp9' | 'vp8' | 'av1';
export type AudioCodecOption = 'aac' | 'opus';
export type AudioSampleRateOption = 44100 | 48000;
export type FpsOption = 24 | 25 | 30 | 50 | 60;
export type ExportFormat = 'mp4' | 'webm' | 'png-sequence' | 'svg' | 'project-json' | 'project-zip';

export type DrawingToolStyle =
  | 'black-marker'
  | 'blue-marker'
  | 'red-marker'
  | 'pencil'
  | 'pen'
  | 'brush'
  | 'sketch'
  | 'chalk';

export type HandStyleId =
  | 'none'
  | 'stylus-cursor'
  | 'right-marker-hand'
  | 'left-marker-hand'
  | 'right-pencil-hand'
  | 'right-chalk-hand'
  | 'right-pen-hand';

export type BoardBackgroundType =
  | 'whiteboard'
  | 'blackboard'
  | 'notebook'
  | 'grid'
  | 'kraft'
  | 'transparent'
  | 'custom';

export type TransitionType =
  | 'none'
  | 'wipe-left'
  | 'wipe-right'
  | 'fade'
  | 'erase-sweep'
  | 'slide-up'
  | 'zoom-in'
  | 'dissolve';

export type TextRevealMode = 'letter' | 'word' | 'line' | 'fade';

export type BlendModeType = 'source-over' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten';

export type ClipMaskShape = 'none' | 'circle' | 'rounded-rect' | 'star' | 'diamond';

export type EasingCurveType =
  | 'linear'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out'
  | 'spring'
  | 'bounce'
  | 'cubic-bezier';

export type VisualEffectType =
  | 'none'
  | 'ink-contrast'
  | 'sepia-vintage'
  | 'soft-glow'
  | 'chalk-grain'
  | 'vignette'
  | 'grayscale';

export interface VectorPathData {
  d: string;
  stroke?: string;
  strokeWidth?: number;
  fill?: string;
  opacity?: number;
}

export interface KeyframeTrack {
  timeOffset: number; // relative to element startTime (seconds)
  x?: number;
  y?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  rotation?: number;
  opacity?: number;
  easing?: EasingCurveType;
  bezier?: [number, number, number, number];
}

export type ElementKind = 'svg' | 'procedural' | 'freehand' | 'text' | 'shape' | 'raster';

export interface CanvasElement {
  id: string;
  sceneId: string;
  kind: ElementKind;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  zIndex: number;

  // Timing in seconds relative to scene start
  startTime: number;
  drawDuration: number;
  holdDuration: number;
  eraseDuration: number;

  // Drawing style & hand options
  toolStyle: DrawingToolStyle;
  handStyle: HandStyleId;
  drawDirection: 'normal' | 'reverse';
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  roughness: number;

  // Vector / SVG / Freehand / Raster properties
  svgViewBox?: { width: number; height: number };
  paths?: VectorPathData[];
  assetId?: string;
  proceduralType?: string;
  proceduralParams?: Record<string, string | number | boolean>;
  rasterDataUrl?: string;

  // Advanced Graphics, Effects & Masking
  flipX?: boolean;
  flipY?: boolean;
  crop?: { x: number; y: number; width: number; height: number };
  groupId?: string;
  locked?: boolean;
  visible?: boolean;
  blendMode?: BlendModeType;
  clipMask?: ClipMaskShape;
  effect?: VisualEffectType;
  effectIntensity?: number;

  // Advanced Animation
  keyframes?: KeyframeTrack[];
  motionPath?: string;
  loopMode?: 'none' | 'repeat' | 'pingpong';
  loopCount?: number;
  timeRemap?: number;
  animationPreset?: string;

  // Text properties (supports Hindi Devanagari & Unicode)
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: '300' | '400' | '700';
  textAlign?: 'left' | 'center' | 'right';
  textRevealMode?: TextRevealMode;
  textOutlineColor?: string;
  textOutlineWidth?: number;
  textShadowColor?: string;
  textShadowBlur?: number;
}

export type SubtitleBoxStyle = 'pill' | 'card' | 'outline' | 'minimal';

export interface SubtitleCue {
  id: string;
  sceneId: string;
  startTime: number;
  endTime: number;
  text: string;
  language: 'hi' | 'en' | 'auto';
  x?: number; // normalized 0..1 horizontal center (default 0.5)
  y?: number; // normalized 0..1 vertical center (default 0.90)
  fontSize?: number; // canonical px (optional override)
  fontFamily?: string;
  color?: string;
  bgColor?: string;
  highlightColor?: string;
  boxStyle?: SubtitleBoxStyle;
}

export interface VolumeAutomationPoint {
  time: number; // relative seconds within clip
  gain: number; // 0..1.5
}

export interface AudioClip {
  id: string;
  track: 'voice' | 'music' | 'sfx';
  trackIndex?: number;
  name: string;
  sceneId?: string;
  startTime: number;
  duration: number;
  trimStart: number;
  trimEnd: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  muted?: boolean;
  locked?: boolean;
  volumeAutomation?: VolumeAutomationPoint[];
  sourceType: 'tts' | 'recording' | 'upload' | 'synth-sfx' | 'synth-music';
  dataUrl?: string;
  waveform?: number[];
  ttsMeta?: {
    text: string;
    language: 'hi' | 'en';
    voiceName: string;
    rate: number;
    pitch: number;
    engine: 'android-tts' | 'piper-local' | 'espeak-wasm' | 'web-speech' | 'offline-phoneme';
  };
}

export interface CanvasGuide {
  id: string;
  axis: 'x' | 'y';
  position: number;
}

export interface TimelineMarker {
  id: string;
  time: number;
  label: string;
  color: string;
}

export interface ArtboardSpec {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WhiteboardScene {
  id: string;
  order: number;
  title: string;
  narrationText: string;
  duration: number;
  backgroundType: BoardBackgroundType;
  backgroundColor: string;
  transitionIn: TransitionType;
  transitionDuration: number;
  elements: CanvasElement[];
  artboardId?: string;
  effect?: VisualEffectType;
}

export interface WhiteboardProject {
  id: string;
  title: string;
  language: 'hi' | 'en' | 'bilingual';
  aspectRatio: AspectRatioPreset;
  canvasWidth: number;
  canvasHeight: number;
  fps: FpsOption;
  defaultHandStyle: HandStyleId;
  defaultToolStyle: DrawingToolStyle;
  createdAt: number;
  updatedAt: number;
  scenes: WhiteboardScene[];
  audioClips: AudioClip[];
  subtitles: SubtitleCue[];
  scriptSource?: string;
  guides?: CanvasGuide[];
  markers?: TimelineMarker[];
  artboards?: ArtboardSpec[];
  lockedTracks?: string[];
  snapToGrid?: boolean;
  gridSize?: number;
  showRulers?: boolean;
  showSafeAreas?: boolean;
  duckingEnabled?: boolean;
  duckingAmount?: number; // 0..1 reduction on music when voice active
  version?: number;
}

export interface AssetItem {
  id: string;
  name: string;
  tags: string[];
  category:
    | 'stationery'
    | 'objects'
    | 'humans'
    | 'educational'
    | 'business'
    | 'technology'
    | 'emoji'
    | 'backgrounds'
    | 'decorative';
  source: 'builtin' | 'openverse' | 'wikimedia' | 'openmoji' | 'twemoji' | 'lucide' | 'undraw' | 'procedural';
  license: string;
  attribution: string;
  sourceUrl: string;
  viewBox: { width: number; height: number };
  paths: VectorPathData[];
  svgMarkup?: string;
  cachedAt?: number;
}

export interface DownloadTask {
  id: string;
  title: string;
  query: string;
  url: string;
  source: 'openverse' | 'wikimedia' | 'openmoji' | 'custom-svg';
  license: string;
  attribution: string;
  status: 'queued' | 'downloading' | 'paused' | 'completed' | 'failed';
  progress: number; // 0..100
  bytesLoaded: number;
  bytesTotal: number;
  error?: string;
  assetId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectSnapshot {
  snapshotId: string;
  projectId: string;
  label: string;
  createdAt: number;
  payload: WhiteboardProject;
}

export interface QcIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  category: 'asset' | 'font' | 'svg' | 'frame' | 'audio' | 'export';
  sceneIndex?: number;
  elementId?: string;
  message: string;
}

export interface RenderJobStatus {
  jobId: string;
  projectId: string;
  projectTitle: string;
  status: 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  currentFrame: number;
  totalFrames: number;
  currentSceneIndex: number;
  etaSeconds: number;
  outputPath?: string;
  outputFormat: ExportFormat;
  actualFileSizeBytes?: number;
  estimatedFileSizeBytes?: number;
  errorMessage?: string;
  startedAt: number;
  updatedAt: number;
  nativeBackground: boolean;
  thermalStatus?: string;
  batteryLevel?: number;
  availableStorageMb?: number;
}

export interface StudioSettings {
  language: 'en' | 'hi';
  theme: 'system' | 'light' | 'dark';
  defaultResolution: ResolutionPreset;
  defaultFps: FpsOption;
  defaultQuality: RenderQualityPreset;
  autoSaveIntervalSec: number;
  previewScale: 'auto' | '1.0' | '0.75' | '0.5';
  backgroundRenderEnabled: boolean;
  batterySaverPauseThreshold: number;
  localLlmEndpoint: string;
  localPiperEndpoint: string;
  installedVoicePacks: string[];
  installedFonts: string[];
  workspaceCompactMode?: boolean;
  lowStorageAlertMb?: number;
  favoriteAssetIds?: string[];
}
