# KalamDraw Studio — Zero-Cost AI Whiteboard Animation Studio

**KalamDraw Studio** is a 100% free, open-source, offline-first AI Whiteboard Animation Studio built with React, TypeScript, Vite, Tailwind CSS, Zustand, Rough.js, Paper.js, SVG.js, GSAP, SQLite/IndexedDB, WebCodecs, and Capacitor Native Android (`MediaCodec` + `MediaMuxer` Foreground Service).

---

## Core Guarantees
- **Absolute Zero Cost**: Zero paid APIs, zero subscriptions, zero API keys required, zero ad SDKs, zero watermarks.
- **Offline-First**: Bundled Hindi (Devanagari) & English handwriting fonts (`Kalam`, `Noto Sans Devanagari`, `Tiro Devanagari Hindi`, `Yatra One`, `Patrick Hand`, `Caveat`, `Architects Daughter`), SQLite + IndexedDB project storage, local procedural SVG engine, and offline WAV synthesis work with Wi-Fi / mobile data disabled.
- **True Android Background Rendering**: Uses a native Kotlin `ForegroundService` (`RenderForegroundService`) powered by `MediaCodec` (H.264 + AAC) and `MediaMuxer` so rendering continues when you minimize the app and open WhatsApp, Chrome, or YouTube, with a persistent progress notification, Pause/Resume/Cancel controls, and battery/thermal/storage monitoring.

---

## Architecture Overview

| Layer | Technologies |
|---|---|
| Frontend Studio UI | React 19, TypeScript, Vite, Tailwind CSS v4, Zustand, Lucide Icons |
| Graphics & Vector Engine | HTML5 Canvas, SVG, Rough.js, Paper.js (`PaperScope`), SVG.js, Custom SVG Path Flattener & Sobel Edge Photo Tracer |
| Text & Shaping | Bundled Fontsource SIL OFL fonts (`Kalam`, `Noto Sans Devanagari`), `Intl.Segmenter` Akshara/matra-safe clusterer, Android `StaticLayout` (Minikin/HarfBuzz) |
| Animation Engine | GSAP, Web Animations API, Custom Progressive SVG Stroke Engine (`PathMeasure` / `flattenSvgPath`) + Illustrated Left/Right Hand & Stylus Overlay |
| Audio & Voice Studio | Web Audio API, `OfflineAudioContext` mixer, Offline Phoneme/Formant WAV Synthesizer, Mic Recording, CC0 SFX & Music loops, Optional Local Piper TTS & Web Speech preview |
| Video Export (Desktop/Web) | WebCodecs (`VideoEncoder` H.264/VP8 + `AudioEncoder` AAC) + `mp4-muxer` / `webm-muxer`, `MediaRecorder` fallback, PNG Sequence ZIP, Animated SVG, `.kalam.zip` |
| Native Android Background Engine | Capacitor 8 + Kotlin `RenderForegroundService`, `RenderQueueDb` (SQLite), `SvgPathParser`, `NativeSceneRenderer`, `AudioWavMixer`, `MediaCodec`, `MediaMuxer` |
| Storage | `sql.js` (SQLite WASM) persisted in IndexedDB + Capacitor `Filesystem` atomic backups |

---

## Build & Installation Guide

### Prerequisites
- **Node.js 22+** & `npm`
- **Java JDK 17 or 21** (`JAVA_HOME`)
- **Android SDK** (`ANDROID_HOME`, Platform 34–36, Build Tools 34/35) for APK builds

### 1. Install Dependencies
```bash
npm install
```

### 2. Run Desktop / Web Studio
```bash
npm run dev
```
Build production web bundle:
```bash
npm run build
```

### 3. Run Automated Tests
```bash
npm test
```

### 4. Build Installable Android APK
```bash
npm run cap:sync
cd android
./gradlew assembleDebug
```
The compiled APK is output to:
`android/app/build/outputs/apk/debug/app-debug.apk`

Install onto a connected Android device via ADB:
```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

---

## Android Background Execution & Known Limitations
1. **Continuing in Background**: When you start an MP4 export on Android and press Home or switch to WhatsApp, Chrome, or YouTube, `RenderForegroundService` stays active with a persistent progress notification (`Pause` / `Cancel` actions included) and writes the final `.mp4` to `Movies/KalamDraw/`.
2. **OS Termination Boundaries**: Like all Android apps, rendering **cannot** continue if the user manually executes **Force Stop** in Android Settings, powers off the device, or if extreme OEM battery killers terminate background processes while battery optimization is enforced (an in-app button helps whitelist KalamDraw Studio).
3. **Offline TTS Quality**: Built-in offline synthesis uses lightweight syllable/formant WAV cadence so timeline sync and MP4 muxing always work with zero binaries. For natural neural Hindi/English speech offline, connect a locally hosted open-source **Piper TTS** server URL in Settings or use Android's built-in system TTS preview.
4. **Desktop Browser Formats**: WebCodecs H.264 MP4 export requires Chromium/Chrome/Edge (or Electron); browsers without H.264 WebCodecs fall back automatically to VP8 WebM or `MediaRecorder`.
