export type FileCategory = 'image' | 'video' | 'audio' | 'pdf' | 'data' | 'text';

export type ConversionStatus = 'queued' | 'loading-engine' | 'processing' | 'done' | 'error';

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
}

export interface AudioOptions {
  bitrate: '128k' | '192k' | '256k' | '320k';
  sampleRate: 'original' | '44100' | '48000';
  channels: 'original' | '1' | '2';
  streamCopy?: boolean;
  trimStart?: string;
  trimEnd?: string;
}

export interface PdfOptions {
  mode: 'to-images' | 'split' | 'merge' | 'images-to-pdf';
  imageFormat: 'png' | 'jpg' | 'webp';
  scale: number;
  pageRange?: string;
  pageSize: 'fit' | 'a4' | 'letter';
  margin: number;
}

export interface DataOptions {
  pretty: boolean;
  indent: 2 | 4;
  csvDelimiter: ',' | ';' | '\t';
  sourceEncoding: string;
  targetEncoding: string;
  addBom: boolean;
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
