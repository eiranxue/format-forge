import type {
  ConversionEngine,
  ConversionResult,
  CropAspectPreset,
  EngineProgressCallback,
  ImageOptions,
  QueueItem,
} from '@/types/converter';
import { buildOutputFileName } from '@/lib/fileUtils';
import { getFormatSpec } from '@/lib/formats';
import { checkAvifEncodeSupport } from '@/lib/swRegister';
import { encodeBmp } from './bmpEncoder';
import { canvasToPngBytes, encodeIco } from './icoEncoder';

export interface ImageExifSummary {
  hasExif: boolean;
  tags: string[];
}

export interface TargetDimensions {
  width: number;
  height: number;
  drawWidth: number;
  drawHeight: number;
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface EncodedImageFrame {
  blob: Blob;
  width: number;
  height: number;
}

export interface TargetSizeCompressionOptions {
  targetBytes: number;
  lossy: boolean;
  initialQuality: number;
  baseWidth: number;
  baseHeight: number;
  minQuality?: number;
  minScale?: number;
  minDimension?: number;
  maxScalePasses?: number;
  qualitySearchIterations?: number;
  refineSearchIterations?: number;
  encode: (quality: number | undefined, scale: number) => Promise<EncodedImageFrame>;
  onProgress?: EngineProgressCallback;
  signal?: AbortSignal;
}

export interface TargetSizeCompressionResult {
  blob: Blob;
  width: number;
  height: number;
  scale: number;
  quality?: number;
  targetSizeMet: 'yes' | 'best-effort';
  attempts: number;
}

const DEFAULT_ICO_SIZES = [16, 32, 48, 256];
const DEFAULT_SVG_SIZE = 1024;
const MAX_EXIF_SCAN_BYTES = 512 * 1024;
const DEFAULT_MIN_QUALITY = 0.08;
const DEFAULT_MIN_SCALE = 0.1;
const DEFAULT_MIN_DIMENSION = 64;
const DEFAULT_MAX_SCALE_PASSES = 6;
const DEFAULT_QUALITY_SEARCH_ITERATIONS = 7;
const DEFAULT_REFINE_SEARCH_ITERATIONS = 4;
const QUALITY_STOP_EPSILON = 0.02;
const REFINE_MAX_QUALITY = 0.88;
const SUPPORTED_INPUT_FORMATS = new Set([
  'jpg',
  'jpeg',
  'jfif',
  'pjpeg',
  'png',
  'webp',
  'avif',
  'gif',
  'bmp',
  'svg',
  'svgz',
  'ico',
  'heic',
  'heif',
]);

const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // "Exif\0\0"
const XMP_HEADER = 'http://ns.adobe.com/xap/1.0/\0';
const ICC_HEADER = 'ICC_PROFILE\0';
const PHOTOSHOP_HEADER = 'Photoshop 3.0\0';
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const UNIT_TO_PX: Record<string, number> = {
  px: 1,
  pt: 96 / 72,
  pc: 16,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
};

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
}

function normalizeFormat(format: string): string {
  const cleaned = format.trim().toLowerCase().replace(/^\./, '');
  return getFormatSpec(cleaned)?.id ?? cleaned;
}

function startsWithBytes(data: Uint8Array, offset: number, prefix: readonly number[]): boolean {
  if (offset + prefix.length > data.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (data[offset + i] !== prefix[i]) return false;
  }
  return true;
}

function readAscii(data: Uint8Array, offset: number, length: number): string {
  const end = Math.min(offset + length, data.length);
  let out = '';
  for (let i = offset; i < end; i += 1) {
    out += String.fromCharCode(data[i]);
  }
  return out;
}

function sanitizeAsciiLabel(raw: string): string {
  return raw
    .replace(/\0/g, '')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function readTiffAsciiValue(
  tiff: Uint8Array,
  view: DataView,
  littleEndian: boolean,
  entryOffset: number,
  count: number,
): string | null {
  if (count <= 0 || count > 256) return null;
  let valueStart = entryOffset + 8;
  if (count > 4) {
    valueStart = view.getUint32(entryOffset + 8, littleEndian);
  }
  if (valueStart + count > tiff.length) return null;
  const label = sanitizeAsciiLabel(readAscii(tiff, valueStart, count));
  return label || null;
}

function parseTiffIfd0(tiff: Uint8Array, tags: Set<string>): void {
  if (tiff.length < 8) return;
  const byteOrder = readAscii(tiff, 0, 2);
  let littleEndian: boolean;
  if (byteOrder === 'II') {
    littleEndian = true;
  } else if (byteOrder === 'MM') {
    littleEndian = false;
  } else {
    return;
  }

  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  if (view.getUint16(2, littleEndian) !== 0x002a) return;

  const ifd0Offset = view.getUint32(4, littleEndian);
  if (ifd0Offset + 2 > tiff.length) return;

  const entryCount = Math.min(view.getUint16(ifd0Offset, littleEndian), 256);
  let make: string | null = null;
  let model: string | null = null;

  for (let i = 0; i < entryCount; i += 1) {
    const entryOffset = ifd0Offset + 2 + i * 12;
    if (entryOffset + 12 > tiff.length) break;

    const tagId = view.getUint16(entryOffset, littleEndian);
    const fieldType = view.getUint16(entryOffset + 2, littleEndian);
    const count = view.getUint32(entryOffset + 4, littleEndian);

    if (tagId === 0x010f && fieldType === 2) {
      make = readTiffAsciiValue(tiff, view, littleEndian, entryOffset, count);
    } else if (tagId === 0x0110 && fieldType === 2) {
      model = readTiffAsciiValue(tiff, view, littleEndian, entryOffset, count);
    } else if (tagId === 0x0112) {
      tags.add('Orientation');
    } else if (tagId === 0x0131) {
      tags.add('Software');
    } else if (tagId === 0x0132) {
      tags.add('Date/Time');
    } else if (tagId === 0x8825) {
      tags.add('GPS');
    }
  }

  if (make || model) {
    const parts: string[] = [];
    if (make) parts.push(make);
    if (model && (!make || !model.toLowerCase().startsWith(make.toLowerCase()))) {
      parts.push(model);
    }
    tags.add(`Camera: ${parts.join(' ')}`);
  }
}

function parseJpegMetadata(bytes: Uint8Array, tags: Set<string>): void {
  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= bytes.length) break;

    const marker = bytes[offset];
    offset += 1;

    // End of image or start of scan (no more metadata headers)
    if (marker === 0xd9 || marker === 0xda) break;
    // Standalone markers without length field
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;

    if (offset + 2 > bytes.length) break;
    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2) break;

    const payloadStart = offset + 2;
    const payloadEnd = Math.min(offset + segmentLength, bytes.length);
    const payload = bytes.subarray(payloadStart, payloadEnd);

    if (marker === 0xe1) {
      if (startsWithBytes(payload, 0, EXIF_HEADER)) {
        tags.add('EXIF');
        parseTiffIfd0(payload.subarray(EXIF_HEADER.length), tags);
      } else if (readAscii(payload, 0, XMP_HEADER.length) === XMP_HEADER) {
        tags.add('XMP');
      }
    } else if (marker === 0xed) {
      if (
        readAscii(payload, 0, PHOTOSHOP_HEADER.length) === PHOTOSHOP_HEADER ||
        payload.length > 0
      ) {
        tags.add('IPTC');
      }
    } else if (marker === 0xe2) {
      if (readAscii(payload, 0, ICC_HEADER.length) === ICC_HEADER) {
        tags.add('ICC Profile');
      }
    } else if (marker === 0xfe && payload.length > 0) {
      tags.add('Comment');
    }

    offset += segmentLength;
  }
}

function parsePngMetadata(bytes: Uint8Array, tags: Set<string>): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = PNG_SIGNATURE.length;

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset, false);
    const chunkType = readAscii(bytes, offset + 4, 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;

    if (chunkType === 'IEND') break;
    if (dataEnd > bytes.length) break;

    if (chunkType === 'eXIf') {
      tags.add('EXIF');
      parseTiffIfd0(bytes.subarray(dataStart, dataEnd), tags);
    } else if (chunkType === 'tEXt' || chunkType === 'zTXt' || chunkType === 'iTXt') {
      const nullIndex = bytes.indexOf(0, dataStart);
      const keyEnd = nullIndex >= dataStart && nullIndex < dataEnd ? nullIndex : Math.min(dataEnd, dataStart + 64);
      const keyword = readAscii(bytes, dataStart, keyEnd - dataStart);
      const lowerKeyword = keyword.toLowerCase();
      if (lowerKeyword.includes('adobe.xmp')) {
        tags.add('XMP');
      } else if (lowerKeyword.includes('exif')) {
        tags.add('EXIF');
      } else if (keyword.length > 0) {
        tags.add('PNG Text');
      }
    } else if (chunkType === 'iCCP') {
      tags.add('ICC Profile');
    } else if (chunkType === 'tIME') {
      tags.add('Date/Time');
    }

    offset = dataEnd + 4;
  }
}

function parseWebpMetadata(bytes: Uint8Array, tags: Set<string>): void {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const fourCC = readAscii(bytes, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);

    if (fourCC === 'EXIF') {
      tags.add('EXIF');
      const dataStart = offset + 8;
      const dataEnd = Math.min(dataStart + chunkSize, bytes.length);
      const payload = bytes.subarray(dataStart, dataEnd);
      const tiffPayload = startsWithBytes(payload, 0, EXIF_HEADER)
        ? payload.subarray(EXIF_HEADER.length)
        : payload;
      parseTiffIfd0(tiffPayload, tags);
    } else if (fourCC === 'XMP ') {
      tags.add('XMP');
    } else if (fourCC === 'ICCP') {
      tags.add('ICC Profile');
    }

    offset += 8 + chunkSize + (chunkSize % 2);
  }
}

async function readLeadingBytes(file: Blob, maxBytes: number): Promise<Uint8Array> {
  const slice = file.size > maxBytes ? file.slice(0, maxBytes) : file;
  if (typeof slice.arrayBuffer === 'function') {
    return new Uint8Array(await slice.arrayBuffer());
  }
  if (typeof FileReader !== 'undefined') {
    return new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (reader.result && typeof reader.result !== 'string') {
          resolve(new Uint8Array(reader.result));
        } else {
          reject(new Error('Failed to read image bytes.'));
        }
      };
      reader.onerror = () => reject(reader.error ?? new Error('FileReader error.'));
      reader.readAsArrayBuffer(slice);
    });
  }
  return new Uint8Array(await new Response(slice).arrayBuffer());
}

/**
 * Lightweight binary metadata inspector for JPEG, PNG, and WebP files.
 * Detects EXIF, XMP, IPTC, ICC Profile, GPS, Camera Make/Model, and PNG text chunks.
 * Never throws on invalid, empty, or unsupported inputs.
 */
export async function inspectImageExif(file: File): Promise<ImageExifSummary> {
  try {
    if (!file || file.size < 4) {
      return { hasExif: false, tags: [] };
    }
    const bytes = await readLeadingBytes(file, MAX_EXIF_SCAN_BYTES);
    const tags = new Set<string>();

    if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
      parseJpegMetadata(bytes, tags);
    } else if (startsWithBytes(bytes, 0, PNG_SIGNATURE)) {
      parsePngMetadata(bytes, tags);
    } else if (
      bytes.length >= 12 &&
      readAscii(bytes, 0, 4) === 'RIFF' &&
      readAscii(bytes, 8, 4) === 'WEBP'
    ) {
      parseWebpMetadata(bytes, tags);
    }

    return {
      hasExif: tags.size > 0,
      tags: Array.from(tags),
    };
  } catch {
    return { hasExif: false, tags: [] };
  }
}

/**
 * Pure helper computing output canvas dimensions and pre-rotation draw dimensions
 * from source size and `ImageOptions`.
 */
export function computeTargetDimensions(
  srcWidth: number,
  srcHeight: number,
  options: Pick<ImageOptions, 'width' | 'height' | 'scalePercent' | 'keepAspectRatio' | 'rotate'>,
): TargetDimensions {
  const safeSrcW = Math.max(1, Math.round(Number.isFinite(srcWidth) ? srcWidth : 1));
  const safeSrcH = Math.max(1, Math.round(Number.isFinite(srcHeight) ? srcHeight : 1));

  const reqW =
    typeof options.width === 'number' && Number.isFinite(options.width) && options.width > 0
      ? Math.round(options.width)
      : undefined;
  const reqH =
    typeof options.height === 'number' && Number.isFinite(options.height) && options.height > 0
      ? Math.round(options.height)
      : undefined;
  const scalePercent =
    typeof options.scalePercent === 'number' &&
    Number.isFinite(options.scalePercent) &&
    options.scalePercent > 0
      ? options.scalePercent
      : undefined;

  let drawW = safeSrcW;
  let drawH = safeSrcH;

  if (reqW !== undefined && reqH !== undefined) {
    if (options.keepAspectRatio) {
      const ratio = Math.min(reqW / safeSrcW, reqH / safeSrcH);
      drawW = Math.round(safeSrcW * ratio);
      drawH = Math.round(safeSrcH * ratio);
    } else {
      drawW = reqW;
      drawH = reqH;
    }
  } else if (reqW !== undefined) {
    drawW = reqW;
    drawH = options.keepAspectRatio ? Math.round(safeSrcH * (reqW / safeSrcW)) : safeSrcH;
  } else if (reqH !== undefined) {
    drawH = reqH;
    drawW = options.keepAspectRatio ? Math.round(safeSrcW * (reqH / safeSrcH)) : safeSrcW;
  } else if (scalePercent !== undefined) {
    const factor = scalePercent / 100;
    drawW = Math.round(safeSrcW * factor);
    drawH = Math.round(safeSrcH * factor);
  }

  const drawWidth = Math.max(1, drawW);
  const drawHeight = Math.max(1, drawH);

  const swapsAxes = options.rotate === 90 || options.rotate === 270;
  return {
    width: swapsAxes ? drawHeight : drawWidth,
    height: swapsAxes ? drawWidth : drawHeight,
    drawWidth,
    drawHeight,
  };
}

function parseSvgLength(value: string | null): number | null {
  if (!value) return null;
  const match = value.trim().match(/^([+-]?(?:\d+\.?\d*|\.\d+))([a-z%]*)$/i);
  if (!match) return null;
  const num = Number.parseFloat(match[1]);
  const unit = match[2].toLowerCase();
  if (!Number.isFinite(num) || num <= 0 || unit === '%') return null;
  const multiplier = unit === '' ? 1 : UNIT_TO_PX[unit];
  if (!multiplier) return null;
  return num * multiplier;
}

function prepareSvgBlob(svgText: string): { blob: Blob; width: number; height: number } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const svgEl = doc.documentElement;

  let width = parseSvgLength(svgEl?.getAttribute('width') ?? null);
  let height = parseSvgLength(svgEl?.getAttribute('height') ?? null);

  let vbWidth: number | null = null;
  let vbHeight: number | null = null;
  const viewBox = svgEl?.getAttribute('viewBox');
  if (viewBox) {
    const parts = viewBox
      .trim()
      .split(/[\s,]+/)
      .map((part) => Number.parseFloat(part));
    if (parts.length === 4 && Number.isFinite(parts[2]) && parts[2] > 0 && Number.isFinite(parts[3]) && parts[3] > 0) {
      vbWidth = parts[2];
      vbHeight = parts[3];
    }
  }

  if (width === null && height === null) {
    if (vbWidth !== null && vbHeight !== null) {
      width = vbWidth;
      height = vbHeight;
    } else {
      width = DEFAULT_SVG_SIZE;
      height = DEFAULT_SVG_SIZE;
    }
  } else if (width === null && height !== null) {
    width = vbWidth !== null && vbHeight !== null ? height * (vbWidth / vbHeight) : height;
  } else if (width !== null && height === null) {
    height = vbWidth !== null && vbHeight !== null ? width * (vbHeight / vbWidth) : width;
  }

  const finalWidth = Math.max(1, Math.round(width ?? DEFAULT_SVG_SIZE));
  const finalHeight = Math.max(1, Math.round(height ?? DEFAULT_SVG_SIZE));

  // Ensure explicit pixel width/height attributes so all browsers rasterize unitless SVGs cleanly.
  if (svgEl && svgEl.localName.toLowerCase() === 'svg' && !doc.querySelector('parsererror')) {
    const hasAbsWidth = parseSvgLength(svgEl.getAttribute('width')) !== null;
    const hasAbsHeight = parseSvgLength(svgEl.getAttribute('height')) !== null;
    if (!hasAbsWidth || !hasAbsHeight) {
      svgEl.setAttribute('width', String(finalWidth));
      svgEl.setAttribute('height', String(finalHeight));
      const serialized = new XMLSerializer().serializeToString(svgEl);
      return {
        blob: new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' }),
        width: finalWidth,
        height: finalHeight,
      };
    }
  }

  return {
    blob: new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }),
    width: finalWidth,
    height: finalHeight,
  };
}

async function decodeHeicToPngBlob(file: File): Promise<Blob> {
  const mod = await import('heic2any');
  const candidate = mod as unknown as {
    default?: (opts: { blob: Blob; toType?: string; quality?: number }) => Promise<Blob | Blob[]>;
    heic2any?: (opts: { blob: Blob; toType?: string; quality?: number }) => Promise<Blob | Blob[]>;
  };
  const heic2anyFn =
    typeof mod === 'function'
      ? (mod as unknown as (opts: { blob: Blob; toType?: string; quality?: number }) => Promise<Blob | Blob[]>)
      : typeof candidate.default === 'function'
        ? candidate.default
        : candidate.heic2any;

  if (typeof heic2anyFn !== 'function') {
    throw new Error('Failed to load HEIC decoder module.');
  }

  const converted = await heic2anyFn({
    blob: file,
    toType: 'image/png',
  });
  const blob = Array.isArray(converted) ? converted[0] : converted;
  if (!blob) {
    throw new Error('HEIC decoding returned an empty image.');
  }
  return blob;
}

async function readSvgzText(file: File): Promise<string> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Compressed SVGZ decoding is not supported in this browser.');
  }
  const decompressed = file.stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(decompressed).text();
}

function loadImageElement(
  blob: Blob,
  signal?: AbortSignal,
): Promise<HTMLImageElement> {
  throwIfAborted(signal);
  const url = URL.createObjectURL(blob);

  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';

    let settled = false;
    const cleanup = () => {
      img.onload = null;
      img.onerror = null;
      signal?.removeEventListener('abort', handleAbort);
      URL.revokeObjectURL(url);
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };

    img.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(img);
    };

    img.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Failed to decode image in browser.'));
    };

    signal?.addEventListener('abort', handleAbort, { once: true });
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error(`Canvas encoding failed for ${mimeType}.`));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

function createCanvas(width: number, height: number, alpha = true): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha });
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context.');
  }
  return { canvas, ctx };
}

const CROP_ASPECT_RATIOS: Record<Exclude<CropAspectPreset, 'original'>, number> = {
  '1:1': 1,
  '16:9': 16 / 9,
  '4:3': 4 / 3,
  '3:2': 3 / 2,
  '9:16': 9 / 16,
  '21:9': 21 / 9,
};

/**
 * Pure helper computing a centered aspect-ratio cover crop rectangle.
 */
export function computeCropRect(
  srcWidth: number,
  srcHeight: number,
  cropAspect?: CropAspectPreset,
): CropRect {
  const safeW = Math.max(1, Math.round(Number.isFinite(srcWidth) ? srcWidth : 1));
  const safeH = Math.max(1, Math.round(Number.isFinite(srcHeight) ? srcHeight : 1));
  if (!cropAspect || cropAspect === 'original') {
    return { sx: 0, sy: 0, sw: safeW, sh: safeH };
  }
  const targetRatio = CROP_ASPECT_RATIOS[cropAspect];
  if (!targetRatio) {
    return { sx: 0, sy: 0, sw: safeW, sh: safeH };
  }

  const srcRatio = safeW / safeH;
  if (Math.abs(srcRatio - targetRatio) < 0.001) {
    return { sx: 0, sy: 0, sw: safeW, sh: safeH };
  }

  if (srcRatio > targetRatio) {
    const sw = Math.max(1, Math.round(safeH * targetRatio));
    const sx = Math.max(0, Math.floor((safeW - sw) / 2));
    return { sx, sy: 0, sw, sh: safeH };
  }

  const sh = Math.max(1, Math.round(safeW / targetRatio));
  const sy = Math.max(0, Math.floor((safeH - sh) / 2));
  return { sx: 0, sy, sw: safeW, sh };
}

/**
 * Builds a CSS/Canvas 2D filter string from preset and manual color sliders.
 */
export function buildCanvasFilterString(
  options: Pick<ImageOptions, 'filterPreset' | 'brightness' | 'contrast' | 'saturation' | 'blur'>,
): string {
  const parts: string[] = [];

  switch (options.filterPreset) {
    case 'grayscale':
      parts.push('grayscale(100%)');
      break;
    case 'sepia':
      parts.push('sepia(85%)');
      break;
    case 'vivid':
      parts.push('contrast(112%)', 'saturate(135%)');
      break;
    case 'warm':
      parts.push('sepia(24%)', 'saturate(118%)', 'brightness(104%)');
      break;
    case 'cool':
      parts.push('hue-rotate(12deg)', 'saturate(112%)', 'contrast(105%)');
      break;
    case 'invert':
      parts.push('invert(100%)');
      break;
    default:
      break;
  }

  if (typeof options.brightness === 'number' && options.brightness !== 100) {
    parts.push(`brightness(${clampNumber(options.brightness, 20, 200)}%)`);
  }
  if (typeof options.contrast === 'number' && options.contrast !== 100) {
    parts.push(`contrast(${clampNumber(options.contrast, 20, 200)}%)`);
  }
  if (typeof options.saturation === 'number' && options.saturation !== 100) {
    parts.push(`saturate(${clampNumber(options.saturation, 0, 250)}%)`);
  }
  if (typeof options.blur === 'number' && options.blur > 0) {
    parts.push(`blur(${clampNumber(options.blur, 0, 20)}px)`);
  }

  return parts.length > 0 ? parts.join(' ') : 'none';
}

/**
 * Renders a tiled diagonal or positioned text watermark onto a 2D canvas context.
 */
export function applyWatermarkToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options: Pick<
    ImageOptions,
    'watermarkText' | 'watermarkMode' | 'watermarkOpacity' | 'watermarkSize' | 'watermarkColor' | 'watermarkAngle'
  >,
): void {
  const text = (options.watermarkText ?? '').trim();
  if (!text) return;

  const mode = options.watermarkMode ?? 'tile';
  const opacity = clampNumber(options.watermarkOpacity ?? 28, 5, 100) / 100;
  const baseScale = Math.max(0.5, Math.min(2.5, Math.min(width, height) / 800));
  const fontSize = Math.max(12, Math.round((options.watermarkSize ?? 28) * baseScale));
  const color = options.watermarkColor || '#ffffff';
  const angleDeg = clampNumber(options.watermarkAngle ?? -30, -90, 90);

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.fillStyle = color;
  ctx.font = `600 ${fontSize}px Inter, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = Math.max(2, Math.round(fontSize * 0.14));
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 1;

  if (mode === 'tile') {
    const metrics = ctx.measureText(text);
    const textW = Math.max(fontSize * 3, metrics.width);
    const stepX = Math.round(textW + fontSize * 2.8);
    const stepY = Math.round(fontSize * 4.2);
    const diag = Math.ceil(Math.hypot(width, height));

    ctx.translate(width / 2, height / 2);
    ctx.rotate((angleDeg * Math.PI) / 180);
    ctx.textAlign = 'center';

    for (let y = -diag; y <= diag; y += stepY) {
      const rowOffset = Math.abs(Math.round(y / stepY)) % 2 === 1 ? stepX / 2 : 0;
      for (let x = -diag; x <= diag; x += stepX) {
        ctx.fillText(text, x + rowOffset, y);
      }
    }
  } else {
    const pad = Math.max(16, Math.round(fontSize * 0.9));
    let x = width / 2;
    let y = height / 2;
    if (mode === 'bottom-right') {
      ctx.textAlign = 'right';
      x = width - pad;
      y = height - pad;
    } else if (mode === 'bottom-left') {
      ctx.textAlign = 'left';
      x = pad;
      y = height - pad;
    } else if (mode === 'top-right') {
      ctx.textAlign = 'right';
      x = width - pad;
      y = pad;
    } else {
      ctx.textAlign = 'center';
    }
    ctx.translate(x, y);
    if (mode === 'center' && angleDeg !== 0) {
      ctx.rotate((angleDeg * Math.PI) / 180);
    }
    ctx.fillText(text, 0, 0);
  }

  ctx.restore();
}

function drawRoundedClipPath(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  radiusPercent: number,
): void {
  const pct = clampNumber(radiusPercent, 0, 50);
  if (pct <= 0) return;
  const r = Math.min(width, height) * (pct / 100);
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.arcTo(width, 0, width, height, r);
  ctx.arcTo(width, height, 0, height, r);
  ctx.arcTo(0, height, 0, 0, r);
  ctx.arcTo(0, 0, width, 0, r);
  ctx.closePath();
  ctx.clip();
}

function drawTransformedToCanvas(
  source: HTMLImageElement,
  crop: CropRect,
  dims: TargetDimensions,
  options: ImageOptions,
  fillBackground: boolean,
): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(dims.width, dims.height, !fillBackground);

  ctx.save();
  if (!fillBackground && typeof options.borderRadius === 'number' && options.borderRadius > 0) {
    drawRoundedClipPath(ctx, dims.width, dims.height, options.borderRadius);
  }

  if (fillBackground) {
    ctx.fillStyle = options.backgroundColor || '#ffffff';
    ctx.fillRect(0, 0, dims.width, dims.height);
  }

  ctx.save();
  ctx.translate(dims.width / 2, dims.height / 2);
  if (options.rotate !== 0) {
    ctx.rotate((options.rotate * Math.PI) / 180);
  }
  if (options.flipH || options.flipV) {
    ctx.scale(options.flipH ? -1 : 1, options.flipV ? -1 : 1);
  }
  const filterStr = buildCanvasFilterString(options);
  if (filterStr !== 'none' && 'filter' in ctx) {
    ctx.filter = filterStr;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    source,
    crop.sx,
    crop.sy,
    crop.sw,
    crop.sh,
    -dims.drawWidth / 2,
    -dims.drawHeight / 2,
    dims.drawWidth,
    dims.drawHeight,
  );
  ctx.restore();

  if (options.watermarkText && options.watermarkText.trim()) {
    applyWatermarkToCanvas(ctx, dims.width, dims.height, options);
  }
  ctx.restore();

  return canvas;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function computeEffectiveMinScale(
  baseWidth: number,
  baseHeight: number,
  minScale: number,
  minDimension: number,
): number {
  const safeBaseW = Math.max(1, baseWidth);
  const safeBaseH = Math.max(1, baseHeight);
  const dimLimitScale = Math.min(1, Math.max(minDimension / safeBaseW, minDimension / safeBaseH));
  return Math.min(1, Math.max(minScale, dimLimitScale));
}

function computeNextDownscale(
  currentScale: number,
  currentBytes: number,
  targetBytes: number,
  effectiveMinScale: number,
  ratioSafetyFactor: number,
): number {
  const ratio = Math.sqrt(targetBytes / Math.max(1, currentBytes));
  const candidate = Math.min(currentScale * 0.82, currentScale * ratio * ratioSafetyFactor);
  const rounded = Math.round(candidate * 1000) / 1000;
  return Math.max(effectiveMinScale, rounded);
}

/**
 * Compresses an encoded image toward `targetBytes` using an injectable encoder callback.
 * - For lossy formats (`jpg`, `webp`, `avif`): binary-searches quality first, then
 *   progressively downscales dimensions with a quick quality refinement pass if needed.
 * - For lossless `png`: progressively downscales dimensions.
 * Returns the smallest produced frame with `targetSizeMet: 'best-effort'` if the target
 * cannot be reached within bounds.
 */
export async function compressToTargetSize(
  opts: TargetSizeCompressionOptions,
): Promise<TargetSizeCompressionResult> {
  const {
    targetBytes,
    lossy,
    initialQuality,
    baseWidth,
    baseHeight,
    minScale = DEFAULT_MIN_SCALE,
    minDimension = DEFAULT_MIN_DIMENSION,
    maxScalePasses = DEFAULT_MAX_SCALE_PASSES,
    qualitySearchIterations = DEFAULT_QUALITY_SEARCH_ITERATIONS,
    refineSearchIterations = DEFAULT_REFINE_SEARCH_ITERATIONS,
    encode,
    onProgress,
    signal,
  } = opts;

  const safeTargetBytes = Math.max(1024, Math.round(targetBytes));
  const effectiveMinScale = computeEffectiveMinScale(baseWidth, baseHeight, minScale, minDimension);
  let attempts = 0;
  let lastProgress = 58;
  let smallest: { frame: EncodedImageFrame; scale: number; quality?: number } | null = null;

  const reportProgress = (pct: number, message?: string) => {
    const clamped = Math.min(96, Math.max(lastProgress, Math.round(pct)));
    lastProgress = clamped;
    onProgress?.(clamped, message);
  };

  const runEncode = async (
    quality: number | undefined,
    scale: number,
  ): Promise<EncodedImageFrame> => {
    throwIfAborted(signal);
    const frame = await encode(quality, scale);
    attempts += 1;
    if (!smallest || frame.blob.size < smallest.frame.blob.size) {
      smallest = { frame, scale, quality };
    }
    return frame;
  };

  if (lossy) {
    const maxQ = clampNumber(initialQuality, 0.1, 1.0);
    const minQ = clampNumber(opts.minQuality ?? DEFAULT_MIN_QUALITY, 0.01, maxQ);

    reportProgress(60, `Trying quality ${Math.round(maxQ * 100)}%...`);
    const initialFrame = await runEncode(maxQ, 1);
    if (initialFrame.blob.size <= safeTargetBytes) {
      return {
        blob: initialFrame.blob,
        width: initialFrame.width,
        height: initialFrame.height,
        scale: 1,
        quality: maxQ,
        targetSizeMet: 'yes',
        attempts,
      };
    }

    reportProgress(64, `Checking minimum quality ${Math.round(minQ * 100)}%...`);
    const minFrame = await runEncode(minQ, 1);
    if (minFrame.blob.size <= safeTargetBytes) {
      let lo = minQ;
      let hi = maxQ;
      let best: { frame: EncodedImageFrame; quality: number } = { frame: minFrame, quality: minQ };

      for (let i = 0; i < qualitySearchIterations; i += 1) {
        if (hi - lo < QUALITY_STOP_EPSILON) break;
        const mid = (lo + hi) / 2;
        reportProgress(
          64 + ((i + 1) / qualitySearchIterations) * 30,
          `Tuning quality (${Math.round(mid * 100)}%)...`,
        );
        const candidate = await runEncode(mid, 1);
        if (candidate.blob.size <= safeTargetBytes) {
          best = { frame: candidate, quality: mid };
          lo = mid;
        } else {
          hi = mid;
        }
      }

      return {
        blob: best.frame.blob,
        width: best.frame.width,
        height: best.frame.height,
        scale: 1,
        quality: best.quality,
        targetSizeMet: 'yes',
        attempts,
      };
    }

    let currentScale = 1;
    let lastBytes = minFrame.blob.size;

    for (let pass = 0; pass < maxScalePasses; pass += 1) {
      if (currentScale <= effectiveMinScale + 1e-4) break;
      const nextScale = computeNextDownscale(
        currentScale,
        lastBytes,
        safeTargetBytes,
        effectiveMinScale,
        0.95,
      );
      if (nextScale >= currentScale - 1e-4) break;
      currentScale = nextScale;

      reportProgress(
        64 + ((pass + 1) / maxScalePasses) * 18,
        `Resizing to ${Math.round(currentScale * 100)}%...`,
      );
      const scaledFrame = await runEncode(minQ, currentScale);
      lastBytes = scaledFrame.blob.size;

      if (scaledFrame.blob.size <= safeTargetBytes) {
        let lo = minQ;
        let hi = Math.min(maxQ, REFINE_MAX_QUALITY);
        let best: { frame: EncodedImageFrame; quality: number } = {
          frame: scaledFrame,
          quality: minQ,
        };

        for (let j = 0; j < refineSearchIterations; j += 1) {
          if (hi - lo < QUALITY_STOP_EPSILON) break;
          const mid = (lo + hi) / 2;
          reportProgress(
            82 + ((j + 1) / refineSearchIterations) * 13,
            `Refining quality (${Math.round(mid * 100)}% at ${Math.round(currentScale * 100)}%)...`,
          );
          const refined = await runEncode(mid, currentScale);
          if (refined.blob.size <= safeTargetBytes) {
            best = { frame: refined, quality: mid };
            lo = mid;
          } else {
            hi = mid;
          }
        }

        return {
          blob: best.frame.blob,
          width: best.frame.width,
          height: best.frame.height,
          scale: currentScale,
          quality: best.quality,
          targetSizeMet: 'yes',
          attempts,
        };
      }
    }

    const fallback = smallest!;
    return {
      blob: fallback.frame.blob,
      width: fallback.frame.width,
      height: fallback.frame.height,
      scale: fallback.scale,
      quality: fallback.quality,
      targetSizeMet: 'best-effort',
      attempts,
    };
  }

  reportProgress(62, 'Encoding PNG...');
  const initialFrame = await runEncode(undefined, 1);
  if (initialFrame.blob.size <= safeTargetBytes) {
    return {
      blob: initialFrame.blob,
      width: initialFrame.width,
      height: initialFrame.height,
      scale: 1,
      targetSizeMet: 'yes',
      attempts,
    };
  }

  let currentScale = 1;
  let lastBytes = initialFrame.blob.size;

  for (let pass = 0; pass < maxScalePasses; pass += 1) {
    if (currentScale <= effectiveMinScale + 1e-4) break;
    const nextScale = computeNextDownscale(
      currentScale,
      lastBytes,
      safeTargetBytes,
      effectiveMinScale,
      0.92,
    );
    if (nextScale >= currentScale - 1e-4) break;
    currentScale = nextScale;

    reportProgress(
      62 + ((pass + 1) / maxScalePasses) * 32,
      `Resizing to ${Math.round(currentScale * 100)}%...`,
    );
    const scaledFrame = await runEncode(undefined, currentScale);
    lastBytes = scaledFrame.blob.size;

    if (scaledFrame.blob.size <= safeTargetBytes) {
      return {
        blob: scaledFrame.blob,
        width: scaledFrame.width,
        height: scaledFrame.height,
        scale: currentScale,
        targetSizeMet: 'yes',
        attempts,
      };
    }
  }

  const fallback = smallest!;
  return {
    blob: fallback.frame.blob,
    width: fallback.frame.width,
    height: fallback.frame.height,
    scale: fallback.scale,
    targetSizeMet: 'best-effort',
    attempts,
  };
}

function downscaleCanvas(
  sourceCanvas: HTMLCanvasElement,
  targetWidth: number,
  targetHeight: number,
  alpha: boolean,
): HTMLCanvasElement {
  if (sourceCanvas.width === targetWidth && sourceCanvas.height === targetHeight) {
    return sourceCanvas;
  }
  let current: HTMLCanvasElement = sourceCanvas;
  while (
    current.width / 2 >= targetWidth &&
    current.height / 2 >= targetHeight &&
    current.width > 2 &&
    current.height > 2
  ) {
    const nextW = Math.max(targetWidth, Math.round(current.width / 2));
    const nextH = Math.max(targetHeight, Math.round(current.height / 2));
    const step = createCanvas(nextW, nextH, alpha);
    step.ctx.imageSmoothingEnabled = true;
    step.ctx.imageSmoothingQuality = 'high';
    step.ctx.drawImage(current, 0, 0, nextW, nextH);
    current = step.canvas;
  }
  const { canvas, ctx } = createCanvas(targetWidth, targetHeight, alpha);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(current, 0, 0, targetWidth, targetHeight);
  return canvas;
}

function renderIcoSquareCanvas(sourceCanvas: HTMLCanvasElement, size: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(size, size, true);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const ratio = Math.min(size / sourceCanvas.width, size / sourceCanvas.height);
  const drawW = Math.max(1, Math.round(sourceCanvas.width * ratio));
  const drawH = Math.max(1, Math.round(sourceCanvas.height * ratio));
  const offsetX = Math.floor((size - drawW) / 2);
  const offsetY = Math.floor((size - drawH) / 2);

  // Progressive halving keeps small favicon sizes crisp without aliasing.
  let current: HTMLCanvasElement = sourceCanvas;
  while (current.width / 2 >= drawW && current.height / 2 >= drawH && current.width > 2 && current.height > 2) {
    const nextW = Math.max(drawW, Math.round(current.width / 2));
    const nextH = Math.max(drawH, Math.round(current.height / 2));
    const step = createCanvas(nextW, nextH, true);
    step.ctx.imageSmoothingEnabled = true;
    step.ctx.imageSmoothingQuality = 'high';
    step.ctx.drawImage(current, 0, 0, nextW, nextH);
    current = step.canvas;
  }

  ctx.drawImage(current, offsetX, offsetY, drawW, drawH);
  return canvas;
}

function normalizeIcoSizes(sizes?: number[]): number[] {
  const raw = sizes && sizes.length > 0 ? sizes : DEFAULT_ICO_SIZES;
  const unique = new Set<number>();
  for (const size of raw) {
    if (Number.isFinite(size)) {
      const clamped = Math.min(256, Math.max(1, Math.round(size)));
      unique.add(clamped);
    }
  }
  const sorted = Array.from(unique).sort((a, b) => a - b);
  return sorted.length > 0 ? sorted : [...DEFAULT_ICO_SIZES];
}

export const imageEngine: ConversionEngine = {
  async convert(
    item: QueueItem,
    onProgress: EngineProgressCallback,
    signal?: AbortSignal,
  ): Promise<ConversionResult> {
    const startedAt = performance.now();
    throwIfAborted(signal);

    const sourceFormat = (item.sourceFormat || '').trim().toLowerCase().replace(/^\./, '');
    if (sourceFormat && !SUPPORTED_INPUT_FORMATS.has(sourceFormat)) {
      throw new Error(`Unsupported image input format: ${sourceFormat}`);
    }

    const targetFormat = normalizeFormat(item.targetFormat);
    const imgOpts = item.options.image;
    const clampedQuality = Math.min(100, Math.max(1, Math.round(imgOpts.quality || 85))) / 100;

    onProgress(10, 'Decoding image...');
    const exifInfo = await inspectImageExif(item.file);
    throwIfAborted(signal);

    let sourceBlob: Blob = item.file;
    let fallbackWidth: number | undefined;
    let fallbackHeight: number | undefined;

    if (sourceFormat === 'heic' || sourceFormat === 'heif') {
      sourceBlob = await decodeHeicToPngBlob(item.file);
      throwIfAborted(signal);
    } else if (sourceFormat === 'svg' || sourceFormat === 'svgz') {
      const svgText = sourceFormat === 'svgz' ? await readSvgzText(item.file) : await item.file.text();
      const prepared = prepareSvgBlob(svgText);
      sourceBlob = prepared.blob;
      fallbackWidth = prepared.width;
      fallbackHeight = prepared.height;
      throwIfAborted(signal);
    }

    const img = await loadImageElement(sourceBlob, signal);
    const originalWidth = img.naturalWidth || fallbackWidth || img.width;
    const originalHeight = img.naturalHeight || fallbackHeight || img.height;

    if (!originalWidth || !originalHeight) {
      throw new Error('Decoded image has invalid dimensions (0x0).');
    }

    throwIfAborted(signal);
    onProgress(45, 'Transforming image...');

    const crop = computeCropRect(originalWidth, originalHeight, imgOpts.cropAspect);
    const dims = computeTargetDimensions(crop.sw, crop.sh, imgOpts);
    const isNonAlphaTarget = targetFormat === 'jpg' || targetFormat === 'bmp';
    const rawTargetSizeKB = imgOpts.targetSizeKB;
    const hasTargetSize =
      typeof rawTargetSizeKB === 'number' &&
      Number.isFinite(rawTargetSizeKB) &&
      rawTargetSizeKB > 0;
    const targetBytes = hasTargetSize
      ? Math.max(1024, Math.round(rawTargetSizeKB * 1024))
      : undefined;

    let outputBlob: Blob;
    let outputMimeType: string;
    let outputExt: string;
    let outputWidth = dims.width;
    let outputHeight = dims.height;
    let compressionResult: TargetSizeCompressionResult | undefined;

    if (targetFormat === 'ico') {
      const orientedCanvas = drawTransformedToCanvas(
        img,
        crop,
        computeTargetDimensions(crop.sw, crop.sh, {
          keepAspectRatio: true,
          rotate: imgOpts.rotate,
          width: undefined,
          height: undefined,
          scalePercent: undefined,
        }),
        imgOpts,
        false,
      );
      const sizes = normalizeIcoSizes(imgOpts.icoSizes);

      onProgress(80, 'Encoding ICO frames...');
      const frames = [];
      for (const size of sizes) {
        throwIfAborted(signal);
        const squareCanvas = renderIcoSquareCanvas(orientedCanvas, size);
        const pngBytes = await canvasToPngBytes(squareCanvas);
        frames.push({ width: size, height: size, pngBytes });
      }
      const icoBytes = encodeIco(frames);
      outputBlob = new Blob([icoBytes], { type: 'image/x-icon' });
      outputMimeType = 'image/x-icon';
      outputExt = 'ico';
      outputWidth = sizes[sizes.length - 1];
      outputHeight = sizes[sizes.length - 1];
    } else {
      const canvas = drawTransformedToCanvas(img, crop, dims, imgOpts, isNonAlphaTarget);
      let cachedScale = 1;
      let cachedCanvas: HTMLCanvasElement = canvas;

      const encodeAtScale = async (
        mimeType: string,
        quality: number | undefined,
        scale: number,
        enforceMimeMatch = false,
      ): Promise<EncodedImageFrame> => {
        const targetW = scale === 1 ? dims.width : Math.max(1, Math.round(dims.width * scale));
        const targetH = scale === 1 ? dims.height : Math.max(1, Math.round(dims.height * scale));
        if (scale !== cachedScale) {
          cachedCanvas =
            scale === 1 ? canvas : downscaleCanvas(canvas, targetW, targetH, !isNonAlphaTarget);
          cachedScale = scale;
        }
        const encoded = await canvasToBlob(cachedCanvas, mimeType, quality);
        if (enforceMimeMatch && encoded.type !== mimeType) {
          throw new Error(
            `AVIF_UNSUPPORTED: Browser silently fell back to ${encoded.type || 'unknown'} instead of image/avif.`,
          );
        }
        return { blob: encoded, width: cachedCanvas.width, height: cachedCanvas.height };
      };

      throwIfAborted(signal);
      onProgress(
        targetBytes ? 58 : 80,
        targetBytes
          ? `Compressing ${targetFormat.toUpperCase()} to target size...`
          : `Encoding ${targetFormat.toUpperCase()}...`,
      );

      if (targetFormat === 'bmp') {
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Could not read canvas pixel data for BMP encoding.');
        }
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const bmpBytes = encodeBmp(imageData);
        outputBlob = new Blob([bmpBytes], { type: 'image/bmp' });
        outputMimeType = 'image/bmp';
        outputExt = 'bmp';
      } else if (targetFormat === 'avif') {
        const supported = await checkAvifEncodeSupport();
        throwIfAborted(signal);
        if (!supported) {
          throw new Error('AVIF_UNSUPPORTED: This browser does not support AVIF encoding.');
        }
        if (targetBytes !== undefined) {
          compressionResult = await compressToTargetSize({
            targetBytes,
            lossy: true,
            initialQuality: clampedQuality,
            baseWidth: dims.width,
            baseHeight: dims.height,
            encode: (quality, scale) => encodeAtScale('image/avif', quality, scale, true),
            onProgress,
            signal,
          });
          outputBlob = compressionResult.blob;
          outputWidth = compressionResult.width;
          outputHeight = compressionResult.height;
        } else {
          const encoded = await canvasToBlob(canvas, 'image/avif', clampedQuality);
          if (encoded.type !== 'image/avif') {
            throw new Error(
              `AVIF_UNSUPPORTED: Browser silently fell back to ${encoded.type || 'unknown'} instead of image/avif.`,
            );
          }
          outputBlob = encoded;
        }
        outputMimeType = 'image/avif';
        outputExt = 'avif';
      } else if (targetFormat === 'jpg' || targetFormat === 'webp') {
        const mimeType = targetFormat === 'jpg' ? 'image/jpeg' : 'image/webp';
        if (targetBytes !== undefined) {
          compressionResult = await compressToTargetSize({
            targetBytes,
            lossy: true,
            initialQuality: clampedQuality,
            baseWidth: dims.width,
            baseHeight: dims.height,
            encode: (quality, scale) => encodeAtScale(mimeType, quality, scale),
            onProgress,
            signal,
          });
          outputBlob = compressionResult.blob;
          outputWidth = compressionResult.width;
          outputHeight = compressionResult.height;
        } else {
          outputBlob = await canvasToBlob(canvas, mimeType, clampedQuality);
        }
        outputMimeType = mimeType;
        outputExt = targetFormat;
      } else if (targetFormat === 'png') {
        if (targetBytes !== undefined) {
          compressionResult = await compressToTargetSize({
            targetBytes,
            lossy: false,
            initialQuality: clampedQuality,
            baseWidth: dims.width,
            baseHeight: dims.height,
            encode: (_quality, scale) => encodeAtScale('image/png', undefined, scale),
            onProgress,
            signal,
          });
          outputBlob = compressionResult.blob;
          outputWidth = compressionResult.width;
          outputHeight = compressionResult.height;
        } else {
          outputBlob = await canvasToBlob(canvas, 'image/png');
        }
        outputMimeType = 'image/png';
        outputExt = 'png';
      } else if (targetFormat === 'gif') {
        const encoded = await canvasToBlob(canvas, 'image/gif');
        if (encoded.type !== 'image/gif') {
          throw new Error(
            'GIF encoding is not natively supported by this browser Canvas API. Convert to PNG/WebP instead.',
          );
        }
        outputBlob = encoded;
        outputMimeType = 'image/gif';
        outputExt = 'gif';
      } else {
        throw new Error(`Unsupported target image format: ${targetFormat}`);
      }
    }

    throwIfAborted(signal);
    onProgress(100, 'Complete');

    const metadata: Record<string, string | number> = {
      originalWidth,
      originalHeight,
      outputWidth,
      outputHeight,
      exifStripped: imgOpts.stripMetadata ? 'yes' : 'no',
    };
    if (exifInfo.hasExif) {
      metadata.exifTags = exifInfo.tags.join(', ');
    }
    if (imgOpts.cropAspect && imgOpts.cropAspect !== 'original') {
      metadata.crop = imgOpts.cropAspect;
    }
    if (imgOpts.filterPreset && imgOpts.filterPreset !== 'none') {
      metadata.filter = imgOpts.filterPreset;
    }
    if (imgOpts.watermarkText && imgOpts.watermarkText.trim()) {
      metadata.watermark = 'yes';
    }
    if (compressionResult && hasTargetSize) {
      metadata.targetSizeKB = Math.round(rawTargetSizeKB);
      metadata.targetSizeMet = compressionResult.targetSizeMet;
      if (compressionResult.quality !== undefined) {
        metadata.achievedQuality = Math.min(
          100,
          Math.max(1, Math.round(compressionResult.quality * 100)),
        );
      }
      if (compressionResult.scale < 1) {
        metadata.achievedScale = Math.min(
          100,
          Math.max(1, Math.round(compressionResult.scale * 100)),
        );
      }
    }

    return {
      blob: outputBlob,
      fileName: buildOutputFileName(item.name, outputExt),
      mimeType: outputMimeType,
      size: outputBlob.size,
      durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
      metadata,
    };
  },
};
