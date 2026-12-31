import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeTtsPluginInterface {
  synthesizeToWav(options: {
    text: string;
    language: 'hi' | 'en';
    rate?: number;
    pitch?: number;
    voiceGender?: 'female' | 'male';
  }): Promise<{ dataUrl: string; duration: number; engine: string }>;
  speakNow(options: {
    text: string;
    language: 'hi' | 'en';
    rate?: number;
    pitch?: number;
    voiceGender?: 'female' | 'male';
  }): Promise<void>;
  stopSpeaking(): Promise<void>;
}

export const NativeTts = registerPlugin<NativeTtsPluginInterface>('NativeTts');

export function isNativeTtsAvailable(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}
