import type { ConversionEngine, ConversionResult, QueueItem, EngineProgressCallback } from '@/types/converter';
import { imageEngine, inspectImageExif } from './imageEngine';
import { mediaEngine, getFfmpegRuntimeMode, preloadFfmpeg } from './mediaEngine';
import { pdfEngine, mergePdfFiles, imagesToPdf } from './pdfEngine';
import { dataEngine, convertStructuredText } from './dataEngine';

export function resolveEngine(item: QueueItem): ConversionEngine {
  const target = item.targetFormat.toLowerCase();

  if (item.category === 'image' && target === 'pdf') {
    return pdfEngine;
  }

  switch (item.category) {
    case 'image':
      return imageEngine;
    case 'video':
    case 'audio':
      return mediaEngine;
    case 'pdf':
      return pdfEngine;
    case 'data':
    case 'text':
      return dataEngine;
  }
}

export async function runConversion(
  item: QueueItem,
  onProgress: EngineProgressCallback,
  signal?: AbortSignal,
): Promise<ConversionResult> {
  const engine = resolveEngine(item);
  return engine.convert(item, onProgress, signal);
}

export {
  imageEngine,
  inspectImageExif,
  mediaEngine,
  getFfmpegRuntimeMode,
  preloadFfmpeg,
  pdfEngine,
  mergePdfFiles,
  imagesToPdf,
  dataEngine,
  convertStructuredText,
};
