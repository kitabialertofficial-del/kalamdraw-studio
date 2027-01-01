import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FileJson,
  FileText,
  Film,
  FolderKanban,
  Home,
  Keyboard,
  Layers,
  Menu,
  Mic,
  PenTool,
  PlusSquare,
  Save,
  ScanSearch,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import {
  analyzeScript,
  generateStoryboardFromScript,
  generateStoryboardFromVoiceover,
  type ScriptAnalysisReport,
} from '../services/scriptAutomation';
import { runProjectQualityAudit } from '../services/qualityControl';
import { computeWaveformPeaks, synthesizeOfflineNarrationWav } from '../services/voiceStudio';
import type { QcIssue, StudioScreen } from '../types/studio';

interface StudioAppHeaderProps {
  onOpenSearch: () => void;
  onOpenShortcuts: () => void;
}

const WORKFLOW_ITEMS: Array<{
  id: StudioScreen;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}> = [
  {
    id: 'script',
    label: '1. Script Studio',
    desc: 'Focused script-only workspace',
    icon: FileText,
    accent: 'text-sky-400',
  },
  {
    id: 'editor',
    label: '2. Whiteboard Canvas',
    desc: 'Video preview, timeline & draw tools',
    icon: PenTool,
    accent: 'text-emerald-400',
  },
  {
    id: 'voice',
    label: '3. Voice Studio',
    desc: 'Hindi/English TTS, mic & music',
    icon: Mic,
    accent: 'text-rose-400',
  },
  {
    id: 'assets',
    label: '4. Assets & Download',
    desc: 'Vectors, favorites & batch import',
    icon: Layers,
    accent: 'text-amber-400',
  },
  {
    id: 'export',
    label: '5. Export & QC',
    desc: 'MP4/WebM render & quality audit',
    icon: Film,
    accent: 'text-indigo-400',
  },
];

export const StudioAppHeader: React.FC<StudioAppHeaderProps> = ({
  onOpenSearch,
  onOpenShortcuts,
}) => {
  const {
    screen,
    currentProject,
    setScreen,
    createNewProject,
    updateCurrentProject,
    setActiveScene,
    setPlayhead,
    saveNow,
    settings,
    showToast,
  } = useStudioStore();

  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);

  // Analysis state
  const [analysisScriptText, setAnalysisScriptText] = useState('');
  const [analysisReport, setAnalysisReport] = useState<ScriptAnalysisReport | null>(null);
  const [qcIssues, setQcIssues] = useState<QcIssue[]>([]);

  // Generate modal state
  const [genMode, setGenMode] = useState<'script' | 'voiceover'>('script');
  const [genScript, setGenScript] = useState(
    'शिक्षा और किताबें हमारे जीवन की सबसे बड़ी शक्ति हैं।\nएक अच्छा विचार बल्ब की तरह अंधेरे में रोशनी दिखाता है।'
  );
  const [voTranscript, setVoTranscript] = useState('');
  const [voUploaded, setVoUploaded] = useState<{
    name: string;
    duration: number;
    dataUrl: string;
    waveform: number[];
  } | null>(null);
  const [genBusy, setGenBusy] = useState(false);

  const headerRef = useRef<HTMLElement | null>(null);

  // Close dropdowns on outside click or screen change
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setLeftOpen(false);
        setRightOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    setLeftOpen(false);
    setRightOpen(false);
  }, [screen]);

  useEffect(() => {
    setGenScript(currentProject?.scriptSource ?? '');
    setVoTranscript('');
    setVoUploaded(null);
    setAnalysisScriptText('');
    setAnalysisReport(null);
    setQcIssues([]);
  }, [currentProject?.id]);

  const openAnalysis = async () => {
    const src =
      currentProject?.scriptSource ||
      currentProject?.scenes.map((s) => s.narrationText).filter(Boolean).join('\n') ||
      '';
    setAnalysisScriptText(src);
    setAnalysisReport(analyzeScript(src));
    setAnalysisOpen(true);
    if (currentProject) {
      const issues = await runProjectQualityAudit(currentProject);
      setQcIssues(issues);
    }
  };

  const openGenerateModal = () => {
    setGenScript(currentProject?.scriptSource ?? '');
    setVoTranscript('');
    setGenerateOpen(true);
  };

  const handleExportProjectJson = () => {
    if (!currentProject) {
      showToast('No active project to export');
      return;
    }
    const blob = new Blob([JSON.stringify(currentProject, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${currentProject.title.replace(/[^a-z0-9]/gi, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported project JSON');
    setLeftOpen(false);
  };

  const handleRunGenerateFromScript = async () => {
    if (!genScript.trim()) return;
    setGenBusy(true);
    try {
      let proj = currentProject;
      if (!proj) {
        proj = await createNewProject({
          title: 'Whiteboard Story Video',
          language: 'bilingual',
          aspectRatio: '16:9',
        });
      }
      const res = await generateStoryboardFromScript(proj, genScript, {
        backgroundType: 'whiteboard',
        generateVoiceover: true,
        localLlmEndpoint: settings.localLlmEndpoint,
      });
      updateCurrentProject((p) => ({
        ...p,
        scriptSource: genScript,
        scenes: res.scenes,
        subtitles: res.subtitles,
        audioClips: [...p.audioClips.filter((c) => c.track !== 'voice'), ...res.audioClips],
      }));
      if (res.scenes[0]) setActiveScene(res.scenes[0].id);
      setPlayhead(0);
      showToast(`Generated ${res.scenes.length} animated scenes from script!`);
      setGenerateOpen(false);
    } finally {
      setGenBusy(false);
    }
  };

  const handleUploadVoiceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const blobUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(new Blob([buf], { type: file.type || 'audio/mpeg' }));
    });
    let duration = 6.0;
    let waveform = new Array(48).fill(0.4);
    if (typeof AudioContext !== 'undefined') {
      try {
        const ctx = new AudioContext();
        const decoded = await ctx.decodeAudioData(buf.slice(0));
        duration = Number(decoded.duration.toFixed(2));
        waveform = computeWaveformPeaks(decoded.getChannelData(0), 48);
        await ctx.close();
      } catch {
        // fallback duration
      }
    }
    setVoUploaded({ name: file.name, duration, dataUrl: blobUrl, waveform });
    showToast(`Loaded voiceover "${file.name}" (${duration}s)`);
  };

  const handleRunGenerateFromVoiceover = async () => {
    setGenBusy(true);
    try {
      let proj = currentProject;
      if (!proj) {
        proj = await createNewProject({
          title: 'Voiceover Whiteboard Video',
          language: 'bilingual',
          aspectRatio: '16:9',
        });
      }

      let clipToUse = voUploaded;
      if (!clipToUse) {
        const textHint =
          voTranscript.trim() || 'शिक्षा और विचार से हमारा भविष्य उज्ज्वल बनता है।';
        const lang: 'hi' | 'en' = /[\u0900-\u097F]/.test(textHint) ? 'hi' : 'en';
        const synth = await synthesizeOfflineNarrationWav(textHint, {
          language: lang,
          piperEndpoint: settings.localPiperEndpoint,
        });
        clipToUse = {
          name: `${lang.toUpperCase()} Voiceover`,
          duration: synth.duration,
          dataUrl: synth.dataUrl,
          waveform: synth.waveform,
        };
      }

      const res = await generateStoryboardFromVoiceover(proj, clipToUse, {
        transcriptHint: voTranscript,
        backgroundType: 'whiteboard',
      });

      updateCurrentProject((p) => ({
        ...p,
        scriptSource: voTranscript || p.scriptSource,
        scenes: res.scenes,
        subtitles: res.subtitles,
        audioClips: [...p.audioClips.filter((c) => c.track !== 'voice'), ...res.audioClips],
      }));
      if (res.scenes[0]) setActiveScene(res.scenes[0].id);
      setPlayhead(0);
      showToast(`Generated ${res.scenes.length} voiceover-synced whiteboard scenes!`);
      setGenerateOpen(false);
    } finally {
      setGenBusy(false);
    }
  };

  const currentWorkflowLabel =
    WORKFLOW_ITEMS.find((w) => w.id === screen)?.label.replace(/^\d+\.\s*/, '') || 'Workflow';

  return (
    <>
      <header
        ref={headerRef}
        aria-label="Studio Header"
        className="relative flex items-center justify-between gap-1 sm:gap-3 px-2 sm:px-4 py-1.5 sm:py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--fg-primary)] safe-pt shrink-0 z-40"
      >
        {/* LEFT SIDE: Export & All Options Dropdown */}
        <div className="relative flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setLeftOpen((v) => !v);
              setRightOpen(false);
            }}
            aria-haspopup="menu"
            aria-expanded={leftOpen}
            aria-label="Export and All Options Menu"
            className="inline-flex items-center gap-1 min-h-[36px] px-2 sm:px-3 rounded-xl bg-[var(--bg-elevated)] hover:bg-slate-700/50 border border-[var(--border-subtle)] text-[11px] sm:text-xs font-semibold cursor-pointer transition-colors"
          >
            <Menu className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Export &amp; Menu</span>
            <span className="sm:hidden">Export</span>
            <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5 opacity-75" aria-hidden="true" />
          </button>

          {leftOpen && (
            <div
              role="menu"
              aria-label="Export and Studio Options"
              className="absolute left-0 top-full mt-1.5 w-64 rounded-2xl border border-white/15 bg-[#161a24] text-slate-100 shadow-2xl p-1.5 z-50"
            >
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-sky-400">
                Export &amp; Save
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => setScreen('export')}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-sky-500/20 text-xs font-semibold text-left cursor-pointer"
              >
                <Download className="w-4 h-4 text-sky-400" />
                <span>Export Video (MP4 / WebM)</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={handleExportProjectJson}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 text-xs font-medium text-left cursor-pointer"
              >
                <FileJson className="w-4 h-4 text-emerald-400" />
                <span>Export Project JSON</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  void saveNow();
                  setLeftOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 text-xs font-medium text-left cursor-pointer"
              >
                <Save className="w-4 h-4 text-amber-400" />
                <span>Save Offline Snapshot</span>
              </button>

              <div className="my-1 border-t border-white/10" />
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                All Studio Options
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => setScreen('home')}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 text-xs font-medium text-left cursor-pointer"
              >
                <Home className="w-4 h-4 text-slate-300" />
                <span>Home Preview Studio</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => setScreen('new-project')}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 text-xs font-medium text-left cursor-pointer"
              >
                <PlusSquare className="w-4 h-4 text-sky-400" />
                <span>New Project</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => setScreen('timeline')}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 text-xs font-medium text-left cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4 text-violet-400" />
                <span>Timeline Editor</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => setScreen('projects')}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 text-xs font-medium text-left cursor-pointer"
              >
                <FolderKanban className="w-4 h-4 text-cyan-400" />
                <span>Project Manager</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setLeftOpen(false);
                  onOpenSearch();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 text-xs font-medium text-left cursor-pointer"
              >
                <Search className="w-4 h-4 text-slate-300" />
                <span>Global Search (Ctrl+K)</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setLeftOpen(false);
                  onOpenShortcuts();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 text-xs font-medium text-left cursor-pointer"
              >
                <Keyboard className="w-4 h-4 text-slate-300" />
                <span>Keyboard Shortcuts (?)</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => setScreen('settings')}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/10 text-xs font-medium text-left cursor-pointer"
              >
                <Settings className="w-4 h-4 text-slate-300" />
                <span>Settings &amp; Themes</span>
              </button>
            </div>
          )}
        </div>

        {/* CENTER: Analysis & Generate Options */}
        <div
          className="flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 shrink-0"
          role="group"
          aria-label="Center Analysis and Generate Actions"
        >
          <button
            type="button"
            onClick={() => void openAnalysis()}
            aria-label="Script and Project Analysis"
            className="inline-flex items-center gap-1 min-h-[36px] px-2 sm:px-3.5 rounded-xl bg-[var(--bg-elevated)] hover:bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] sm:text-xs font-bold cursor-pointer transition-colors"
          >
            <ScanSearch className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 hidden sm:inline" aria-hidden="true" />
            <span>Analysis</span>
          </button>

          <button
            type="button"
            onClick={openGenerateModal}
            aria-label="Generate Whiteboard Video"
            className="inline-flex items-center gap-1 min-h-[36px] px-2.5 sm:px-3.5 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-500 hover:from-sky-400 hover:to-cyan-400 text-slate-950 text-[11px] sm:text-xs font-bold shadow-md shadow-sky-500/20 cursor-pointer transition-all"
          >
            <Wand2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 hidden sm:inline" aria-hidden="true" />
            <span>Generate</span>
          </button>
        </div>

        {/* RIGHT SIDE: Studio Workflow Dropdown */}
        <div className="relative flex items-center shrink-0">
          <button
            type="button"
            onClick={() => {
              setRightOpen((v) => !v);
              setLeftOpen(false);
            }}
            aria-haspopup="menu"
            aria-expanded={rightOpen}
            aria-label="Studio Workflow Dropdown"
            className="inline-flex items-center gap-1 min-h-[36px] px-2 sm:px-3 rounded-xl bg-[var(--bg-elevated)] hover:bg-slate-700/50 border border-sky-500/40 text-[11px] sm:text-xs font-semibold cursor-pointer transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">Studio Workflow:</span>
            <span className="sm:hidden text-sky-400 font-bold">Workflow</span>
            <span className="hidden sm:inline text-sky-400 font-bold truncate">
              {currentWorkflowLabel}
            </span>
            <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5 opacity-75 shrink-0" aria-hidden="true" />
          </button>

          {rightOpen && (
            <div
              role="menu"
              aria-label="Studio Workflow Options"
              className="absolute right-0 top-full mt-1.5 w-72 rounded-2xl border border-white/15 bg-[#161a24] text-slate-100 shadow-2xl p-1.5 z-50"
            >
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-sky-400">
                Studio Workflow
              </div>
              {WORKFLOW_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = screen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    onClick={() => setScreen(item.id)}
                    className={`w-full flex items-start gap-2.5 px-2.5 py-2 rounded-xl text-left cursor-pointer transition-colors ${
                      active ? 'bg-sky-500/20 border border-sky-500/40' : 'hover:bg-white/10'
                    }`}
                  >
                    <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${item.accent}`} aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-100">{item.label}</div>
                      <div className="text-[11px] text-slate-400">{item.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      {/* ANALYSIS MODAL */}
      {analysisOpen && (
        <dialog
          open
          closedby="any"
          onClose={() => setAnalysisOpen(false)}
          aria-label="Script and Project Analysis"
          className="fixed inset-0 m-auto max-w-2xl w-[94vw] max-h-[85dvh] overflow-y-auto rounded-2xl border border-white/15 bg-[#151923] text-slate-100 p-5 shadow-2xl z-50 backdrop:bg-black/75"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-bold text-base flex items-center gap-2">
              <ScanSearch className="w-5 h-5 text-amber-400" />
              <span>Script &amp; Studio Analysis</span>
            </h2>
            <button
              type="button"
              onClick={() => setAnalysisOpen(false)}
              aria-label="Close Analysis"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <textarea
            rows={3}
            value={analysisScriptText}
            onChange={(e) => {
              setAnalysisScriptText(e.target.value);
              setAnalysisReport(analyzeScript(e.target.value));
            }}
            placeholder="Paste script to inspect beats, visual concepts & timing..."
            className="w-full rounded-xl border border-white/15 bg-[#0c0f16] p-3 text-sm mb-3"
          />

          {analysisReport && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-4 gap-2">
                <div className="rounded-xl bg-[#0e1118] p-2.5 border border-white/10">
                  <div className="text-slate-400 text-[10px]">LANGUAGE</div>
                  <div className="font-bold uppercase text-sky-400">{analysisReport.language}</div>
                </div>
                <div className="rounded-xl bg-[#0e1118] p-2.5 border border-white/10">
                  <div className="text-slate-400 text-[10px]">WORDS</div>
                  <div className="font-bold">{analysisReport.wordCount}</div>
                </div>
                <div className="rounded-xl bg-[#0e1118] p-2.5 border border-white/10">
                  <div className="text-slate-400 text-[10px]">SCENES</div>
                  <div className="font-bold text-emerald-400">{analysisReport.beatCount}</div>
                </div>
                <div className="rounded-xl bg-[#0e1118] p-2.5 border border-white/10">
                  <div className="text-slate-400 text-[10px]">EST. TIME</div>
                  <div className="font-bold text-amber-400">{analysisReport.totalEstimatedSec}s</div>
                </div>
              </div>

              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {analysisReport.beats.map((b) => (
                  <div
                    key={b.index}
                    className="rounded-xl border border-white/10 bg-[#0e1118] p-2.5 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="text-sky-400 font-bold">
                        Beat {b.index + 1} • Visual Concept: &ldquo;{b.concept}&rdquo;
                      </span>
                      <p className="text-slate-300 mt-0.5">{b.text}</p>
                    </div>
                    <span className="shrink-0 font-mono text-amber-400">{b.estimatedSec}s</span>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0e1118] p-3">
                <div className="font-bold text-[11px] text-slate-300 mb-1">
                  Project Pre-Flight QC Status ({qcIssues.length} items)
                </div>
                {qcIssues.length === 0 ? (
                  <p className="text-emerald-400">All fonts, SVG vectors, frames &amp; audio levels look clean.</p>
                ) : (
                  <ul className="space-y-0.5 text-amber-300">
                    {qcIssues.slice(0, 4).map((q) => (
                      <li key={q.id}>• [{q.severity}] {q.message}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAnalysisOpen(false);
                    setScreen('script');
                  }}
                  className="rounded-xl bg-sky-500 text-slate-950 px-4 py-2 font-bold cursor-pointer"
                >
                  Open Script Studio →
                </button>
              </div>
            </div>
          )}
        </dialog>
      )}

      {/* GENERATE WHITEBOARD VIDEO MODAL */}
      {generateOpen && (
        <dialog
          open
          closedby="any"
          onClose={() => setGenerateOpen(false)}
          aria-label="Generate Whiteboard Video"
          className="fixed inset-0 m-auto max-w-xl w-[94vw] max-h-[86dvh] overflow-y-auto rounded-2xl border border-white/15 bg-[#151923] text-slate-100 p-5 shadow-2xl z-50 backdrop:bg-black/75"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-bold text-base flex items-center gap-2">
              <Wand2 className="w-5 h-5 text-sky-400" />
              <span>Generate Whiteboard Video</span>
            </h2>
            <button
              type="button"
              onClick={() => setGenerateOpen(false)}
              aria-label="Close Generate Modal"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex gap-1.5 bg-[#0c0f16] p-1 rounded-xl mb-4 text-xs font-bold">
            <button
              type="button"
              onClick={() => setGenMode('script')}
              className={`flex-1 py-2 rounded-lg cursor-pointer ${
                genMode === 'script' ? 'bg-sky-500 text-slate-950' : 'text-slate-300'
              }`}
            >
              Script से Video (Text)
            </button>
            <button
              type="button"
              onClick={() => setGenMode('voiceover')}
              className={`flex-1 py-2 rounded-lg cursor-pointer ${
                genMode === 'voiceover' ? 'bg-rose-500 text-white' : 'text-slate-300'
              }`}
            >
              Voiceover से Video (Audio)
            </button>
          </div>

          {genMode === 'script' ? (
            <div className="space-y-3 text-xs">
              <textarea
                rows={5}
                value={genScript}
                onChange={(e) => setGenScript(e.target.value)}
                placeholder="Type Hindi or English script..."
                className="w-full rounded-xl border border-white/15 bg-[#0c0f16] p-3 text-sm"
              />
              <button
                type="button"
                disabled={genBusy || !genScript.trim()}
                onClick={() => void handleRunGenerateFromScript()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 py-2.5 text-sm font-bold cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>{genBusy ? 'Generating...' : 'Generate Script Video & Preview'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-white/25 bg-[#0c0f16] p-4 cursor-pointer hover:border-rose-400">
                <Upload className="w-4 h-4 text-rose-400" />
                <span className="font-semibold">
                  {voUploaded
                    ? `Loaded: ${voUploaded.name} (${voUploaded.duration}s)`
                    : 'Upload Voiceover Audio (MP3 / WAV / OGG / M4A)'}
                </span>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleUploadVoiceFile}
                  className="hidden"
                />
              </label>

              <textarea
                rows={3}
                value={voTranscript}
                onChange={(e) => setVoTranscript(e.target.value)}
                placeholder="Optional: paste voiceover transcript/topics for matched illustrations (leave blank to auto-synthesize or auto-split by pauses)..."
                className="w-full rounded-xl border border-white/15 bg-[#0c0f16] p-3 text-sm"
              />

              <button
                type="button"
                disabled={genBusy}
                onClick={() => void handleRunGenerateFromVoiceover()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-white py-2.5 text-sm font-bold cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                <span>{genBusy ? 'Syncing Scenes...' : 'Generate Video from Voiceover'}</span>
              </button>
            </div>
          )}
        </dialog>
      )}
    </>
  );
};
