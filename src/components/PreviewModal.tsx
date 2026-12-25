import { useEffect, useRef, useState, useCallback } from 'react';
import {
  X,
  Download,
  Columns2,
  SlidersHorizontal,
  Copy,
  Check,
  Archive,
  FileText,
  ArrowRight,
  Clock,
  ShieldCheck,
  MoveHorizontal,
  Gauge,
  Zap,
  ArrowRightLeft,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { computeSavings, downloadBlob, formatBytes } from '@/lib/fileUtils';
import type { ConversionResult, QueueItem } from '@/types/converter';

export interface PreviewTarget {
  item?: QueueItem;
  result: ConversionResult;
  title?: string;
}

interface PreviewModalProps {
  target: PreviewTarget | null;
  onClose: () => void;
  onDownloadZip?: () => void;
}

const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, rgba(128,128,128,0.14) 25%, transparent 25%), linear-gradient(-45deg, rgba(128,128,128,0.14) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(128,128,128,0.14) 75%), linear-gradient(-45deg, transparent 75%, rgba(128,128,128,0.14) 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
};

function isImageMime(mime: string): boolean {
  return mime.startsWith('image/') && !mime.includes('svg');
}

function isVideoMime(mime: string): boolean {
  return mime.startsWith('video/');
}

function isAudioMime(mime: string): boolean {
  return mime.startsWith('audio/');
}

function isTextLike(mime: string, result: ConversionResult): boolean {
  return (
    Boolean(result.previewText) ||
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/yaml' ||
    mime === 'application/xml'
  );
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function PreviewModal({ target, onClose, onDownloadZip }: PreviewModalProps) {
  const { t } = useI18n();
  const [compareMode, setCompareMode] = useState<'split' | 'side'>('split');
  const [splitPos, setSplitPos] = useState(50);
  const [origUrl, setOrigUrl] = useState<string | null>(null);
  const [convUrl, setConvUrl] = useState<string | null>(null);
  const [extraUrls, setExtraUrls] = useState<Array<{ name: string; blob: Blob; url: string }>>([]);
  const [origText, setOrigText] = useState<string>('');
  const [convText, setConvText] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  // Close on ESC and lock body scroll
  useEffect(() => {
    if (!target) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [target, onClose]);

  // Create and clean up Object URLs + text previews
  useEffect(() => {
    if (!target) {
      setOrigUrl(null);
      setConvUrl(null);
      setExtraUrls([]);
      setOrigText('');
      setConvText('');
      return;
    }

    setSplitPos(50);
    setCompareMode('split');
    setCopied(false);

    const createdUrls: string[] = [];
    const { item, result } = target;

    if (item && item.sourceFormat !== 'heic') {
      const url = URL.createObjectURL(item.file);
      createdUrls.push(url);
      setOrigUrl(url);
    } else {
      setOrigUrl(null);
    }

    if (result.blob && result.blob.size > 0) {
      const url = URL.createObjectURL(result.blob);
      createdUrls.push(url);
      setConvUrl(url);
    } else {
      setConvUrl(null);
    }

    if (result.extraFiles && result.extraFiles.length > 0) {
      const mapped = result.extraFiles.map((extra) => {
        const url = URL.createObjectURL(extra.blob);
        createdUrls.push(url);
        return { name: extra.name, blob: extra.blob, url };
      });
      setExtraUrls(mapped);
    } else {
      setExtraUrls([]);
    }

    let cancelled = false;
    if (isTextLike(result.mimeType, result)) {
      if (result.previewText !== undefined) {
        setConvText(result.previewText);
      } else {
        void result.blob.text().then((txt) => {
          if (!cancelled) setConvText(txt.slice(0, 80_000));
        });
      }
      if (item && (item.category === 'data' || item.category === 'text')) {
        void item.file.text().then((txt) => {
          if (!cancelled) setOrigText(txt.slice(0, 80_000));
        });
      } else {
        setOrigText('');
      }
    } else {
      setOrigText('');
      setConvText('');
    }

    return () => {
      cancelled = true;
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
    };
  }, [target]);

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPos(Math.max(0, Math.min(100, pct)));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSplitFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateSplitFromClientX(e.clientX);
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  const handleCopyText = async () => {
    if (!convText) return;
    try {
      await navigator.clipboard.writeText(convText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard write unavailable
    }
  };

  if (!target) return null;

  const { item, result } = target;
  const heading = target.title ?? result.fileName;
  const hasOrigin = Boolean(item);
  const savings = item ? computeSavings(item.size, result.size) : null;
  const hasExtraFiles = extraUrls.length > 0;
  const isImageCompare =
    !hasExtraFiles &&
    isImageMime(result.mimeType) &&
    Boolean(convUrl) &&
    Boolean(origUrl) &&
    item?.category === 'image';
  const isSingleImage = !hasExtraFiles && isImageMime(result.mimeType) && Boolean(convUrl) && !isImageCompare;
  const isVideoCompare = !hasExtraFiles && isVideoMime(result.mimeType) && Boolean(convUrl);
  const isAudioCompare = !hasExtraFiles && isAudioMime(result.mimeType) && Boolean(convUrl);
  const isPdfSingle = !hasExtraFiles && result.mimeType === 'application/pdf' && Boolean(convUrl);
  const isTextPreview = !hasExtraFiles && isTextLike(result.mimeType, result);
  const metadataEntries = result.metadata ? Object.entries(result.metadata) : [];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.preview.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="animate-ff-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl shadow-black/50">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
              {heading}
            </h2>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              {t.preview.title}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {isImageCompare && (
              <div className="flex items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5">
                <button
                  type="button"
                  onClick={() => setCompareMode('split')}
                  className={`focus-ring inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    compareMode === 'split'
                      ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  {t.preview.splitCompare}
                </button>
                <button
                  type="button"
                  onClick={() => setCompareMode('side')}
                  className={`focus-ring inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    compareMode === 'side'
                      ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Columns2 className="h-3 w-3" />
                  {t.preview.sideBySide}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label={t.preview.close}
              className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-auto p-4 sm:p-5">
          {/* Interactive Image Split Slider or Side-by-Side */}
          {isImageCompare && origUrl && convUrl && compareMode === 'split' && (
            <div
              ref={stageRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={CHECKERBOARD_STYLE}
              className="relative mx-auto flex h-[54vh] min-h-[280px] max-h-[560px] w-full cursor-ew-resize touch-none select-none items-center justify-center overflow-hidden rounded-xl border border-[var(--border-default)]"
            >
              {/* Converted (background full) */}
              <img
                src={convUrl}
                alt={t.preview.converted}
                draggable={false}
                className="pointer-events-none h-full w-full object-contain"
              />

              {/* Original (clipped left side) */}
              <div
                className="pointer-events-none absolute inset-0"
                style={{ clipPath: `inset(0 ${100 - splitPos}% 0 0)` }}
              >
                <img
                  src={origUrl}
                  alt={t.preview.original}
                  draggable={false}
                  className="h-full w-full object-contain"
                />
              </div>

              {/* Labels */}
              <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                {t.preview.original} · {formatBytes(item?.size ?? 0)}
              </span>
              <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-indigo-600/85 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                {t.preview.converted} · {formatBytes(result.size)}
              </span>

              {/* Draggable Divider */}
              <div
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,0.65)]"
                style={{ left: `${splitPos}%` }}
              >
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label={t.preview.splitCompare}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(splitPos)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft') setSplitPos((p) => Math.max(0, p - 5));
                    if (e.key === 'ArrowRight') setSplitPos((p) => Math.min(100, p + 5));
                  }}
                  className="pointer-events-auto absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-indigo-600 text-white shadow-lg focus:outline-none focus:ring-2 focus:ring-indigo-400"
                >
                  <MoveHorizontal className="h-4 w-4" />
                </div>
              </div>
            </div>
          )}

          {isImageCompare && origUrl && convUrl && compareMode === 'side' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="overflow-hidden rounded-xl border border-[var(--border-default)]">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px]">
                  <span className="font-medium text-[var(--text-primary)]">{t.preview.original}</span>
                  <span className="tabular-nums font-mono text-[var(--text-muted)]">
                    {formatBytes(item?.size ?? 0)}
                  </span>
                </div>
                <div style={CHECKERBOARD_STYLE} className="flex h-[46vh] max-h-[460px] items-center justify-center p-2">
                  <img src={origUrl} alt={t.preview.original} className="h-full w-full object-contain" />
                </div>
              </div>
              <div className="overflow-hidden rounded-xl border border-indigo-500/30">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-indigo-500/10 px-3 py-1.5 text-[11px]">
                  <span className="font-medium text-indigo-700 dark:text-indigo-300">{t.preview.converted}</span>
                  <span className="tabular-nums font-mono text-indigo-700 dark:text-indigo-300">
                    {formatBytes(result.size)}
                  </span>
                </div>
                <div style={CHECKERBOARD_STYLE} className="flex h-[46vh] max-h-[460px] items-center justify-center p-2">
                  <img src={convUrl} alt={t.preview.converted} className="h-full w-full object-contain" />
                </div>
              </div>
            </div>
          )}

          {/* Single image preview (e.g. GIF from video or HEIC source) */}
          {isSingleImage && convUrl && (
            <div
              style={CHECKERBOARD_STYLE}
              className="flex h-[54vh] min-h-[260px] max-h-[540px] items-center justify-center overflow-hidden rounded-xl border border-[var(--border-default)] p-2"
            >
              <img src={convUrl} alt={result.fileName} className="h-full w-full object-contain" />
            </div>
          )}

          {/* Video preview */}
          {isVideoCompare && convUrl && (
            <div className={`grid grid-cols-1 gap-4 ${origUrl && item?.category === 'video' ? 'md:grid-cols-2' : ''}`}>
              {origUrl && item?.category === 'video' && (
                <div className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-black">
                  <div className="flex items-center justify-between bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px]">
                    <span className="font-medium text-[var(--text-primary)]">{t.preview.original}</span>
                    <span className="tabular-nums font-mono text-[var(--text-muted)]">
                      {formatBytes(item.size)}
                    </span>
                  </div>
                  <video src={origUrl} controls className="max-h-[46vh] w-full bg-black" />
                </div>
              )}
              <div className="overflow-hidden rounded-xl border border-indigo-500/30 bg-black">
                <div className="flex items-center justify-between bg-indigo-500/10 px-3 py-1.5 text-[11px]">
                  <span className="font-medium text-indigo-700 dark:text-indigo-300">{t.preview.converted}</span>
                  <span className="tabular-nums font-mono text-indigo-700 dark:text-indigo-300">
                    {formatBytes(result.size)}
                  </span>
                </div>
                <video src={convUrl} controls className="max-h-[46vh] w-full bg-black" />
              </div>
            </div>
          )}

          {/* Audio preview */}
          {isAudioCompare && convUrl && (
            <div className="space-y-4">
              {origUrl && (item?.category === 'audio' || item?.category === 'video') && (
                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text-primary)]">{t.preview.original}</span>
                    <span className="tabular-nums font-mono text-[var(--text-muted)]">
                      {formatBytes(item.size)}
                    </span>
                  </div>
                  {item.category === 'audio' ? (
                    <audio src={origUrl} controls className="w-full" />
                  ) : (
                    <video src={origUrl} controls className="max-h-56 w-full rounded-lg bg-black" />
                  )}
                </div>
              )}
              <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/8 p-4">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-medium text-indigo-700 dark:text-indigo-300">
                    {t.preview.converted} · {result.fileName}
                  </span>
                  <span className="tabular-nums font-mono text-indigo-700 dark:text-indigo-300">
                    {formatBytes(result.size)}
                  </span>
                </div>
                <audio src={convUrl} controls className="w-full" />
              </div>
            </div>
          )}

          {/* Single PDF Preview */}
          {isPdfSingle && convUrl && (
            <div className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]">
              <iframe
                src={convUrl}
                title={result.fileName}
                className="h-[58vh] w-full border-0 bg-white"
              />
            </div>
          )}

          {/* Multi-file Gallery (PDF -> Images / Split PDF) */}
          {hasExtraFiles && (
            <div className="space-y-3">
              <p className="text-xs text-[var(--text-muted)]">{t.queue.multiFileZipHint}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {extraUrls.map((extra) => {
                  const isImg = isImageMime(extra.blob.type);
                  return (
                    <div
                      key={extra.name}
                      className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]"
                    >
                      {isImg ? (
                        <div style={CHECKERBOARD_STYLE} className="flex aspect-[3/4] items-center justify-center p-1.5">
                          <img
                            src={extra.url}
                            alt={extra.name}
                            className="h-full w-full object-contain"
                            loading="lazy"
                          />
                        </div>
                      ) : (
                        <div className="flex aspect-[3/4] flex-col items-center justify-center gap-2 p-4 text-[var(--text-muted)]">
                          <FileText className="h-9 w-9 text-rose-500/80" />
                          <span className="tabular-nums font-mono text-[10px]">
                            {formatBytes(extra.blob.size)}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2">
                        <span className="truncate font-mono text-[10px] text-[var(--text-secondary)]">
                          {extra.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => downloadBlob(extra.blob, extra.name)}
                          className="focus-ring shrink-0 rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                          title={t.queue.download}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Text / Data side-by-side preview */}
          {isTextPreview && (
            <div className={`grid grid-cols-1 gap-3 ${origText ? 'md:grid-cols-2' : ''}`}>
              {origText && (
                <div className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]">
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px]">
                    <span className="font-medium text-[var(--text-primary)]">{t.preview.original}</span>
                    <span className="tabular-nums font-mono text-[var(--text-muted)]">
                      {formatBytes(item?.size ?? origText.length)}
                    </span>
                  </div>
                  <pre className="h-[46vh] overflow-auto p-3 font-mono text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                    {origText}
                  </pre>
                </div>
              )}
              <div className="flex flex-col overflow-hidden rounded-xl border border-indigo-500/30 bg-[var(--bg-canvas)]">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-indigo-500/10 px-3 py-1.5 text-[11px]">
                  <span className="font-medium text-indigo-700 dark:text-indigo-300">
                    {t.preview.converted} · {result.fileName}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyText}
                    className="focus-ring inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 transition-colors hover:bg-indigo-500/20 dark:text-indigo-200"
                  >
                    {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copied ? t.scratchpad.copied : t.scratchpad.copy}
                  </button>
                </div>
                <pre className="h-[46vh] overflow-auto p-3 font-mono text-[11.5px] leading-relaxed text-[var(--text-primary)]">
                  {convText}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Footer metadata & download bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/65 px-5 py-3 sm:flex-nowrap">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
            {hasOrigin && item && savings ? (
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="text-[var(--text-muted)]">{t.preview.sizeBefore}:</span>
                <span className="tabular-nums font-mono font-medium text-[var(--text-secondary)]">
                  {formatBytes(item.size)}
                </span>
                <ArrowRight className="h-3 w-3 text-[var(--text-muted)]" />
                <span className="tabular-nums font-mono font-semibold text-[var(--text-primary)]">
                  {formatBytes(result.size)}
                </span>
                <span
                  className={`tabular-nums rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    savings.isSmaller
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : savings.percent === 0
                        ? 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {savings.percent === 0
                    ? '0%'
                    : `${savings.isSmaller ? '-' : '+'}${savings.percent}%`}
                </span>
              </div>
            ) : (
              <span className="tabular-nums shrink-0 font-mono text-[var(--text-primary)]">
                {formatBytes(result.size)}
              </span>
            )}

            <span className="inline-flex shrink-0 items-center gap-1 tabular-nums font-mono text-[11px] text-[var(--text-muted)]">
              <Clock className="h-3 w-3" />
              {formatDuration(result.durationMs)}
            </span>

            {result.metadata?.exifStripped === 'yes' && (
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                {t.queue.exifStripped}
              </span>
            )}

            {typeof result.metadata?.achievedQuality === 'number' && (
              <span
                title={
                  typeof result.metadata.achievedScale === 'number' && result.metadata.achievedScale < 100
                    ? `Q${result.metadata.achievedQuality}% · ${result.metadata.achievedScale}%`
                    : `Q${result.metadata.achievedQuality}%`
                }
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums ${
                  result.metadata.targetSizeMet === 'best-effort'
                    ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                    : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <Gauge className="h-3 w-3 shrink-0" />
                Q{result.metadata.achievedQuality}%
              </span>
            )}

            {result.metadata?.audioMode === 'stream-copy' && (
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                <Zap className="h-3 w-3 shrink-0" />
                {t.options.audio.streamCopyBadge}
              </span>
            )}

            {result.metadata?.audioMode === 'stream-copy-fallback' && (
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                <ArrowRightLeft className="h-3 w-3 shrink-0" />
                {t.options.audio.streamCopyFallbackBadge}
              </span>
            )}

            {result.metadata?.originalWidth !== undefined &&
            result.metadata?.originalHeight !== undefined &&
            result.metadata?.outputWidth !== undefined &&
            result.metadata?.outputHeight !== undefined ? (
              <span className="tabular-nums shrink-0 whitespace-nowrap font-mono text-[10px] text-[var(--text-muted)]">
                {String(result.metadata.originalWidth)}×{String(result.metadata.originalHeight)}
                {' → '}
                <span className="text-[var(--text-secondary)]">
                  {String(result.metadata.outputWidth)}×{String(result.metadata.outputHeight)}
                </span>
              </span>
            ) : (
              metadataEntries
                .filter(
                  ([k]) =>
                    k !== 'exifStripped' &&
                    k !== 'originalWidth' &&
                    k !== 'originalHeight' &&
                    k !== 'outputWidth' &&
                    k !== 'outputHeight' &&
                    k !== 'targetSizeKB' &&
                    k !== 'achievedQuality' &&
                    k !== 'achievedScale' &&
                    k !== 'targetSizeMet' &&
                    k !== 'audioMode',
                )
                .slice(0, 3)
                .map(([k, v]) => (
                  <span key={k} className="shrink-0 whitespace-nowrap font-mono text-[10px] text-[var(--text-muted)]">
                    <span className="opacity-70">{k}:</span>{' '}
                    <span className="text-[var(--text-secondary)]">{String(v)}</span>
                  </span>
                ))
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {hasExtraFiles && onDownloadZip && (
              <button
                type="button"
                onClick={onDownloadZip}
                className="focus-ring inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
              >
                <Archive className="h-3.5 w-3.5 shrink-0" />
                {t.queue.downloadZip}
              </button>
            )}
            <button
              type="button"
              onClick={() => downloadBlob(result.blob, result.fileName)}
              className="focus-ring inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white shadow-sm shadow-indigo-500/25 transition-colors hover:bg-[var(--accent-hover)]"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              {t.preview.downloadResult}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
