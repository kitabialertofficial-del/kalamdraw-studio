import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeSpeechPluginInterface {
  recognizeOnce(options: { language?: string; prompt?: string }): Promise<{ text: string }>;
}

export const NativeSpeech = registerPlugin<NativeSpeechPluginInterface>('NativeSpeech');

export function isNativeSpeechAvailable(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function isWebSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

/**
 * Starts continuous Web SpeechRecognition while recording or dictating, or triggers
 * Android NativeSpeech.recognizeOnce on Capacitor APK. Returns a stop() handle.
 */
export function startSpeechDictation(options: {
  language?: 'hi' | 'en';
  continuous?: boolean;
  onResult: (transcript: string, isFinal: boolean) => void;
  onError?: (err: string) => void;
  onEnd?: () => void;
}): () => void {
  const langTag = options.language === 'en' ? 'en-IN' : 'hi-IN';

  if (isNativeSpeechAvailable()) {
    let cancelled = false;
    void NativeSpeech.recognizeOnce({
      language: langTag,
      prompt: options.language === 'en' ? 'Speak your script...' : 'अपना स्क्रिप्ट बोलें...',
    })
      .then((res) => {
        if (!cancelled && res.text) {
          options.onResult(res.text, true);
        }
      })
      .catch((err) => {
        if (!cancelled) options.onError?.(err instanceof Error ? err.message : 'Speech error');
      })
      .finally(() => {
        if (!cancelled) options.onEnd?.();
      });
    return () => {
      cancelled = true;
    };
  }

  if (!isWebSpeechRecognitionSupported()) {
    options.onError?.('Live Speech Recognition unavailable in this browser');
    options.onEnd?.();
    return () => {};
  }

  const w = window as unknown as {
    SpeechRecognition?: new () => {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
      onerror: ((ev: { error: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    webkitSpeechRecognition?: new () => {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
      onerror: ((ev: { error: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
  };

  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return () => {};
  const rec = new Ctor();
  rec.lang = langTag;
  rec.continuous = options.continuous ?? true;
  rec.interimResults = true;

  rec.onresult = (ev) => {
    let finalChunk = '';
    for (let i = 0; i < ev.results.length; i++) {
      finalChunk += ev.results[i][0]?.transcript ?? '';
      if (i < ev.results.length - 1) finalChunk += ' ';
    }
    const last = ev.results[ev.results.length - 1];
    options.onResult(finalChunk.trim(), Boolean(last?.isFinal));
  };
  rec.onerror = (ev) => {
    options.onError?.(ev.error || 'Speech error');
  };
  rec.onend = () => {
    options.onEnd?.();
  };

  try {
    rec.start();
  } catch {
    options.onEnd?.();
  }

  return () => {
    try {
      rec.stop();
    } catch {
      // ignore
    }
  };
}
