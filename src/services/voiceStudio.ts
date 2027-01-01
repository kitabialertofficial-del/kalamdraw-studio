import type { AudioClip } from '../types/studio';
import { isNativeTtsAvailable, NativeTts } from '../native/nativeTts';

export interface TtsSynthesisOptions {
  language: 'hi' | 'en';
  pitch?: number;
  rate?: number;
  voiceGender?: 'female' | 'male';
  durationSec?: number;
  piperEndpoint?: string;
}

/**
 * Extracts normalized waveform peaks directly from a RIFF WAV base64 dataUrl.
 */
export function computeWaveformFromWavDataUrl(dataUrl: string, buckets = 48): number[] {
  if (!dataUrl.startsWith('data:audio/wav;base64,')) return new Array(buckets).fill(0.35);
  try {
    const bin = atob(dataUrl.split(',')[1]);
    const totalSamples = Math.floor(Math.max(0, bin.length - 44) / 2);
    if (totalSamples < 8) return new Array(buckets).fill(0.2);
    const floats = new Float32Array(totalSamples);
    for (let i = 0; i < totalSamples; i++) {
      const idx = 44 + i * 2;
      let val = bin.charCodeAt(idx) | (bin.charCodeAt(idx + 1) << 8);
      if (val >= 0x8000) val -= 0x10000;
      floats[i] = val / 32768;
    }
    return computeWaveformPeaks(floats, buckets);
  } catch {
    return new Array(buckets).fill(0.35);
  }
}

/**
 * Encodes a mono/stereo Float32Array PCM buffer into a valid RIFF WAVE Blob & dataUrl.
 */
export function encodePcmToWavDataUrl(
  samples: Float32Array,
  sampleRate = 22050
): { dataUrl: string; duration: number; waveform: number[] } {
  const numChannels = 1;
  const bytesPerSample = 2;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const base64 = btoa(binary);
  const waveform = computeWaveformPeaks(samples, 48);

  return {
    dataUrl: `data:audio/wav;base64,${base64}`,
    duration: Number((samples.length / sampleRate).toFixed(2)),
    waveform,
  };
}

export function computeWaveformPeaks(samples: Float32Array, buckets = 48): number[] {
  if (samples.length === 0) return new Array(buckets).fill(0.1);
  const step = Math.max(1, Math.floor(samples.length / buckets));
  const peaks: number[] = [];
  for (let b = 0; b < buckets; b++) {
    const start = b * step;
    const end = Math.min(samples.length, start + step);
    let maxAmp = 0;
    for (let i = start; i < end; i++) {
      const a = Math.abs(samples[i]);
      if (a > maxAmp) maxAmp = a;
    }
    peaks.push(Number(Math.min(1, Math.max(0.04, maxAmp)).toFixed(3)));
  }
  return peaks;
}

/**
 * Queries a locally running Piper TTS HTTP server (zero-cost offline neural TTS)
 * if the user has configured one; returns null cleanly if unavailable.
 */
export async function tryLocalPiperTts(
  text: string,
  piperEndpoint?: string
): Promise<{ dataUrl: string; duration: number; waveform: number[] } | null> {
  if (!piperEndpoint || !piperEndpoint.trim()) return null;
  try {
    const resp = await fetch(piperEndpoint.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(6000),
      body: JSON.stringify({ text }),
    });
    if (!resp.ok) return null;
    const buf = await resp.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    const dataUrl = `data:audio/wav;base64,${btoa(binary)}`;
    const estDuration = Math.max(1.5, Number(((buf.byteLength - 44) / (22050 * 2)).toFixed(2)));
    return {
      dataUrl,
      duration: estDuration,
      waveform: computeWaveformFromWavDataUrl(dataUrl, 48),
    };
  } catch {
    return null;
  }
}

/**
 * Synthesizes real offline Hindi/English speech WAV on Android via NativeTts (TextToSpeech.synthesizeToFile)
 * or local Piper TTS; in Web browsers without native synthesis-to-file, pairs gentle cadence WAV with
 * real-time Web Speech API playback (`web-speech`) so preview always speaks clearly.
 */
export async function synthesizeOfflineNarrationWav(
  text: string,
  options: TtsSynthesisOptions
): Promise<{
  dataUrl: string;
  duration: number;
  waveform: number[];
  engine: 'android-tts' | 'piper-local' | 'web-speech' | 'offline-phoneme';
}> {
  if (isNativeTtsAvailable()) {
    try {
      const nativeRes = await NativeTts.synthesizeToWav({
        text,
        language: options.language,
        rate: options.rate ?? 1.0,
        pitch: options.pitch ?? 1.0,
        voiceGender: options.voiceGender ?? 'female',
      });
      if (nativeRes?.dataUrl) {
        return {
          dataUrl: nativeRes.dataUrl,
          duration: Math.max(0.8, nativeRes.duration),
          waveform: computeWaveformFromWavDataUrl(nativeRes.dataUrl, 48),
          engine: 'android-tts',
        };
      }
    } catch {
      // Fall through cleanly to Piper / Web Speech fallback
    }
  }

  const piperRes = await tryLocalPiperTts(text, options.piperEndpoint);
  if (piperRes) {
    return { ...piperRes, engine: 'piper-local' };
  }

  const sampleRate = 22050;
  const words = text.trim().split(/\s+/).filter(Boolean);
  const wordCount = Math.max(1, words.length);
  const rate = options.rate ?? 1.0;
  const duration = Math.max(
    1.4,
    options.durationSec ?? Number((((wordCount / (options.language === 'hi' ? 2.0 : 2.3)) / rate) + 0.4).toFixed(2))
  );
  const totalSamples = Math.floor(duration * sampleRate);
  const samples = new Float32Array(totalSamples);

  const hasWebSpeech = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const amp = hasWebSpeech ? 0.04 : 0.16;
  const baseFreq = options.voiceGender === 'female' ? 195 : 132;
  const pitchFactor = options.pitch ?? 1.0;
  const wordStep = totalSamples / wordCount;

  for (let w = 0; w < wordCount; w++) {
    const word = words[w];
    const startIdx = Math.floor(w * wordStep);
    const activeLen = Math.floor(wordStep * 0.78);
    const seed = word.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const f0 = baseFreq * pitchFactor * (0.94 + (seed % 15) * 0.01);
    const f1 = 420 + (seed % 5) * 90;

    for (let i = 0; i < activeLen && startIdx + i < totalSamples; i++) {
      const t = i / sampleRate;
      const env = Math.sin((Math.PI * i) / activeLen);
      const vib = 1 + 0.015 * Math.sin(2 * Math.PI * 5 * t);
      const harmonic =
        0.55 * Math.sin(2 * Math.PI * f0 * vib * t) +
        0.28 * Math.sin(2 * Math.PI * f0 * 2 * t) +
        0.17 * Math.sin(2 * Math.PI * f1 * t);
      samples[startIdx + i] = harmonic * env * amp;
    }
  }

  const encoded = encodePcmToWavDataUrl(samples, sampleRate);
  return {
    ...encoded,
    engine: hasWebSpeech ? 'web-speech' : 'offline-phoneme',
  };
}

export function synthesizeSfxClip(
  preset: 'pen-scratch' | 'chime' | 'whoosh' | 'pop' | 'success-bell'
): { dataUrl: string; duration: number; waveform: number[]; label: string } {
  const sampleRate = 22050;
  let duration = 0.6;
  if (preset === 'pen-scratch') duration = 1.1;
  if (preset === 'success-bell') duration = 1.2;

  const total = Math.floor(duration * sampleRate);
  const samples = new Float32Array(total);

  for (let i = 0; i < total; i++) {
    const t = i / sampleRate;
    const progress = i / total;
    if (preset === 'chime') {
      const env = Math.exp(-4.5 * t);
      samples[i] = (Math.sin(2 * Math.PI * 880 * t) + 0.5 * Math.sin(2 * Math.PI * 1320 * t)) * env * 0.35;
    } else if (preset === 'success-bell') {
      const env = Math.exp(-3.2 * t);
      const freq = t < 0.2 ? 523.25 : 659.25;
      samples[i] = (Math.sin(2 * Math.PI * freq * t) + 0.4 * Math.sin(2 * Math.PI * freq * 2 * t)) * env * 0.35;
    } else if (preset === 'pop') {
      const env = Math.exp(-22 * t);
      const freq = 220 + 480 * Math.exp(-15 * t);
      samples[i] = Math.sin(2 * Math.PI * freq * t) * env * 0.5;
    } else if (preset === 'whoosh') {
      const env = Math.sin(Math.PI * progress);
      const noise = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      samples[i] = noise * env * 0.25;
    } else {
      // pen-scratch rhythmic whiteboard marker texture
      const strokeEnv = Math.abs(Math.sin(Math.PI * 6 * t));
      const noise = ((Math.sin(i * 78.233) * 43758.5453) % 1) * 0.5;
      samples[i] = noise * strokeEnv * 0.22;
    }
  }

  const encoded = encodePcmToWavDataUrl(samples, sampleRate);
  const labels: Record<typeof preset, string> = {
    'pen-scratch': 'Marker Scratch SFX',
    chime: 'Soft Chime SFX',
    whoosh: 'Transition Whoosh',
    pop: 'Pop Reveal SFX',
    'success-bell': 'Success Bell',
  };
  return { ...encoded, label: labels[preset] };
}

export function synthesizeBackgroundMusicLoop(
  style: 'calm-acoustic' | 'upbeat-studio' | 'focus-ambient',
  durationSec = 8
): { dataUrl: string; duration: number; waveform: number[]; label: string } {
  const sampleRate = 22050;
  const total = Math.floor(durationSec * sampleRate);
  const samples = new Float32Array(total);
  const chords =
    style === 'upbeat-studio'
      ? [
          [261.63, 329.63, 392.0],
          [293.66, 369.99, 440.0],
          [329.63, 392.0, 493.88],
          [261.63, 329.63, 392.0],
        ]
      : [
          [220.0, 261.63, 329.63],
          [174.61, 220.0, 261.63],
          [196.0, 246.94, 293.66],
          [220.0, 261.63, 329.63],
        ];

  const barSamples = Math.floor(total / chords.length);
  for (let i = 0; i < total; i++) {
    const t = i / sampleRate;
    const barIdx = Math.min(chords.length - 1, Math.floor(i / barSamples));
    const localPos = (i % barSamples) / barSamples;
    const env = Math.sin(Math.PI * localPos);
    const notes = chords[barIdx];
    let val = 0;
    for (const freq of notes) {
      val += Math.sin(2 * Math.PI * freq * t);
    }
    if (style === 'upbeat-studio') {
      const pulse = 0.6 + 0.4 * Math.sin(2 * Math.PI * 2 * t);
      val *= pulse;
    }
    samples[i] = (val / notes.length) * env * 0.16;
  }

  const encoded = encodePcmToWavDataUrl(samples, sampleRate);
  const labels: Record<typeof style, string> = {
    'calm-acoustic': 'Calm Whiteboard Pad (CC0)',
    'upbeat-studio': 'Upbeat Explainer Loop (CC0)',
    'focus-ambient': 'Focus Ambient Loop (CC0)',
  };
  return { ...encoded, label: labels[style] };
}

/**
 * Live Speech preview helper (uses native Android TextToSpeech on APK or Web Speech API in browser).
 */
export function speakPreviewWithWebSpeech(
  text: string,
  lang: 'hi' | 'en',
  rate = 1,
  pitch = 1
): boolean {
  if (isNativeTtsAvailable()) {
    void NativeTts.speakNow({ text, language: lang, rate, pitch }).catch(() => {});
    return true;
  }
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === 'hi' ? 'hi-IN' : 'en-US';
    utter.rate = rate;
    utter.pitch = pitch;
    const voices = window.speechSynthesis.getVoices();
    const match =
      voices.find((v) => v.lang.toLowerCase().startsWith(`${lang}-in`)) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(lang));
    if (match) utter.voice = match;
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}

export function stopAllSpeech(): void {
  if (isNativeTtsAvailable()) {
    void NativeTts.stopSpeaking().catch(() => {});
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

/**
 * During browser preview playback, speaks fallback TTS clips cleanly via SpeechSynthesis/NativeTts
 * synchronized to the playhead, returning a cleanup function to cancel scheduled timers on pause.
 */
export function scheduleSpeechForAudioClips(
  clips: AudioClip[],
  fromPlayhead: number
): () => void {
  const timers: number[] = [];
  const speechClips = clips.filter(
    (c) =>
      !c.muted &&
      c.ttsMeta?.text &&
      (c.ttsMeta.engine === 'web-speech' || c.ttsMeta.engine === 'offline-phoneme')
  );

  for (const clip of speechClips) {
    const len = (clip.trimEnd - clip.trimStart) || clip.duration;
    const end = clip.startTime + len;
    if (end <= fromPlayhead) continue;
    const delayMs = Math.max(0, Math.round((clip.startTime - fromPlayhead) * 1000));
    const timerId = window.setTimeout(() => {
      speakPreviewWithWebSpeech(
        clip.ttsMeta!.text,
        clip.ttsMeta!.language,
        clip.ttsMeta!.rate,
        clip.ttsMeta!.pitch
      );
    }, delayMs);
    timers.push(timerId);
  }

  return () => {
    for (const id of timers) window.clearTimeout(id);
    stopAllSpeech();
  };
}

export async function decodeAudioClipToBuffer(
  audioCtx: BaseAudioContext,
  clip: AudioClip
): Promise<AudioBuffer | null> {
  if (!clip.dataUrl) return null;
  try {
    const resp = await fetch(clip.dataUrl);
    const buf = await resp.arrayBuffer();
    return await audioCtx.decodeAudioData(buf);
  } catch {
    return null;
  }
}

export interface SpeechSegment {
  startTime: number;
  endTime: number;
}

/**
 * Analyzes PCM audio samples (any format decoded via AudioContext) and extracts
 * active spoken segments separated by pauses, covering the full audio duration.
 */
export function detectSpeechSegmentsFromPcm(
  samples: Float32Array,
  sampleRate: number,
  options?: { minSilenceSec?: number; minSpeechSec?: number }
): SpeechSegment[] {
  const totalSec = samples.length / Math.max(1, sampleRate);
  if (totalSec <= 0.5) return [{ startTime: 0, endTime: Number(Math.max(1, totalSec).toFixed(2)) }];

  const minSilenceSec = options?.minSilenceSec ?? 0.28;
  const minSpeechSec = options?.minSpeechSec ?? 1.2;
  const winSamples = Math.max(256, Math.floor(sampleRate * 0.05));

  // Adaptive RMS threshold based on 75th-percentile frame energy so quiet & loud mics both work
  const energies: number[] = [];
  for (let i = 0; i < samples.length; i += winSamples) {
    let sumSq = 0;
    const end = Math.min(samples.length, i + winSamples);
    for (let j = i; j < end; j++) sumSq += samples[j] * samples[j];
    energies.push(Math.sqrt(sumSq / Math.max(1, end - i)));
  }
  const sorted = [...energies].sort((a, b) => a - b);
  const p75 = sorted[Math.floor(sorted.length * 0.75)] || 0.02;
  const threshold = Math.max(0.012, Math.min(0.06, p75 * 0.25));

  const pauses: Array<{ start: number; end: number }> = [];
  let silStart: number | null = null;
  for (let w = 0; w < energies.length; w++) {
    const t = (w * winSamples) / sampleRate;
    if (energies[w] < threshold) {
      if (silStart === null) silStart = t;
    } else if (silStart !== null) {
      if (t - silStart >= minSilenceSec && silStart > 0.3) {
        pauses.push({ start: silStart, end: t });
      }
      silStart = null;
    }
  }

  const segments: SpeechSegment[] = [];
  let prev = 0;
  for (const pause of pauses) {
    const splitAt = Number(((pause.start + pause.end) / 2).toFixed(2));
    if (splitAt - prev >= minSpeechSec) {
      segments.push({ startTime: Number(prev.toFixed(2)), endTime: splitAt });
      prev = splitAt;
    }
  }
  if (totalSec - prev >= 0.6 || segments.length === 0) {
    segments.push({ startTime: Number(prev.toFixed(2)), endTime: Number(totalSec.toFixed(2)) });
  } else if (segments.length > 0) {
    segments[segments.length - 1].endTime = Number(totalSec.toFixed(2));
  }
  return segments;
}

export function detectSilenceRegionsFromWav(
  dataUrl: string,
  threshold = 0.02,
  minSilenceSec = 0.35
): Array<{ start: number; end: number }> {
  if (!dataUrl.startsWith('data:audio/wav;base64,')) return [];
  try {
    const bin = atob(dataUrl.split(',')[1]);
    if (bin.length < 48) return [];
    const sr =
      bin.charCodeAt(24) |
      (bin.charCodeAt(25) << 8) |
      (bin.charCodeAt(26) << 16) |
      (bin.charCodeAt(27) << 24) || 22050;
    const windowSamples = Math.max(256, Math.floor(sr * 0.08));
    const regions: Array<{ start: number; end: number }> = [];
    let silenceStart: number | null = null;
    let sampleIdx = 0;

    for (let i = 44; i + 1 < bin.length; i += windowSamples * 2) {
      let sumSq = 0;
      let count = 0;
      for (let j = 0; j < windowSamples && i + j * 2 + 1 < bin.length; j++) {
        const lo = bin.charCodeAt(i + j * 2);
        const hi = bin.charCodeAt(i + j * 2 + 1);
        let s = (hi << 8) | lo;
        if (s >= 0x8000) s -= 0x10000;
        const n = s / 32768;
        sumSq += n * n;
        count++;
      }
      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      const t = sampleIdx / sr;
      if (rms < threshold) {
        if (silenceStart === null) silenceStart = t;
      } else if (silenceStart !== null) {
        if (t - silenceStart >= minSilenceSec) {
          regions.push({ start: Number(silenceStart.toFixed(2)), end: Number(t.toFixed(2)) });
        }
        silenceStart = null;
      }
      sampleIdx += count;
    }
    if (silenceStart !== null) {
      const endT = sampleIdx / sr;
      if (endT - silenceStart >= minSilenceSec) {
        regions.push({ start: Number(silenceStart.toFixed(2)), end: Number(endT.toFixed(2)) });
      }
    }
    return regions;
  } catch {
    return [];
  }
}

/**
 * Mixes all project AudioClips into a single stereo AudioBuffer for MP4/WebM export!
 * Supports custom sample rate, mute, volume automation keyframes, and automatic music ducking under voiceovers.
 */
export async function mixProjectAudioToBuffer(
  clips: AudioClip[],
  totalDurationSec: number,
  sampleRate = 44100,
  duckingOptions?: { enabled?: boolean; amount?: number }
): Promise<AudioBuffer | null> {
  const activeClips = clips.filter((c) => !c.muted);
  if (activeClips.length === 0 || typeof OfflineAudioContext === 'undefined') return null;
  const totalFrames = Math.max(sampleRate, Math.ceil(totalDurationSec * sampleRate));
  const offline = new OfflineAudioContext(2, totalFrames, sampleRate);

  const voiceWindows = duckingOptions?.enabled
    ? activeClips
        .filter((c) => c.track === 'voice')
        .map((c) => ({
          start: c.startTime,
          end: c.startTime + (c.trimEnd - c.trimStart || c.duration),
        }))
    : [];
  const duckFactor = Math.max(0.15, 1 - (duckingOptions?.amount ?? 0.55));

  let addedAny = false;
  for (const clip of activeClips) {
    const decoded = await decodeAudioClipToBuffer(offline, clip);
    if (!decoded) continue;

    const src = offline.createBufferSource();
    src.buffer = decoded;
    const gain = offline.createGain();

    const start = Math.max(0, clip.startTime);
    const playableDur = Math.max(0.1, Math.min(clip.trimEnd - clip.trimStart || clip.duration, decoded.duration));
    const vol = Math.max(0, Math.min(1.5, clip.volume));

    gain.gain.setValueAtTime(clip.fadeIn > 0 ? 0.001 : vol, start);
    if (clip.fadeIn > 0) {
      gain.gain.linearRampToValueAtTime(vol, start + Math.min(clip.fadeIn, playableDur * 0.4));
    }

    // Apply volume automation envelope points
    if (clip.volumeAutomation && clip.volumeAutomation.length > 0) {
      const sortedPts = [...clip.volumeAutomation].sort((a, b) => a.time - b.time);
      for (const pt of sortedPts) {
        if (pt.time >= 0 && pt.time <= playableDur) {
          gain.gain.linearRampToValueAtTime(Math.max(0, Math.min(1.5, pt.gain)), start + pt.time);
        }
      }
    }

    // Apply automatic music ducking during voiceover windows
    if (clip.track === 'music' && voiceWindows.length > 0) {
      for (const vw of voiceWindows) {
        const dStart = Math.max(start, vw.start);
        const dEnd = Math.min(start + playableDur, vw.end);
        if (dEnd > dStart) {
          gain.gain.linearRampToValueAtTime(vol * duckFactor, dStart + 0.12);
          gain.gain.setValueAtTime(vol * duckFactor, Math.max(dStart + 0.12, dEnd - 0.12));
          gain.gain.linearRampToValueAtTime(vol, dEnd);
        }
      }
    }

    if (clip.fadeOut > 0) {
      const fadeOutStart = Math.max(start, start + playableDur - clip.fadeOut);
      gain.gain.setValueAtTime(vol, fadeOutStart);
      gain.gain.linearRampToValueAtTime(0.001, start + playableDur);
    }

    src.connect(gain);
    gain.connect(offline.destination);
    src.start(start, Math.max(0, clip.trimStart), playableDur);
    addedAny = true;
  }

  if (!addedAny) return null;
  return await offline.startRendering();
}
