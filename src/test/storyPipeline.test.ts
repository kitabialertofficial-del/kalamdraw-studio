import { describe, expect, it } from 'vitest';
import { createStarterProject, useStudioStore } from '../store/useStudioStore';
import {
  generateScenesFromStageADraft,
  generateStageADraft,
  generateStoryboardFromScript,
  generateStoryboardFromVoiceover,
} from '../services/scriptAutomation';
import { analyzeLineToVisualPlan } from '../engine/storyComposer';
import { storageEngine } from '../services/storage';
import { synthesizeOfflineNarrationWav } from '../services/voiceStudio';

describe('Script-to-Scene Intelligence, Continuity & Audio Sync (Rules 1-13)', () => {
  it('Generates accurate 5-scene Stage A draft & Stage B animation for Rohan morning-to-classroom with character continuity', async () => {
    const project = createStarterProject('Rohan Story Test', 'en', '16:9');
    const script = [
      'Rohan wakes up early in the morning.',
      'Rohan gets ready for school.',
      'Rohan picks up his school bag.',
      'Rohan walks towards his school.',
      'Rohan enters his classroom.',
    ].join('\n');

    const stageA = await generateStageADraft(project, {
      mode: 'script-only',
      scriptText: script,
      visualTreatment: 'selective-color',
    });

    // Rule 2 & 3: All 5 sentences captured cleanly with structured visual metadata
    expect(stageA.drafts.length).toBe(5);
    expect(stageA.characterRegistry.length).toBe(1);
    const rohan = stageA.characterRegistry[0];
    expect(rohan.name).toBe('Rohan');
    expect(rohan.projectId).toBe(project.id);

    // Scene 1: Waking up in bedroom
    expect(stageA.drafts[0].mainAction).toBe('waking-up');
    expect(stageA.drafts[0].environmentId).toBe('bedroom-morning');
    expect(stageA.drafts[0].objectsInvolved).toContain('bed');
    expect(stageA.drafts[0].objectsInvolved).toContain('pillow');
    expect(stageA.drafts[0].objectsInvolved).toContain('window');
    expect(stageA.drafts[0].objectsInvolved).not.toContain('bicycle');

    // Scene 2: Getting ready
    expect(stageA.drafts[1].mainAction).toBe('getting-ready');
    expect(stageA.drafts[1].environmentId).toBe('dressing-mirror');
    expect(stageA.drafts[1].objectsInvolved).toContain('mirror');

    // Scene 3: Picking up school bag
    expect(stageA.drafts[2].mainAction).toBe('picking-up-bag');
    expect(stageA.drafts[2].environmentId).toBe('home-hallway');
    expect(stageA.drafts[2].objectsInvolved).toContain('school bag');

    // Scene 4: Walking towards school (not randomly cycling!)
    expect(stageA.drafts[3].mainAction).toBe('walking');
    expect(stageA.drafts[3].environmentId).toBe('road-street');
    expect(stageA.drafts[3].objectsInvolved).toContain('school building');
    expect(stageA.drafts[3].objectsInvolved).not.toContain('bicycle');

    // Scene 5: Entering classroom
    expect(stageA.drafts[4].mainAction).toBe('entering-room');
    expect(stageA.drafts[4].environmentId).toBe('classroom-interior');
    expect(stageA.drafts[4].objectsInvolved).toContain('classroom door');
    expect(stageA.drafts[4].objectsInvolved).toContain('chalkboard');

    // Stage B generation strictly from reviewed drafts
    const stageB = await generateScenesFromStageADraft(
      project,
      stageA.drafts,
      stageA.characterRegistry,
      { generateVoiceover: false }
    );

    expect(stageB.scenes.length).toBe(5);
    expect(stageB.assetSummary.flaggedCount).toBe(0);

    // Rule 5: Verify identical Character Registry ID is reused across all 5 scenes with distinct action poses
    const charElementsPerScene = stageB.scenes.map((sc) =>
      sc.elements.find((el) => el.assetId?.startsWith(`charpose-${rohan.id}-`))
    );
    expect(charElementsPerScene.every(Boolean)).toBe(true);
    expect(charElementsPerScene[0]?.name).toContain('Waking Up');
    expect(charElementsPerScene[1]?.name).toContain('Getting Ready');
    expect(charElementsPerScene[2]?.name).toContain('Picking Up School Bag');
    expect(charElementsPerScene[3]?.name).toContain('Walking');
    expect(charElementsPerScene[4]?.name).toContain('Entering Room');

    // All generated assets strictly belong to this project
    expect(stageB.projectAssets.length).toBeGreaterThanOrEqual(5);
    expect(stageB.projectAssets.every((a) => a.projectId === project.id)).toBe(true);
  });

  it('Handles completely unrelated stories (Finance Startup & Hindi Water Cycle) without hardcoding', async () => {
    const bizProject = createStarterProject('Startup Story', 'en', '16:9');
    const bizScript = [
      'Priya saves part of her salary every month in a bank.',
      'She tracks profit growth on a bar chart using her laptop.',
      'Her startup launches like a rocket and wins a trophy.',
    ].join('\n');

    const bizA = await generateStageADraft(bizProject, {
      mode: 'script-only',
      scriptText: bizScript,
      visualTreatment: 'bw-cinematic',
    });

    expect(bizA.drafts.length).toBe(3);
    expect(bizA.characterRegistry.length).toBe(1);
    expect(bizA.characterRegistry[0].name).toBe('Priya');
    expect(bizA.characterRegistry[0].archetype).toBe('girl');
    expect(bizA.characterRegistry[0].hairStyle).toBe('ponytail');

    // Pronoun coreference ("She", "Her") keeps Priya linked to Scenes 2 and 3
    expect(bizA.drafts[1].charactersInvolved).toContain('Priya');
    expect(bizA.drafts[2].charactersInvolved).toContain('Priya');
    expect(bizA.drafts[0].objectsInvolved).toContain('coins & rupee');
    expect(bizA.drafts[1].objectsInvolved).toContain('bar chart');
    expect(bizA.drafts[1].objectsInvolved).toContain('laptop');
    expect(bizA.drafts[2].objectsInvolved).toContain('rocket');
    expect(bizA.drafts[2].objectsInvolved).toContain('trophy');

    const bizB = await generateScenesFromStageADraft(
      bizProject,
      bizA.drafts,
      bizA.characterRegistry,
      { generateVoiceover: false, visualTreatment: 'bw-cinematic' }
    );
    expect(bizB.scenes[0].backgroundColor).toBe('#f8fafc');
    // B&W Cinematic converts strokes to high-contrast dark monochrome
    const mainCharEl = bizB.scenes[0].elements.find((e) => e.id.startsWith('el-char-'));
    expect(mainCharEl?.paths?.[0].stroke).toBe('#09090b');

    // Hindi Science / Agriculture Story
    const sciProject = createStarterProject('Water Cycle', 'hi', '16:9');
    const sciScript = [
      'सूरज की धूप से समुद्र का पानी भाप बनकर ऊपर उठता है।',
      'ऊपर आसमान में बादल बनते हैं और हरे खेतों पर बारिश बरसती है।',
      'किसान खुशी से अपनी फसल उगाते हैं।',
    ].join('\n');

    const sciRes = await generateStoryboardFromScript(sciProject, sciScript, {
      generateVoiceover: false,
    });
    expect(sciRes.scenes.length).toBe(3);
    expect(sciRes.drafts[0].objectsInvolved).toContain('clouds & water cycle');
    expect(sciRes.drafts[2].mainAction).toBe('farming');
    expect(sciRes.drafts[2].environmentId).toBe('farm-field');
  });

  it('Flags abstract/unvisualizable lines instead of inserting random visuals and refuses empty audio-only guessing', async () => {
    const project = createStarterProject('Validation Check', 'en', '16:9');
    const nonsense = 'Xyzzy blarg quux.';
    const stageA = await generateStageADraft(project, {
      mode: 'script-only',
      scriptText: nonsense,
    });
    expect(stageA.drafts.length).toBe(1);
    expect(stageA.drafts[0].validationStatus).toBe('needs-review');
    expect(stageA.drafts[0].validationIssues.length).toBeGreaterThan(0);

    const plan = await analyzeLineToVisualPlan(nonsense, false);
    expect(plan.validationStatus).toBe('needs-review');
    expect(plan.primaryAsset.id).toContain('needs-review');

    // Audio-Only without transcript must NOT fall back to Rohan cycling!
    const wav = await synthesizeOfflineNarrationWav('test narration', {
      language: 'en',
      durationSec: 4,
    });
    const audioOnlyEmpty = await generateStageADraft(project, {
      mode: 'audio-only',
      voiceClip: {
        name: 'mystery.wav',
        duration: wav.duration,
        dataUrl: wav.dataUrl,
        waveform: wav.waveform,
        segments: [{ startTime: 0.1, endTime: 3.8 }],
      },
      transcriptText: '',
    });
    expect(audioOnlyEmpty.drafts.length).toBe(0);
    expect(audioOnlyEmpty.blockingError).toBeTruthy();

    await expect(
      generateStoryboardFromVoiceover(project, {
        name: 'mystery.wav',
        duration: wav.duration,
        dataUrl: wav.dataUrl,
        waveform: wav.waveform,
        segments: [{ startTime: 0.1, endTime: 3.8 }],
      })
    ).rejects.toThrow();
  });

  it('Aligns Workflow C (Script + Audio) by timestamp and detects missing or mismatched sentences', async () => {
    const project = createStarterProject('Sync Test', 'en', '16:9');
    const script = [
      'Rohan wakes up early in the morning.',
      'Rohan picks up his school bag.',
      'Rohan enters his classroom.',
    ].join('\n');

    const wav = await synthesizeOfflineNarrationWav('sync test audio', {
      language: 'en',
      durationSec: 12,
    });

    const synced = await generateStageADraft(project, {
      mode: 'script-plus-audio',
      scriptText: script,
      voiceClip: {
        name: 'narration.wav',
        duration: 12,
        dataUrl: wav.dataUrl,
        waveform: wav.waveform,
        segments: [
          { startTime: 0.0, endTime: 3.5, spokenText: 'Rohan wakes up early in the morning.' },
          { startTime: 3.8, endTime: 8.2, spokenText: 'Rohan picks up his school bag.' },
          // Deliberately omit sentence 3 to verify missing-in-audio detection!
        ],
      },
    });

    expect(synced.drafts.length).toBe(3);
    expect(synced.drafts[0].alignmentStatus).toBe('matched');
    expect(synced.drafts[0].audioStartTime).toBe(0);
    expect(synced.drafts[1].alignmentStatus).toBe('matched');
    expect(synced.drafts[2].alignmentStatus).toBe('missing-audio');
    expect(synced.mismatches.some((m) => m.type === 'missing-in-audio')).toBe(true);
    expect(synced.requiresManualReview).toBe(true);
  });

  it('Maintains strict per-project persistence and New Project isolation for storyboard drafts & character registries', async () => {
    const store = useStudioStore.getState();
    const p1 = await store.createNewProject({
      title: 'Isolated Story A',
      language: 'en',
      aspectRatio: '16:9',
    });

    const resA = await generateStoryboardFromScript(
      p1,
      'Maya builds a laptop app.\nMaya wins a trophy.',
      { generateVoiceover: false }
    );
    store.updateCurrentProject((p) => ({
      ...p,
      scriptSource: 'Maya builds a laptop app.\nMaya wins a trophy.',
      storyboardDraft: resA.drafts,
      characterRegistry: resA.characterRegistry,
      projectAssets: resA.projectAssets,
      scenes: resA.scenes,
      subtitles: resA.subtitles,
    }));
    await store.saveNow();

    // Create fresh New Project B -> zero Maya draft, zero Story A assets, zero Story A script!
    const p2 = await store.createNewProject({
      title: 'Fresh Project B',
      language: 'hi',
      aspectRatio: '9:16',
    });
    const afterNew = useStudioStore.getState().currentProject!;
    expect(afterNew.id).toBe(p2.id);
    expect(afterNew.id).not.toBe(p1.id);
    expect(afterNew.scriptSource ?? '').toBe('');
    expect(afterNew.storyboardDraft ?? []).toHaveLength(0);
    expect(afterNew.characterRegistry ?? []).toHaveLength(0);
    expect(afterNew.projectAssets ?? []).toHaveLength(0);

    // Reloading Project A from storage restores Maya's Stage A drafts & Character Registry cleanly
    const reloadedA = await storageEngine.getProject(p1.id);
    expect(reloadedA?.storyboardDraft?.length).toBe(2);
    expect(reloadedA?.characterRegistry?.[0]?.name).toBe('Maya');
    expect(reloadedA?.projectAssets?.every((a) => a.projectId === p1.id)).toBe(true);
  });
});
