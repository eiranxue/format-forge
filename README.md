<div align="center">

<img src="./public/icons/icon.svg" alt="FormatForge Logo" width="96" height="96" />

# FormatForge

**A 100% client-side, zero-upload, offline-ready web Format Factory.**<br />
Convert images, video, audio, PDFs, structured data, and text directly in your browser using WebAssembly, Canvas, and pure TypeScript.

[**Try Live Demo →**](https://eiranxue.github.io/format-forge/)

English | [简体中文](./README.zh-CN.md)

<p>
  <a href="https://eiranxue.github.io/format-forge/"><img src="https://img.shields.io/badge/Live_Demo-GitHub_Pages-6366f1?style=for-the-badge&logo=githubpages&logoColor=white" alt="Live Demo" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-10b981?style=for-the-badge" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/React-19-61dafb?style=for-the-badge&logo=react&logoColor=0b0f19" alt="React 19" />
  <img src="https://img.shields.io/badge/Vite-6-646cff?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 6" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178c6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
  <img src="https://img.shields.io/badge/FFmpeg.wasm-0.12-007808?style=for-the-badge&logo=ffmpeg&logoColor=white" alt="FFmpeg.wasm" />
  <img src="https://img.shields.io/badge/PWA-Offline_Ready-8b5cf6?style=for-the-badge&logo=pwa&logoColor=white" alt="PWA Offline Ready" />
</p>

</div>

---

## Showcase

<p align="center">
  <img src="./docs/assets/hero-dark.png" alt="FormatForge dark hero workbench with drag-and-drop zone and quick presets" width="100%" />
</p>

| Batch Queue (Dark Mode) | Before / After Split Preview |
| :---: | :---: |
| <img src="./docs/assets/queue-converted-dark.png" alt="Converted batch queue showing savings badges and ZIP output" /> | <img src="./docs/assets/preview-split-dark.png" alt="Interactive Before/After split comparison slider inside Preview Modal" /> |

| Light Mode Workbench | Dual-Pane Data & Text Scratchpad |
| :---: | :---: |
| <img src="./docs/assets/workbench-light.png" alt="FormatForge batch workbench in crisp light mode" /> | <img src="./docs/assets/scratchpad-dark.png" alt="Dual-pane JSON to YAML Scratchpad converter" /> |

---

## Why FormatForge?

Most online converters upload your private photos, documents, and videos to unknown remote servers, impose file-size limits, or break without an internet connection.

**FormatForge runs every conversion inside your own browser.** Drop files, paste images or text with `Ctrl+V`, pick a quick preset, inspect results side-by-side, and export individually or as a batch ZIP — with **0 bytes of user data ever uploaded**.

---

## Supported Formats Matrix

| Category | Input Formats | Output Formats | Key Options & Actions |
| :--- | :--- | :--- | :--- |
| **Image** | PNG, JPG/JPEG/JFIF, WebP, AVIF, BMP, ICO, GIF, SVG/SVGZ, HEIC/HEIF | PNG, JPG, WebP, AVIF\*, BMP, ICO, PDF (batch combine) | Quality slider, **target file size auto-compression** (`100 KB / 200 KB / 500 KB / 1 MB / 2 MB` or custom KB via quality binary search + progressive downscale fallback), resize (px / %), aspect lock, rotate (0°/90°/180°/270°), flip H/V, background fill, EXIF inspection & stripping, multi-size ICO (16/32/48/256) |
| **Video** | MP4/M4V, WebM, MOV/QT, MKV, AVI, FLV, WMV, OGV | MP4 (H.264/AAC), WebM (VP8/Vorbis), MOV, MKV, GIF (Palette), plus direct audio extraction (MP3, WAV, FLAC, M4A, AAC, OGG) | CRF quality, resolution (`original`, `1080p`, `720p`, `480p`), FPS, mute audio, **lossless audio stream copy (`-c:a copy`)** with automatic safe transcode fallback, trim start/end, GIF width & FPS |
| **Audio** | MP3, WAV, FLAC, M4A, AAC, OGG/OGA/Opus, WMA, AIFF/AIF | MP3 (LAME), WAV (PCM S16LE), FLAC, M4A (AAC), AAC, OGG (Vorbis) | **Lossless stream copy (`-c:a copy`)** with automatic transcode fallback, bitrate (`128k`–`320k`), sample rate (`44.1 kHz` / `48 kHz`), channels (mono/stereo), trim start/end |
| **PDF** | PDF | PNG, JPG, WebP (per-page or ZIP), TXT (text extraction), PDF (split / merge) | Page range selection (`1-3, 5`), render scale, split into ZIP, merge multiple PDFs, combine images to PDF (`fit` / `A4` / `Letter`, custom margin) |
| **Data** | JSON (`json`, `geojson`, `jsonc`), YAML (`yaml`, `yml`), CSV, TSV, XML | JSON, YAML, CSV, TSV, XML | Pretty print, indent (2/4 spaces), CSV delimiter (`,`, `;`, `\t`), live Scratchpad |
| **Text** | Markdown (`md`, `markdown`), HTML (`html`, `htm`), TXT (`txt`, `log`, `ini`, `cfg`, `srt`, `vtt`) | Markdown, HTML, TXT | Transcoding across 10 encodings (`UTF-8`, `UTF-16 LE/BE`, `GBK/GB2312`, `GB18030`, `Big5`, `Shift-JIS`, `EUC-KR`, `Windows-1252`, `ISO-8859-1`) + optional BOM |

> \* **AVIF encoding** availability is automatically detected from the host browser's Canvas encoder at runtime.

---

## Key Engineering Highlights

### 1. Unified COI + PWA Service Worker (Multi-Thread FFmpeg on GitHub Pages)
Static hosts like GitHub Pages do not let you send custom `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy` HTTP headers, which normally disables `SharedArrayBuffer` and multi-threaded WebAssembly.
- [`public/sw.js`](./public/sw.js) combines **Cross-Origin Isolation header injection** (`COOP: same-origin`, `COEP: credentialless`, `CORP: cross-origin`) with **multi-tier offline PWA caching** (`shell`, `assets`, `wasm`, `runtime`).
- [`src/lib/swRegister.ts`](./src/lib/swRegister.ts) performs at most one guarded reload when the Service Worker first takes control to activate `window.crossOriginIsolated`, safely clearing the session flag afterward so it never loops.
- [`src/engines/ffmpegLoader.ts`](./src/engines/ffmpegLoader.ts) automatically loads multi-threaded `@ffmpeg/core-mt` when `SharedArrayBuffer` is available, with automatic fallback to single-threaded `@ffmpeg/core` and secondary CDN failover (`jsDelivr` → `unpkg`).

### 2. Zero-Byte Upload Guarantee
- Image, PDF, structured data, text, and media conversions execute entirely on-device in browser memory and Web Workers.
- No backend API exists. Only when you first convert video/audio/GIF does the browser lazily download the FFmpeg WASM runtime from CDN into local Blob URLs and cache it under `formatforge-wasm-v1` for fast offline reuse. Your files never leave your device.

### 3. Local Bundled `pdf.js` Worker
- `pdfEngine.ts` imports `pdfjs-dist/build/pdf.worker.min.mjs?url` directly through Vite so the PDF worker is bundled inside `dist/` with relative `./` paths — avoiding broken CDN worker links, CORS mismatches, or offline failures on subpath deployments like `/format-forge/`.

### 4. Pure-TypeScript Binary Encoders & EXIF Stripping
- [`src/engines/icoEncoder.ts`](./src/engines/icoEncoder.ts) encodes multi-resolution Vista+ PNG-in-ICO files (e.g., `16×16`, `32×32`, `48×48`, `256×256`) with zero native dependencies.
- [`src/engines/bmpEncoder.ts`](./src/engines/bmpEncoder.ts) generates uncompressed 32-bit bottom-up BGRA BMP binaries directly from `ImageData`.
- [`src/engines/imageEngine.ts`](./src/engines/imageEngine.ts) inspects JPEG/TIFF metadata (EXIF, XMP, ICC, Photoshop tags) and strips private metadata cleanly via Canvas re-encoding.

### 5. Interactive Comparison Preview & Batch Workflows
- **Preview Modal**: Drag the **Before / After split slider** or switch to **Side-by-Side** view to verify image quality and file-size savings (`KB/MB` and `%` delta). Browse rendered PDF page galleries, play converted audio/video inline, or inspect structured text diffs.
- **Batch Productivity**: Filter by category, apply one-click Quick Presets (`WebP Compress`, `Compress ≤ 500 KB`, `Video to GIF`, `Extract MP3`, `Lossless Audio Extract`, `Compress MP4`, `Images to PDF`, `PDF to PNG`, `JSON to YAML`, `CSV to JSON`, `Strip EXIF`), combine images into a single PDF, merge multiple PDFs, or export all results in one **Batch ZIP** (`jszip`).
- **Smart Auto-Compression & Lossless Extraction**: Hit exact image size budgets (e.g. `≤ 500 KB` via quick presets `100 KB / 200 KB / 500 KB / 1 MB / 2 MB` or custom KB) with binary-search quality tuning and progressive downscale fallback; extract video/audio tracks directly to `MP3`, `WAV`, `FLAC`, `M4A`, `AAC`, or `OGG` with zero-re-encode **`-c:a copy` stream copy** and automatic container-mismatch transcode fallback.

### 6. Bilingual UI, Dark/Light Themes & Responsive Layout
- Full English & Simplified Chinese localization (`src/i18n/`) with automatic browser-language detection.
- Crisp dark and light themes persisted in `localStorage` with zero flash of unstyled theme.
- Mobile-friendly layout tested down to `390×844` with zero horizontal overflow.

---

## Architecture Overview

```mermaid
flowchart LR
  UI["React 19 Workbench & Scratchpad"] --> Q["Queue Hook & Presets"]
  Q --> IE["imageEngine (Canvas + ICO/BMP + HEIC)"]
  Q --> ME["mediaEngine (FFmpeg.wasm MT/ST)"]
  Q --> PE["pdfEngine (pdf-lib + local pdf.js)"]
  Q --> DE["dataEngine (JSON/YAML/CSV/XML/MD/HTML)"]
  SW["Unified sw.js (COOP/COEP + Offline Cache)"] --> UI
  SW --> ME
```

---

## Local Development

**Prerequisites:** Node.js 20+ (22 recommended) and npm.

```bash
# 1. Clone the repository
git clone https://github.com/eiranxue/format-forge.git
cd format-forge

# 2. Install dependencies
npm install

# 3. Start the dev server (COOP/COEP headers enabled automatically)
npm run dev

# 4. Run typecheck and unit tests
npm run typecheck
npm test

# 5. Build the production bundle into dist/
npm run build

# 6. Preview the production build locally
npm run preview
```

---

## Self-Hosting & GitHub Pages

FormatForge builds as a pure static bundle with `base: './'` in [`vite.config.ts`](./vite.config.ts), so it works at either a domain root (`/`) or a subpath (`/format-forge/`).

### Option A — Deploy to `gh-pages` branch
1. Run `npm run build`.
2. Push the contents of `dist/` along with an empty `.nojekyll` file to a `gh-pages` branch.
3. In **Settings → Pages**, select **Deploy from a branch** → `gh-pages` / `/ (root)`.

### Option B — GitHub Actions (for forks)
A ready-to-use workflow is included at [`docs/github-actions-deploy.yml`](./docs/github-actions-deploy.yml). Copy it to `.github/workflows/deploy.yml` and set **Settings → Pages → Source** to **GitHub Actions**.

### Option C — Static Hosts (Nginx, Cloudflare Pages, Netlify, Vercel)
Serve `dist/` over HTTPS. For immediate first-load `SharedArrayBuffer` support (even before the Service Worker activates), optionally configure these response headers:

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: credentialless
```

If your host does not support custom headers, the built-in `sw.js` injects them automatically after installation.

---

## Project Structure

```text
format-forge/
├── public/
│   ├── favicon.svg              # Vector favicon
│   ├── icons/                   # App & PWA SVG icons
│   ├── manifest.webmanifest     # PWA manifest
│   └── sw.js                    # Unified COI + offline cache Service Worker
├── src/
│   ├── components/              # DropZone, Queue, OptionsPanel, PreviewModal, Scratchpad
│   ├── engines/                 # image, media, pdf, data, ico/bmp encoders, ffmpegLoader
│   ├── hooks/                   # Queue state, theme, PWA install prompt
│   ├── i18n/                    # EN & ZH translations
│   ├── lib/                     # Format registry, file helpers, SW registration
│   └── types/                   # Shared TypeScript definitions
└── docs/
    ├── assets/                  # Showcase screenshots
    └── github-actions-deploy.yml
```

---

## Verification Status

- `npm run typecheck` — clean (exit 0)
- `npm test` — **52 / 52** unit tests passing (`imageEngine`: 15, `mediaEngine`: 20, `docEngine`: 17)
- `npm run build` — clean production bundle with local `pdf.worker.min.mjs`, `sw.js`, and PWA manifest
- End-to-end verified in headless Chromium (desktop `1440×900` & mobile `390×844`, dark/light, EN/ZH), including target-size image auto-compression (`≤ 30 KB`), live `FFmpeg.wasm` `WAV → AAC` / `WAV → MP3` auto-transcode fallback / `M4A → AAC` true `-c:a copy` stream copy, and subpath `/format-forge/` COI Service Worker isolation

---

## License

Licensed under the [MIT License](./LICENSE) — Copyright © 2026 [eiranxue](https://github.com/eiranxue).
