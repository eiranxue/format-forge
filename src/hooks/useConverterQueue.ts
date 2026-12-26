import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import type {
  ConversionOptions,
  ConversionResult,
  FileCategory,
  PdfOptions,
  QueueItem,
  QuickPreset,
} from '@/types/converter';
import {
  cloneOptions,
  createDefaultOptions,
  detectFileFormat,
  getRecommendedTarget,
  mergeOptions,
} from '@/lib/formats';
import { generateSampleFiles } from '@/lib/fileUtils';
import {
  inspectImageExif,
  imagesToPdf,
  mergePdfFiles,
  runConversion,
} from '@/engines';

export interface ToastNotice {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

export interface AddFilesResult {
  addedCount: number;
  unsupportedNames: string[];
}

export interface AggregateStats {
  totalCount: number;
  doneCount: number;
  queuedCount: number;
  processingCount: number;
  errorCount: number;
  totalInputBytes: number;
  totalOutputBytes: number;
  savedPercent: number;
  isSmaller: boolean;
  categoryCounts: Record<FileCategory | 'all', number>;
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ff-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isMediaOrImageThumbnailCandidate(category: FileCategory): boolean {
  return category === 'image';
}

function revokeUrl(url?: string): void {
  if (url && url.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke errors
    }
  }
}

export function useConverterQueue() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [isDemoLoading, setIsDemoLoading] = useState(false);
  const [isBatchPdfBusy, setIsBatchPdfBusy] = useState(false);
  const [activePreset, setActivePreset] = useState<QuickPreset | null>(null);
  const [renamePattern, setRenamePattern] = useState<string>('{name}');
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const itemsRef = useRef<QueueItem[]>([]);
  const batchAbortRef = useRef<AbortController | null>(null);
  const itemAbortMapRef = useRef<Map<string, AbortController>>(new Map());
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const previewUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Cleanup all Object URLs and timers on unmount
  useEffect(() => {
    const urls = previewUrlsRef.current;
    const timers = toastTimersRef.current;
    const aborters = itemAbortMapRef.current;
    return () => {
      batchAbortRef.current?.abort();
      for (const ctrl of aborters.values()) {
        ctrl.abort();
      }
      aborters.clear();
      for (const url of urls) {
        revokeUrl(url);
      }
      urls.clear();
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const dismissToast = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (type: ToastNotice['type'], message: string, durationMs = 3600) => {
      const id = createId();
      setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    [],
  );

  const registerPreviewUrl = useCallback((url: string) => {
    previewUrlsRef.current.add(url);
    return url;
  }, []);

  const releasePreviewUrl = useCallback((url?: string) => {
    if (!url) return;
    revokeUrl(url);
    previewUrlsRef.current.delete(url);
  }, []);

  const addFiles = useCallback(
    (fileList: File[] | FileList, presetOverride?: QuickPreset | null): AddFilesResult => {
      const files = Array.from(fileList);
      if (files.length === 0) return { addedCount: 0, unsupportedNames: [] };

      const preset = presetOverride !== undefined ? presetOverride : activePreset;
      const newItems: QueueItem[] = [];
      const unsupportedNames: string[] = [];

      for (const file of files) {
        const detected = detectFileFormat(file);
        if (!detected) {
          unsupportedNames.push(file.name);
          continue;
        }

        const baseOptions = createDefaultOptions();
        const matchesPreset =
          preset &&
          detected.category === preset.category &&
          (!preset.sourceFormats || preset.sourceFormats.includes(detected.sourceFormat));

        const targetFormat = matchesPreset
          ? preset.preserveSourceFormat
            ? detected.sourceFormat === 'heic' || detected.sourceFormat === 'svg'
              ? 'png'
              : detected.sourceFormat
            : preset.targetFormat
          : getRecommendedTarget(detected.category, detected.sourceFormat);

        const options = matchesPreset ? mergeOptions(baseOptions, preset.options) : baseOptions;

        let previewUrl: string | undefined;
        if (
          isMediaOrImageThumbnailCandidate(detected.category) &&
          detected.sourceFormat !== 'heic'
        ) {
          try {
            previewUrl = registerPreviewUrl(URL.createObjectURL(file));
          } catch {
            previewUrl = undefined;
          }
        }

        newItems.push({
          id: createId(),
          file,
          name: file.name,
          size: file.size,
          category: detected.category,
          sourceFormat: detected.sourceFormat,
          targetFormat,
          status: 'queued',
          progress: 0,
          options,
          previewUrl,
          addedAt: Date.now(),
        });
      }

      if (newItems.length > 0) {
        setItems((prev) => [...prev, ...newItems]);

        // Asynchronously inspect EXIF metadata on image files
        for (const item of newItems) {
          if (item.category === 'image') {
            void inspectImageExif(item.file)
              .then((summary) => {
                if (!summary.hasExif) return;
                setItems((prev) =>
                  prev.map((current) =>
                    current.id === item.id
                      ? {
                          ...current,
                          exifInfo: {
                            hasExif: 'yes',
                            count: summary.tags.length,
                            tags: summary.tags.join(', '),
                          },
                        }
                      : current,
                  ),
                );
              })
              .catch(() => {
                // Non-fatal metadata inspection failure
              });
          }
        }
      }

      return { addedCount: newItems.length, unsupportedNames };
    },
    [activePreset, registerPreviewUrl],
  );

  const loadDemoFiles = useCallback(async () => {
    setIsDemoLoading(true);
    try {
      const files = await generateSampleFiles();
      if (files.length > 0) {
        return addFiles(files, null);
      }
      return { addedCount: 0, unsupportedNames: [] };
    } finally {
      setIsDemoLoading(false);
    }
  }, [addFiles]);

  const updateItemTarget = useCallback((id: string, targetFormat: string) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextOptions: ConversionOptions = {
          ...item.options,
          pdf:
            item.category === 'pdf' && (targetFormat === 'png' || targetFormat === 'jpg' || targetFormat === 'webp')
              ? { ...item.options.pdf, mode: 'to-images', imageFormat: targetFormat }
              : item.category === 'pdf' && targetFormat === 'pdf'
                ? { ...item.options.pdf, mode: 'split' }
                : item.category === 'image' && targetFormat === 'pdf'
                  ? { ...item.options.pdf, mode: 'images-to-pdf' }
                  : item.options.pdf,
        };
        return {
          ...item,
          targetFormat,
          options: nextOptions,
          status: item.status === 'done' || item.status === 'error' ? 'queued' : item.status,
          progress: item.status === 'done' || item.status === 'error' ? 0 : item.progress,
          result: undefined,
          error: undefined,
          statusMessage: undefined,
        };
      }),
    );
  }, []);

  const applyTargetToCategory = useCallback((category: FileCategory, targetFormat: string) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.category !== category) return item;
        const nextOptions: ConversionOptions = {
          ...item.options,
          pdf:
            category === 'pdf' && (targetFormat === 'png' || targetFormat === 'jpg' || targetFormat === 'webp')
              ? { ...item.options.pdf, mode: 'to-images', imageFormat: targetFormat }
              : category === 'pdf' && targetFormat === 'pdf'
                ? { ...item.options.pdf, mode: 'split' }
                : category === 'image' && targetFormat === 'pdf'
                  ? { ...item.options.pdf, mode: 'images-to-pdf' }
                  : item.options.pdf,
        };
        return {
          ...item,
          targetFormat,
          options: nextOptions,
          status: item.status === 'done' || item.status === 'error' ? 'queued' : item.status,
          progress: item.status === 'done' || item.status === 'error' ? 0 : item.progress,
          result: undefined,
          error: undefined,
          statusMessage: undefined,
        };
      }),
    );
  }, []);

  const applyOptionsToCategory = useCallback(
    (category: FileCategory, targetFormat: string, sourceOptions: ConversionOptions) => {
      let updatedCount = 0;
      setItems((prev) =>
        prev.map((item) => {
          if (item.category !== category) return item;
          updatedCount += 1;
          return {
            ...item,
            targetFormat,
            options: cloneOptions(sourceOptions),
            status: item.status === 'done' || item.status === 'error' ? 'queued' : item.status,
            progress: item.status === 'done' || item.status === 'error' ? 0 : item.progress,
            result: undefined,
            error: undefined,
            statusMessage: undefined,
          };
        }),
      );
      return updatedCount;
    },
    [],
  );

  const reorderItems = useCallback((fromId: string, toId: string) => {
    if (fromId === toId) return;
    setItems((prev) => {
      const fromIndex = prev.findIndex((item) => item.id === fromId);
      const toIndex = prev.findIndex((item) => item.id === toId);
      if (fromIndex === -1 || toIndex === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  const moveItem = useCallback((id: string, direction: 'up' | 'down') => {
    setItems((prev) => {
      const idx = prev.findIndex((item) => item.id === id);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  }, []);

  const updateItemOptions = useCallback(
    (id: string, patch: Partial<ConversionOptions>) => {
      setItems((prev) =>
        prev.map((item) => {
          if (item.id !== id) return item;
          const nextOptions: ConversionOptions = {
            image: patch.image ? { ...item.options.image, ...patch.image } : item.options.image,
            video: patch.video ? { ...item.options.video, ...patch.video } : item.options.video,
            audio: patch.audio ? { ...item.options.audio, ...patch.audio } : item.options.audio,
            pdf: patch.pdf ? { ...item.options.pdf, ...patch.pdf } : item.options.pdf,
            data: patch.data ? { ...item.options.data, ...patch.data } : item.options.data,
          };
          return {
            ...item,
            options: nextOptions,
            status: item.status === 'done' || item.status === 'error' ? 'queued' : item.status,
            progress: item.status === 'done' || item.status === 'error' ? 0 : item.progress,
            result: undefined,
            error: undefined,
            statusMessage: undefined,
          };
        }),
      );
    },
    [],
  );

  const applyPresetToQueue = useCallback((preset: QuickPreset): number => {
    setActivePreset(preset);
    let matchedCount = 0;
    const nextItems = itemsRef.current.map((item) => {
      const matches =
        item.category === preset.category &&
        (!preset.sourceFormats || preset.sourceFormats.includes(item.sourceFormat));
      if (!matches) return item;
      matchedCount += 1;
      const nextTarget = preset.preserveSourceFormat
        ? item.sourceFormat === 'heic' || item.sourceFormat === 'svg'
          ? 'png'
          : item.sourceFormat
        : preset.targetFormat;
      return {
        ...item,
        targetFormat: nextTarget,
        options: mergeOptions(item.options, preset.options),
        status: item.status === 'done' || item.status === 'error' ? ('queued' as const) : item.status,
        progress: item.status === 'done' || item.status === 'error' ? 0 : item.progress,
        result: undefined,
        error: undefined,
        statusMessage: undefined,
      };
    });
    if (matchedCount > 0) {
      setItems(nextItems);
    }
    return matchedCount;
  }, []);

  const removeItem = useCallback(
    (id: string) => {
      const ctrl = itemAbortMapRef.current.get(id);
      if (ctrl) {
        ctrl.abort();
        itemAbortMapRef.current.delete(id);
      }
      setItems((prev) => {
        const target = prev.find((item) => item.id === id);
        if (target?.previewUrl) {
          releasePreviewUrl(target.previewUrl);
        }
        return prev.filter((item) => item.id !== id);
      });
    },
    [releasePreviewUrl],
  );

  const clearCompleted = useCallback(() => {
    setItems((prev) => {
      const remaining: QueueItem[] = [];
      for (const item of prev) {
        if (item.status === 'done') {
          releasePreviewUrl(item.previewUrl);
        } else {
          remaining.push(item);
        }
      }
      return remaining;
    });
  }, [releasePreviewUrl]);

  const clearAll = useCallback(() => {
    batchAbortRef.current?.abort();
    for (const ctrl of itemAbortMapRef.current.values()) {
      ctrl.abort();
    }
    itemAbortMapRef.current.clear();
    setItems((prev) => {
      for (const item of prev) {
        releasePreviewUrl(item.previewUrl);
      }
      return [];
    });
    setIsBatchRunning(false);
  }, [releasePreviewUrl]);

  const convertSingleItem = useCallback(
    async (id: string, parentSignal?: AbortSignal): Promise<ConversionResult | null> => {
      const item = itemsRef.current.find((entry) => entry.id === id);
      if (!item) return null;

      const controller = new AbortController();
      itemAbortMapRef.current.set(id, controller);

      const onParentAbort = () => controller.abort();
      if (parentSignal) {
        if (parentSignal.aborted) {
          itemAbortMapRef.current.delete(id);
          return null;
        }
        parentSignal.addEventListener('abort', onParentAbort, { once: true });
      }

      const needsWasmLoader = item.category === 'video' || item.category === 'audio';

      setItems((prev) =>
        prev.map((current) =>
          current.id === id
            ? {
                ...current,
                status: needsWasmLoader ? 'loading-engine' : 'processing',
                progress: 0,
                error: undefined,
                result: undefined,
                statusMessage: undefined,
              }
            : current,
        ),
      );

      try {
        const result = await runConversion(
          item,
          (progress, message) => {
            const clamped = Math.max(0, Math.min(100, Math.round(progress)));
            const isLoadingMessage =
              Boolean(message) && /loading|downloading|ffmpeg|wasm|core|加载/i.test(message ?? '');
            setItems((prev) =>
              prev.map((current) =>
                current.id === id
                  ? {
                      ...current,
                      status: isLoadingMessage && clamped < 100 ? 'loading-engine' : 'processing',
                      progress: clamped,
                      statusMessage: message,
                    }
                  : current,
              ),
            );
          },
          controller.signal,
        );

        if (controller.signal.aborted) {
          setItems((prev) =>
            prev.map((current) =>
              current.id === id
                ? { ...current, status: 'queued', progress: 0, statusMessage: undefined }
                : current,
            ),
          );
          return null;
        }

        setItems((prev) =>
          prev.map((current) =>
            current.id === id
              ? {
                  ...current,
                  status: 'done',
                  progress: 100,
                  result,
                  error: undefined,
                  statusMessage: undefined,
                }
              : current,
          ),
        );
        return result;
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          setItems((prev) =>
            prev.map((current) =>
              current.id === id
                ? { ...current, status: 'queued', progress: 0, statusMessage: undefined }
                : current,
            ),
          );
          return null;
        }
        const message = err instanceof Error ? err.message : String(err);
        setItems((prev) =>
          prev.map((current) =>
            current.id === id
              ? {
                  ...current,
                  status: 'error',
                  progress: 0,
                  error: message,
                  statusMessage: undefined,
                }
              : current,
          ),
        );
        return null;
      } finally {
        if (parentSignal) {
          parentSignal.removeEventListener('abort', onParentAbort);
        }
        itemAbortMapRef.current.delete(id);
      }
    },
    [],
  );

  const convertAll = useCallback(async () => {
    if (isBatchRunning) return;
    const targets = itemsRef.current.filter(
      (item) => item.status === 'queued' || item.status === 'error',
    );
    if (targets.length === 0) return;

    const controller = new AbortController();
    batchAbortRef.current = controller;
    setIsBatchRunning(true);

    try {
      // Run non-media conversions sequentially/lightly concurrent, media jobs serialized naturally by ffmpegLoader
      for (const target of targets) {
        if (controller.signal.aborted) break;
        await convertSingleItem(target.id, controller.signal);
      }
    } finally {
      batchAbortRef.current = null;
      setIsBatchRunning(false);
    }
  }, [convertSingleItem, isBatchRunning]);

  const cancelAll = useCallback(() => {
    batchAbortRef.current?.abort();
    for (const ctrl of itemAbortMapRef.current.values()) {
      ctrl.abort();
    }
    setIsBatchRunning(false);
  }, []);

  const mergeQueuedPdfs = useCallback(async (): Promise<ConversionResult | null> => {
    const pdfItems = itemsRef.current.filter((item) => item.category === 'pdf');
    if (pdfItems.length < 2) return null;
    setIsBatchPdfBusy(true);
    try {
      return await mergePdfFiles(pdfItems.map((item) => item.file));
    } finally {
      setIsBatchPdfBusy(false);
    }
  }, []);

  const combineQueuedImagesToPdf = useCallback(
    async (options?: Partial<PdfOptions>): Promise<ConversionResult | null> => {
      const imageItems = itemsRef.current.filter((item) => item.category === 'image');
      if (imageItems.length < 1) return null;
      setIsBatchPdfBusy(true);
      try {
        const defaults = createDefaultOptions().pdf;
        return await imagesToPdf(
          imageItems.map((item) => item.file),
          {
            ...defaults,
            mode: 'images-to-pdf',
            pageSize: options?.pageSize ?? defaults.pageSize,
            margin: options?.margin ?? defaults.margin,
          },
        );
      } finally {
        setIsBatchPdfBusy(false);
      }
    },
    [],
  );

  const stats: AggregateStats = useMemo(() => {
    const categoryCounts: Record<FileCategory | 'all', number> = {
      all: items.length,
      image: 0,
      video: 0,
      audio: 0,
      pdf: 0,
      data: 0,
      text: 0,
    };
    let doneCount = 0;
    let queuedCount = 0;
    let processingCount = 0;
    let errorCount = 0;
    let totalInputBytes = 0;
    let totalOutputBytes = 0;

    for (const item of items) {
      categoryCounts[item.category] += 1;
      if (item.status === 'done' && item.result) {
        doneCount += 1;
        totalInputBytes += item.size;
        totalOutputBytes += item.result.size;
      } else if (item.status === 'queued') {
        queuedCount += 1;
      } else if (item.status === 'loading-engine' || item.status === 'processing') {
        processingCount += 1;
      } else if (item.status === 'error') {
        errorCount += 1;
      }
    }

    const diff = totalInputBytes - totalOutputBytes;
    const savedPercent =
      totalInputBytes > 0 ? Math.round((Math.abs(diff) / totalInputBytes) * 1000) / 10 : 0;

    return {
      totalCount: items.length,
      doneCount,
      queuedCount,
      processingCount,
      errorCount,
      totalInputBytes,
      totalOutputBytes,
      savedPercent,
      isSmaller: diff > 0,
      categoryCounts,
    };
  }, [items]);

  return {
    items,
    stats,
    isBatchRunning,
    isDemoLoading,
    isBatchPdfBusy,
    activePreset,
    setActivePreset,
    renamePattern,
    setRenamePattern,
    toasts,
    pushToast,
    dismissToast,
    addFiles,
    loadDemoFiles,
    updateItemTarget,
    applyTargetToCategory,
    applyOptionsToCategory,
    reorderItems,
    moveItem,
    updateItemOptions,
    applyPresetToQueue,
    removeItem,
    clearCompleted,
    clearAll,
    convertSingleItem,
    convertAll,
    cancelAll,
    mergeQueuedPdfs,
    combineQueuedImagesToPdf,
  };
}
