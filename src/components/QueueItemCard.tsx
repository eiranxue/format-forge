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
  GripVertical,
  ArrowUp,
  ArrowDown,
  Stamp,
  Crop,
  Sparkles,
  FastForward,
  Volume2,
  Minimize2,
} from 'lucide-react';
import { useI18n, formatMessage } from '@/i18n';
import { getFormatSpec, getTargetFormats } from '@/lib/formats';
import { computeSavings, formatBytes } from '@/lib/fileUtils';
import type { ConversionOptions, FileCategory, FormatSpec, QueueItem } from '@/types/converter';
import { OptionsPanel } from './OptionsPanel';

interface QueueItemCardProps {
  item: QueueItem;
  index: number;
  totalItems: number;
  isDragOver: boolean;
  avifEncodeSupported: boolean;
  onDragStartItem: () => void;
  onDragOverItem: () => void;
  onDropOnItem: () => void;
  onDragEndItem: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onTargetChange: (id: string, targetFormat: string) => void;
  onApplyTargetToCategory: (category: FileCategory, targetFormat: string) => void;
  onApplyOptionsToCategory: (category: FileCategory, targetFormat: string, options: ConversionOptions) => void;
  onSaveCustomPreset: (item: QueueItem) => void;
  onOptionsChange: (id: string, patch: Partial<ConversionOptions>) => void;
  onConvert: (id: string) => void;
  onPreview: (item: QueueItem) => void;
  onDownload: (item: QueueItem) => void;
  onRemove: (id: string) => void;
}

const CATEGORY_ICON_MAP = {
  image: {
    Icon: Image,
    cls: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
    stripe: 'bg-indigo-500',
  },
  video: {
    Icon: Film,
    cls: 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/20',
    stripe: 'bg-violet-500',
  },
  audio: {
    Icon: Music,
    cls: 'bg-fuchsia-500/12 text-fuchsia-600 dark:text-fuchsia-400 border-fuchsia-500/20',
    stripe: 'bg-fuchsia-500',
  },
  pdf: {
    Icon: FileText,
    cls: 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/20',
    stripe: 'bg-rose-500',
  },
  data: {
    Icon: Braces,
    cls: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
    stripe: 'bg-emerald-500',
  },
  text: {
    Icon: Type,
    cls: 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/20',
    stripe: 'bg-sky-500',
  },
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
  index,
  totalItems,
  isDragOver,
  avifEncodeSupported,
  onDragStartItem,
  onDragOverItem,
  onDropOnItem,
  onDragEndItem,
  onMoveUp,
  onMoveDown,
  onTargetChange,
  onApplyTargetToCategory,
  onApplyOptionsToCategory,
  onSaveCustomPreset,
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

  const { Icon: CatIcon, cls: catCls, stripe } = CATEGORY_ICON_MAP[item.category];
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
  const showQueuedStreamCopy = !isDone && isAudioTarget && item.options.audio.streamCopy === true;

  // Pro Studio active feature indicators
  const hasImageWatermark =
    item.category === 'image' && Boolean(item.options.image.watermarkText?.trim());
  const hasImageCrop =
    item.category === 'image' &&
    Boolean(item.options.image.cropAspect && item.options.image.cropAspect !== 'original');
  const hasImageFilter =
    item.category === 'image' &&
    Boolean(
      (item.options.image.filterPreset && item.options.image.filterPreset !== 'none') ||
        (item.options.image.brightness ?? 100) !== 100 ||
        (item.options.image.contrast ?? 100) !== 100 ||
        (item.options.image.saturation ?? 100) !== 100 ||
        (item.options.image.blur ?? 0) > 0,
    );
  const hasVideoSpeed =
    item.category === 'video' &&
    !isAudioTarget &&
    typeof item.options.video.speed === 'number' &&
    item.options.video.speed !== 1;
  const hasAudioFx =
    isAudioTarget &&
    !item.options.audio.streamCopy &&
    Boolean(
      item.options.audio.normalize ||
        (item.options.audio.volumePercent ?? 100) !== 100 ||
        (item.options.audio.fadeInSec ?? 0) > 0 ||
        (item.options.audio.fadeOutSec ?? 0) > 0 ||
        (item.options.audio.speed ?? 1) !== 1,
    );
  const isPdfCompress =
    item.category === 'pdf' && item.targetFormat === 'pdf' && item.options.pdf.mode === 'compress';
  const hasPdfWatermark =
    item.category === 'pdf' && item.targetFormat === 'pdf' && Boolean(item.options.pdf.watermarkText?.trim());

  const localizedError = isError && item.error
    ? item.error.includes('AVIF_UNSUPPORTED')
      ? t.errors.browserUnsupportedAvif
      : item.error
    : null;

  const miniBarPct =
    isDone && item.result && item.size > 0
      ? Math.max(4, Math.min(100, Math.round((item.result.size / item.size) * 100)))
      : 0;

  return (
    <article
      draggable={totalItems > 1 && !optionsOpen}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', item.id);
        onDragStartItem();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        onDragOverItem();
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDropOnItem();
      }}
      onDragEnd={onDragEndItem}
      className={`surface-studio animate-ff-slide-up relative overflow-hidden rounded-2xl transition-all ${
        isDragOver
          ? 'border-[var(--accent)] ring-2 ring-[var(--accent-glow)]'
          : isError
            ? 'border-rose-500/45'
            : isDone
              ? 'border-emerald-500/28'
              : isBusy
                ? 'border-[var(--accent-border)]'
                : 'hover:border-[var(--border-strong)]'
      }`}
    >
      {/* Left category accent bar */}
      <div aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 opacity-75 ${stripe}`} />

      <div className="flex flex-col gap-3 py-3.5 pl-4 pr-3.5 sm:flex-row sm:items-center">
        {/* Reorder Grip + Thumbnail + File Info */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {totalItems > 1 && (
            <div
              title={t.queue.dragToReorder}
              className="hidden shrink-0 flex-col items-center gap-0.5 text-[var(--text-muted)] sm:flex"
            >
              <button
                type="button"
                disabled={index === 0}
                onClick={onMoveUp}
                aria-label={t.queue.moveUp}
                className="rounded p-0.5 transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-25"
              >
                <ArrowUp className="h-2.5 w-2.5" />
              </button>
              <GripVertical className="h-3.5 w-3.5 cursor-grab opacity-60 active:cursor-grabbing" />
              <button
                type="button"
                disabled={index === totalItems - 1}
                onClick={onMoveDown}
                aria-label={t.queue.moveDown}
                className="rounded p-0.5 transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-25"
              >
                <ArrowDown className="h-2.5 w-2.5" />
              </button>
            </div>
          )}

          {item.previewUrl ? (
            <button
              type="button"
              onClick={() => (isDone ? onPreview(item) : undefined)}
              className="focus-ring relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] shadow-xs"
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
                className="max-w-full truncate text-sm font-medium text-[var(--text-primary)] sm:max-w-[240px] md:max-w-[300px]"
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
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-text)]">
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
                        : 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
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

              {/* Pro Studio Armed Feature Badges */}
              {hasImageCrop && (
                <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/25 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-cyan-700 dark:text-cyan-300">
                  <Crop className="h-2.5 w-2.5" />
                  {item.options.image.cropAspect}
                </span>
              )}
              {hasImageFilter && (
                <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/25 bg-violet-500/10 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:text-violet-300">
                  <Sparkles className="h-2.5 w-2.5" />
                  {item.options.image.filterPreset && item.options.image.filterPreset !== 'none'
                    ? t.options.image.filters[item.options.image.filterPreset]
                    : t.options.tabs.filters}
                </span>
              )}
              {(hasImageWatermark || hasPdfWatermark) && (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-medium text-rose-700 dark:text-rose-300">
                  <Stamp className="h-2.5 w-2.5" />
                  {t.options.image.watermarkBadge}
                </span>
              )}
              {isPdfCompress && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                  <Minimize2 className="h-2.5 w-2.5" />
                  {t.options.pdf.compress}
                </span>
              )}
              {hasVideoSpeed && (
                <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/25 bg-violet-500/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-violet-700 dark:text-violet-300">
                  <FastForward className="h-2.5 w-2.5" />
                  {item.options.video.speed}×
                </span>
              )}
              {hasAudioFx && (
                <span className="inline-flex items-center gap-1 rounded-full border border-fuchsia-500/25 bg-fuchsia-500/10 px-1.5 py-0.5 text-[10px] font-medium text-fuchsia-700 dark:text-fuchsia-300">
                  <Volume2 className="h-2.5 w-2.5" />
                  FX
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
                    <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--accent-text)]">
                      {item.result.extraFiles.length} files (ZIP)
                    </span>
                  )}
                  {savings.isSmaller && (
                    <span
                      title={`${miniBarPct}% of original`}
                      className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-[var(--bg-subtle)] sm:inline-block"
                    >
                      <span
                        className="block h-full rounded-full bg-emerald-500"
                        style={{ width: `${miniBarPct}%` }}
                      />
                    </span>
                  )}
                </>
              ) : (
                <span className="tabular-nums font-mono">{formatBytes(item.size)}</span>
              )}

              {isBusy && item.statusMessage && (
                <span className="truncate text-[11px] text-[var(--accent-text)]">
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
              className="focus-ring h-8 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-2.5 py-1 font-mono text-xs font-semibold uppercase leading-tight text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] disabled:opacity-50"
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
                  ? 'accent-pill-active'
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
                  className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-default)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)]"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">{t.queue.preview}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDownload(item)}
                  title={t.queue.download}
                  className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-emerald-500"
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
                className="focus-ring accent-btn inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium disabled:opacity-50"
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
        <div className="flex items-start gap-2 border-t border-rose-500/20 bg-rose-500/8 px-4 py-2 text-xs text-rose-700 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <p className="min-w-0 break-words">{localizedError}</p>
        </div>
      )}

      {/* Smooth progress bar */}
      {isBusy && (
        <div className="h-1 w-full overflow-hidden bg-[var(--bg-subtle)]">
          <div
            className="animate-ff-shimmer h-full transition-[width] duration-200 ease-out"
            style={{
              width: `${Math.max(4, item.progress)}%`,
              backgroundImage: 'linear-gradient(90deg, var(--accent), var(--accent-hover), var(--accent))',
            }}
          />
        </div>
      )}

      {/* Expandable options drawer */}
      {optionsOpen && (
        <OptionsPanel
          item={item}
          avifEncodeSupported={avifEncodeSupported}
          onChange={(patch) => onOptionsChange(item.id, patch)}
          onSyncAllToCategory={() =>
            onApplyOptionsToCategory(item.category, item.targetFormat, item.options)
          }
          onSaveCustomPreset={() => onSaveCustomPreset(item)}
        />
      )}
    </article>
  );
}
