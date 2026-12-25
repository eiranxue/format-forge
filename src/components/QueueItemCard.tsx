import { useState, useMemo } from 'react';
import {
  Image,
  Film,
  Music,
  FileText,
  Braces,
  Type,
  SlidersHorizontal,
  Play,
  Eye,
  Download,
  RotateCcw,
  Trash2,
  ArrowRight,
  CopyCheck,
  ShieldAlert,
  ShieldCheck,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Gauge,
  Zap,
  ArrowRightLeft,
} from 'lucide-react';
import { useI18n, formatMessage } from '@/i18n';
import { getFormatSpec, getTargetFormats } from '@/lib/formats';
import { computeSavings, formatBytes } from '@/lib/fileUtils';
import type { ConversionOptions, FileCategory, FormatSpec, QueueItem } from '@/types/converter';
import { OptionsPanel } from './OptionsPanel';

interface QueueItemCardProps {
  item: QueueItem;
  avifEncodeSupported: boolean;
  onTargetChange: (id: string, targetFormat: string) => void;
  onApplyTargetToCategory: (category: FileCategory, targetFormat: string) => void;
  onOptionsChange: (id: string, patch: Partial<ConversionOptions>) => void;
  onConvert: (id: string) => void;
  onPreview: (item: QueueItem) => void;
  onDownload: (item: QueueItem) => void;
  onRemove: (id: string) => void;
}

const CATEGORY_ICON_MAP = {
  image: { Icon: Image, cls: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 border-indigo-500/20' },
  video: { Icon: Film, cls: 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/20' },
  audio: { Icon: Music, cls: 'bg-fuchsia-500/12 text-fuchsia-600 dark:text-fuchsia-400 border-fuchsia-500/20' },
  pdf: { Icon: FileText, cls: 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/20' },
  data: { Icon: Braces, cls: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' },
  text: { Icon: Type, cls: 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/20' },
};

function getAvailableTargets(category: FileCategory, sourceFormat: string): FormatSpec[] {
  const base = getTargetFormats(category, sourceFormat);
  const existing = new Set(base.map((spec) => spec.id));
  const extras: string[] = [];

  if (category === 'image') extras.push('pdf');
  if (category === 'pdf') extras.push('txt');
  if (category === 'data') extras.push('md', 'txt');

  const extraSpecs = extras
    .filter((id) => !existing.has(id))
    .map((id) => getFormatSpec(id))
    .filter((spec): spec is FormatSpec => Boolean(spec));

  return [...base, ...extraSpecs];
}

const AUDIO_TARGETS = new Set(['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg']);

function formatTargetSize(kb: number): string {
  return formatBytes(kb * 1024, kb >= 1024 && kb % 1024 !== 0 ? 1 : 0);
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(1, Math.round(ms))}ms`;
  return `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)}s`;
}

export function QueueItemCard({
  item,
  avifEncodeSupported,
  onTargetChange,
  onApplyTargetToCategory,
  onOptionsChange,
  onConvert,
  onPreview,
  onDownload,
  onRemove,
}: QueueItemCardProps) {
  const { t } = useI18n();
  const [optionsOpen, setOptionsOpen] = useState(false);

  const targetOptions = useMemo(
    () => getAvailableTargets(item.category, item.sourceFormat),
    [item.category, item.sourceFormat],
  );

  const { Icon: CatIcon, cls: catCls } = CATEGORY_ICON_MAP[item.category];
  const isBusy = item.status === 'loading-engine' || item.status === 'processing';
  const isDone = item.status === 'done' && Boolean(item.result);
  const isError = item.status === 'error';

  const savings = isDone && item.result ? computeSavings(item.size, item.result.size) : null;
  const hasExif = Boolean(item.exifInfo && item.exifInfo.hasExif === 'yes');
  const exifTags = item.exifInfo?.tags ? String(item.exifInfo.tags) : '';
  const exifWasStripped = isDone && item.result?.metadata?.exifStripped === 'yes';

  const targetSizeKB =
    item.category === 'image' &&
    typeof item.options.image.targetSizeKB === 'number' &&
    item.options.image.targetSizeKB > 0
      ? item.options.image.targetSizeKB
      : undefined;
  const achievedQuality =
    isDone && typeof item.result?.metadata?.achievedQuality === 'number'
      ? item.result.metadata.achievedQuality
      : undefined;
  const achievedScale =
    isDone && typeof item.result?.metadata?.achievedScale === 'number'
      ? item.result.metadata.achievedScale
      : undefined;
  const targetSizeMet = isDone ? item.result?.metadata?.targetSizeMet : undefined;

  const isAudioTarget = AUDIO_TARGETS.has(item.targetFormat.toLowerCase());
  const audioMode = isDone ? item.result?.metadata?.audioMode : undefined;
  const showQueuedStreamCopy =
    !isDone && isAudioTarget && item.options.audio.streamCopy === true;

  const localizedError = isError && item.error
    ? item.error.includes('AVIF_UNSUPPORTED')
      ? t.errors.browserUnsupportedAvif
      : item.error
    : null;

  return (
    <article
      className={`animate-ff-slide-up overflow-hidden rounded-2xl border bg-[var(--bg-surface)] transition-all ${
        isError
          ? 'border-rose-500/40'
          : isDone
            ? 'border-emerald-500/25'
            : isBusy
              ? 'border-indigo-500/40'
              : 'border-[var(--border-default)] hover:border-[var(--border-strong)]'
      }`}
    >
      <div className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center">
        {/* Thumbnail / Category Icon + File Info */}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {item.previewUrl ? (
            <button
              type="button"
              onClick={() => (isDone ? onPreview(item) : undefined)}
              className="focus-ring relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]"
            >
              <img
                src={item.previewUrl}
                alt={item.name}
                className="h-full w-full object-cover"
                loading="lazy"
              />
            </button>
          ) : (
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border ${catCls}`}
            >
              <CatIcon className="h-5 w-5" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3
                title={item.name}
                className="max-w-full truncate text-sm font-medium text-[var(--text-primary)] sm:max-w-[260px] md:max-w-[320px]"
              >
                {item.name}
              </h3>

              {/* Status Pill */}
              {isDone && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-2.5 w-2.5" />
                  {t.queue.done}
                </span>
              )}
              {item.status === 'loading-engine' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/12 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:text-violet-300">
                  <Loader2 className="h-2.5 w-2.5 animate-spin" />
                  {t.queue.loadingEngine}
                </span>
              )}
              {item.status === 'processing' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/12 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:text-indigo-300">
                  <Loader2 className="h-2.5 w-2.5 animate-spin" />
                  {item.progress}%
                </span>
              )}
              {isError && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/12 px-1.5 py-0.5 text-[10px] font-medium text-rose-700 dark:text-rose-300">
                  <AlertCircle className="h-2.5 w-2.5" />
                  {t.queue.error}
                </span>
              )}

              {/* EXIF Privacy Pill */}
              {hasExif && !exifWasStripped && (
                <span
                  title={exifTags}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-700 dark:text-amber-300"
                >
                  <ShieldAlert className="h-2.5 w-2.5" />
                  EXIF
                </span>
              )}
              {exifWasStripped && (
                <span
                  title={exifTags || t.queue.exifStripped}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300"
                >
                  <ShieldCheck className="h-2.5 w-2.5" />
                  {t.queue.exifStripped}
                </span>
              )}

              {/* Image Target Max Size Pill */}
              {targetSizeKB !== undefined && (
                <span
                  title={
                    achievedScale !== undefined && achievedScale < 100
                      ? `${formatMessage(t.options.image.targetSizeAutoBadge, {
                          size: formatTargetSize(targetSizeKB),
                        })} (${achievedScale}%)`
                      : formatMessage(t.options.image.targetSizeAutoBadge, {
                          size: formatTargetSize(targetSizeKB),
                        })
                  }
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${
                    targetSizeMet === 'best-effort'
                      ? 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      : isDone
                        ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                  }`}
                >
                  <Gauge className="h-2.5 w-2.5 shrink-0" />
                  <span className="tabular-nums">
                    {formatMessage(t.options.image.targetSizeAutoBadge, {
                      size: formatTargetSize(targetSizeKB),
                    })}
                  </span>
                  {achievedQuality !== undefined && (
                    <span className="tabular-nums font-mono font-semibold opacity-90">
                      · Q{achievedQuality}%
                    </span>
                  )}
                </span>
              )}

              {/* Audio Stream Copy Pills */}
              {audioMode === 'stream-copy' && (
                <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                  <Zap className="h-2.5 w-2.5 shrink-0" />
                  {t.options.audio.streamCopyBadge}
                </span>
              )}
              {audioMode === 'stream-copy-fallback' && (
                <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                  <ArrowRightLeft className="h-2.5 w-2.5 shrink-0" />
                  {t.options.audio.streamCopyFallbackBadge}
                </span>
              )}
              {showQueuedStreamCopy && (
                <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-emerald-500/20 bg-emerald-500/8 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700/90 dark:text-emerald-300/90">
                  <Zap className="h-2.5 w-2.5 shrink-0" />
                  {t.options.audio.streamCopyBadge}
                </span>
              )}
            </div>

            {/* Meta / Before -> After Row */}
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--text-muted)]">
              <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                {item.sourceFormat}
              </span>

              {isDone && item.result && savings ? (
                <>
                  <span className="tabular-nums font-mono text-[var(--text-secondary)]">
                    {formatBytes(item.size)}
                  </span>
                  <ArrowRight className="h-3 w-3 text-[var(--text-muted)]" />
                  <span className="tabular-nums font-mono font-medium text-[var(--text-primary)]">
                    {formatBytes(item.result.size)}
                  </span>
                  <span
                    className={`tabular-nums rounded-full px-1.5 py-0.2 font-mono text-[10px] font-semibold ${
                      savings.isSmaller
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : savings.percent === 0
                          ? 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {savings.percent === 0
                      ? '0%'
                      : `${savings.isSmaller ? '-' : '+'}${savings.percent}%`}
                  </span>
                  <span className="tabular-nums font-mono text-[10px] text-[var(--text-muted)]">
                    {formatDuration(item.result.durationMs)}
                  </span>
                  {item.result.extraFiles && item.result.extraFiles.length > 1 && (
                    <span className="rounded bg-indigo-500/12 px-1.5 py-0.5 font-mono text-[10px] text-indigo-600 dark:text-indigo-300">
                      {item.result.extraFiles.length} files (ZIP)
                    </span>
                  )}
                </>
              ) : (
                <span className="tabular-nums font-mono">{formatBytes(item.size)}</span>
              )}

              {isBusy && item.statusMessage && (
                <span className="truncate text-[11px] text-indigo-600 dark:text-indigo-300">
                  {item.statusMessage}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right Controls: Target Select + Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
          {/* Format selector + Apply to category */}
          <div className="flex items-center gap-1">
            <ArrowRight className="hidden h-3.5 w-3.5 text-[var(--text-muted)] sm:block" />
            <select
              aria-label={t.queue.targetFormat}
              value={item.targetFormat}
              disabled={isBusy}
              onChange={(e) => onTargetChange(item.id, e.target.value)}
              className="focus-ring h-8 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-2.5 font-mono text-xs font-semibold uppercase text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-50"
            >
              {targetOptions.map((spec) => (
                <option key={spec.id} value={spec.id}>
                  {spec.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onApplyTargetToCategory(item.category, item.targetFormat)}
              title={`${t.queue.applyTargetToCategory} (${t.categories[item.category]} → ${item.targetFormat.toUpperCase()})`}
              className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              <CopyCheck className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Item Actions */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setOptionsOpen((prev) => !prev)}
              aria-expanded={optionsOpen}
              title={t.queue.settings}
              className={`focus-ring inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                optionsOpen
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-indigo-600 dark:text-indigo-300'
                  : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>

            {isDone ? (
              <>
                <button
                  type="button"
                  onClick={() => onPreview(item)}
                  title={t.queue.preview}
                  className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-default)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-indigo-500/40 hover:bg-[var(--accent-soft)] hover:text-indigo-700 dark:hover:text-indigo-300"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">{t.queue.preview}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDownload(item)}
                  title={t.queue.download}
                  className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-medium text-white transition-colors hover:bg-emerald-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">{t.queue.download}</span>
                </button>
              </>
            ) : isError ? (
              <button
                type="button"
                onClick={() => onConvert(item.id)}
                title={t.queue.retry}
                className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-xs font-medium text-white transition-colors hover:bg-rose-500"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.queue.retry}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onConvert(item.id)}
                title={t.queue.convertOne}
                className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {isBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3 w-3 fill-current" />
                )}
                <span className="hidden md:inline">{t.queue.convertOne}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onRemove(item.id)}
              title={t.queue.remove}
              aria-label={t.queue.remove}
              className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-[var(--text-muted)] transition-colors hover:border-rose-500/25 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Inline error detail */}
      {localizedError && (
        <div className="flex items-start gap-2 border-t border-rose-500/20 bg-rose-500/8 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <p className="min-w-0 break-words">{localizedError}</p>
        </div>
      )}

      {/* Smooth progress bar */}
      {isBusy && (
        <div className="h-1 w-full overflow-hidden bg-[var(--bg-subtle)]">
          <div
            className="animate-ff-shimmer h-full bg-gradient-to-r from-indigo-500 via-violet-400 to-indigo-500 transition-[width] duration-200 ease-out"
            style={{ width: `${Math.max(4, item.progress)}%` }}
          />
        </div>
      )}

      {/* Expandable options drawer */}
      {optionsOpen && (
        <OptionsPanel
          item={item}
          avifEncodeSupported={avifEncodeSupported}
          onChange={(patch) => onOptionsChange(item.id, patch)}
        />
      )}
    </article>
  );
}
