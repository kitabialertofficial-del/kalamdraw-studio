import '@fontsource/kalam/400.css';
import '@fontsource/kalam/700.css';
import '@fontsource/noto-sans-devanagari/400.css';
import '@fontsource/noto-sans-devanagari/700.css';
import '@fontsource/tiro-devanagari-hindi/400.css';
import '@fontsource/yatra-one/400.css';
import '@fontsource/patrick-hand/400.css';
import '@fontsource/caveat/400.css';
import '@fontsource/caveat/700.css';
import '@fontsource/architects-daughter/400.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/jetbrains-mono/400.css';

export interface StudioFontInfo {
  id: string;
  name: string;
  family: string;
  category: 'handwriting' | 'marker' | 'calligraphy' | 'sans' | 'mono';
  supportsHindi: boolean;
  supportsEnglish: boolean;
  weights: ('300' | '400' | '700')[];
  license: string;
  bundledOffline: boolean;
}

export const BUNDLED_FONTS: StudioFontInfo[] = [
  {
    id: 'kalam',
    name: 'Kalam (Hindi + English Handwriting)',
    family: '"Kalam", "Noto Sans Devanagari", cursive',
    category: 'handwriting',
    supportsHindi: true,
    supportsEnglish: true,
    weights: ['400', '700'],
    license: 'SIL OFL 1.1',
    bundledOffline: true,
  },
  {
    id: 'noto-devanagari',
    name: 'Noto Sans Devanagari (Clean Hindi)',
    family: '"Noto Sans Devanagari", "Inter", sans-serif',
    category: 'sans',
    supportsHindi: true,
    supportsEnglish: true,
    weights: ['400', '700'],
    license: 'SIL OFL 1.1',
    bundledOffline: true,
  },
  {
    id: 'tiro-devanagari',
    name: 'Tiro Devanagari Hindi (Book/Calligraphy)',
    family: '"Tiro Devanagari Hindi", "Noto Sans Devanagari", serif',
    category: 'calligraphy',
    supportsHindi: true,
    supportsEnglish: true,
    weights: ['400'],
    license: 'SIL OFL 1.1',
    bundledOffline: true,
  },
  {
    id: 'yatra-one',
    name: 'Yatra One (Bold Hindi Marker)',
    family: '"Yatra One", "Noto Sans Devanagari", display',
    category: 'marker',
    supportsHindi: true,
    supportsEnglish: true,
    weights: ['400'],
    license: 'SIL OFL 1.1',
    bundledOffline: true,
  },
  {
    id: 'patrick-hand',
    name: 'Patrick Hand (Whiteboard Marker)',
    family: '"Patrick Hand", "Kalam", "Noto Sans Devanagari", cursive',
    category: 'marker',
    supportsHindi: false,
    supportsEnglish: true,
    weights: ['400'],
    license: 'SIL OFL 1.1',
    bundledOffline: true,
  },
  {
    id: 'caveat',
    name: 'Caveat (Brush Script)',
    family: '"Caveat", "Kalam", cursive',
    category: 'calligraphy',
    supportsHindi: false,
    supportsEnglish: true,
    weights: ['400', '700'],
    license: 'SIL OFL 1.1',
    bundledOffline: true,
  },
  {
    id: 'architects-daughter',
    name: 'Architects Daughter (Sketch Pen)',
    family: '"Architects Daughter", "Kalam", cursive',
    category: 'handwriting',
    supportsHindi: false,
    supportsEnglish: true,
    weights: ['400'],
    license: 'SIL OFL 1.1',
    bundledOffline: true,
  },
  {
    id: 'inter',
    name: 'Inter (Modern Sans)',
    family: '"Inter", "Noto Sans Devanagari", sans-serif',
    category: 'sans',
    supportsHindi: false,
    supportsEnglish: true,
    weights: ['400', '700'],
    license: 'SIL OFL 1.1',
    bundledOffline: true,
  },
  {
    id: 'jetbrains-mono',
    name: 'JetBrains Mono (Technical)',
    family: '"JetBrains Mono", "Noto Sans Devanagari", monospace',
    category: 'mono',
    supportsHindi: false,
    supportsEnglish: true,
    weights: ['400'],
    license: 'SIL OFL 1.1',
    bundledOffline: true,
  },
];

export function containsDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

/**
 * Segments Unicode text into grapheme clusters (Akshara-safe for Devanagari)
 * so matras (ा, ि, ी, ु, ू, े, ै, ो, ौ, ं, ः, ँ) and virama conjuncts (क् + ष = क्ष)
 * are NEVER split mid-character during progressive handwriting reveal.
 */
export function segmentGraphemes(text: string): string[] {
  if (!text) return [];
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter('hi-IN', { granularity: 'grapheme' });
    const raw = Array.from(segmenter.segment(text), (s) => s.segment);
    // Further merge Devanagari virama (\u094D) conjuncts so half-letters stay attached to following consonant
    const merged: string[] = [];
    for (let i = 0; i < raw.length; i++) {
      const cur = raw[i];
      if (merged.length > 0 && merged[merged.length - 1].endsWith('\u094D') && /[\u0915-\u0939\u0958-\u095F]/.test(cur)) {
        merged[merged.length - 1] += cur;
      } else {
        merged.push(cur);
      }
    }
    return merged;
  }
  return Array.from(text);
}

export async function registerCustomFont(name: string, data: ArrayBuffer): Promise<StudioFontInfo> {
  const cleanName = name.replace(/[^a-zA-Z0-9 _-]/g, '').trim() || 'CustomFont';
  const fontFace = new FontFace(cleanName, data);
  const loaded = await fontFace.load();
  document.fonts.add(loaded);
  return {
    id: `custom-${Date.now()}`,
    name: `${cleanName} (Local)`,
    family: `"${cleanName}", "Noto Sans Devanagari", sans-serif`,
    category: 'handwriting',
    supportsHindi: true,
    supportsEnglish: true,
    weights: ['400'],
    license: 'User Provided',
    bundledOffline: true,
  };
}

export function getRecommendedFontForText(text: string): string {
  if (containsDevanagari(text)) {
    return '"Kalam", "Noto Sans Devanagari", cursive';
  }
  return '"Kalam", "Patrick Hand", cursive';
}
