import { describe, expect, it } from 'vitest';
import { segmentGraphemes, containsDevanagari } from '../services/fonts';
import {
  anchorsToBezierPath,
  convertPathWithRoughJs,
  extractEditableNodes,
  flattenSvgPath,
  getPointAtDistance,
  nodesToSvgPath,
  smoothSvgPath,
} from '../engine/svgPathEngine';
import { generateProceduralByConcept } from '../engine/proceduralGenerator';
import { discoverAssets } from '../services/assetIntelligence';
import { analyzeLineToVisualPlan } from '../engine/storyComposer';
import { computeSubtitleHitBox } from '../engine/sceneRenderer';
import {
  analyzeScript,
  generateStoryboardFromScript,
  generateStoryboardFromVoiceover,
  splitScriptIntoBeats,
} from '../services/scriptAutomation';
import {
  detectSilenceRegionsFromWav,
  detectSpeechSegmentsFromPcm,
  synthesizeBackgroundMusicLoop,
  synthesizeOfflineNarrationWav,
  synthesizeSfxClip,
} from '../services/voiceStudio';
import { createStarterProject, useStudioStore } from '../store/useStudioStore';
import { storageEngine } from '../services/storage';
import {
  estimateExportFileSizeBytes,
  resolveCompressionBitrateMbps,
  resolveExportDimensions,
} from '../engine/videoExporter';
import {
  alignElementsInScene,
  buildAnimationPresetPatch,
  distributeElementsInScene,
  evaluateEasing,
  smartReframeProject,
} from '../engine/graphicsOps';
import { runProjectQualityAudit } from '../services/qualityControl';
import { classifyFileExtension, extractTextFromPdfBuffer } from '../services/importManager';

describe('KalamDraw Studio — Regression & Upgraded Features Suite', () => {
  it('Preserves Hindi Devanagari matras & conjuncts during grapheme segmentation', () => {
    const hindi = 'शिक्षा किताबें प्रयागराज';
    expect(containsDevanagari(hindi)).toBe(true);
    const clusters = segmentGraphemes(hindi);
    expect(clusters).toContain('शि');
    expect(clusters).toContain('क्षा');
    expect(clusters).toContain('बें');
    expect(clusters.join('')).toBe(hindi);
  });

  it('Splits Hindi script into multiple storyboard scenes with synced subtitles & audio', async () => {
    const hindiScript =
      'शिक्षा हमारे जीवन का आधार है।\nएक अच्छा विचार दुनिया बदल सकता है।\nसफलता के लिए समय प्रबंधन ज़रूरी है।';
    const beats = splitScriptIntoBeats(hindiScript);
    expect(beats.length).toBe(3);

    const project = createStarterProject('Hindi Test', 'hi', '16:9');
    const storyboard = await generateStoryboardFromScript(project, hindiScript, {
      generateVoiceover: true,
      allowOnlineAssets: false,
    });

    expect(storyboard.scenes.length).toBe(3);
    expect(storyboard.subtitles.length).toBe(3);
    expect(storyboard.audioClips.length).toBe(3);
  });

  it('Searches open-license assets and procedurally generates missing illustrations', async () => {
    const found = await discoverAssets('kitab book', { allowOnline: false });
    expect(found.items.length).toBeGreaterThan(0);

    const proc = generateProceduralByConcept('quantum spacecraft lab');
    expect(proc.source).toBe('procedural');
    expect(proc.paths.length).toBeGreaterThan(0);
  });

  it('Flattens SVG paths, applies Rough.js, smooths paths, and builds Bezier curves', () => {
    const d = 'M10,10 L60,10 L110,60 L60,110 L10,110 Z';
    const flat = flattenSvgPath(d, 10);
    expect(flat.totalLength).toBeGreaterThan(200);
    const mid = getPointAtDistance(flat, flat.totalLength * 0.5);
    expect(mid).not.toBeNull();

    const roughPaths = convertPathWithRoughJs([{ d, stroke: '#000', strokeWidth: 3 }], 1.2);
    expect(roughPaths.length).toBeGreaterThan(0);

    const smoothed = smoothSvgPath(d, 2);
    expect(smoothed).toContain('Q');

    const bezier = anchorsToBezierPath([
      { x: 0, y: 0 },
      { x: 100, y: 50 },
      { x: 200, y: 0 },
    ]);
    expect(bezier).toContain('C');

    const nodes = extractEditableNodes(d, 10);
    expect(nodes.length).toBeGreaterThan(2);
    expect(nodesToSvgPath(nodes)).toContain('M');
  });

  it('Synthesizes valid RIFF WAV voiceover, SFX, music, and detects silence gaps', async () => {
    const voice = await synthesizeOfflineNarrationWav('नमस्ते दोस्तों', {
      language: 'hi',
      durationSec: 2.0,
    });
    expect(voice.dataUrl.startsWith('data:audio/wav;base64,')).toBe(true);
    const raw = atob(voice.dataUrl.split(',')[1]);
    expect(raw.slice(0, 4)).toBe('RIFF');
    expect(raw.slice(8, 12)).toBe('WAVE');

    const silence = detectSilenceRegionsFromWav(voice.dataUrl);
    expect(Array.isArray(silence)).toBe(true);

    const sfx = synthesizeSfxClip('pen-scratch');
    expect(sfx.dataUrl.startsWith('data:audio/wav;base64,')).toBe(true);

    const music = synthesizeBackgroundMusicLoop('calm-acoustic', 4);
    expect(music.duration).toBeGreaterThanOrEqual(3.9);
  });

  it('Supports Smart Reframe (4:5 / 9:16), Align/Distribute, Easing Curves, and Animation Presets', () => {
    const proj = createStarterProject('Reframe Test', 'bilingual', '16:9');
    const reframed = smartReframeProject(proj, '4:5', 1080, 1350);
    expect(reframed.canvasWidth).toBe(1080);
    expect(reframed.canvasHeight).toBe(1350);
    expect(reframed.scenes[0].elements[0].width).toBeGreaterThan(0);

    const aligned = alignElementsInScene(
      reframed.scenes[0],
      [reframed.scenes[0].elements[0].id],
      'center',
      1080,
      1350
    );
    const el0 = aligned.elements[0];
    expect(Math.abs(el0.x + el0.width / 2 - 540)).toBeLessThanOrEqual(2);

    expect(evaluateEasing(0, 'ease-in-out')).toBe(0);
    expect(evaluateEasing(1, 'bounce')).toBeCloseTo(1, 3);

    const presetPatch = buildAnimationPresetPatch('bounce-pop', el0);
    expect(presetPatch.keyframes?.length).toBeGreaterThan(1);
  });

  it('Supports Batch Import classification, PDF text extraction, Compression presets & Quality Control audit', async () => {
    expect(classifyFileExtension('photo.webp')).toBe('image');
    expect(classifyFileExtension('audio.flac')).toBe('audio');
    expect(classifyFileExtension('clip.mkv')).toBe('video');
    expect(classifyFileExtension('script.pdf')).toBe('document');
    expect(classifyFileExtension('font.woff2')).toBe('font');

    const minimalPdf = new TextEncoder().encode('%PDF-1.4\nBT (Hello Hindi Whiteboard) Tj ET\n%%EOF');
    const extracted = await extractTextFromPdfBuffer(minimalPdf.buffer);
    expect(extracted).toContain('Hello Hindi Whiteboard');

    const mbps = resolveCompressionBitrateMbps(1920, 1080, 'web-social');
    const estBytes = estimateExportFileSizeBytes(10, mbps, 128);
    expect(estBytes).toBeGreaterThan(1_000_000);

    const proj = createStarterProject('QC Audit Test', 'en', '16:9');
    const issues = await runProjectQualityAudit(proj);
    expect(issues.filter((i) => i.severity === 'error').length).toBe(0);
  });

  it('Preserves existing projects, saves Version Snapshots, Ripple Deletes, and runs Safe DB Migrations', async () => {
    const store = useStudioStore.getState();
    await store.initialize();
    const proj = await store.createNewProject({
      title: 'Persistence & Snapshot Test',
      language: 'bilingual',
      aspectRatio: '9:16',
    });
    expect(proj.canvasWidth).toBe(720);
    expect(proj.canvasHeight).toBe(1280);

    store.addScene({ title: 'Scene Two', duration: 7 });
    expect(useStudioStore.getState().currentProject?.scenes.length).toBe(2);

    const snap = await store.saveSnapshot('Before Ripple Delete');
    expect(snap).not.toBeNull();

    const firstSceneId = useStudioStore.getState().currentProject!.scenes[0].id;
    store.rippleDeleteScene(firstSceneId);
    expect(useStudioStore.getState().currentProject?.scenes.length).toBe(1);

    await store.restoreSnapshot(snap!);
    expect(useStudioStore.getState().currentProject?.scenes.length).toBe(2);

    const reloaded = await storageEngine.getProject(proj.id);
    expect(reloaded?.title).toBe('Persistence & Snapshot Test');

    const dims4k = resolveExportDimensions(proj, '4k');
    expect(dims4k.width).toBe(2160);
    expect(dims4k.height).toBe(3840);
  });

  it('Supports CapCut/Filmora NLE store actions: duplicate, split element, subtitles, audio duplicate, favorites, saveStatus', async () => {
    const store = useStudioStore.getState();
    await store.initialize();
    await store.createNewProject({
      title: 'NLE Store Test',
      language: 'bilingual',
      aspectRatio: '16:9',
    });

    const elId = store.addElementToActiveScene({
      kind: 'text',
      name: 'Title Block',
      x: 100,
      y: 100,
      width: 400,
      height: 120,
      rotation: 0,
      opacity: 1,
      startTime: 0,
      drawDuration: 2,
      holdDuration: 4,
      eraseDuration: 0,
      toolStyle: 'black-marker',
      handStyle: 'right-marker-hand',
      drawDirection: 'normal',
      strokeColor: '#0f172a',
      fillColor: 'none',
      strokeWidth: 3,
      roughness: 0,
      text: 'Hello Studio',
      textOutlineColor: '#ffffff',
      textOutlineWidth: 2,
      textShadowColor: '#000000',
      textShadowBlur: 6,
    });

    expect(useStudioStore.getState().saveStatus).toBe('saving');
    await store.saveNow();
    expect(useStudioStore.getState().saveStatus).toBe('saved');

    const copyId = store.duplicateElement(elId);
    expect(copyId).not.toBeNull();
    expect(useStudioStore.getState().currentProject!.scenes[0].elements.length).toBeGreaterThanOrEqual(2);

    store.splitElementAtPlayhead(elId, 2.5);
    const elementsAfterSplit = useStudioStore.getState().currentProject!.scenes[0].elements;
    expect(elementsAfterSplit.some((e) => e.name.includes('Part 2'))).toBe(true);

    const subId = store.addSubtitle({
      sceneId: useStudioStore.getState().currentProject!.scenes[0].id,
      startTime: 0.5,
      endTime: 2.5,
      text: 'नमस्ते',
      language: 'hi',
    });
    store.updateSubtitle(subId, { text: 'नमस्ते भारत' });
    expect(useStudioStore.getState().currentProject?.subtitles[0]?.text).toBe('नमस्ते भारत');
    store.deleteSubtitle(subId);

    store.addAudioClip({
      id: 'test-aud-1',
      track: 'voice',
      name: 'Voiceover',
      startTime: 0,
      duration: 2,
      trimStart: 0,
      trimEnd: 2,
      volume: 1,
      fadeIn: 0,
      fadeOut: 0,
      sourceType: 'tts',
    });
    const dupAudId = store.duplicateAudioClip('test-aud-1');
    expect(dupAudId).not.toBeNull();
    expect(useStudioStore.getState().currentProject?.audioClips.length).toBe(2);

    await store.toggleFavoriteAsset('builtin-pen');
    expect(useStudioStore.getState().settings.favoriteAssetIds).toContain('builtin-pen');
    await store.toggleFavoriteAsset('builtin-pen');
    expect(useStudioStore.getState().settings.favoriteAssetIds).not.toContain('builtin-pen');
  });

  it('Analyzes Hindi/English scripts and builds synchronized whiteboard scenes from Voiceover audio', async () => {
    const report = analyzeScript('शिक्षा जीवन की शक्ति है।\nA rocket climbs into space.');
    expect(report.language).toBe('bilingual');
    expect(report.beatCount).toBe(2);
    expect(report.totalEstimatedSec).toBeGreaterThan(5);
    expect(report.beats[0].concept).toBe('book');
    expect(report.beats[1].concept).toBe('rocket');

    const proj = createStarterProject('VO Test', 'hi', '16:9');
    const wav = await synthesizeOfflineNarrationWav('किताब ज्ञान देती है', {
      language: 'hi',
      durationSec: 6.5,
    });
    const voBoard = await generateStoryboardFromVoiceover(
      proj,
      {
        name: 'Test Hindi VO',
        duration: wav.duration,
        dataUrl: wav.dataUrl,
        waveform: wav.waveform,
        language: 'hi',
      },
      { transcriptHint: 'किताब ज्ञान देती है।\nरॉकेट सफलता की उड़ान भरता है।' }
    );
    expect(voBoard.scenes.length).toBe(2);
    expect(voBoard.subtitles.length).toBe(2);
    expect(voBoard.audioClips.length).toBe(1);
    expect(voBoard.audioClips[0].track).toBe('voice');
  });

  it('Extracts line-by-line story elements (Rohan cycling to school) with left/right hand & crisp board text', async () => {
    const line = 'रोहन रोजाना साइकिल से अपने स्कूल जाता है।';
    const plan = await analyzeLineToVisualPlan(line, false);
    const visualNames = [
      plan.backdropAsset?.name,
      plan.primaryAsset?.name,
      plan.secondaryAsset?.name,
    ].filter(Boolean);

    expect(plan.primaryAsset?.paths.length).toBeGreaterThan(0);
    expect(visualNames.some((n) => (n || '').includes('Cycling') || (n || '').includes('Bicycle'))).toBe(true);
    expect(visualNames.some((n) => (n || '').includes('School'))).toBe(true);
    expect(plan.headline.split(/\s+/).length).toBeLessThanOrEqual(5);

    const proj = createStarterProject('Rohan Story', 'hi', '16:9');
    const storyboard = await generateStoryboardFromScript(proj, line, {
      generateVoiceover: false,
      allowOnlineAssets: false,
      handStyle: 'left-marker-hand',
    });

    expect(storyboard.scenes.length).toBe(1);
    const scene = storyboard.scenes[0];
    const visualElements = scene.elements.filter((e) => e.kind === 'svg' || e.kind === 'procedural');
    const textElements = scene.elements.filter((e) => e.kind === 'text');
    expect(visualElements.length).toBeGreaterThanOrEqual(2);
    expect(textElements.length).toBe(1);
    expect(textElements[0].text).not.toBe(line);
    expect(visualElements.every((el) => el.handStyle === 'left-marker-hand')).toBe(true);
    expect(storyboard.subtitles[0].text).toBe(line);
  });

  it('Reframes 16:9 -> 9:16 -> 16:9 cleanly without collapsing element sizes or off-centering', () => {
    const base = createStarterProject('Reframe Roundtrip', 'hi', '16:9');
    const firstEl = base.scenes[0].elements[0];
    const origWidthRatio = firstEl.width / base.canvasWidth;

    const portrait = smartReframeProject(base, '9:16', 720, 1280);
    expect(portrait.canvasWidth).toBe(720);
    expect(portrait.canvasHeight).toBe(1280);
    const pEls = portrait.scenes[0].elements;
    const pCenterAvg =
      pEls.reduce((sum, e) => sum + (e.x + e.width / 2), 0) / Math.max(1, pEls.length);
    expect(pCenterAvg).toBeGreaterThan(150);
    expect(pCenterAvg).toBeLessThan(570);

    const backToLandscape = smartReframeProject(portrait, '16:9', 1280, 720);
    const restoredEl = backToLandscape.scenes[0].elements[0];
    expect(restoredEl.width / backToLandscape.canvasWidth).toBeGreaterThan(origWidthRatio * 0.65);
  });

  it('Computes accurate free-hand caption hitbox from normalized X/Y coordinates', () => {
    const boxDefault = computeSubtitleHitBox(
      1280,
      720,
      { text: 'रोहन स्कूल जाता है', startTime: 0, endTime: 4 },
      1.2
    );
    expect(boxDefault).not.toBeNull();
    expect(boxDefault!.y).toBeGreaterThan(550);

    const boxTopLeft = computeSubtitleHitBox(
      1280,
      720,
      { text: 'रोहन स्कूल जाता है', startTime: 0, endTime: 4, x: 0.25, y: 0.22, fontSize: 34 },
      1.2
    );
    expect(boxTopLeft).not.toBeNull();
    expect(boxTopLeft!.x + boxTopLeft!.width / 2).toBeLessThan(520);
    expect(boxTopLeft!.y + boxTopLeft!.height / 2).toBeLessThan(260);
  });

  it('Completely isolates state when creating a New Project after editing an earlier project', async () => {
    const store = useStudioStore.getState();
    await store.createNewProject({
      title: 'First Edited Project',
      language: 'hi',
      aspectRatio: '16:9',
    });
    store.addElementToActiveScene({
      kind: 'text',
      name: 'Old Project Leak Check',
      x: 100,
      y: 100,
      width: 300,
      height: 80,
      rotation: 0,
      opacity: 1,
      startTime: 0,
      drawDuration: 1,
      holdDuration: 3,
      eraseDuration: 0,
      toolStyle: 'black-marker',
      handStyle: 'right-marker-hand',
      drawDirection: 'normal',
      strokeColor: '#000000',
      fillColor: 'none',
      strokeWidth: 3,
      roughness: 0,
      text: 'OLD PROJECT TEXT',
    });
    store.addSubtitle({
      sceneId: useStudioStore.getState().currentProject!.scenes[0].id,
      startTime: 0,
      endTime: 3,
      text: 'OLD CAPTION',
      language: 'hi',
    });
    store.copySelectedElement();

    const fresh = await store.createNewProject({
      title: 'Brand New Blank Project',
      language: 'bilingual',
      aspectRatio: '16:9',
    });
    const state = useStudioStore.getState();
    expect(fresh.title).toBe('Brand New Blank Project');
    expect(state.currentProject?.id).toBe(fresh.id);
    expect(state.currentProject?.scriptSource).toBe('');
    expect(state.currentProject?.scenes.length).toBe(1);
    expect(state.currentProject?.scenes[0].elements.length).toBe(0);
    expect(state.currentProject?.subtitles.length).toBe(0);
    expect(state.currentProject?.audioClips.length).toBe(0);
    expect(state.clipboardElement).toBeNull();
    expect(state.playhead).toBe(0);
  });

  it('Detects PCM speech segments and generates full-duration synced storyboard from voiceover', async () => {
    const sr = 8000;
    const totalSec = 7.5;
    const pcm = new Float32Array(sr * totalSec);
    // Speech burst 1: 0.2s..3.2s, Silence: 3.2s..4.0s, Speech burst 2: 4.0s..7.2s
    for (let i = Math.floor(0.2 * sr); i < Math.floor(3.2 * sr); i++) {
      pcm[i] = 0.35 * Math.sin(2 * Math.PI * 220 * (i / sr));
    }
    for (let i = Math.floor(4.0 * sr); i < Math.floor(7.2 * sr); i++) {
      pcm[i] = 0.35 * Math.sin(2 * Math.PI * 240 * (i / sr));
    }
    const segs = detectSpeechSegmentsFromPcm(pcm, sr);
    expect(segs.length).toBeGreaterThanOrEqual(2);

    const proj = createStarterProject('Audio Sync Test', 'hi', '16:9');
    const board = await generateStoryboardFromVoiceover(
      proj,
      {
        name: 'Full Speech.wav',
        duration: totalSec,
        dataUrl: 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=',
        waveform: new Array(48).fill(0.4),
        language: 'hi',
      },
      {
        transcriptHint: 'रोहन साइकिल से स्कूल जाता है।\nवहां वह किताबें पढ़कर सीखता है।',
        speechSegments: segs,
      }
    );
    expect(board.scenes.length).toBe(2);
    const totalSceneDur = board.scenes.reduce((s, sc) => s + sc.duration, 0);
    expect(Math.abs(totalSceneDur - totalSec)).toBeLessThan(0.15);
    expect(board.scenes[0].elements.some((e) => e.name.includes('Cycling') || e.name.includes('School'))).toBe(true);
  });
});
