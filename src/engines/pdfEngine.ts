import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {
  ConversionEngine,
  ConversionResult,
  EngineProgressCallback,
  ExtraOutputFile,
  PdfOptions,
  QueueItem,
} from '@/types/converter';
import { buildOutputFileName, sanitizeBaseName } from '@/lib/fileUtils';

const MAX_PREVIEW_CHARS = 50 * 1024;

const PAGE_SIZES: Record<'a4' | 'letter', [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];

type PdfJsModule = typeof import('pdfjs-dist');
type PdfJsTextItem = { str?: string; hasEOL?: boolean; transform?: number[] };

let pdfJsPromise: Promise<PdfJsModule> | null = null;
let workerConfigured = false;

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
}

function readBlobArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob bytes.'));
    reader.readAsArrayBuffer(blob);
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function truncatePreview(text: string): string {
  if (text.length <= MAX_PREVIEW_CHARS) return text;
  return `${text.slice(0, MAX_PREVIEW_CHARS)}\n\n… (preview truncated at 50 KB)`;
}

async function getPdfJs(): Promise<PdfJsModule> {
  if (!pdfJsPromise) {
    pdfJsPromise = import('pdfjs-dist');
  }
  const pdfjsLib = await pdfJsPromise;
  if (!workerConfigured && typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    workerConfigured = true;
  }
  return pdfjsLib;
}

/**
 * Parses a human-entered page range string (e.g. "1-3, 5", "5-2", "3-", "-2")
 * into sorted, unique 1-indexed page numbers clamped to [1, totalPages].
 * Returns all pages [1..totalPages] when rangeStr is empty or whitespace.
 */
export function parsePageRanges(rangeStr: string, totalPages: number): number[] {
  if (!Number.isFinite(totalPages) || totalPages <= 0) return [];
  const max = Math.floor(totalPages);

  if (!rangeStr || !rangeStr.trim()) {
    return Array.from({ length: max }, (_, idx) => idx + 1);
  }

  const pages = new Set<number>();
  const tokens = rangeStr.split(/[,，;]+/);

  for (const rawToken of tokens) {
    const token = rawToken.trim();
    if (!token) continue;

    // Closed range: "1-3", "5 - 2"
    const closedMatch = token.match(/^(\d+)\s*[-–—~]\s*(\d+)$/);
    if (closedMatch) {
      const a = Number.parseInt(closedMatch[1], 10);
      const b = Number.parseInt(closedMatch[2], 10);
      const rawLo = Math.min(a, b);
      const rawHi = Math.max(a, b);
      if (rawHi < 1 || rawLo > max) continue;
      const lo = Math.max(1, rawLo);
      const hi = Math.min(max, rawHi);
      for (let p = lo; p <= hi; p += 1) pages.add(p);
      continue;
    }

    // Open-ended start: "3-"
    const startOnlyMatch = token.match(/^(\d+)\s*[-–—~]\s*$/);
    if (startOnlyMatch) {
      const start = Math.max(1, Number.parseInt(startOnlyMatch[1], 10));
      if (start > max) continue;
      for (let p = start; p <= max; p += 1) pages.add(p);
      continue;
    }

    // Open-ended end: "-3"
    const endOnlyMatch = token.match(/^[-–—~]\s*(\d+)$/);
    if (endOnlyMatch) {
      const end = Math.min(max, Number.parseInt(endOnlyMatch[1], 10));
      if (end < 1) continue;
      for (let p = 1; p <= end; p += 1) pages.add(p);
      continue;
    }

    // Single page number: "5"
    if (/^\d+$/.test(token)) {
      const page = Number.parseInt(token, 10);
      if (page >= 1 && page <= max) {
        pages.add(page);
      }
    }
  }

  return Array.from(pages).sort((a, b) => a - b);
}

function hasMagicBytes(bytes: Uint8Array, magic: readonly number[]): boolean {
  if (bytes.length < magic.length) return false;
  for (let i = 0; i < magic.length; i += 1) {
    if (bytes[i] !== magic[i]) return false;
  }
  return true;
}

function parseSvgDimensions(svgText: string): { width: number; height: number } {
  const viewBoxMatch = svgText.match(/viewBox\s*=\s*["']\s*([-\d.]+)\s+([-\d.]+)\s+([\d.]+)\s+([\d.]+)\s*["']/i);
  if (viewBoxMatch) {
    const w = Number.parseFloat(viewBoxMatch[3]);
    const h = Number.parseFloat(viewBoxMatch[4]);
    if (w > 0 && h > 0) return { width: w, height: h };
  }
  const widthMatch = svgText.match(/\bwidth\s*=\s*["']\s*([\d.]+)(?:px)?\s*["']/i);
  const heightMatch = svgText.match(/\bheight\s*=\s*["']\s*([\d.]+)(?:px)?\s*["']/i);
  const width = widthMatch ? Number.parseFloat(widthMatch[1]) : 1024;
  const height = heightMatch ? Number.parseFloat(heightMatch[1]) : 1024;
  return {
    width: width > 0 ? width : 1024,
    height: height > 0 ? height : 1024,
  };
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error(`Canvas failed to encode ${mimeType} output.`));
        }
      },
      mimeType,
      quality,
    );
  });
}

async function rasterizeImageFileToPng(file: File, bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof document === 'undefined') {
    throw new Error(`Cannot convert "${file.name}" to PNG outside a browser environment.`);
  }

  const isSvg =
    file.type === 'image/svg+xml' || /\.svgz?$/i.test(file.name);

  let width = 0;
  let height = 0;
  const canvas = document.createElement('canvas');

  if (!isSvg && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: file.type || undefined }));
      try {
        width = bitmap.width;
        height = bitmap.height;
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Failed to create 2D canvas context.');
        ctx.drawImage(bitmap, 0, 0);
      } finally {
        bitmap.close();
      }
      const pngBlob = await canvasToBlob(canvas, 'image/png');
      canvas.width = 0;
      canvas.height = 0;
      return new Uint8Array(await readBlobArrayBuffer(pngBlob));
    } catch {
      // Fall back to HTMLImageElement decoding below.
    }
  }

  const svgDims = isSvg ? parseSvgDimensions(new TextDecoder().decode(bytes)) : null;
  const objectUrl = URL.createObjectURL(
    new Blob([new Uint8Array(bytes)], { type: isSvg ? 'image/svg+xml' : file.type || undefined }),
  );

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Failed to decode image "${file.name}".`));
      el.src = objectUrl;
    });

    width = img.naturalWidth || svgDims?.width || 1024;
    height = img.naturalHeight || svgDims?.height || 1024;
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to create 2D canvas context.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const pngBlob = await canvasToBlob(canvas, 'image/png');
    return new Uint8Array(await readBlobArrayBuffer(pngBlob));
  } finally {
    URL.revokeObjectURL(objectUrl);
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function bundleZip(files: ExtraOutputFile[]): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const entry of files) {
    zip.file(entry.name, entry.blob);
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

function extractCleanPageText(items: unknown[]): string {
  const lines: string[] = [];
  let currentLine = '';
  let lastY: number | null = null;

  for (const rawItem of items) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as PdfJsTextItem;
    if (typeof item.str !== 'string') continue;

    const currentY =
      Array.isArray(item.transform) && typeof item.transform[5] === 'number'
        ? item.transform[5]
        : null;

    if (lastY !== null && currentY !== null && Math.abs(currentY - lastY) > 4) {
      if (currentLine.trim()) {
        lines.push(currentLine.trimEnd());
      }
      currentLine = '';
    }

    if (item.str) {
      if (currentLine && !currentLine.endsWith(' ') && !item.str.startsWith(' ')) {
        // Preserve natural word separation when PDF omits trailing space chunks
        const prevChar = currentLine[currentLine.length - 1];
        const nextChar = item.str[0];
        const shouldSpace =
          /[A-Za-z0-9.,;:!?)]/.test(prevChar) && /[A-Za-z0-9(]/.test(nextChar);
        if (shouldSpace) {
          currentLine += ' ';
        }
      }
      currentLine += item.str;
    }

    if (item.hasEOL) {
      if (currentLine.trim()) {
        lines.push(currentLine.trimEnd());
      }
      currentLine = '';
      lastY = null;
      continue;
    }

    if (currentY !== null) {
      lastY = currentY;
    }
  }

  if (currentLine.trim()) {
    lines.push(currentLine.trimEnd());
  }

  return lines.join('\n').trim();
}

async function convertPdfToImages(
  item: QueueItem,
  targetFormat: 'png' | 'jpg' | 'webp',
  onProgress: EngineProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  const start = performance.now();
  throwIfAborted(signal);
  if (typeof document === 'undefined') {
    throw new Error('PDF rendering requires a browser canvas environment.');
  }

  onProgress(5, 'Loading PDF renderer...');
  const pdfjsLib = await getPdfJs();
  throwIfAborted(signal);

  const bytes = new Uint8Array(await readBlobArrayBuffer(item.file));
  const loadingTask = pdfjsLib.getDocument({ data: bytes });
  const pdfDoc = await loadingTask.promise;

  try {
    const totalPages = pdfDoc.numPages;
    const pages = parsePageRanges(item.options.pdf.pageRange ?? '', totalPages);
    if (pages.length === 0) {
      throw new Error(`No valid pages selected (PDF has ${totalPages} page${totalPages === 1 ? '' : 's'}).`);
    }

    const scale = clamp(item.options.pdf.scale || 2, 0.25, 5);
    const mimeType =
      targetFormat === 'jpg'
        ? 'image/jpeg'
        : targetFormat === 'webp'
          ? 'image/webp'
          : 'image/png';
    const quality =
      targetFormat === 'png'
        ? undefined
        : clamp((item.options.image?.quality ?? 90) / 100, 0.1, 1);
    const baseName = sanitizeBaseName(item.name);
    const padWidth = Math.max(1, String(totalPages).length);

    const rendered: ExtraOutputFile[] = [];

    for (let i = 0; i < pages.length; i += 1) {
      throwIfAborted(signal);
      const pageNum = pages[i];
      const pct = Math.round(10 + (i / pages.length) * 75);
      onProgress(pct, `Rendering page ${pageNum} of ${totalPages}...`);

      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        page.cleanup();
        throw new Error('Failed to create 2D canvas context for PDF rendering.');
      }

      // PDF pages assume a white paper backdrop when rasterizing.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;
      throwIfAborted(signal);

      const blob = await canvasToBlob(canvas, mimeType, quality);
      const padded = String(pageNum).padStart(padWidth, '0');
      rendered.push({
        name: `${baseName}_page_${padded}.${targetFormat}`,
        blob,
      });

      page.cleanup();
      canvas.width = 0;
      canvas.height = 0;
    }

    if (rendered.length === 1) {
      const single = rendered[0];
      const fileName =
        totalPages === 1
          ? buildOutputFileName(item.name, targetFormat)
          : buildOutputFileName(item.name, targetFormat, `page-${pages[0]}`);
      onProgress(100, 'Done');
      return {
        blob: single.blob,
        fileName,
        mimeType,
        size: single.blob.size,
        durationMs: Math.round(performance.now() - start),
        metadata: {
          pageCount: 1,
          totalPages,
          scale,
        },
      };
    }

    onProgress(90, 'Bundling pages into ZIP...');
    const zipBlob = await bundleZip(rendered);
    throwIfAborted(signal);
    onProgress(100, 'Done');

    return {
      blob: zipBlob,
      fileName: buildOutputFileName(item.name, 'zip', `${targetFormat}-pages`),
      mimeType: 'application/zip',
      size: zipBlob.size,
      durationMs: Math.round(performance.now() - start),
      extraFiles: rendered,
      metadata: {
        pageCount: rendered.length,
        totalPages,
        scale,
        outputFormat: targetFormat.toUpperCase(),
      },
    };
  } finally {
    await pdfDoc.destroy();
  }
}

async function convertPdfToText(
  item: QueueItem,
  onProgress: EngineProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  const start = performance.now();
  throwIfAborted(signal);

  onProgress(5, 'Loading PDF text extractor...');
  const pdfjsLib = await getPdfJs();
  throwIfAborted(signal);

  const bytes = new Uint8Array(await readBlobArrayBuffer(item.file));
  const loadingTask = pdfjsLib.getDocument({ data: bytes });
  const pdfDoc = await loadingTask.promise;

  try {
    const totalPages = pdfDoc.numPages;
    const pages = parsePageRanges(item.options.pdf.pageRange ?? '', totalPages);
    if (pages.length === 0) {
      throw new Error(`No valid pages selected (PDF has ${totalPages} page${totalPages === 1 ? '' : 's'}).`);
    }

    const pageTexts: string[] = [];
    for (let i = 0; i < pages.length; i += 1) {
      throwIfAborted(signal);
      const pageNum = pages[i];
      onProgress(
        Math.round(10 + (i / pages.length) * 80),
        `Extracting text from page ${pageNum} of ${totalPages}...`,
      );
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();
      const text = extractCleanPageText(content.items);
      pageTexts.push(pages.length > 1 ? `--- Page ${pageNum} ---\n\n${text}` : text);
      page.cleanup();
    }

    const fullText = pageTexts.join('\n\n');
    const blob = new Blob([fullText], { type: 'text/plain;charset=utf-8' });
    onProgress(100, 'Done');

    return {
      blob,
      fileName: buildOutputFileName(item.name, 'txt'),
      mimeType: 'text/plain;charset=utf-8',
      size: blob.size,
      durationMs: Math.round(performance.now() - start),
      previewText: truncatePreview(fullText),
      metadata: {
        pageCount: pages.length,
        totalPages,
        charCount: fullText.length,
      },
    };
  } finally {
    await pdfDoc.destroy();
  }
}

async function renderWatermarkPng(
  text: string,
  pageWidth: number,
  pageHeight: number,
  opacityPercent: number,
): Promise<Uint8Array | null> {
  if (typeof document === 'undefined') return null;
  try {
    const scale = 1.5;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(100, Math.min(1800, Math.round(pageWidth * scale)));
    canvas.height = Math.max(100, Math.min(2400, Math.round(pageHeight * scale)));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const fontSize = Math.max(18, Math.round(Math.min(canvas.width, canvas.height) * 0.036));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.globalAlpha = clamp(opacityPercent, 5, 85) / 100;
    ctx.fillStyle = '#334155';
    ctx.font = `600 ${fontSize}px Inter, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const textW = Math.max(fontSize * 3, ctx.measureText(text).width);
    const stepX = Math.round(textW + fontSize * 2.6);
    const stepY = Math.round(fontSize * 4.4);
    const diag = Math.ceil(Math.hypot(canvas.width, canvas.height));

    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((-32 * Math.PI) / 180);

    for (let y = -diag; y <= diag; y += stepY) {
      const offset = Math.abs(Math.round(y / stepY)) % 2 === 1 ? stepX / 2 : 0;
      for (let x = -diag; x <= diag; x += stepX) {
        ctx.fillText(text, x + offset, y);
      }
    }
    ctx.restore();

    const blob = await canvasToBlob(canvas, 'image/png');
    canvas.width = 0;
    canvas.height = 0;
    return new Uint8Array(await readBlobArrayBuffer(blob));
  } catch {
    return null;
  }
}

export async function applyPdfEnhancements(
  doc: PDFDocument,
  pdfOpts: PdfOptions,
): Promise<{
  rotated: number;
  watermarked: boolean;
  pageNumbered: boolean;
  metadataStripped: boolean;
}> {
  const pages = doc.getPages();
  const rotateDeg = pdfOpts.rotate ?? 0;
  const watermarkText = (pdfOpts.watermarkText ?? '').trim();
  const watermarkOpacity = clamp(pdfOpts.watermarkOpacity ?? 22, 5, 85);
  const addPageNumbers = Boolean(pdfOpts.addPageNumbers);
  const stripMetadata = Boolean(pdfOpts.stripMetadata);

  if (rotateDeg !== 0) {
    for (const page of pages) {
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + rotateDeg) % 360));
    }
  }

  let watermarked = false;
  if (watermarkText && pages.length > 0) {
    const firstSize = pages[0].getSize();
    const pngBytes = await renderWatermarkPng(
      watermarkText,
      firstSize.width,
      firstSize.height,
      watermarkOpacity,
    );

    if (pngBytes) {
      const embedded = await doc.embedPng(pngBytes);
      for (const page of pages) {
        const { width, height } = page.getSize();
        page.drawImage(embedded, { x: 0, y: 0, width, height });
      }
      watermarked = true;
    } else {
      // Fallback for non-canvas runtimes (ASCII safe via Helvetica)
      const safeAscii = watermarkText.replace(/[^\x20-\x7e]/g, '').trim() || 'WATERMARK';
      const font = await doc.embedFont(StandardFonts.HelveticaBold);
      for (const page of pages) {
        const { width, height } = page.getSize();
        const size = Math.max(16, Math.min(48, Math.round(width * 0.06)));
        const textWidth = font.widthOfTextAtSize(safeAscii, size);
        page.drawText(safeAscii, {
          x: Math.max(20, (width - textWidth * 0.7) / 2),
          y: height * 0.42,
          size,
          font,
          color: rgb(0.35, 0.38, 0.48),
          opacity: watermarkOpacity / 100,
          rotate: degrees(32),
        });
      }
      watermarked = true;
    }
  }

  if (addPageNumbers && pages.length > 0) {
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const total = pages.length;
    for (let i = 0; i < total; i += 1) {
      const page = pages[i];
      const { width } = page.getSize();
      const label = `${i + 1} / ${total}`;
      const fontSize = 9.5;
      const textWidth = font.widthOfTextAtSize(label, fontSize);
      page.drawText(label, {
        x: Math.max(12, (width - textWidth) / 2),
        y: 16,
        size: fontSize,
        font,
        color: rgb(0.42, 0.45, 0.52),
      });
    }
  }

  if (stripMetadata) {
    doc.setTitle('');
    doc.setAuthor('');
    doc.setSubject('');
    doc.setCreator('');
    doc.setProducer('');
    doc.setKeywords([]);
  }

  return {
    rotated: rotateDeg,
    watermarked,
    pageNumbered: addPageNumbers,
    metadataStripped: stripMetadata,
  };
}

async function compressPdfDocument(
  item: QueueItem,
  onProgress: EngineProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  const start = performance.now();
  throwIfAborted(signal);
  if (typeof document === 'undefined') {
    throw new Error('PDF compression requires a browser canvas environment.');
  }

  onProgress(5, 'Loading PDF renderer...');
  const pdfjsLib = await getPdfJs();
  throwIfAborted(signal);

  const bytes = new Uint8Array(await readBlobArrayBuffer(item.file));
  const loadingTask = pdfjsLib.getDocument({ data: bytes });
  const pdfDoc = await loadingTask.promise;

  try {
    const totalPages = pdfDoc.numPages;
    const pages = parsePageRanges(item.options.pdf.pageRange ?? '', totalPages);
    if (pages.length === 0) {
      throw new Error(`No valid pages selected (PDF has ${totalPages} page${totalPages === 1 ? '' : 's'}).`);
    }

    const renderScale = clamp(item.options.pdf.compressScale ?? 1.25, 0.5, 2.5);
    const jpegQuality = clamp((item.options.pdf.compressQuality ?? 65) / 100, 0.2, 0.95);
    const outDoc = await PDFDocument.create();

    for (let i = 0; i < pages.length; i += 1) {
      throwIfAborted(signal);
      const pageNum = pages[i];
      onProgress(
        Math.round(10 + (i / pages.length) * 75),
        `Compressing page ${pageNum} of ${totalPages}...`,
      );

      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const renderViewport = page.getViewport({ scale: renderScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(renderViewport.width));
      canvas.height = Math.max(1, Math.ceil(renderViewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        page.cleanup();
        throw new Error('Failed to create 2D canvas context for PDF compression.');
      }

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;
      throwIfAborted(signal);

      const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', jpegQuality);
      const jpegBytes = new Uint8Array(await readBlobArrayBuffer(jpegBlob));
      const embedded = await outDoc.embedJpg(jpegBytes);

      const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
      outPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: baseViewport.width,
        height: baseViewport.height,
      });

      page.cleanup();
      canvas.width = 0;
      canvas.height = 0;
    }

    onProgress(88, 'Applying PDF options & saving...');
    const applied = await applyPdfEnhancements(outDoc, item.options.pdf);
    const outBytes = await outDoc.save({ useObjectStreams: true });
    const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
    onProgress(100, 'Done');

    return {
      blob,
      fileName: buildOutputFileName(item.name, 'pdf', 'compressed'),
      mimeType: 'application/pdf',
      size: blob.size,
      durationMs: Math.round(performance.now() - start),
      metadata: {
        pageCount: pages.length,
        totalPages,
        mode: 'compress',
        quality: Math.round(jpegQuality * 100),
        ...(applied.watermarked ? { watermark: 'yes' } : {}),
        ...(applied.pageNumbered ? { pageNumbers: 'yes' } : {}),
        ...(applied.metadataStripped ? { metadataStripped: 'yes' } : {}),
      },
    };
  } finally {
    await pdfDoc.destroy();
  }
}

async function splitOrExtractPdf(
  item: QueueItem,
  onProgress: EngineProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  const start = performance.now();
  throwIfAborted(signal);

  onProgress(10, 'Loading PDF document...');
  const bytes = await readBlobArrayBuffer(item.file);
  const srcDoc = await PDFDocument.load(bytes);
  const totalPages = srcDoc.getPageCount();
  const pdfOpts = item.options.pdf;
  const rawRange = pdfOpts.pageRange?.trim() ?? '';

  const hasEnhancements =
    Boolean(pdfOpts.rotate) ||
    Boolean(pdfOpts.watermarkText && pdfOpts.watermarkText.trim()) ||
    Boolean(pdfOpts.addPageNumbers) ||
    Boolean(pdfOpts.stripMetadata);

  if (rawRange.length > 0 || hasEnhancements) {
    const pages = parsePageRanges(rawRange, totalPages);
    if (pages.length === 0) {
      throw new Error(`No valid pages matched "${rawRange}" (PDF has ${totalPages} page${totalPages === 1 ? '' : 's'}).`);
    }

    onProgress(40, `Processing ${pages.length} page${pages.length === 1 ? '' : 's'}...`);
    const outDoc = await PDFDocument.create();
    const copiedPages = await outDoc.copyPages(
      srcDoc,
      pages.map((p) => p - 1),
    );
    for (const page of copiedPages) {
      throwIfAborted(signal);
      outDoc.addPage(page);
    }

    onProgress(70, 'Applying PDF enhancements...');
    const applied = await applyPdfEnhancements(outDoc, pdfOpts);

    onProgress(88, 'Saving PDF...');
    const outBytes = await outDoc.save();
    const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
    onProgress(100, 'Done');

    const suffix = rawRange.length > 0 ? 'extracted' : applied.watermarked ? 'watermarked' : 'processed';
    return {
      blob,
      fileName: buildOutputFileName(item.name, 'pdf', suffix),
      mimeType: 'application/pdf',
      size: blob.size,
      durationMs: Math.round(performance.now() - start),
      metadata: {
        pageCount: pages.length,
        totalPages,
        ...(rawRange.length > 0 ? { pages: pages.join(', ') } : {}),
        ...(applied.rotated ? { rotated: applied.rotated } : {}),
        ...(applied.watermarked ? { watermark: 'yes' } : {}),
        ...(applied.pageNumbered ? { pageNumbers: 'yes' } : {}),
        ...(applied.metadataStripped ? { metadataStripped: 'yes' } : {}),
      },
    };
  }

  if (totalPages <= 1) {
    onProgress(70, 'Saving PDF...');
    const cleanBytes = await srcDoc.save();
    const blob = new Blob([new Uint8Array(cleanBytes)], { type: 'application/pdf' });
    onProgress(100, 'Done');

    return {
      blob,
      fileName: buildOutputFileName(item.name, 'pdf', 'clean'),
      mimeType: 'application/pdf',
      size: blob.size,
      durationMs: Math.round(performance.now() - start),
      metadata: {
        pageCount: totalPages,
        totalPages,
      },
    };
  }

  const baseName = sanitizeBaseName(item.name);
  const padWidth = Math.max(1, String(totalPages).length);
  const splitFiles: ExtraOutputFile[] = [];

  for (let i = 0; i < totalPages; i += 1) {
    throwIfAborted(signal);
    const pageNum = i + 1;
    onProgress(
      Math.round(15 + (i / totalPages) * 70),
      `Splitting page ${pageNum} of ${totalPages}...`,
    );

    const singleDoc = await PDFDocument.create();
    const [copied] = await singleDoc.copyPages(srcDoc, [i]);
    singleDoc.addPage(copied);
    const singleBytes = await singleDoc.save();
    const padded = String(pageNum).padStart(padWidth, '0');
    splitFiles.push({
      name: `${baseName}_page_${padded}.pdf`,
      blob: new Blob([new Uint8Array(singleBytes)], { type: 'application/pdf' }),
    });
  }

  onProgress(90, 'Bundling split PDFs into ZIP...');
  const zipBlob = await bundleZip(splitFiles);
  throwIfAborted(signal);
  onProgress(100, 'Done');

  return {
    blob: zipBlob,
    fileName: buildOutputFileName(item.name, 'zip', 'split-pages'),
    mimeType: 'application/zip',
    size: zipBlob.size,
    durationMs: Math.round(performance.now() - start),
    extraFiles: splitFiles,
    metadata: {
      pageCount: totalPages,
      totalPages,
      splitFiles: totalPages,
    },
  };
}

export async function mergePdfFiles(
  files: File[],
  onProgress?: EngineProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (files.length < 2) {
    throw new Error('Select at least 2 PDF files to merge.');
  }

  const start = performance.now();
  throwIfAborted(signal);
  onProgress?.(5, 'Initializing merged PDF...');

  const mergedDoc = await PDFDocument.create();
  let totalPages = 0;

  for (let i = 0; i < files.length; i += 1) {
    throwIfAborted(signal);
    const file = files[i];
    onProgress?.(
      Math.round(10 + (i / files.length) * 75),
      `Merging ${file.name} (${i + 1}/${files.length})...`,
    );

    const srcBytes = await readBlobArrayBuffer(file);
    const srcDoc = await PDFDocument.load(srcBytes);
    const indices = srcDoc.getPageIndices();
    const copiedPages = await mergedDoc.copyPages(srcDoc, indices);
    for (const page of copiedPages) {
      mergedDoc.addPage(page);
    }
    totalPages += copiedPages.length;
  }

  throwIfAborted(signal);
  onProgress?.(90, 'Finalizing merged PDF...');
  const mergedBytes = await mergedDoc.save();
  const blob = new Blob([new Uint8Array(mergedBytes)], { type: 'application/pdf' });
  onProgress?.(100, 'Done');

  return {
    blob,
    fileName: buildOutputFileName(files[0].name, 'pdf', 'merged'),
    mimeType: 'application/pdf',
    size: blob.size,
    durationMs: Math.round(performance.now() - start),
    metadata: {
      pageCount: totalPages,
      sourceFiles: files.length,
    },
  };
}

export async function imagesToPdf(
  files: File[],
  options: PdfOptions,
  onProgress?: EngineProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  if (files.length === 0) {
    throw new Error('Select at least 1 image file to convert to PDF.');
  }

  const start = performance.now();
  throwIfAborted(signal);
  onProgress?.(5, 'Creating PDF document...');

  const pdfDoc = await PDFDocument.create();
  const margin = Math.max(0, Number.isFinite(options.margin) ? options.margin : 24);
  const pageSize = options.pageSize || 'a4';

  for (let i = 0; i < files.length; i += 1) {
    throwIfAborted(signal);
    const file = files[i];
    onProgress?.(
      Math.round(10 + (i / files.length) * 75),
      `Embedding ${file.name} (${i + 1}/${files.length})...`,
    );

    const rawBytes = new Uint8Array(await readBlobArrayBuffer(file));
    const isPng = hasMagicBytes(rawBytes, PNG_MAGIC);
    const isJpeg = hasMagicBytes(rawBytes, JPEG_MAGIC);

    const embeddedImage = isPng
      ? await pdfDoc.embedPng(rawBytes)
      : isJpeg
        ? await pdfDoc.embedJpg(rawBytes)
        : await pdfDoc.embedPng(await rasterizeImageFileToPng(file, rawBytes));

    const imgWidth = embeddedImage.width;
    const imgHeight = embeddedImage.height;

    if (pageSize === 'fit') {
      const pageW = imgWidth + margin * 2;
      const pageH = imgHeight + margin * 2;
      const page = pdfDoc.addPage([pageW, pageH]);
      page.drawImage(embeddedImage, {
        x: margin,
        y: margin,
        width: imgWidth,
        height: imgHeight,
      });
    } else {
      const [pageW, pageH] = PAGE_SIZES[pageSize] ?? PAGE_SIZES.a4;
      const availW = Math.max(1, pageW - margin * 2);
      const availH = Math.max(1, pageH - margin * 2);
      const scale = Math.min(availW / imgWidth, availH / imgHeight);
      const drawW = imgWidth * scale;
      const drawH = imgHeight * scale;
      const x = (pageW - drawW) / 2;
      const y = (pageH - drawH) / 2;

      const page = pdfDoc.addPage([pageW, pageH]);
      page.drawImage(embeddedImage, {
        x,
        y,
        width: drawW,
        height: drawH,
      });
    }
  }

  throwIfAborted(signal);
  onProgress?.(90, 'Saving PDF...');
  const pdfBytes = await pdfDoc.save();
  const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
  const fileName =
    files.length === 1
      ? buildOutputFileName(files[0].name, 'pdf')
      : buildOutputFileName(files[0].name, 'pdf', 'images');

  onProgress?.(100, 'Done');
  return {
    blob,
    fileName,
    mimeType: 'application/pdf',
    size: blob.size,
    durationMs: Math.round(performance.now() - start),
    metadata: {
      pageCount: files.length,
      sourceFiles: files.length,
      pageSize,
    },
  };
}

export const pdfEngine: ConversionEngine = {
  async convert(
    item: QueueItem,
    onProgress: EngineProgressCallback,
    signal?: AbortSignal,
  ): Promise<ConversionResult> {
    const target = item.targetFormat.toLowerCase();

    if (item.category === 'image' && target === 'pdf') {
      return imagesToPdf([item.file], item.options.pdf, onProgress, signal);
    }

    if (target === 'png' || target === 'jpg' || target === 'webp') {
      return convertPdfToImages(item, target, onProgress, signal);
    }

    if (target === 'pdf') {
      if (item.options.pdf.mode === 'compress') {
        return compressPdfDocument(item, onProgress, signal);
      }
      return splitOrExtractPdf(item, onProgress, signal);
    }

    if (target === 'txt') {
      return convertPdfToText(item, onProgress, signal);
    }

    throw new Error(`Unsupported PDF conversion target: ${item.sourceFormat} -> ${item.targetFormat}`);
  },
};
