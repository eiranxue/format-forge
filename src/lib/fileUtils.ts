import type { QueueItem } from '@/types/converter';

export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const dm = Math.max(0, decimals);
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
  const value = bytes / Math.pow(k, i);
  return `${i === 0 ? Math.round(value) : value.toFixed(dm)} ${units[i]}`;
}

export function computeSavings(
  before: number,
  after: number,
): { bytes: number; percent: number; isSmaller: boolean } {
  if (!Number.isFinite(before) || before <= 0 || !Number.isFinite(after) || after < 0) {
    return { bytes: 0, percent: 0, isSmaller: false };
  }
  const diff = before - after;
  const percent = (diff / before) * 100;
  return {
    bytes: Math.abs(diff),
    percent: Math.round(Math.abs(percent) * 10) / 10,
    isSmaller: diff > 0,
  };
}

export function sanitizeBaseName(name: string): string {
  const dotIndex = name.lastIndexOf('.');
  const rawBase = dotIndex > 0 ? name.slice(0, dotIndex) : name;
  const cleaned = rawBase
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'converted';
}

export function buildOutputFileName(origName: string, targetExt: string, suffix?: string): string {
  const base = sanitizeBaseName(origName);
  const ext = targetExt.replace(/^\./, '').trim().toLowerCase() || 'bin';
  const safeSuffix = suffix ? `-${suffix.replace(/[<>:"/\\|?*\s]+/g, '-')}` : '';
  return `${base}${safeSuffix}.${ext}`;
}

export function applyRenamePattern(
  fileName: string,
  pattern: string,
  index: number,
): string {
  const trimmed = pattern.trim();
  if (!trimmed || trimmed === '{name}') return fileName;

  const dotIdx = fileName.lastIndexOf('.');
  const base = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName;
  const ext = dotIdx > 0 ? fileName.slice(dotIdx + 1) : '';
  const today = new Date().toISOString().slice(0, 10);
  const paddedIndex = String(index + 1).padStart(2, '0');

  const replaced = trimmed
    .replace(/\{name\}/gi, base)
    .replace(/\{index\}/gi, paddedIndex)
    .replace(/\{date\}/gi, today)
    .replace(/\{ext\}/gi, ext);

  const safeBase = replaced
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim();

  if (!safeBase) return fileName;
  if (ext && !safeBase.toLowerCase().endsWith(`.${ext.toLowerCase()}`)) {
    return `${safeBase}.${ext}`;
  }
  return safeBase;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('Failed to encode Data URL'));
    reader.readAsDataURL(blob);
  });
}

interface WebkitEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (cb: (file: File) => void, errCb?: (err: unknown) => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: WebkitEntryLike[]) => void, errCb?: (err: unknown) => void) => void;
  };
}

async function readEntryFiles(entry: WebkitEntryLike, out: File[], depth = 0): Promise<void> {
  if (depth > 8 || out.length >= 250) return;
  if (entry.isFile && typeof entry.file === 'function') {
    const file = await new Promise<File | null>((resolve) => {
      entry.file!(
        (f) => resolve(f),
        () => resolve(null),
      );
    });
    if (file) out.push(file);
    return;
  }
  if (entry.isDirectory && typeof entry.createReader === 'function') {
    const reader = entry.createReader();
    const readBatch = (): Promise<WebkitEntryLike[]> =>
      new Promise((resolve) => {
        reader.readEntries(
          (entries) => resolve(entries),
          () => resolve([]),
        );
      });

    let batch = await readBatch();
    while (batch.length > 0 && out.length < 250) {
      for (const child of batch) {
        await readEntryFiles(child, out, depth + 1);
      }
      batch = await readBatch();
    }
  }
}

/**
 * Extracts dropped files, recursively traversing directories when the browser supports webkitGetAsEntry.
 */
export async function extractFilesFromDataTransfer(dataTransfer: DataTransfer): Promise<File[]> {
  const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];
  const entries: WebkitEntryLike[] = [];
  for (const item of items) {
    const withEntry = item as DataTransferItem & { webkitGetAsEntry?: () => WebkitEntryLike | null };
    if (typeof withEntry.webkitGetAsEntry === 'function') {
      const entry = withEntry.webkitGetAsEntry();
      if (entry) entries.push(entry);
    }
  }

  if (entries.length > 0 && entries.some((e) => e.isDirectory)) {
    const collected: File[] = [];
    for (const entry of entries) {
      await readEntryFiles(entry, collected);
    }
    if (collected.length > 0) return collected;
  }

  return Array.from(dataTransfer.files ?? []);
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function deduplicateZipPath(path: string, used: Set<string>): string {
  if (!used.has(path)) {
    used.add(path);
    return path;
  }
  const slashIndex = path.lastIndexOf('/');
  const dir = slashIndex >= 0 ? path.slice(0, slashIndex + 1) : '';
  const file = slashIndex >= 0 ? path.slice(slashIndex + 1) : path;
  const dotIndex = file.lastIndexOf('.');
  const base = dotIndex > 0 ? file.slice(0, dotIndex) : file;
  const ext = dotIndex > 0 ? file.slice(dotIndex) : '';

  let counter = 1;
  while (used.has(`${dir}${base} (${counter})${ext}`)) {
    counter += 1;
  }
  const unique = `${dir}${base} (${counter})${ext}`;
  used.add(unique);
  return unique;
}

export async function downloadAllAsZip(
  items: QueueItem[],
  zipName = 'formatforge-converted.zip',
  renamePattern = '{name}',
): Promise<void> {
  const completed = items.filter((item) => item.status === 'done' && item.result);
  if (completed.length === 0) return;

  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const usedPaths = new Set<string>();

  for (let idx = 0; idx < completed.length; idx += 1) {
    const item = completed[idx];
    const result = item.result!;
    if (result.extraFiles && result.extraFiles.length > 0) {
      const folderName = sanitizeBaseName(item.name);
      for (let subIdx = 0; subIdx < result.extraFiles.length; subIdx += 1) {
        const extra = result.extraFiles[subIdx];
        const renamed = applyRenamePattern(extra.name, renamePattern, subIdx);
        const entryPath = deduplicateZipPath(`${folderName}/${renamed}`, usedPaths);
        zip.file(entryPath, extra.blob);
      }
    } else {
      const renamed = applyRenamePattern(result.fileName, renamePattern, idx);
      const entryPath = deduplicateZipPath(renamed, usedPaths);
      zip.file(entryPath, result.blob);
    }
  }

  const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  downloadBlob(zipBlob, zipName);
}

async function createSampleImageFile(): Promise<File | null> {
  if (typeof document === 'undefined') return null;
  const width = 1280;
  const height = 800;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Sky gradient
  const sky = ctx.createLinearGradient(0, 0, width, height);
  sky.addColorStop(0, '#0f172a');
  sky.addColorStop(0.45, '#1e1b4b');
  sky.addColorStop(0.78, '#4c1d95');
  sky.addColorStop(1, '#312e81');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Subtle dot grid
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  for (let x = 32; x < width; x += 48) {
    for (let y = 32; y < height; y += 48) {
      ctx.beginPath();
      ctx.arc(x, y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Luminous orb sun
  const orb = ctx.createRadialGradient(880, 270, 12, 880, 270, 220);
  orb.addColorStop(0, 'rgba(224, 231, 255, 0.95)');
  orb.addColorStop(0.28, 'rgba(167, 139, 250, 0.72)');
  orb.addColorStop(0.6, 'rgba(99, 102, 241, 0.25)');
  orb.addColorStop(1, 'rgba(99, 102, 241, 0)');
  ctx.fillStyle = orb;
  ctx.beginPath();
  ctx.arc(880, 270, 220, 0, Math.PI * 2);
  ctx.fill();

  // Layered geometric ridges
  const drawRidge = (points: Array<[number, number]>, topColor: string, bottomColor: string) => {
    const grad = ctx.createLinearGradient(0, 320, 0, height);
    grad.addColorStop(0, topColor);
    grad.addColorStop(1, bottomColor);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (const [px, py] of points) {
      ctx.lineTo(px, py);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();
  };

  drawRidge(
    [
      [0, 520],
      [210, 410],
      [420, 480],
      [650, 360],
      [900, 455],
      [1120, 385],
      [1280, 445],
    ],
    'rgba(99, 102, 241, 0.55)',
    'rgba(30, 27, 75, 0.95)',
  );

  drawRidge(
    [
      [0, 610],
      [170, 525],
      [390, 575],
      [580, 470],
      [810, 560],
      [1040, 485],
      [1280, 555],
    ],
    'rgba(79, 70, 229, 0.85)',
    'rgba(15, 23, 42, 1)',
  );

  drawRidge(
    [
      [0, 690],
      [260, 625],
      [520, 665],
      [780, 600],
      [1060, 650],
      [1280, 615],
    ],
    '#18181b',
    '#09090b',
  );

  // Foreground typography card
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.font = '700 54px Inter, system-ui, sans-serif';
  ctx.fillText('FormatForge', 84, 152);
  ctx.fillStyle = 'rgba(199, 210, 254, 0.86)';
  ctx.font = '500 22px Inter, system-ui, sans-serif';
  ctx.fillText('100% Client-Side Sample Artwork · 1280 × 800 PNG', 86, 194);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  );
  if (!blob) return null;
  return new File([blob], 'formatforge-sample-landscape.png', { type: 'image/png' });
}

function createSampleJsonFile(): File {
  const payload = {
    project: 'FormatForge',
    version: '1.0.0',
    localOnly: true,
    generatedAt: '2026-12-25T14:00:00Z',
    products: [
      { id: 'ff-01', name: 'WebP Studio Encoder', category: 'image', priceUsd: 0, rating: 4.9, tags: ['lossy', 'alpha', 'fast'] },
      { id: 'ff-02', name: 'AVIF HDR Pipeline', category: 'image', priceUsd: 0, rating: 4.7, tags: ['next-gen', 'compact'] },
      { id: 'ff-03', name: 'HEIC Bridge', category: 'image', priceUsd: 0, rating: 4.8, tags: ['ios', 'decode'] },
      { id: 'ff-04', name: 'FFmpeg WASM Core', category: 'video', priceUsd: 0, rating: 5.0, tags: ['mp4', 'webm', 'gif'] },
      { id: 'ff-05', name: 'Audio Extractor', category: 'audio', priceUsd: 0, rating: 4.9, tags: ['mp3', 'flac', 'wav'] },
      { id: 'ff-06', name: 'PDF Forge Suite', category: 'pdf', priceUsd: 0, rating: 4.8, tags: ['merge', 'split', 'render'] },
      { id: 'ff-07', name: 'Structured Data Hub', category: 'data', priceUsd: 0, rating: 4.9, tags: ['json', 'yaml', 'csv', 'xml'] },
      { id: 'ff-08', name: 'Markdown Compiler', category: 'text', priceUsd: 0, rating: 4.8, tags: ['md', 'html', 'utf-8'] },
    ],
  };
  return new File([JSON.stringify(payload, null, 2)], 'sample-products.json', {
    type: 'application/json',
  });
}

function createSampleCsvFile(): File {
  const rows = [
    'order_id,date,customer,region,product,quantity,unit_price,total_usd',
    'ORD-1001,2026-11-02,Alice Chen,APAC,Prism Pro License,3,49.00,147.00',
    'ORD-1002,2026-11-04,Lucas Meyer,EMEA,Forge CLI Team,1,199.00,199.00',
    'ORD-1003,2026-11-06,Maya Patel,NA,Codec Pack Studio,2,79.00,158.00',
    'ORD-1004,2026-11-09,Kenji Sato,APAC,Cloudless Sync,5,29.00,145.00',
    'ORD-1005,2026-11-11,Sofia Rossi,EMEA,Vector Rasterizer,1,129.00,129.00',
    'ORD-1006,2026-11-14,Noah Kim,NA,PDF Toolkit Seat,4,39.00,156.00',
    'ORD-1007,2026-11-17,Elena Novak,EMEA,Batch Engine Addon,2,59.00,118.00',
    'ORD-1008,2026-11-20,Diego Silva,LATAM,Prism Pro License,2,49.00,98.00',
    'ORD-1009,2026-11-23,Hana Watanabe,APAC,Audio Master Pack,1,89.00,89.00',
    'ORD-1010,2026-11-26,Liam OConnor,EMEA,Forge CLI Team,2,199.00,398.00',
    'ORD-1011,2026-11-29,Priya Nair,APAC,PDF Toolkit Seat,6,39.00,234.00',
    'ORD-1012,2026-12-03,Ethan Brooks,NA,Codec Pack Studio,3,79.00,237.00',
  ];
  return new File([rows.join('\n')], 'sample-sales.csv', { type: 'text/csv' });
}

function createSampleMarkdownFile(): File {
  const md = `# FormatForge Sample Document

> **Zero uploads.** Every file stays inside your browser memory and converts locally via Web APIs and WebAssembly.

## Supported Pipelines

| Category | Input Formats | Output Targets |
| --- | --- | --- |
| Images | PNG, JPG, WebP, AVIF, HEIC, SVG, BMP, ICO, GIF | WebP, PNG, JPG, AVIF, ICO, BMP |
| Video | MP4, WebM, MOV, MKV, AVI, FLV, WMV | MP4, WebM, MOV, MKV, GIF, MP3, WAV |
| Audio | MP3, WAV, FLAC, M4A, AAC, OGG, AIFF | MP3, WAV, FLAC, M4A, AAC, OGG |
| PDF | PDF | PNG, JPG, WebP, Split/Merge PDF |
| Data | JSON, YAML, CSV, TSV, XML | JSON, YAML, CSV, TSV, XML |
| Text | Markdown, HTML, TXT | HTML, Markdown, TXT |

## Quick Example

\`\`\`json
{
  "privacy": "100% local",
  "offlineReady": true,
  "multiThreadedWasm": true
}
\`\`\`

- [x] Drop files or paste from clipboard
- [x] Tweak quality, resolution, encoding, or page range
- [x] Preview before/after results and download individually or as ZIP
`;
  return new File([md], 'sample-readme.md', { type: 'text/markdown' });
}

async function createSamplePdfFile(): Promise<File | null> {
  try {
    const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    doc.setTitle('FormatForge Sample Brochure');
    doc.setAuthor('FormatForge');
    doc.setSubject('Multi-page sample PDF for local conversion tests');

    const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
    const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

    const pagesSpec = [
      {
        badge: 'PAGE 01 / 03',
        title: 'FormatForge',
        subtitle: '100% Client-Side Format Factory',
        accent: rgb(0.39, 0.4, 0.95),
        body: [
          'Every conversion runs directly inside your browser using native Canvas APIs,',
          'pdf-lib, PDF.js, and WebAssembly-powered FFmpeg.',
          '',
          'Try converting this sample PDF into PNG, JPG, or WebP images,',
          'splitting out page 1-2, or merging it with another PDF in the queue.',
        ],
      },
      {
        badge: 'PAGE 02 / 03',
        title: 'Privacy by Architecture',
        subtitle: 'Zero Servers. Zero Uploads. Offline Ready.',
        accent: rgb(0.55, 0.36, 0.96),
        body: [
          '1. Your files never leave your device memory.',
          '2. Works offline after initial visit via Service Worker caching.',
          '3. Supports multi-threaded SharedArrayBuffer acceleration when isolated.',
          '4. Exports multi-page results as a single organized ZIP archive.',
        ],
      },
      {
        badge: 'PAGE 03 / 03',
        title: 'Built for Speed',
        subtitle: 'Images, Video, Audio, PDF, Data & Text',
        accent: rgb(0.06, 0.73, 0.51),
        body: [
          'Quick benchmark tip:',
          'Render this brochure at 2x scale for crisp Retina-ready PNG exports,',
          'or lower to 1x WebP for compact web documentation previews.',
          '',
          'Thank you for trying FormatForge!',
        ],
      },
    ];

    for (const spec of pagesSpec) {
      const page = doc.addPage([595.28, 841.89]); // A4 portrait
      const { width, height } = page.getSize();

      // Background
      page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(0.05, 0.05, 0.07) });
      // Top accent bar
      page.drawRectangle({ x: 0, y: height - 10, width, height: 10, color: spec.accent });
      // Decorative panel
      page.drawRectangle({
        x: 48,
        y: 120,
        width: width - 96,
        height: height - 220,
        color: rgb(0.09, 0.09, 0.12),
        borderColor: rgb(0.22, 0.22, 0.28),
        borderWidth: 1,
      });
      // Accent pill line
      page.drawRectangle({ x: 84, y: height - 170, width: 56, height: 4, color: spec.accent });

      page.drawText(spec.badge, {
        x: 84,
        y: height - 152,
        size: 10,
        font: fontBold,
        color: spec.accent,
      });
      page.drawText(spec.title, {
        x: 84,
        y: height - 230,
        size: 38,
        font: fontBold,
        color: rgb(0.96, 0.96, 0.98),
      });
      page.drawText(spec.subtitle, {
        x: 84,
        y: height - 266,
        size: 16,
        font: fontRegular,
        color: rgb(0.68, 0.7, 0.8),
      });

      let cursorY = height - 340;
      for (const line of spec.body) {
        if (line) {
          page.drawText(line, {
            x: 84,
            y: cursorY,
            size: 12.5,
            font: fontRegular,
            color: rgb(0.82, 0.84, 0.89),
          });
        }
        cursorY -= 24;
      }

      // Footer
      page.drawText('FormatForge · https://eiranxue.github.io/format-forge/', {
        x: 48,
        y: 64,
        size: 9.5,
        font: fontRegular,
        color: rgb(0.45, 0.47, 0.54),
      });
    }

    const pdfBytes = await doc.save();
    return new File([new Uint8Array(pdfBytes)], 'sample-brochure.pdf', {
      type: 'application/pdf',
    });
  } catch (error) {
    console.warn('[FormatForge] Failed to generate sample PDF:', error);
    return null;
  }
}

export async function generateSampleFiles(): Promise<File[]> {
  const [imageFile, pdfFile] = await Promise.all([
    createSampleImageFile(),
    createSamplePdfFile(),
  ]);

  const files: File[] = [];
  if (imageFile) files.push(imageFile);
  files.push(createSampleJsonFile(), createSampleCsvFile(), createSampleMarkdownFile());
  if (pdfFile) files.push(pdfFile);
  return files;
}
