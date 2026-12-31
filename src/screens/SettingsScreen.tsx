import React, { useEffect, useState } from 'react';
import { HardDrive, Lock, Scale, Trash2, Upload } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { storageEngine } from '../services/storage';
import { BUNDLED_FONTS, registerCustomFont } from '../services/fonts';
import type { RenderQualityPreset, ResolutionPreset } from '../types/studio';

const OPEN_SOURCE_LICENSES = [
  { name: 'React & React DOM', license: 'MIT' },
  { name: 'Zustand', license: 'MIT' },
  { name: 'Rough.js', license: 'MIT' },
  { name: 'Paper.js', license: 'MIT' },
  { name: 'SVG.js', license: 'MIT' },
  { name: 'mp4-muxer & webm-muxer', license: 'MIT' },
  { name: 'sql.js (SQLite WASM)', license: 'MIT' },
  { name: 'JSZip', license: 'MIT / GPL-3.0-or-later (used under MIT)' },
  { name: 'Mammoth (.docx parser)', license: 'BSD-2-Clause' },
  { name: 'Lucide Icons', license: 'ISC' },
  { name: 'Capacitor & Android Plugins', license: 'MIT' },
  { name: 'Fontsource (Kalam, Noto Sans Devanagari, Patrick Hand, Caveat, Yatra One)', license: 'SIL OFL 1.1' },
  { name: 'GSAP', license: "Standard 'No Charge' License (Zero-Cost)" },
];

export const SettingsScreen: React.FC = () => {
  const { settings, updateSettings, showToast } = useStudioStore();
  const [stats, setStats] = useState({ projectCount: 0, cachedAssetCount: 0, estimatedMb: 0 });
  const [customFonts, setCustomFonts] = useState<string[]>([]);

  useEffect(() => {
    void storageEngine.getStorageStats().then(setStats);
  }, []);

  const handleInstallFont = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const name = file.name.replace(/\.(ttf|otf|woff2?)$/i, '');
      const info = await registerCustomFont(name, buf);
      await storageEngine.saveCustomFontBytes(info.id, info.name, buf);
      setCustomFonts((prev) => [...prev, info.name]);
      showToast(`Installed local font "${info.name}"`);
    } catch {
      showToast('Failed to load font file');
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-5 pb-24 space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Studio Settings &amp; Open-Source Info</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Zero paid tiers, zero telemetry, 100% local-first privacy.
        </p>
      </div>

      {/* Appearance & Language */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-5 space-y-4">
        <h2 className="font-semibold text-base">General &amp; Export Defaults</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-sm">
          <div>
            <label className="block text-xs font-semibold mb-1">UI Language</label>
            <select
              value={settings.language}
              onChange={(e) => void updateSettings({ language: e.target.value as 'en' | 'hi' })}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2"
            >
              <option value="en">English</option>
              <option value="hi">Hindi (हिन्दी)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Theme</label>
            <select
              value={settings.theme}
              onChange={(e) =>
                void updateSettings({ theme: e.target.value as 'system' | 'light' | 'dark' })
              }
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2"
            >
              <option value="system">System Default</option>
              <option value="light">Light Mode</option>
              <option value="dark">Dark Mode</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Default Resolution</label>
            <select
              value={settings.defaultResolution}
              onChange={(e) =>
                void updateSettings({ defaultResolution: e.target.value as ResolutionPreset })
              }
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2"
            >
              <option value="720p">720p</option>
              <option value="1080p">1080p</option>
              <option value="1440p">1440p</option>
              <option value="4k">4K</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Default Render Quality</label>
            <select
              value={settings.defaultQuality}
              onChange={(e) =>
                void updateSettings({ defaultQuality: e.target.value as RenderQualityPreset })
              }
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2"
            >
              <option value="fast">Fast (Low Memory)</option>
              <option value="balanced">Balanced</option>
              <option value="high">High Quality</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Preview Canvas Scale</label>
            <select
              value={settings.previewScale}
              onChange={(e) =>
                void updateSettings({
                  previewScale: e.target.value as 'auto' | '1.0' | '0.75' | '0.5',
                })
              }
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2"
            >
              <option value="auto">Auto (Mid-range Optimized)</option>
              <option value="1.0">100% Sharp</option>
              <option value="0.75">75% Balanced</option>
              <option value="0.5">50% Low-RAM</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">
              Battery Pause Threshold ({settings.batterySaverPauseThreshold}%)
            </label>
            <input
              type="range"
              min={5}
              max={30}
              value={settings.batterySaverPauseThreshold}
              onChange={(e) =>
                void updateSettings({ batterySaverPauseThreshold: Number(e.target.value) })
              }
              className="w-full"
            />
          </div>
        </div>
      </section>

      {/* Optional Local AI & Piper Voice Bridges (Zero Paid Keys) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-5 space-y-3">
        <h2 className="font-semibold text-base">Optional Local AI &amp; Voice Bridges (No API Keys)</h2>
        <p className="text-xs text-slate-500">
          Leave blank to use built-in offline engines. Optionally point to your own self-hosted local Ollama or Piper TTS server.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div>
            <label className="block text-xs font-semibold mb-1">Local Ollama URL (optional)</label>
            <input
              type="url"
              value={settings.localLlmEndpoint}
              onChange={(e) => void updateSettings({ localLlmEndpoint: e.target.value })}
              placeholder="http://127.0.0.1:11434"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Local Piper TTS URL (optional)</label>
            <input
              type="url"
              value={settings.localPiperEndpoint}
              onChange={(e) => void updateSettings({ localPiperEndpoint: e.target.value })}
              placeholder="http://127.0.0.1:5000"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-transparent px-3 py-2"
            />
          </div>
        </div>
      </section>

      {/* Fonts & Storage */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-4 space-y-3">
          <h2 className="font-semibold text-sm">Offline Fonts ({BUNDLED_FONTS.length + customFonts.length})</h2>
          <ul className="text-xs space-y-1 text-slate-600 dark:text-slate-300 max-h-36 overflow-y-auto">
            {BUNDLED_FONTS.map((f) => (
              <li key={f.id}>
                • {f.name} ({f.license})
              </li>
            ))}
            {customFonts.map((cf, i) => (
              <li key={i}>• {cf}</li>
            ))}
          </ul>
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-600 px-3 py-2 text-xs font-semibold cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
            <span>Install Local Font (.ttf / .otf)</span>
            <input type="file" accept=".ttf,.otf,.woff2" onChange={handleInstallFont} className="sr-only" />
          </label>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-4 space-y-3">
          <h2 className="font-semibold text-sm flex items-center gap-1.5">
            <HardDrive className="w-4 h-4 text-sky-600" aria-hidden="true" />
            <span>Storage &amp; Asset Cache</span>
          </h2>
          <div className="text-xs space-y-1 text-slate-600 dark:text-slate-300">
            <p>Saved Projects: {stats.projectCount}</p>
            <p>Cached Vectors: {stats.cachedAssetCount}</p>
            <p>Local Storage Used: {stats.estimatedMb} MB</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => {
                await storageEngine.clearAssetCache();
                setStats(await storageEngine.getStorageStats());
                showToast('Cleared cached online assets');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-700 px-3 py-2 text-xs font-semibold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Asset Cache</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const res = await storageEngine.cleanupTempData();
                showToast(`Cleaned up ${res.removedJobs} stale temp records`);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-600 px-3 py-2 text-xs font-semibold cursor-pointer"
            >
              <span>Clean Temp Files</span>
            </button>
          </div>
        </div>
      </section>

      {/* Privacy & Licenses */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-5 space-y-3">
        <div className="flex items-center gap-2 font-semibold text-sm">
          <Lock className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          <span>Privacy Guarantee</span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          All projects, scripts, voice recordings, and rendered videos stay on your device. KalamDraw Studio contains zero analytics, zero ad SDKs, and zero mandatory cloud accounts.
        </p>

        <div className="flex items-center gap-2 font-semibold text-sm pt-2">
          <Scale className="w-4 h-4 text-sky-600" aria-hidden="true" />
          <span>Open-Source Dependencies &amp; Licenses</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-600 dark:text-slate-300">
          {OPEN_SOURCE_LICENSES.map((item) => (
            <div key={item.name} className="flex justify-between gap-2 border-b border-slate-100 dark:border-slate-700/60 py-1">
              <span>{item.name}</span>
              <span className="font-mono text-slate-500">{item.license}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
