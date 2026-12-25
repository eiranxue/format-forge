<div align="center">

<img src="./public/icons/icon.svg" alt="FormatForge Logo" width="96" height="96" />

# FormatForge

**纯前端、零上传、离线可用的 Web 格式工厂。**<br />
完全在浏览器本地完成图片、视频、音频、PDF、结构化数据与文本格式转换，由 WebAssembly、Canvas 与纯 TypeScript 驱动。

[**立即体验在线演示 →**](https://eiranxue.github.io/format-forge/)

[English](./README.md) | 简体中文

<p>
  <a href="https://eiranxue.github.io/format-forge/"><img src="https://img.shields.io/badge/Live_Demo-GitHub_Pages-6366f1?style=for-the-badge&logo=githubpages&logoColor=white" alt="在线演示" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-10b981?style=for-the-badge" alt="MIT 开源协议" /></a>
  <img src="https://img.shields.io/badge/React-19-61dafb?style=for-the-badge&logo=react&logoColor=0b0f19" alt="React 19" />
  <img src="https://img.shields.io/badge/Vite-6-646cff?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 6" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178c6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
  <img src="https://img.shields.io/badge/FFmpeg.wasm-0.12-007808?style=for-the-badge&logo=ffmpeg&logoColor=white" alt="FFmpeg.wasm" />
  <img src="https://img.shields.io/badge/PWA-Offline_Ready-8b5cf6?style=for-the-badge&logo=pwa&logoColor=white" alt="支持 PWA 离线" />
</p>

</div>

---

## 界面预览

<p align="center">
  <img src="./docs/assets/hero-dark.png" alt="FormatForge 深色模式主工作台与快捷预设" width="100%" />
</p>

| 批量转换队列（深色模式） | 前后对比滑块预览 |
| :---: | :---: |
| <img src="./docs/assets/queue-converted-dark.png" alt="批量转换队列，展示体积压缩比例与 ZIP 导出" /> | <img src="./docs/assets/preview-split-dark.png" alt="预览弹窗中的交互式前后分屏对比滑块" /> |

| 浅色模式工作台 | 双栏数据与文本即时转换（Scratchpad） |
| :---: | :---: |
| <img src="./docs/assets/workbench-light.png" alt="FormatForge 浅色模式工作台" /> | <img src="./docs/assets/scratchpad-dark.png" alt="JSON 转 YAML 双栏即时转换草稿本" /> |

---

## 为什么选择 FormatForge？

市面上的在线格式转换工具通常需要将私密照片、文档和视频上传至陌生服务器，并伴随着文件大小限制、排队等待以及断网无法使用等问题。

**FormatForge 的所有转换都在你自己的浏览器中完成。** 拖入文件或使用 `Ctrl+V` 粘贴图片/文本，选择预设，拖动滑块对比前后画质，然后单文件下载或一键打包 ZIP——**用户文件 0 字节上传**。

---

## 支持格式矩阵

| 类别 | 输入格式 | 输出格式 | 主要选项与功能 |
| :--- | :--- | :--- | :--- |
| **图片 (Image)** | PNG, JPG/JPEG/JFIF, WebP, AVIF, BMP, ICO, GIF, SVG/SVGZ, HEIC/HEIF | PNG, JPG, WebP, AVIF\*, BMP, ICO, PDF（多图合并） | 质量调节、**目标体积上限自动压缩**（`100 KB / 200 KB / 500 KB / 1 MB / 2 MB` 快捷预设或自定义 KB，二分画质搜索 + 渐进缩图兜底）、尺寸缩放（像素 / 百分比）、锁定宽高比、旋转（0°/90°/180°/270°）、水平/垂直翻转、背景填充色、EXIF 检测与清除、多尺寸 ICO（16/32/48/256） |
| **视频 (Video)** | MP4/M4V, WebM, MOV/QT, MKV, AVI, FLV, WMV, OGV | MP4 (H.264/AAC), WebM (VP8/Vorbis), MOV, MKV, GIF（调色板），以及直提音频（MP3, WAV, FLAC, M4A, AAC, OGG） | CRF 画质、分辨率（原画 / 1080p / 720p / 480p）、帧率、静音、**无损音频流直出（`-c:a copy`）**及容器不兼容自动安全转码回退、起止时间裁剪、GIF 宽度与帧率 |
| **音频 (Audio)** | MP3, WAV, FLAC, M4A, AAC, OGG/OGA/Opus, WMA, AIFF/AIF | MP3 (LAME), WAV (PCM S16LE), FLAC, M4A (AAC), AAC, OGG (Vorbis) | **无损流直出（`-c:a copy`）**及自动转码回退、比特率（`128k`–`320k`）、采样率（`44.1 kHz` / `48 kHz`）、声道（单声道/立体声）、起止时间裁剪 |
| **PDF** | PDF | PNG, JPG, WebP（单页或 ZIP 打包）、TXT（文本提取）、PDF（拆分 / 合并） | 页码范围（如 `1-3, 5`）、渲染倍率、按页拆分打包 ZIP、多 PDF 合并、图片合成 PDF（`fit` / `A4` / `Letter` 及页边距） |
| **结构化数据 (Data)** | JSON（`json`, `geojson`, `jsonc`）, YAML（`yaml`, `yml`）, CSV, TSV, XML | JSON, YAML, CSV, TSV, XML | 格式化输出、缩进（2/4 空格）、CSV 分隔符（`,` / `;` / `\t`）、双栏即时转换草稿本 |
| **文本 (Text)** | Markdown（`md`, `markdown`）, HTML（`html`, `htm`）, TXT（`txt`, `log`, `ini`, `cfg`, `srt`, `vtt`） | Markdown, HTML, TXT | 10 种文本编码互转（`UTF-8`, `UTF-16 LE/BE`, `GBK/GB2312`, `GB18030`, `Big5`, `Shift-JIS`, `EUC-KR`, `Windows-1252`, `ISO-8859-1`）及可选 BOM |

> \* **AVIF 编码**支持情况会根据当前浏览器的 Canvas 编码能力自动检测。

---

## 核心工程亮点

### 1. 统一 COI + PWA Service Worker（在 GitHub Pages 上启用多线程 FFmpeg）
GitHub Pages 等静态托管平台无法自定义 HTTP 响应头（`COOP` / `COEP`），默认会禁用 `SharedArrayBuffer` 与多线程 WebAssembly。
- [`public/sw.js`](./public/sw.js) 将 **Cross-Origin Isolation 响应头注入**（`COOP: same-origin`、`COEP: credentialless`、`CORP: cross-origin`）与 **多层离线缓存策略**（`shell` / `assets` / `wasm` / `runtime`）合二为一。
- [`src/lib/swRegister.ts`](./src/lib/swRegister.ts) 在 Service Worker 首次接管时仅执行一次受保护的自动重载以启用 `window.crossOriginIsolated`，随后自动清除标志位，杜绝死循环。
- [`src/engines/ffmpegLoader.ts`](./src/engines/ffmpegLoader.ts) 检测到 `SharedArrayBuffer` 可用时优先加载多线程 `@ffmpeg/core-mt`，不可用时自动降级为单线程 `@ffmpeg/core`，并内置 CDN 故障切换（`jsDelivr` → `unpkg`）。

### 2. 零上传隐私承诺
- 图片、PDF、数据、文本与音视频转换均完全在浏览器内存与 Web Worker 中执行。
- 本项目无任何后端服务器。仅在首次执行音视频或 GIF 转换时，浏览器会从 CDN 按需拉取 FFmpeg WASM 核心至本地 Blob URL，并缓存在 `formatforge-wasm-v1` 中供离线复用。你的任何文件都不会离开本机。

### 3. 本地打包的 `pdf.js` Worker
- `pdfEngine.ts` 通过 Vite `?url` 直接引入 `pdfjs-dist/build/pdf.worker.min.mjs?url`，将 Worker 随构建产物打包进 `dist/`，配合相对路径 `./` 部署在 `/format-forge/` 等子路径下也能稳定工作，避免外链 CDN 失效或 CORS 报错。

### 4. 纯 TypeScript 二进制编码器与 EXIF 隐私清除
- [`src/engines/icoEncoder.ts`](./src/engines/icoEncoder.ts)：零原生依赖实现多分辨率 Vista+ PNG-in-ICO 编码（支持 `16×16`、`32×32`、`48×48`、`256×256`）。
- [`src/engines/bmpEncoder.ts`](./src/engines/bmpEncoder.ts)：直接从 `ImageData` 生成未压缩 32 位自底向上 BGRA BMP 二进制。
- [`src/engines/imageEngine.ts`](./src/engines/imageEngine.ts)：支持解析 JPEG/TIFF 元数据（EXIF、XMP、ICC、Photoshop 标签），并通过 Canvas 重编码彻底清除隐私信息。

### 5. 前后对比预览与高效批量工作流
- **对比预览弹窗**：支持拖拽 **Before / After 分屏滑块** 或切换 **并排对比（Side by Side）**，直观查看画质与体积变化（`KB/MB` 与百分比）；内置 PDF 多页画廊、音视频内联播放与文本结果预览。
- **批量效率工具**：支持按分类筛选、一键快捷预设（`WebP 压缩`、`压缩至 500KB 以内`、`视频转 GIF`、`提取 MP3`、`无损直出音轨`、`压缩 MP4`、`图片合成 PDF`、`PDF 转 PNG`、`JSON 转 YAML`、`CSV 转 JSON`、`清除 EXIF`）、多图合 PDF、多 PDF 合并及 **批量打包下载（ZIP）**。
- **智能定额压缩与无损音轨直出**：支持图片目标文件大小自动压缩（如 `≤ 500 KB`，内置 `100 KB / 200 KB / 500 KB / 1 MB / 2 MB` 快捷档位与自定义 KB，自动二分画质并按需渐进缩图）；支持视频/音频直接提取为 `MP3`、`WAV`、`FLAC`、`M4A`、`AAC`、`OGG`，开启 **`-c:a copy` 零重编码直出**后遇容器不兼容会自动安全回退为转码。

### 6. 双语界面、深浅主题与移动端适配
- 内置中英文双语（`src/i18n/`），默认根据浏览器语言自动选择。
- 深色/浅色主题持久化至 `localStorage`，首屏无闪烁。
- 针对移动端 `390×844` 视口完成布局适配，无横向溢出。

---

## 架构概览

```mermaid
flowchart LR
  UI["React 19 工作台 & Scratchpad"] --> Q["任务队列 & 快捷预设"]
  Q --> IE["imageEngine (Canvas + ICO/BMP + HEIC)"]
  Q --> ME["mediaEngine (FFmpeg.wasm 多线程/单线程)"]
  Q --> PE["pdfEngine (pdf-lib + 本地 pdf.js)"]
  Q --> DE["dataEngine (JSON/YAML/CSV/XML/MD/HTML)"]
  SW["统一 sw.js (COOP/COEP + 离线缓存)"] --> UI
  SW --> ME
```

---

## 本地开发

**环境要求：** Node.js 20+（推荐 22）及 npm。

```bash
# 1. 克隆仓库
git clone https://github.com/eiranxue/format-forge.git
cd format-forge

# 2. 安装依赖
npm install

# 3. 启动开发服务器（已内置 COOP/COEP 响应头）
npm run dev

# 4. 运行类型检查与单元测试
npm run typecheck
npm test

# 5. 构建生产包到 dist/
npm run build

# 6. 本地预览生产构建
npm run preview
```

---

## 自托管与 GitHub Pages 部署

[`vite.config.ts`](./vite.config.ts) 使用 `base: './'` 相对路径配置，因此构建产物可直接部署在根目录（`/`）或子路径（`/format-forge/`）。

### 方式一：推送到 `gh-pages` 分支
1. 执行 `npm run build`。
2. 将 `dist/` 目录内容及空的 `.nojekyll` 文件推送到 `gh-pages` 分支。
3. 在仓库 **Settings → Pages** 中选择 **Deploy from a branch** → `gh-pages` / `/ (root)`。

### 方式二：使用 GitHub Actions（适合 Fork 部署）
仓库已在 [`docs/github-actions-deploy.yml`](./docs/github-actions-deploy.yml) 提供完整的参考工作流。将其复制到 `.github/workflows/deploy.yml`，并在 **Settings → Pages → Source** 选择 **GitHub Actions** 即可自动部署。

### 方式三：静态托管（Nginx / Cloudflare Pages / Netlify / Vercel）
通过 HTTPS 托管 `dist/` 目录。如需在首次访问（Service Worker 激活前）即刻启用 `SharedArrayBuffer`，可选择添加以下响应头：

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: credentialless
```

若托管平台不支持自定义响应头，内置的 `sw.js` 会在安装完成后自动注入上述响应头。

---

## 验证状态

- `npm run typecheck` — 通过（exit 0）
- `npm test` — **52 / 52** 单元测试全部通过（`imageEngine`: 15、`mediaEngine`: 20、`docEngine`: 17）
- `npm run build` — 构建成功，产物包含本地 `pdf.worker.min.mjs`、`sw.js` 与 PWA manifest
- 已通过无头 Chromium 端到端验证（桌面 `1440×900` 与移动端 `390×844`、深浅色与中英文），涵盖图片目标体积自动压缩（`≤ 30 KB`）、真实 `FFmpeg.wasm` `WAV → AAC` / `WAV → MP3` 自动转码回退 / `M4A → AAC` 原生 `-c:a copy` 无损直出，以及模拟 `/format-forge/` 子路径 COI Service Worker 隔离校验

---

## 开源协议

基于 [MIT License](./LICENSE) 开源 — Copyright © 2026 [eiranxue](https://github.com/eiranxue)。
