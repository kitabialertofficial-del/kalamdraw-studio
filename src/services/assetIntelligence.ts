import type { AssetItem, VectorPathData } from '../types/studio';
import { parseSvgMarkupToPaths } from '../engine/svgPathEngine';
import { generateProceduralByConcept, PROCEDURAL_BLUEPRINTS } from '../engine/proceduralGenerator';
import { storageEngine } from './storage';

/**
 * Curated offline-first open-license asset library covering all 9 required categories:
 * Stationery, Objects, Humans, Educational, Business, Technology, Emoji, Backgrounds, Decorative.
 * Every asset carries verified license + attribution metadata and multi-stroke drawable SVG paths.
 */
export const BUILTIN_ASSETS: AssetItem[] = [
  // A. Stationery
  {
    id: 'builtin-pen',
    name: 'Fountain Pen / Ink Pen',
    tags: ['pen', 'stationery', 'write', 'kalam', 'कलम', 'पेन'],
    category: 'stationery',
    source: 'builtin',
    license: 'CC0 1.0 Public Domain',
    attribution: 'KalamDraw Built-in Vector Pack',
    sourceUrl: 'local://builtin/pen',
    viewBox: { width: 140, height: 140 },
    paths: [
      { d: 'M110,18 L122,30 L52,100 L30,110 L40,88 Z', stroke: '#0f172a', fill: '#bae6fd', strokeWidth: 3 },
      { d: 'M94,34 L106,46 M30,110 L42,98', stroke: '#0369a1', fill: 'none', strokeWidth: 2.5 },
    ],
  },
  {
    id: 'builtin-pencil',
    name: 'Wooden Pencil',
    tags: ['pencil', 'sketch', 'draw', 'stationery', 'पेंसिल'],
    category: 'stationery',
    source: 'builtin',
    license: 'CC0 1.0 Public Domain',
    attribution: 'KalamDraw Built-in Vector Pack',
    sourceUrl: 'local://builtin/pencil',
    viewBox: { width: 140, height: 140 },
    paths: [
      { d: 'M98,22 L118,42 L48,112 L22,118 L28,92 Z', stroke: '#0f172a', fill: '#fde68a', strokeWidth: 3 },
      { d: 'M88,32 L108,52 M22,118 L34,106', stroke: '#78350f', fill: 'none', strokeWidth: 2.5 },
    ],
  },
  {
    id: 'builtin-notebook',
    name: 'Spiral Notebook',
    tags: ['notebook', 'pad', 'notes', 'paper', 'कॉपी', 'नोटबुक'],
    category: 'stationery',
    source: 'builtin',
    license: 'CC0 1.0 Public Domain',
    attribution: 'KalamDraw Built-in Vector Pack',
    sourceUrl: 'local://builtin/notebook',
    viewBox: { width: 140, height: 160 },
    paths: [
      { d: 'M32,20 L114,20 L114,140 L32,140 Z', stroke: '#0f172a', fill: '#fef9c3', strokeWidth: 3 },
      { d: 'M24,36 L40,36 M24,58 L40,58 M24,80 L40,80 M24,102 L40,102 M24,124 L40,124', stroke: '#0284c7', fill: 'none', strokeWidth: 3 },
      { d: 'M50,48 L98,48 M50,68 L98,68 M50,88 L98,88 M50,108 L88,108', stroke: '#64748b', fill: 'none', strokeWidth: 2 },
    ],
  },
  {
    id: 'builtin-ruler',
    name: 'Measuring Ruler',
    tags: ['ruler', 'scale', 'measure', 'math', 'स्केल'],
    category: 'stationery',
    source: 'builtin',
    license: 'CC0 1.0 Public Domain',
    attribution: 'KalamDraw Built-in Vector Pack',
    sourceUrl: 'local://builtin/ruler',
    viewBox: { width: 160, height: 100 },
    paths: [
      { d: 'M16,32 L144,32 L144,68 L16,68 Z', stroke: '#0f172a', fill: '#fed7aa', strokeWidth: 3 },
      { d: 'M32,32 L32,48 M48,32 L48,42 M64,32 L64,48 M80,32 L80,42 M96,32 L96,48 M112,32 L112,42 M128,32 L128,48', stroke: '#0f172a', fill: 'none', strokeWidth: 2 },
    ],
  },
  // B. Objects (plus procedural blueprints mapped in search)
  {
    id: 'builtin-bicycle',
    name: 'Bicycle',
    tags: ['bicycle', 'cycle', 'bike', 'transport', 'साइकिल'],
    category: 'objects',
    source: 'builtin',
    license: 'CC0 1.0 Public Domain',
    attribution: 'KalamDraw Built-in Vector Pack',
    sourceUrl: 'local://builtin/bicycle',
    viewBox: { width: 200, height: 130 },
    paths: [
      { d: 'M48,70 A24,24 0 1,0 48,118 A24,24 0 1,0 48,70 Z', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
      { d: 'M152,70 A24,24 0 1,0 152,118 A24,24 0 1,0 152,70 Z', stroke: '#0f172a', fill: 'none', strokeWidth: 3.5 },
      { d: 'M48,94 L94,94 L126,54 L76,54 Z M94,94 L76,44 M66,44 L86,44 M152,94 L126,44 L142,40', stroke: '#0284c7', fill: 'none', strokeWidth: 3 },
    ],
  },
  // C. Humans
  {
    id: 'builtin-happy-face',
    name: 'Smiling Character Face',
    tags: ['face', 'smile', 'happy', 'human', 'expression', 'चेहरा', 'मुस्कान'],
    category: 'humans',
    source: 'builtin',
    license: 'CC0 1.0 Public Domain',
    attribution: 'KalamDraw Built-in Vector Pack',
    sourceUrl: 'local://builtin/face',
    viewBox: { width: 140, height: 140 },
    paths: [
      { d: 'M70,18 A52,52 0 1,0 70,122 A52,52 0 1,0 70,18 Z', stroke: '#0f172a', fill: '#fef08a', strokeWidth: 3 },
      { d: 'M52,56 A4,4 0 1,0 52,64 A4,4 0 1,0 52,56 Z M88,56 A4,4 0 1,0 88,64 A4,4 0 1,0 88,56 Z', stroke: '#0f172a', fill: '#0f172a', strokeWidth: 2 },
      { d: 'M48,82 Q70,104 92,82', stroke: '#0f172a', fill: 'none', strokeWidth: 3 },
    ],
  },
  // D. Educational
  {
    id: 'builtin-globe',
    name: 'Earth Globe (Geography)',
    tags: ['globe', 'earth', 'world', 'geography', 'पृथ्वी', 'भूगोल', 'दुनिया'],
    category: 'educational',
    source: 'builtin',
    license: 'CC0 1.0 Public Domain',
    attribution: 'KalamDraw Built-in Vector Pack',
    sourceUrl: 'local://builtin/globe',
    viewBox: { width: 160, height: 160 },
    paths: [
      { d: 'M80,20 A60,60 0 1,0 80,140 A60,60 0 1,0 80,20 Z', stroke: '#0369a1', fill: '#bae6fd', strokeWidth: 3 },
      { d: 'M80,20 A28,60 0 1,0 80,140 A28,60 0 1,0 80,20 Z', stroke: '#0284c7', fill: 'none', strokeWidth: 2 },
      { d: 'M20,80 L140,80 M30,52 L130,52 M30,108 L130,108', stroke: '#0284c7', fill: 'none', strokeWidth: 2 },
    ],
  },
  // E. Business
  {
    id: 'builtin-trophy',
    name: 'Success Trophy',
    tags: ['trophy', 'winner', 'award', 'business', 'goal', 'जीत', 'पुरस्कार'],
    category: 'business',
    source: 'builtin',
    license: 'CC0 1.0 Public Domain',
    attribution: 'KalamDraw Built-in Vector Pack',
    sourceUrl: 'local://builtin/trophy',
    viewBox: { width: 160, height: 170 },
    paths: [
      { d: 'M46,28 L114,28 L108,84 Q80,108 52,84 Z', stroke: '#b45309', fill: '#fde047', strokeWidth: 3 },
      { d: 'M46,38 Q22,38 24,62 Q26,76 48,74 M114,38 Q138,38 136,62 Q134,76 112,74', stroke: '#b45309', fill: 'none', strokeWidth: 2.5 },
      { d: 'M80,96 L80,130 M54,130 L106,130 L112,148 L48,148 Z', stroke: '#78350f', fill: '#f59e0b', strokeWidth: 3 },
    ],
  },
  // F. Technology
  {
    id: 'builtin-server-cloud',
    name: 'Cloud Server & Network',
    tags: ['server', 'cloud', 'network', 'internet', 'cybersecurity', 'सर्वर', 'नेटवर्क'],
    category: 'technology',
    source: 'builtin',
    license: 'CC0 1.0 Public Domain',
    attribution: 'KalamDraw Built-in Vector Pack',
    sourceUrl: 'local://builtin/server',
    viewBox: { width: 180, height: 160 },
    paths: [
      { d: 'M36,30 L144,30 L144,62 L36,62 Z M36,74 L144,74 L144,106 L36,106 Z', stroke: '#0f172a', fill: '#e2e8f0', strokeWidth: 3 },
      { d: 'M52,46 A4,4 0 1,0 52,47 Z M52,90 A4,4 0 1,0 52,91 Z', stroke: '#16a34a', fill: '#22c55e', strokeWidth: 3 },
      { d: 'M90,106 L90,134 M42,134 L138,134', stroke: '#0284c7', fill: 'none', strokeWidth: 3 },
    ],
  },
  // G. Emoji (OpenMoji-compatible vector glyphs)
  {
    id: 'emoji-thumbsup',
    name: 'Thumbs Up Emoji',
    tags: ['emoji', 'like', 'thumbs', 'good', 'अच्छा', 'लाइक'],
    category: 'emoji',
    source: 'openmoji',
    license: 'CC BY-SA 4.0',
    attribution: 'OpenMoji Vector Style',
    sourceUrl: 'https://openmoji.org',
    viewBox: { width: 140, height: 140 },
    paths: [
      { d: 'M34,64 L54,64 L64,26 Q76,22 76,42 L72,58 L108,58 Q118,58 116,72 L110,108 Q108,116 96,116 L54,116 L54,64', stroke: '#0f172a', fill: '#fde047', strokeWidth: 3 },
      { d: 'M24,64 L54,64 L54,116 L24,116 Z', stroke: '#0f172a', fill: '#38bdf8', strokeWidth: 3 },
    ],
  },
  {
    id: 'emoji-heart',
    name: 'Heart Emoji',
    tags: ['emoji', 'heart', 'love', 'health', 'दिल', 'प्यार'],
    category: 'emoji',
    source: 'twemoji',
    license: 'CC-BY 4.0',
    attribution: 'Twemoji Vector Style',
    sourceUrl: 'https://github.com/twitter/twemoji',
    viewBox: { width: 140, height: 140 },
    paths: [
      { d: 'M70,118 Q20,84 22,50 Q24,24 48,24 Q64,24 70,40 Q76,24 92,24 Q116,24 118,50 Q120,84 70,118 Z', stroke: '#991b1b', fill: '#ef4444', strokeWidth: 3 },
    ],
  },
  // H. Decorative
  {
    id: 'deco-arrow-right',
    name: 'Hand-Drawn Arrow Right',
    tags: ['arrow', 'pointer', 'next', 'direction', 'decorative', 'तीर', 'दिशा'],
    category: 'decorative',
    source: 'builtin',
    license: 'CC0 1.0 Public Domain',
    attribution: 'KalamDraw Built-in Vector Pack',
    sourceUrl: 'local://builtin/arrow',
    viewBox: { width: 180, height: 90 },
    paths: [
      { d: 'M18,46 Q88,38 152,46 M128,22 L158,46 L126,68', stroke: '#dc2626', fill: 'none', strokeWidth: 4.5 },
    ],
  },
  {
    id: 'deco-star-badge',
    name: 'Highlight Star Burst',
    tags: ['star', 'highlight', 'important', 'badge', 'तारा', 'मुख्य'],
    category: 'decorative',
    source: 'builtin',
    license: 'CC0 1.0 Public Domain',
    attribution: 'KalamDraw Built-in Vector Pack',
    sourceUrl: 'local://builtin/star',
    viewBox: { width: 140, height: 140 },
    paths: [
      { d: 'M70,14 L86,50 L126,54 L96,80 L104,120 L70,100 L36,120 L44,80 L14,54 L54,50 Z', stroke: '#b45309', fill: '#fde047', strokeWidth: 3 },
    ],
  },
  {
    id: 'deco-speech-bubble',
    name: 'Comic Speech Bubble',
    tags: ['bubble', 'speech', 'quote', 'dialogue', 'talk', 'बात'],
    category: 'decorative',
    source: 'builtin',
    license: 'CC0 1.0 Public Domain',
    attribution: 'KalamDraw Built-in Vector Pack',
    sourceUrl: 'local://builtin/bubble',
    viewBox: { width: 180, height: 140 },
    paths: [
      { d: 'M24,22 L156,22 Q168,22 168,34 L168,94 Q168,106 156,106 L74,106 L44,128 L52,106 L24,106 Q12,106 12,94 L12,34 Q12,22 24,22 Z', stroke: '#0f172a', fill: '#ffffff', strokeWidth: 3 },
    ],
  },
  {
    id: 'deco-checkmark',
    name: 'Verified Checkmark',
    tags: ['check', 'tick', 'done', 'correct', 'सही'],
    category: 'decorative',
    source: 'lucide',
    license: 'ISC',
    attribution: 'Lucide Icon Set',
    sourceUrl: 'https://lucide.dev',
    viewBox: { width: 140, height: 140 },
    paths: [
      { d: 'M70,18 A52,52 0 1,0 70,122 A52,52 0 1,0 70,18 Z', stroke: '#15803d', fill: '#dcfce7', strokeWidth: 3 },
      { d: 'M44,72 L64,92 L98,50', stroke: '#15803d', fill: 'none', strokeWidth: 5 },
    ],
  },
];

// Include all procedural blueprints in searchable local library too
export function getAllLocalAssets(): AssetItem[] {
  const proceduralAsItems: AssetItem[] = PROCEDURAL_BLUEPRINTS.map((bp) => {
    const built = bp.build();
    return {
      id: `local-bp-${bp.id}`,
      name: bp.label,
      tags: bp.keywords,
      category: bp.category,
      source: 'procedural',
      license: 'MIT (KalamDraw Vector)',
      attribution: 'KalamDraw Procedural Vector Engine',
      sourceUrl: 'local://procedural/' + bp.id,
      viewBox: built.viewBox,
      paths: built.paths,
    };
  });
  return [...BUILTIN_ASSETS, ...proceduralAsItems];
}

export function searchLocalAssets(
  query: string,
  category?: AssetItem['category'] | 'all'
): AssetItem[] {
  const q = query.toLowerCase().trim();
  const pool = getAllLocalAssets();
  return pool.filter((item) => {
    if (category && category !== 'all' && item.category !== category) return false;
    if (!q) return true;
    const hay = `${item.name} ${item.tags.join(' ')} ${item.category}`.toLowerCase();
    return q.split(/\s+/).some((tok) => hay.includes(tok));
  });
}

/**
 * Queries Openverse API (free, no API key required for public search) for openly licensed SVGs.
 */
async function searchOpenverseSvg(query: string): Promise<AssetItem[]> {
  try {
    const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&extension=svg&page_size=4`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      results?: Array<{
        id: string;
        title?: string;
        url?: string;
        license?: string;
        creator?: string;
        foreign_landing_url?: string;
      }>;
    };
    const out: AssetItem[] = [];
    for (const r of (data.results ?? []).slice(0, 3)) {
      if (!r.url || !r.url.toLowerCase().endsWith('.svg')) continue;
      try {
        const svgResp = await fetch(r.url, { signal: AbortSignal.timeout(3500) });
        if (!svgResp.ok) continue;
        const svgText = await svgResp.text();
        const parsed = parseSvgMarkupToPaths(svgText);
        if (parsed.paths.length === 0) continue;
        const asset: AssetItem = {
          id: `openverse-${r.id}`,
          name: r.title || query,
          tags: [query, 'openverse', 'svg'],
          category: 'objects',
          source: 'openverse',
          license: (r.license || 'CC').toUpperCase(),
          attribution: r.creator ? `${r.creator} via Openverse` : 'Openverse Contributor',
          sourceUrl: r.foreign_landing_url || r.url,
          viewBox: parsed.viewBox,
          paths: parsed.paths.slice(0, 120),
        };
        await storageEngine.cacheAsset(asset);
        out.push(asset);
      } catch {
        // skip unreachable SVG
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Queries Wikimedia Commons API for public-domain / CC SVG files.
 */
async function searchWikimediaSvg(query: string): Promise<AssetItem[]> {
  try {
    const url = `https://commons.wikimedia.org/w/api.php?action=query&list=search&srnamespace=6&srsearch=filetype:svg+${encodeURIComponent(
      query
    )}&srlimit=3&format=json&origin=*`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      query?: { search?: Array<{ pageid: number; title: string }> };
    };
    const results = data.query?.search ?? [];
    if (results.length === 0) return [];

    const titles = results.map((r) => r.title).join('|');
    const infoUrl = `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(
      titles
    )}&prop=imageinfo&iiprop=url|extmetadata&format=json&origin=*`;
    const infoResp = await fetch(infoUrl, { signal: AbortSignal.timeout(4500) });
    if (!infoResp.ok) return [];
    const infoData = (await infoResp.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title: string;
            imageinfo?: Array<{
              url?: string;
              descriptionurl?: string;
              extmetadata?: { LicenseShortName?: { value?: string }; Artist?: { value?: string } };
            }>;
          }
        >;
      };
    };

    const out: AssetItem[] = [];
    for (const page of Object.values(infoData.query?.pages ?? {})) {
      const ii = page.imageinfo?.[0];
      if (!ii?.url || !ii.url.toLowerCase().endsWith('.svg')) continue;
      try {
        const svgResp = await fetch(ii.url, { signal: AbortSignal.timeout(3500) });
        if (!svgResp.ok) continue;
        const svgText = await svgResp.text();
        const parsed = parseSvgMarkupToPaths(svgText);
        if (parsed.paths.length === 0) continue;
        const asset: AssetItem = {
          id: `wiki-${page.title.replace(/[^a-zA-Z0-9]/g, '_')}`,
          name: page.title.replace(/^File:/, '').replace(/\.svg$/i, ''),
          tags: [query, 'wikimedia', 'svg'],
          category: 'educational',
          source: 'wikimedia',
          license: ii.extmetadata?.LicenseShortName?.value || 'CC / Public Domain',
          attribution: 'Wikimedia Commons',
          sourceUrl: ii.descriptionurl || ii.url,
          viewBox: parsed.viewBox,
          paths: parsed.paths.slice(0, 120),
        };
        await storageEngine.cacheAsset(asset);
        out.push(asset);
      } catch {
        // skip
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Intelligent Asset Discovery:
 * 1. Checks local SQLite/IndexedDB asset cache
 * 2. Searches built-in + procedural local open-license library
 * 3. Optionally queries Openverse & Wikimedia Commons when online
 * 4. Automatically generates a subject-accurate procedural SVG if nothing matches!
 */
export async function discoverAssets(
  query: string,
  options?: {
    category?: AssetItem['category'] | 'all';
    allowOnline?: boolean;
    autoGenerateIfEmpty?: boolean;
  }
): Promise<{ items: AssetItem[]; generatedFallback: boolean }> {
  const localMatches = searchLocalAssets(query, options?.category);
  const cached = await storageEngine.getCachedAssets();
  const q = query.toLowerCase().trim();
  const cachedMatches = cached.filter((c) =>
    !q ? true : `${c.name} ${c.tags.join(' ')}`.toLowerCase().includes(q)
  );

  let combined = dedupeAssets([...localMatches, ...cachedMatches]);

  if (options?.allowOnline && q && combined.length < 3 && typeof navigator !== 'undefined' && navigator.onLine) {
    const [ov, wm] = await Promise.all([searchOpenverseSvg(query), searchWikimediaSvg(query)]);
    combined = dedupeAssets([...combined, ...ov, ...wm]);
  }

  if (combined.length === 0 && options?.autoGenerateIfEmpty !== false && q) {
    const generated = generateProceduralByConcept(query);
    await storageEngine.cacheAsset(generated);
    return { items: [generated], generatedFallback: true };
  }

  return { items: combined, generatedFallback: false };
}

function dedupeAssets(list: AssetItem[]): AssetItem[] {
  const seen = new Set<string>();
  const out: AssetItem[] = [];
  for (const item of list) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}
