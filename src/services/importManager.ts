import mammoth from 'mammoth';
import type { AudioClip, CanvasElement, WhiteboardProject } from '../types/studio';
import { parseSvgMarkupToPaths, traceImageDataToPaths } from '../engine/svgPathEngine';
import { computeWaveformPeaks } from './voiceStudio';
import { registerCustomFont } from './fonts';
import { storageEngine } from './storage';

export type ImportCategory = 'image' | 'svg' | 'audio' | 'video' | 'document' | 'font' | 'project' | 'unknown';

export interface ImportedResultItem {
  fileName: string;
  category: ImportCategory;
  status: 'imported' | 'duplicate' | 'error';
  message: string;
  elementDraft?: Omit<CanvasElement, 'id' | 'sceneId' | 'zIndex'>;
  audioClip?: AudioClip;
  scriptText?: string;
  project?: WhiteboardProject;
  fontName?: string;
  videoPoster?: { dataUrl: string; duration: number; width: number; height: number };
}

export interface BatchImportProgress {
  total: number;
  completed: number;
  currentFile: string;
  duplicatesSkipped: number;
  errors: number;
  results: ImportedResultItem[];
}

export function classifyFileExtension(name: string): ImportCategory {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'].includes(ext)) return 'image';
  if (ext === 'svg') return 'svg';
  if (['mp3', 'wav', 'aac', 'm4a', 'ogg', 'flac'].includes(ext)) return 'audio';
  if (['mp4', 'mov', 'webm', 'mkv', 'avi'].includes(ext)) return 'video';
  if (['txt', 'md', 'pdf', 'docx'].includes(ext)) return 'document';
  if (['ttf', 'otf', 'woff', 'woff2'].includes(ext)) return 'font';
  if (['json', 'zip'].includes(ext)) return 'project';
  return 'unknown';
}

export async function computeFileSha256(bytes: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback hash
  const view = new Uint8Array(bytes);
  let h = 2166136261;
  for (let i = 0; i < Math.min(view.length, 65536); i++) {
    h ^= view[i];
    h = Math.imul(h, 16777619);
  }
  return `fnv-${view.length}-${(h >>> 0).toString(16)}`;
}

/**
 * Pure TypeScript zero-cost offline PDF text extractor.
 * Extracts literal PDF text strings `( ... ) Tj` and `[...] TJ` including FlateDecode streams via Web DecompressionStream.
 */
export async function extractTextFromPdfBuffer(buffer: ArrayBuffer): Promise<string> {
  const rawBytes = new Uint8Array(buffer);
  const header = new TextDecoder('latin1').decode(rawBytes.subarray(0, 8));
  if (!header.startsWith('%PDF')) {
    throw new Error('Invalid PDF header');
  }

  const latinText = new TextDecoder('latin1').decode(rawBytes);
  const chunks: string[] = [];

  // Extract uncompressed PDF text blocks & attempt FlateDecode decompression on streams
  const extractOperators = (src: string) => {
    const tjMatches = src.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g);
    for (const m of tjMatches) {
      chunks.push(unescapePdfString(m[1]));
    }
    const tjArrayMatches = src.matchAll(/\[((?:[^\[\]]|\([^)]*\))*)\]\s*TJ/g);
    for (const m of tjArrayMatches) {
      const inner = m[1].matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g);
      const lineParts: string[] = [];
      for (const s of inner) lineParts.push(unescapePdfString(s[1]));
      if (lineParts.length) chunks.push(lineParts.join(''));
    }
  };

  extractOperators(latinText);

  if (typeof DecompressionStream !== 'undefined') {
    let idx = 0;
    while (idx < latinText.length) {
      const sStart = latinText.indexOf('stream', idx);
      if (sStart === -1) break;
      const sEnd = latinText.indexOf('endstream', sStart);
      if (sEnd === -1) break;
      let dataStart = sStart + 6;
      if (latinText[dataStart] === '\r') dataStart++;
      if (latinText[dataStart] === '\n') dataStart++;
      const slice = rawBytes.subarray(dataStart, sEnd);
      try {
        const ds = new DecompressionStream('deflate');
        const writer = ds.writable.getWriter();
        void writer.write(slice);
        void writer.close();
        const decompressed = await new Response(ds.readable).text();
        extractOperators(decompressed);
      } catch {
        // Non-deflate or encrypted stream — skip safely
      }
      idx = sEnd + 9;
    }
  }

  const result = chunks.join(' ').replace(/\s+/g, ' ').trim();
  if (!result) {
    return 'PDF imported (no selectable text streams found; image-only PDFs require OCR or manual script entry).';
  }
  return result;
}

function unescapePdfString(s: string): string {
  return s
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

export async function extractDocumentText(file: File): Promise<string> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.docx')) {
    const buf = await file.arrayBuffer();
    const res = await mammoth.extractRawText({ arrayBuffer: buf });
    return res.value.trim();
  }
  if (lower.endsWith('.pdf')) {
    const buf = await file.arrayBuffer();
    return await extractTextFromPdfBuffer(buf);
  }
  return (await file.text()).trim();
}

export async function runBatchImport(
  files: FileList | File[],
  options: {
    canvasWidth: number;
    canvasHeight: number;
    imageMode?: 'raster' | 'trace-svg';
    skipDuplicates?: boolean;
    onProgress?: (prog: BatchImportProgress) => void;
  }
): Promise<BatchImportProgress> {
  const fileArr = Array.from(files);
  const progress: BatchImportProgress = {
    total: fileArr.length,
    completed: 0,
    currentFile: '',
    duplicatesSkipped: 0,
    errors: 0,
    results: [],
  };

  for (const file of fileArr) {
    progress.currentFile = file.name;
    options.onProgress?.({ ...progress, results: [...progress.results] });

    const cat = classifyFileExtension(file.name);
    if (cat === 'unknown') {
      progress.errors++;
      progress.results.push({
        fileName: file.name,
        category: cat,
        status: 'error',
        message: 'Unsupported file format',
      });
      progress.completed++;
      options.onProgress?.({ ...progress, results: [...progress.results] });
      continue;
    }

    try {
      const buf = await file.arrayBuffer();
      if (buf.byteLength === 0) throw new Error('Empty file');

      const hash = await computeFileSha256(buf);
      if (options.skipDuplicates !== false) {
        const prevName = await storageEngine.hasImportedHash(hash);
        if (prevName) {
          progress.duplicatesSkipped++;
          progress.results.push({
            fileName: file.name,
            category: cat,
            status: 'duplicate',
            message: `Duplicate of previously imported "${prevName}"`,
          });
          progress.completed++;
          options.onProgress?.({ ...progress, results: [...progress.results] });
          continue;
        }
      }

      if (cat === 'svg') {
        const text = new TextDecoder().decode(buf);
        const parsed = parseSvgMarkupToPaths(text);
        if (parsed.paths.length === 0) throw new Error('No drawable SVG paths found');
        const w = Math.min(options.canvasWidth * 0.42, 420);
        const h = w * (parsed.viewBox.height / (parsed.viewBox.width || 1));
        await storageEngine.recordImportedHash(hash, file.name);
        progress.results.push({
          fileName: file.name,
          category: 'svg',
          status: 'imported',
          message: `Imported SVG (${parsed.paths.length} vector paths)`,
          elementDraft: {
            kind: 'svg',
            name: file.name.replace(/\.svg$/i, ''),
            x: Math.round((options.canvasWidth - w) / 2),
            y: Math.round((options.canvasHeight - h) / 2),
            width: Math.round(w),
            height: Math.round(h),
            rotation: 0,
            opacity: 1,
            startTime: 0.3,
            drawDuration: 2.5,
            holdDuration: 4,
            eraseDuration: 0,
            toolStyle: 'black-marker',
            handStyle: 'right-marker-hand',
            drawDirection: 'normal',
            strokeColor: '#0f172a',
            fillColor: 'none',
            strokeWidth: 2.5,
            roughness: 0,
            svgViewBox: parsed.viewBox,
            paths: parsed.paths.slice(0, 220),
          },
        });
      } else if (cat === 'image') {
        const dataUrl = await blobToDataUrl(new Blob([buf], { type: file.type || 'image/png' }));
        const bmp = await createImageBitmap(new Blob([buf]));
        const w = Math.min(options.canvasWidth * 0.45, 440);
        const h = Math.round(w * (bmp.height / (bmp.width || 1)));
        let elementDraft: ImportedResultItem['elementDraft'];

        if (options.imageMode === 'trace-svg') {
          const off = document.createElement('canvas');
          off.width = Math.min(320, bmp.width);
          off.height = Math.max(1, Math.round((bmp.height / (bmp.width || 1)) * off.width));
          const octx = off.getContext('2d');
          octx?.drawImage(bmp, 0, 0, off.width, off.height);
          const imgData = octx?.getImageData(0, 0, off.width, off.height);
          const traced = imgData ? traceImageDataToPaths(imgData, 180, 62) : { viewBox: { width: 100, height: 100 }, paths: [] };
          elementDraft = {
            kind: 'svg',
            name: `Traced: ${file.name}`,
            x: Math.round((options.canvasWidth - w) / 2),
            y: Math.round((options.canvasHeight - h) / 2),
            width: Math.round(w),
            height: Math.round(h),
            rotation: 0,
            opacity: 1,
            startTime: 0.3,
            drawDuration: 3.0,
            holdDuration: 4,
            eraseDuration: 0,
            toolStyle: 'black-marker',
            handStyle: 'right-marker-hand',
            drawDirection: 'normal',
            strokeColor: '#0f172a',
            fillColor: 'none',
            strokeWidth: 2,
            roughness: 0,
            svgViewBox: traced.viewBox,
            paths: traced.paths,
          };
        } else {
          elementDraft = {
            kind: 'raster',
            name: file.name,
            x: Math.round((options.canvasWidth - w) / 2),
            y: Math.round((options.canvasHeight - h) / 2),
            width: Math.round(w),
            height: Math.round(h),
            rotation: 0,
            opacity: 1,
            startTime: 0.2,
            drawDuration: 1.5,
            holdDuration: 4,
            eraseDuration: 0,
            toolStyle: 'black-marker',
            handStyle: 'right-marker-hand',
            drawDirection: 'normal',
            strokeColor: '#0f172a',
            fillColor: 'none',
            strokeWidth: 2,
            roughness: 0,
            rasterDataUrl: dataUrl,
          };
        }
        bmp.close?.();
        await storageEngine.recordImportedHash(hash, file.name);
        progress.results.push({
          fileName: file.name,
          category: 'image',
          status: 'imported',
          message: `Imported ${file.name}`,
          elementDraft,
        });
      } else if (cat === 'audio') {
        const dataUrl = await blobToDataUrl(new Blob([buf], { type: file.type || 'audio/mpeg' }));
        let dur = 4.0;
        let waveform = new Array(48).fill(0.35);
        if (typeof AudioContext !== 'undefined') {
          try {
            const ctx = new AudioContext();
            const decoded = await ctx.decodeAudioData(buf.slice(0));
            dur = Number(decoded.duration.toFixed(2));
            waveform = computeWaveformPeaks(decoded.getChannelData(0), 48);
            await ctx.close();
          } catch {
            // fallback duration
          }
        }
        await storageEngine.recordImportedHash(hash, file.name);
        progress.results.push({
          fileName: file.name,
          category: 'audio',
          status: 'imported',
          message: `Imported audio (${dur}s)`,
          audioClip: {
            id: `imp-aud-${Date.now()}-${Math.floor(Math.random() * 999)}`,
            track: 'music',
            name: file.name.slice(0, 32),
            startTime: 0,
            duration: dur,
            trimStart: 0,
            trimEnd: dur,
            volume: 0.85,
            fadeIn: 0.15,
            fadeOut: 0.25,
            sourceType: 'upload',
            dataUrl,
            waveform,
          },
        });
      } else if (cat === 'video') {
        const poster = await extractVideoPoster(new Blob([buf], { type: file.type || 'video/mp4' }));
        await storageEngine.recordImportedHash(hash, file.name);
        const w = Math.min(options.canvasWidth * 0.45, 440);
        const h = Math.round(w * (poster.height / (poster.width || 1)));
        progress.results.push({
          fileName: file.name,
          category: 'video',
          status: 'imported',
          message: `Imported video reference (${poster.duration.toFixed(1)}s, ${poster.width}×${poster.height})`,
          videoPoster: poster,
          elementDraft: {
            kind: 'raster',
            name: `Video Frame: ${file.name}`,
            x: Math.round((options.canvasWidth - w) / 2),
            y: Math.round((options.canvasHeight - h) / 2),
            width: Math.round(w),
            height: Math.round(h),
            rotation: 0,
            opacity: 1,
            startTime: 0.2,
            drawDuration: 1.5,
            holdDuration: Math.min(10, poster.duration || 4),
            eraseDuration: 0,
            toolStyle: 'black-marker',
            handStyle: 'none',
            drawDirection: 'normal',
            strokeColor: '#0f172a',
            fillColor: 'none',
            strokeWidth: 2,
            roughness: 0,
            rasterDataUrl: poster.dataUrl,
          },
        });
      } else if (cat === 'document') {
        const text = await extractDocumentText(file);
        await storageEngine.recordImportedHash(hash, file.name);
        progress.results.push({
          fileName: file.name,
          category: 'document',
          status: 'imported',
          message: `Extracted ${text.length} chars from ${file.name}`,
          scriptText: text,
        });
      } else if (cat === 'font') {
        const name = file.name.replace(/\.(ttf|otf|woff2?)$/i, '');
        const info = await registerCustomFont(name, buf);
        await storageEngine.saveCustomFontBytes(info.id, info.name, buf);
        await storageEngine.recordImportedHash(hash, file.name);
        progress.results.push({
          fileName: file.name,
          category: 'font',
          status: 'imported',
          message: `Installed font "${info.name}"`,
          fontName: info.name,
        });
      } else if (cat === 'project') {
        const proj = await storageEngine.importProjectFile(file);
        await storageEngine.saveProject(proj);
        progress.results.push({
          fileName: file.name,
          category: 'project',
          status: 'imported',
          message: `Imported project "${proj.title}"`,
          project: proj,
        });
      }
    } catch (err) {
      progress.errors++;
      progress.results.push({
        fileName: file.name,
        category: cat,
        status: 'error',
        message: err instanceof Error ? err.message : 'Import failed',
      });
    }

    progress.completed++;
    options.onProgress?.({ ...progress, results: [...progress.results] });
  }

  return progress;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function extractVideoPoster(
  blob: Blob
): Promise<{ dataUrl: string; duration: number; width: number; height: number }> {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return { dataUrl: '', duration: 4, width: 640, height: 360 };
  }
  const url = URL.createObjectURL(blob);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.src = url;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Video metadata timeout')), 4000);
      video.onloadeddata = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Codec not directly playable in browser preview; metadata imported'));
      };
    });
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(640, vw);
    canvas.height = Math.round(canvas.width * (vh / vw));
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
    return {
      dataUrl: canvas.toDataURL('image/png'),
      duration: Number.isFinite(video.duration) ? video.duration : 4,
      width: vw,
      height: vh,
    };
  } catch {
    // Graceful placeholder frame if MKV/AVI codec isn't natively decoded by browser tag
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 270;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, 480, 270);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Video Clip Reference', 240, 140);
    }
    return { dataUrl: c.toDataURL('image/png'), duration: 5, width: 480, height: 270 };
  } finally {
    URL.revokeObjectURL(url);
  }
}
