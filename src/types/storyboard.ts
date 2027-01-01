import type {
  AssetItem,
  AudioClip,
  BoardBackgroundType,
  DrawingToolStyle,
  HandStyleId,
  SubtitleCue,
  WhiteboardScene,
} from './studio';

export type WorkflowInputMode = 'script-only' | 'audio-only' | 'script-plus-audio';

export type HybridAnimationStyle =
  | 'classic-whiteboard'
  | 'bw-cinematic'
  | 'selective-color';

export type CharacterActionPose =
  | 'waking-up'
  | 'getting-ready'
  | 'picking-up-bag'
  | 'walking'
  | 'cycling'
  | 'entering-room'
  | 'sitting-studying'
  | 'reading-book'
  | 'writing-board'
  | 'thinking'
  | 'presenting-chart'
  | 'working-laptop'
  | 'celebrating'
  | 'standing-talking'
  | 'farming'
  | 'treating-patient';

export type EnvironmentSceneId =
  | 'bedroom-morning'
  | 'dressing-mirror'
  | 'home-hallway'
  | 'road-street'
  | 'school-exterior'
  | 'classroom-interior'
  | 'office-workspace'
  | 'finance-board'
  | 'nature-park'
  | 'farm-field'
  | 'hospital-clinic'
  | 'home-study'
  | 'science-lab'
  | 'stage-award'
  | 'none';

export interface CharacterRegistryEntry {
  id: string;
  projectId: string;
  name: string;
  aliases: string[];
  archetype:
    | 'boy'
    | 'girl'
    | 'adult-male'
    | 'adult-female'
    | 'farmer'
    | 'doctor'
    | 'teacher'
    | 'child';
  hairStyle: 'short-spiky' | 'parted' | 'ponytail' | 'bun' | 'hat';
  hairColor: string;
  skinTone: string;
  shirtColor: string;
  pantsColor: string;
  accessory: 'backpack' | 'briefcase' | 'stethoscope' | 'glasses' | 'none';
  firstAppearanceLineId: string;
}

export interface StoryboardLineDraft {
  lineId: string;
  projectId: string;
  order: number;
  originalSentence: string;
  sentenceMeaning: string;
  charactersInvolved: string[];
  characterIds: string[];
  objectsInvolved: string[];
  location: string;
  environmentId: EnvironmentSceneId;
  timeOfDay: 'morning' | 'day' | 'evening' | 'night' | 'unspecified';
  emotion: 'calm' | 'happy' | 'focused' | 'curious' | 'determined' | 'proud' | 'neutral';
  mainAction: CharacterActionPose;
  visualDescription: string;
  sketchDescription: string;
  drawingElements: string[];
  characterContinuity: string;
  cameraComposition:
    | 'wide-establishing'
    | 'medium-action'
    | 'close-up-focus'
    | 'two-shot'
    | 'pan-follow';
  proposedAnimation: string;
  visualTreatment: HybridAnimationStyle;
  estimatedDuration: number;
  audioStartTime?: number;
  audioEndTime?: number;
  matchedAudioSegmentIndex?: number;
  alignmentStatus?: 'matched' | 'missing-audio' | 'extra-audio' | 'mismatch-warning';
  alignmentNote?: string;
  validationStatus: 'valid' | 'warning' | 'needs-review';
  validationIssues: string[];
  blueprintOverride?: string;
}

export interface AlignmentMismatchItem {
  type: 'missing-in-audio' | 'extra-in-audio' | 'timing-mismatch' | 'text-mismatch';
  lineId?: string;
  segmentIndex?: number;
  sentenceText?: string;
  spokenText?: string;
  message: string;
}

export interface ScriptAudioAlignmentResult {
  mode: WorkflowInputMode;
  drafts: StoryboardLineDraft[];
  characterRegistry: CharacterRegistryEntry[];
  mismatches: AlignmentMismatchItem[];
  totalDuration: number;
  syncConfidence: number;
  requiresManualReview: boolean;
  blockingError?: string;
}

export interface AudioSegmentInput {
  startTime: number;
  endTime: number;
  spokenText?: string;
}

export interface VoiceoverInput {
  name: string;
  duration: number;
  dataUrl: string;
  waveform: number[];
  language?: 'hi' | 'en';
  segments?: AudioSegmentInput[];
}

export interface StageBGenerationOptions {
  backgroundType?: BoardBackgroundType;
  handStyle?: HandStyleId;
  toolStyle?: DrawingToolStyle;
  visualTreatment?: HybridAnimationStyle;
  generateVoiceover?: boolean;
  allowOnlineAssets?: boolean;
  existingVoiceClip?: VoiceoverInput;
}

export interface StageBGenerationResult {
  scenes: WhiteboardScene[];
  subtitles: SubtitleCue[];
  audioClips: AudioClip[];
  characterRegistry: CharacterRegistryEntry[];
  projectAssets: AssetItem[];
  assetSummary: {
    matched: number;
    procedurallyGenerated: number;
    flaggedCount: number;
  };
}

declare module './studio' {
  interface WhiteboardProject {
    storyboardDraft?: StoryboardLineDraft[];
    characterRegistry?: CharacterRegistryEntry[];
    hybridStyle?: HybridAnimationStyle;
    scriptWorkflowMode?: WorkflowInputMode;
    projectAssets?: AssetItem[];
  }

  interface AssetItem {
    projectId?: string;
  }
}
