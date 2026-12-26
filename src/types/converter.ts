export type FileCategory = 'image' | 'video' | 'audio' | 'pdf' | 'data' | 'text';

export type ConversionStatus = 'queued' | 'loading-engine' | 'processing' | 'done' | 'error';

export type AccentTheme = 'indigo' | 'emerald' | 'amber' | 'rose' | 'cyan';

export type CropAspectPreset = 'original' | '1:1' | '16:9' | '4:3' | '3:2' | '9:16' | '21:9';

export type ImageFilterPreset = 'none' | 'grayscale' | 'sepia' | 'vivid' | 'warm' | 'cool' | 'invert';

export type WatermarkMode = 'tile' | 'bottom-right' | 'center' | 'bottom-left' | 'top-right';

export interface ImageOptions {
  quality: number;
  targetSizeKB?: number;
  width?: number;
  height?: number;
  scalePercent?: number;
  keepAspectRatio: boolean;
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  stripMetadata: boolean;
  icoSizes?: number[];
  backgroundColor?: string;
  // Studio v2 enhancements
  cropAspect?: CropAspectPreset;
  borderRadius?: number; // 0..50 (%)
  filterPreset?: ImageFilterPreset;
  brightness?: number; // 50..150 (100 default)
  contrast?: number; // 50..150 (100 default)
  saturation?: number; // 0..200 (100 default)
  blur?: number; // 0..20 (0 default)
  watermarkText?: string;
  watermarkMode?: WatermarkMode;
  watermarkOpacity?: number; // 10..100 (28 default)
  watermarkSize?: number; // 12..96 (28 default)
  watermarkColor?: string;
  watermarkAngle?: number; // -60..60 (-30 default)
}

export interface VideoOptions {
  crf: number;
  resolution: 'original' | '1080p' | '720p' | '480p';
  fps?: number;
  muteAudio: boolean;
  trimStart?: string;
  trimEnd?: string;
  gifWidth?: number;
  gifFps?: number;
  // Studio v2 enhancements
  speed?: number; // 0.5 | 0.75 | 1 | 1.25 | 1.5 | 2
  rotate?: 0 | 90 | 180 | 270;
  flipH?: boolean;
  flipV?: boolean;
}

export interface AudioOptions {
  bitrate: '128k' | '192k' | '256k' | '320k';
  sampleRate: 'original' | '44100' | '48000';
  channels: 'original' | '1' | '2';
  streamCopy?: boolean;
  trimStart?: string;
  trimEnd?: string;
  // Studio v2 enhancements
  volumePercent?: number; // 25..300 (100 default)
  normalize?: boolean;
  fadeInSec?: number; // 0..15
  fadeOutSec?: number; // 0..15
  speed?: number; // 0.5..2 (1 default)
}

export interface PdfOptions {
  mode: 'to-images' | 'split' | 'merge' | 'images-to-pdf' | 'compress';
  imageFormat: 'png' | 'jpg' | 'webp';
  scale: number;
  pageRange?: string;
  pageSize: 'fit' | 'a4' | 'letter';
  margin: number;
  // Studio v2 enhancements
  rotate?: 0 | 90 | 180 | 270;
  watermarkText?: string;
  watermarkOpacity?: number; // 10..80
  addPageNumbers?: boolean;
  stripMetadata?: boolean;
  compressQuality?: number; // 30..90
  compressScale?: number; // 0.75..2
}

export interface DataOptions {
  pretty: boolean;
  indent: 2 | 4;
  csvDelimiter: ',' | ';' | '\t';
  sourceEncoding: string;
  targetEncoding: string;
  addBom: boolean;
  // Studio v2 enhancements
  sortKeys?: boolean;
}

export interface ConversionOptions {
  image: ImageOptions;
  video: VideoOptions;
  audio: AudioOptions;
  pdf: PdfOptions;
  data: DataOptions;
}

export interface ExtraOutputFile {
  name: string;
  blob: Blob;
}

export interface ConversionResult {
  blob: Blob;
  fileName: string;
  mimeType: string;
  size: number;
  durationMs: number;
  previewText?: string;
  extraFiles?: ExtraOutputFile[];
  metadata?: Record<string, string | number>;
}

export interface QueueItem {
  id: string;
  file: File;
  name: string;
  size: number;
  category: FileCategory;
  sourceFormat: string;
  targetFormat: string;
  status: ConversionStatus;
  progress: number;
  statusMessage?: string;
  options: ConversionOptions;
  result?: ConversionResult;
  error?: string;
  previewUrl?: string;
  exifInfo?: Record<string, string | number>;
  addedAt: number;
}

export type EngineProgressCallback = (progress: number, message?: string) => void;

export interface ConversionEngine {
  convert(
    item: QueueItem,
    onProgress: EngineProgressCallback,
    signal?: AbortSignal,
  ): Promise<ConversionResult>;
}

export interface FormatSpec {
  id: string;
  label: string;
  ext: string;
  mimeType: string;
  category: FileCategory;
  aliases?: string[];
  mimeAliases?: string[];
  acceptsInput: boolean;
  acceptsOutput: boolean;
  outputCategories?: FileCategory[];
  lossy?: boolean;
}

export interface DetectedFormat {
  category: FileCategory;
  sourceFormat: string;
}

export interface QuickPreset {
  id: string;
  titleKey: string;
  descriptionKey: string;
  customTitle?: string;
  customDescription?: string;
  isCustom?: boolean;
  category: FileCategory;
  sourceFormats?: string[];
  targetFormat: string;
  preserveSourceFormat?: boolean;
  batchAction?: 'images-to-pdf' | 'merge-pdf';
  options: Partial<{
    image: Partial<ImageOptions>;
    video: Partial<VideoOptions>;
    audio: Partial<AudioOptions>;
    pdf: Partial<PdfOptions>;
    data: Partial<DataOptions>;
  }>;
  accent: string;
}

export interface TextEncodingOption {
  id: string;
  label: string;
}
