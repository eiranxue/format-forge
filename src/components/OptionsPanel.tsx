import { useState } from 'react';
import {
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
  AlertTriangle,
  Info,
  Gauge,
  Zap,
  X,
  Sliders,
  Crop,
  Sparkles,
  Stamp,
  CopyCheck,
  BookmarkPlus,
  RotateCcw,
  Volume2,
  FastForward,
  Scissors,
  Minimize2,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { TEXT_ENCODINGS } from '@/lib/formats';
import type {
  ConversionOptions,
  CropAspectPreset,
  ImageFilterPreset,
  QueueItem,
  WatermarkMode,
} from '@/types/converter';

interface OptionsPanelProps {
  item: QueueItem;
  avifEncodeSupported: boolean;
  onChange: (patch: Partial<ConversionOptions>) => void;
  onSyncAllToCategory?: () => void;
  onSaveCustomPreset?: () => void;
}

const ICO_PRESET_SIZES = [16, 32, 48, 64, 128, 256] as const;
const AUDIO_TARGETS = new Set(['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg']);
const VIDEO_POSTER_TARGETS = new Set(['jpg', 'png', 'webp']);
const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const CROP_PRESETS: readonly CropAspectPreset[] = ['original', '1:1', '16:9', '4:3', '3:2', '9:16', '21:9'];
const FILTER_PRESETS: readonly ImageFilterPreset[] = [
  'none',
  'grayscale',
  'sepia',
  'vivid',
  'warm',
  'cool',
  'invert',
];
const TARGET_SIZE_PRESETS = [
  { kb: 100, label: '100 KB' },
  { kb: 200, label: '200 KB' },
  { kb: 500, label: '500 KB' },
  { kb: 1024, label: '1 MB' },
  { kb: 2048, label: '2 MB' },
] as const;

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
      {children}
    </label>
  );
}

const INPUT_BASE_CLASS =
  'focus-ring rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)]';

const INPUT_CLASS = `${INPUT_BASE_CLASS} h-8 w-full`;

const SELECT_CLASS =
  'focus-ring h-8 w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-xs text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]';

function PanelActionFooter({
  onSyncAllToCategory,
  onSaveCustomPreset,
}: {
  onSyncAllToCategory?: () => void;
  onSaveCustomPreset?: () => void;
}) {
  const { t } = useI18n();
  if (!onSyncAllToCategory && !onSaveCustomPreset) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-2.5">
      {onSyncAllToCategory && (
        <button
          type="button"
          onClick={onSyncAllToCategory}
          className="focus-ring inline-flex h-7 items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
        >
          <CopyCheck className="h-3 w-3 text-[var(--accent-text)]" />
          <span>{t.queue.applyAllOptionsToCategory}</span>
        </button>
      )}
      {onSaveCustomPreset && (
        <button
          type="button"
          onClick={onSaveCustomPreset}
          className="focus-ring inline-flex h-7 items-center gap-1.5 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 text-[11px] font-medium text-[var(--accent-text)] transition-colors hover:opacity-90"
        >
          <BookmarkPlus className="h-3 w-3" />
          <span>{t.presets.savePreset}</span>
        </button>
      )}
    </div>
  );
}

export function OptionsPanel({
  item,
  avifEncodeSupported,
  onChange,
  onSyncAllToCategory,
  onSaveCustomPreset,
}: OptionsPanelProps) {
  const { t, locale } = useI18n();
  const [imgTab, setImgTab] = useState<'basic' | 'transform' | 'filters' | 'watermark'>('basic');
  const target = item.targetFormat.toLowerCase();

  // Image -> PDF options
  if (item.category === 'image' && target === 'pdf') {
    const pdfOpts = item.options.pdf;
    return (
      <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <FieldLabel>{t.options.pdf.pageSize}</FieldLabel>
            <select
              value={pdfOpts.pageSize}
              onChange={(e) =>
                onChange({
                  pdf: { ...pdfOpts, mode: 'images-to-pdf', pageSize: e.target.value as 'fit' | 'a4' | 'letter' },
                })
              }
              className={SELECT_CLASS}
            >
              <option value="fit">{t.options.pdf.pageSizeFit}</option>
              <option value="a4">A4</option>
              <option value="letter">Letter</option>
            </select>
          </div>
          <div>
            <FieldLabel>
              {t.options.pdf.margin} <span className="tabular-nums font-mono text-[var(--text-muted)]">{pdfOpts.margin}pt</span>
            </FieldLabel>
            <input
              type="range"
              min={0}
              max={72}
              step={4}
              value={pdfOpts.margin}
              onChange={(e) =>
                onChange({ pdf: { ...pdfOpts, mode: 'images-to-pdf', margin: Number(e.target.value) } })
              }
              className="ff-range mt-2 w-full"
            />
          </div>
        </div>
        <PanelActionFooter onSyncAllToCategory={onSyncAllToCategory} onSaveCustomPreset={onSaveCustomPreset} />
      </div>
    );
  }

  // Image Pro Studio Options (Tabbed)
  if (item.category === 'image') {
    const img = item.options.image;
    const icoSizes = img.icoSizes ?? [16, 32, 48, 256];
    const showQuality = target === 'jpg' || target === 'webp' || target === 'avif';
    const showTargetSize =
      target === 'jpg' || target === 'webp' || target === 'avif' || target === 'png';
    const targetSizeActive =
      showTargetSize && typeof img.targetSizeKB === 'number' && img.targetSizeKB > 0;
    const showBgColor = target === 'jpg' || target === 'bmp';
    const supportsRounded = target === 'png' || target === 'webp' || target === 'avif';

    const toggleIcoSize = (size: number) => {
      const exists = icoSizes.includes(size);
      const next = exists ? icoSizes.filter((s) => s !== size) : [...icoSizes, size].sort((a, b) => a - b);
      if (next.length === 0) return;
      onChange({ image: { ...img, icoSizes: next } });
    };

    const imageSubTabs = [
      { id: 'basic' as const, label: t.options.tabs.basic, Icon: Sliders, dot: targetSizeActive },
      {
        id: 'transform' as const,
        label: t.options.tabs.transform,
        Icon: Crop,
        dot: Boolean((img.cropAspect && img.cropAspect !== 'original') || img.rotate !== 0 || img.flipH || img.flipV || (img.borderRadius ?? 0) > 0),
      },
      {
        id: 'filters' as const,
        label: t.options.tabs.filters,
        Icon: Sparkles,
        dot: Boolean(
          (img.filterPreset && img.filterPreset !== 'none') ||
            (img.brightness ?? 100) !== 100 ||
            (img.contrast ?? 100) !== 100 ||
            (img.saturation ?? 100) !== 100 ||
            (img.blur ?? 0) > 0,
        ),
      },
      {
        id: 'watermark' as const,
        label: t.options.tabs.watermark,
        Icon: Stamp,
        dot: Boolean(img.watermarkText?.trim()),
      },
    ];

    return (
      <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3.5">
        {target === 'avif' && !avifEncodeSupported && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{t.options.image.avifUnsupportedNote}</span>
          </div>
        )}

        {/* Image Sub-Tab Strip */}
        <div className="flex flex-wrap items-center gap-1 border-b border-[var(--border-subtle)] pb-2.5">
          {imageSubTabs.map(({ id, label, Icon, dot }) => {
            const active = imgTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setImgTab(id)}
                className={`focus-ring inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'accent-pill-active'
                    : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{label}</span>
                {dot && <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Compress & Resize */}
        {imgTab === 'basic' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {showQuality && (
                <div>
                  <div className="mb-1 flex items-center justify-between gap-1.5 text-[11px]">
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                      <span className="truncate">{t.options.image.quality}</span>
                      {targetSizeActive && (
                        <span className="shrink-0 rounded bg-emerald-500/12 px-1 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                          MAX
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 tabular-nums font-mono font-semibold text-[var(--text-primary)]">
                      {targetSizeActive ? `≤ ${img.quality}%` : `${img.quality}%`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={img.quality}
                    onChange={(e) => onChange({ image: { ...img, quality: Number(e.target.value) } })}
                    className="ff-range mt-1.5 w-full"
                  />
                </div>
              )}

              {target !== 'ico' && (
                <>
                  <div>
                    <FieldLabel>{t.options.image.scalePercent}</FieldLabel>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={5}
                        max={400}
                        placeholder="100"
                        value={img.scalePercent ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          onChange({
                            image: {
                              ...img,
                              scalePercent: val ? Number(val) : undefined,
                              width: val ? undefined : img.width,
                              height: val ? undefined : img.height,
                            },
                          });
                        }}
                        className={`${INPUT_CLASS} tabular-nums font-mono`}
                      />
                      {[50, 75].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() =>
                            onChange({
                              image: { ...img, scalePercent: pct, width: undefined, height: undefined },
                            })
                          }
                          className={`focus-ring h-8 shrink-0 rounded-lg border px-2 font-mono text-[10px] transition-colors ${
                            img.scalePercent === pct
                              ? 'accent-pill-active'
                              : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <FieldLabel>{t.options.image.width}</FieldLabel>
                    <input
                      type="number"
                      min={1}
                      max={16384}
                      placeholder="auto"
                      value={img.width ?? ''}
                      onChange={(e) =>
                        onChange({
                          image: {
                            ...img,
                            width: e.target.value ? Number(e.target.value) : undefined,
                            scalePercent: e.target.value ? undefined : img.scalePercent,
                          },
                        })
                      }
                      className={`${INPUT_CLASS} tabular-nums font-mono`}
                    />
                  </div>

                  <div>
                    <FieldLabel>{t.options.image.height}</FieldLabel>
                    <input
                      type="number"
                      min={1}
                      max={16384}
                      placeholder="auto"
                      value={img.height ?? ''}
                      onChange={(e) =>
                        onChange({
                          image: {
                            ...img,
                            height: e.target.value ? Number(e.target.value) : undefined,
                            scalePercent: e.target.value ? undefined : img.scalePercent,
                          },
                        })
                      }
                      className={`${INPUT_CLASS} tabular-nums font-mono`}
                    />
                  </div>
                </>
              )}

              {target === 'ico' && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <FieldLabel>{t.options.image.icoSizes}</FieldLabel>
                  <div className="flex flex-wrap gap-1.5">
                    {ICO_PRESET_SIZES.map((sz) => {
                      const selected = icoSizes.includes(sz);
                      return (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => toggleIcoSize(sz)}
                          className={`focus-ring h-8 rounded-lg border px-2.5 font-mono text-[11px] font-medium transition-colors ${
                            selected
                              ? 'accent-pill-active'
                              : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {sz}px
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {showBgColor && (
                <div>
                  <FieldLabel>{t.options.image.backgroundColor}</FieldLabel>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={img.backgroundColor ?? '#ffffff'}
                      onChange={(e) => onChange({ image: { ...img, backgroundColor: e.target.value } })}
                      className="h-8 w-10 cursor-pointer rounded-md border border-[var(--border-default)] bg-transparent p-0.5"
                    />
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      {img.backgroundColor ?? '#ffffff'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Target Max File Size */}
            {showTargetSize && (
              <div
                className={`rounded-xl border p-2.5 transition-colors ${
                  targetSizeActive
                    ? 'border-emerald-500/35 bg-emerald-500/6'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55'
                }`}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor={`target-size-${item.id}`}
                      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-[var(--text-secondary)]"
                    >
                      <Gauge
                        className={`h-3.5 w-3.5 shrink-0 ${
                          targetSizeActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-muted)]'
                        }`}
                      />
                      <span>{t.options.image.targetSize}</span>
                    </label>
                    <input
                      id={`target-size-${item.id}`}
                      type="number"
                      min={10}
                      max={51200}
                      placeholder={t.options.image.targetSizePlaceholder}
                      value={img.targetSizeKB ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          onChange({ image: { ...img, targetSizeKB: undefined } });
                          return;
                        }
                        const parsed = Number(raw);
                        if (Number.isFinite(parsed) && parsed > 0) {
                          onChange({ image: { ...img, targetSizeKB: Math.round(parsed) } });
                        }
                      }}
                      onBlur={() => {
                        if (typeof img.targetSizeKB === 'number') {
                          const clamped = Math.max(10, Math.min(51200, Math.round(img.targetSizeKB)));
                          if (clamped !== img.targetSizeKB) {
                            onChange({ image: { ...img, targetSizeKB: clamped } });
                          }
                        }
                      }}
                      className={`${INPUT_BASE_CLASS} h-7 w-28 shrink-0 tabular-nums font-mono`}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {TARGET_SIZE_PRESETS.map((preset) => {
                      const selected = img.targetSizeKB === preset.kb;
                      return (
                        <button
                          key={preset.kb}
                          type="button"
                          onClick={() => onChange({ image: { ...img, targetSizeKB: preset.kb } })}
                          className={`focus-ring h-7 shrink-0 rounded-lg border px-2 font-mono text-[10px] font-medium transition-colors ${
                            selected
                              ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                    {targetSizeActive && (
                      <button
                        type="button"
                        onClick={() => onChange({ image: { ...img, targetSizeKB: undefined } })}
                        className="focus-ring inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 text-[10px] font-medium text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                      >
                        <X className="h-3 w-3" />
                        <span>{t.options.image.targetSizeClear}</span>
                      </button>
                    )}
                  </div>
                </div>

                {targetSizeActive && (
                  <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-emerald-700 dark:text-emerald-300/90">
                    <Info className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>{t.options.image.targetSizeHint}</span>
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-0.5">
              {target !== 'ico' && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={img.keepAspectRatio}
                    onChange={(e) => onChange({ image: { ...img, keepAspectRatio: e.target.checked } })}
                    className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                  />
                  {t.options.image.keepAspectRatio}
                </label>
              )}
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={img.stripMetadata}
                  onChange={(e) => onChange({ image: { ...img, stripMetadata: e.target.checked } })}
                  className="h-3.5 w-3.5 rounded accent-emerald-500"
                />
                {t.options.image.stripMetadata}
              </label>
            </div>
          </div>
        )}

        {/* Tab 2: Crop & Transform */}
        {imgTab === 'transform' && (
          <div className="space-y-3">
            <div>
              <FieldLabel>{t.options.image.cropAspect}</FieldLabel>
              <div className="flex flex-wrap gap-1.5">
                {CROP_PRESETS.map((ratio) => {
                  const selected = (img.cropAspect ?? 'original') === ratio;
                  return (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => onChange({ image: { ...img, cropAspect: ratio } })}
                      className={`focus-ring h-8 rounded-lg border px-2.5 font-mono text-[11px] font-medium transition-colors ${
                        selected
                          ? 'accent-pill-active'
                          : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {ratio === 'original' ? t.options.image.cropOriginal : ratio}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onChange({
                    image: {
                      ...img,
                      rotate: (((img.rotate + 90) % 360) as 0 | 90 | 180 | 270),
                    },
                  })
                }
                className={`focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                  img.rotate !== 0
                    ? 'accent-pill-active'
                    : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>
                  {t.options.image.rotate} {img.rotate}°
                </span>
              </button>

              <button
                type="button"
                onClick={() => onChange({ image: { ...img, flipH: !img.flipH } })}
                className={`focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                  img.flipH
                    ? 'accent-pill-active'
                    : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                <span>{t.options.image.flipH}</span>
              </button>

              <button
                type="button"
                onClick={() => onChange({ image: { ...img, flipV: !img.flipV } })}
                className={`focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                  img.flipV
                    ? 'accent-pill-active'
                    : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <FlipVertical2 className="h-3.5 w-3.5" />
                <span>{t.options.image.flipV}</span>
              </button>

              {supportsRounded && (
                <div className="ml-auto flex min-w-[180px] flex-col">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[var(--text-secondary)]">{t.options.image.borderRadius}</span>
                    <span className="tabular-nums font-mono font-semibold text-[var(--text-primary)]">
                      {img.borderRadius ?? 0}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    value={img.borderRadius ?? 0}
                    onChange={(e) => onChange({ image: { ...img, borderRadius: Number(e.target.value) } })}
                    className="ff-range mt-1.5 w-full"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 3: Color & Filters */}
        {imgTab === 'filters' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {FILTER_PRESETS.map((fp) => {
                  const selected = (img.filterPreset ?? 'none') === fp;
                  return (
                    <button
                      key={fp}
                      type="button"
                      onClick={() => onChange({ image: { ...img, filterPreset: fp } })}
                      className={`focus-ring h-7 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                        selected
                          ? 'accent-pill-active'
                          : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {t.options.image.filters[fp]}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    image: {
                      ...img,
                      filterPreset: 'none',
                      brightness: 100,
                      contrast: 100,
                      saturation: 100,
                      blur: 0,
                    },
                  })
                }
                className="focus-ring inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-default)] px-2 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <RotateCcw className="h-3 w-3" />
                {t.options.image.resetFilters}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-secondary)]">{t.options.image.brightness}</span>
                  <span className="tabular-nums font-mono font-semibold">{img.brightness ?? 100}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={150}
                  value={img.brightness ?? 100}
                  onChange={(e) => onChange({ image: { ...img, brightness: Number(e.target.value) } })}
                  className="ff-range w-full"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-secondary)]">{t.options.image.contrast}</span>
                  <span className="tabular-nums font-mono font-semibold">{img.contrast ?? 100}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={150}
                  value={img.contrast ?? 100}
                  onChange={(e) => onChange({ image: { ...img, contrast: Number(e.target.value) } })}
                  className="ff-range w-full"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-secondary)]">{t.options.image.saturation}</span>
                  <span className="tabular-nums font-mono font-semibold">{img.saturation ?? 100}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={200}
                  value={img.saturation ?? 100}
                  onChange={(e) => onChange({ image: { ...img, saturation: Number(e.target.value) } })}
                  className="ff-range w-full"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-secondary)]">{t.options.image.blur}</span>
                  <span className="tabular-nums font-mono font-semibold">{img.blur ?? 0}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={20}
                  value={img.blur ?? 0}
                  onChange={(e) => onChange({ image: { ...img, blur: Number(e.target.value) } })}
                  className="ff-range w-full"
                />
              </div>
            </div>
          </div>
        )}

        {/* Tab 4: Text Watermark */}
        {imgTab === 'watermark' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <FieldLabel>{t.options.image.watermarkText}</FieldLabel>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder={t.options.image.watermarkPlaceholder}
                    value={img.watermarkText ?? ''}
                    onChange={(e) => onChange({ image: { ...img, watermarkText: e.target.value } })}
                    className={INPUT_CLASS}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        image: {
                          ...img,
                          watermarkText:
                            locale === 'zh'
                              ? '仅供办理业务使用 · 他用无效'
                              : 'CONFIDENTIAL · FOR VERIFICATION ONLY',
                          watermarkMode: 'tile',
                        },
                      })
                    }
                    className="focus-ring h-8 shrink-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 text-[10px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
                  >
                    {locale === 'zh' ? '防盗样本' : 'ID Sample'}
                  </button>
                </div>
              </div>

              <div>
                <FieldLabel>{t.options.image.watermarkMode}</FieldLabel>
                <select
                  value={img.watermarkMode ?? 'tile'}
                  onChange={(e) =>
                    onChange({ image: { ...img, watermarkMode: e.target.value as WatermarkMode } })
                  }
                  className={SELECT_CLASS}
                >
                  <option value="tile">{t.options.image.watermarkModes.tile}</option>
                  <option value="bottom-right">{t.options.image.watermarkModes.bottomRight}</option>
                  <option value="bottom-left">{t.options.image.watermarkModes.bottomLeft}</option>
                  <option value="top-right">{t.options.image.watermarkModes.topRight}</option>
                  <option value="center">{t.options.image.watermarkModes.center}</option>
                </select>
              </div>

              <div>
                <FieldLabel>{t.options.image.watermarkColor}</FieldLabel>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={img.watermarkColor ?? '#ffffff'}
                    onChange={(e) => onChange({ image: { ...img, watermarkColor: e.target.value } })}
                    className="h-8 w-10 cursor-pointer rounded-md border border-[var(--border-default)] bg-transparent p-0.5"
                  />
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    {img.watermarkColor ?? '#ffffff'}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-secondary)]">{t.options.image.watermarkOpacity}</span>
                  <span className="tabular-nums font-mono font-semibold">{img.watermarkOpacity ?? 28}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={img.watermarkOpacity ?? 28}
                  onChange={(e) => onChange({ image: { ...img, watermarkOpacity: Number(e.target.value) } })}
                  className="ff-range w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-secondary)]">{t.options.image.watermarkSize}</span>
                  <span className="tabular-nums font-mono font-semibold">{img.watermarkSize ?? 28}px</span>
                </div>
                <input
                  type="range"
                  min={14}
                  max={72}
                  value={img.watermarkSize ?? 28}
                  onChange={(e) => onChange({ image: { ...img, watermarkSize: Number(e.target.value) } })}
                  className="ff-range w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-secondary)]">{t.options.image.watermarkAngle}</span>
                  <span className="tabular-nums font-mono font-semibold">{img.watermarkAngle ?? -30}°</span>
                </div>
                <input
                  type="range"
                  min={-60}
                  max={60}
                  value={img.watermarkAngle ?? -30}
                  onChange={(e) => onChange({ image: { ...img, watermarkAngle: Number(e.target.value) } })}
                  className="ff-range w-full"
                />
              </div>
            </div>
          </div>
        )}

        <PanelActionFooter onSyncAllToCategory={onSyncAllToCategory} onSaveCustomPreset={onSaveCustomPreset} />
      </div>
    );
  }

  // Video -> Poster Image Frame (JPG / PNG / WebP)
  if (item.category === 'video' && VIDEO_POSTER_TARGETS.has(target)) {
    const vid = item.options.video;
    return (
      <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <FieldLabel>{t.options.video.trimStart}</FieldLabel>
            <input
              type="text"
              placeholder="00:01"
              value={vid.trimStart ?? ''}
              onChange={(e) => onChange({ video: { ...vid, trimStart: e.target.value || undefined } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
          <div>
            <FieldLabel>{t.options.video.resolution}</FieldLabel>
            <select
              value={vid.resolution}
              onChange={(e) =>
                onChange({
                  video: {
                    ...vid,
                    resolution: e.target.value as 'original' | '1080p' | '720p' | '480p',
                  },
                })
              }
              className={SELECT_CLASS}
            >
              <option value="original">{t.options.video.original}</option>
              <option value="1080p">1080p</option>
              <option value="720p">720p</option>
              <option value="480p">480p</option>
            </select>
          </div>
          <div>
            <FieldLabel>{t.options.video.rotate}</FieldLabel>
            <select
              value={vid.rotate ?? 0}
              onChange={(e) =>
                onChange({ video: { ...vid, rotate: Number(e.target.value) as 0 | 90 | 180 | 270 } })
              }
              className={SELECT_CLASS}
            >
              <option value={0}>0°</option>
              <option value={90}>90°</option>
              <option value={180}>180°</option>
              <option value={270}>270°</option>
            </select>
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <Info className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
          <span>{t.options.video.posterHint}</span>
        </div>
        <PanelActionFooter onSyncAllToCategory={onSyncAllToCategory} onSaveCustomPreset={onSaveCustomPreset} />
      </div>
    );
  }

  // Video -> GIF options
  if (item.category === 'video' && target === 'gif') {
    const vid = item.options.video;
    return (
      <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <FieldLabel>{t.options.video.gifWidth}</FieldLabel>
            <input
              type="number"
              min={120}
              max={1280}
              step={40}
              value={vid.gifWidth ?? 480}
              onChange={(e) => onChange({ video: { ...vid, gifWidth: Number(e.target.value) || 480 } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
          <div>
            <FieldLabel>{t.options.video.gifFps}</FieldLabel>
            <input
              type="number"
              min={5}
              max={30}
              value={vid.gifFps ?? 12}
              onChange={(e) => onChange({ video: { ...vid, gifFps: Number(e.target.value) || 12 } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
          <div>
            <FieldLabel>{t.options.video.speed}</FieldLabel>
            <select
              value={vid.speed ?? 1}
              onChange={(e) => onChange({ video: { ...vid, speed: Number(e.target.value) } })}
              className={SELECT_CLASS}
            >
              {SPEED_OPTIONS.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}×
                </option>
              ))}
            </select>
          </div>
          <div>
            <FieldLabel>{t.options.video.trimStart}</FieldLabel>
            <input
              type="text"
              placeholder="00:00"
              value={vid.trimStart ?? ''}
              onChange={(e) => onChange({ video: { ...vid, trimStart: e.target.value || undefined } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
          <div>
            <FieldLabel>{t.options.video.trimEnd}</FieldLabel>
            <input
              type="text"
              placeholder="00:08"
              value={vid.trimEnd ?? ''}
              onChange={(e) => onChange({ video: { ...vid, trimEnd: e.target.value || undefined } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <Info className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
          <span>{t.options.video.ffmpegFirstLoadHint}</span>
        </div>
        <PanelActionFooter onSyncAllToCategory={onSyncAllToCategory} onSaveCustomPreset={onSaveCustomPreset} />
      </div>
    );
  }

  // Audio extraction OR audio-to-audio options
  if (item.category === 'audio' || (item.category === 'video' && AUDIO_TARGETS.has(target))) {
    const aud = item.options.audio;
    const isLossless = target === 'wav' || target === 'flac';
    const showStreamCopy = AUDIO_TARGETS.has(target);
    const isStreamCopy = showStreamCopy && Boolean(aud.streamCopy);
    return (
      <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3.5">
        {showStreamCopy && (
          <button
            type="button"
            role="switch"
            aria-checked={isStreamCopy}
            onClick={() => onChange({ audio: { ...aud, streamCopy: !isStreamCopy } })}
            className={`focus-ring flex w-full items-start justify-between gap-3 rounded-xl border p-2.5 text-left transition-colors ${
              isStreamCopy
                ? 'border-emerald-500/40 bg-emerald-500/8'
                : 'border-[var(--border-default)] bg-[var(--bg-canvas)]/70 hover:border-[var(--border-strong)]'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                <Zap
                  className={`h-3.5 w-3.5 shrink-0 ${
                    isStreamCopy ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'
                  }`}
                />
                <span className="truncate">{t.options.audio.streamCopy}</span>
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-muted)]">
                {t.options.audio.streamCopyHint}
              </p>
            </div>
            <span
              aria-hidden="true"
              className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors ${
                isStreamCopy
                  ? 'border-emerald-500/50 bg-emerald-500'
                  : 'border-[var(--border-strong)] bg-[var(--bg-subtle)]'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-3.5 w-3.5 translate-y-[2px] rounded-full bg-white shadow-sm transition-transform ${
                  isStreamCopy ? 'translate-x-[18px]' : 'translate-x-[2px]'
                }`}
              />
            </span>
          </button>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {!isLossless && (
            <div className={isStreamCopy ? 'opacity-60' : undefined}>
              <FieldLabel>{t.options.audio.bitrate}</FieldLabel>
              <select
                value={aud.bitrate}
                disabled={isStreamCopy}
                onChange={(e) =>
                  onChange({
                    audio: { ...aud, bitrate: e.target.value as '128k' | '192k' | '256k' | '320k' },
                  })
                }
                className={`${SELECT_CLASS} ${isStreamCopy ? 'cursor-not-allowed opacity-50' : ''}`}
              >
                <option value="128k">128 kbps</option>
                <option value="192k">192 kbps</option>
                <option value="256k">256 kbps</option>
                <option value="320k">320 kbps</option>
              </select>
            </div>
          )}
          <div className={isStreamCopy ? 'opacity-60' : undefined}>
            <FieldLabel>{t.options.audio.sampleRate}</FieldLabel>
            <select
              value={aud.sampleRate}
              disabled={isStreamCopy}
              onChange={(e) =>
                onChange({
                  audio: { ...aud, sampleRate: e.target.value as 'original' | '44100' | '48000' },
                })
              }
              className={`${SELECT_CLASS} ${isStreamCopy ? 'cursor-not-allowed opacity-50' : ''}`}
            >
              <option value="original">{t.options.video.original}</option>
              <option value="44100">44.1 kHz</option>
              <option value="48000">48 kHz</option>
            </select>
          </div>
          <div className={isStreamCopy ? 'opacity-60' : undefined}>
            <FieldLabel>{t.options.audio.channels}</FieldLabel>
            <select
              value={aud.channels}
              disabled={isStreamCopy}
              onChange={(e) =>
                onChange({ audio: { ...aud, channels: e.target.value as 'original' | '1' | '2' } })
              }
              className={`${SELECT_CLASS} ${isStreamCopy ? 'cursor-not-allowed opacity-50' : ''}`}
            >
              <option value="original">{t.options.video.original}</option>
              <option value="1">{t.options.audio.mono}</option>
              <option value="2">{t.options.audio.stereo}</option>
            </select>
          </div>
          <div>
            <FieldLabel>{t.options.audio.trimStart}</FieldLabel>
            <input
              type="text"
              placeholder="00:00"
              value={aud.trimStart ?? ''}
              onChange={(e) => onChange({ audio: { ...aud, trimStart: e.target.value || undefined } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
          <div>
            <FieldLabel>{t.options.audio.trimEnd}</FieldLabel>
            <input
              type="text"
              placeholder="01:30"
              value={aud.trimEnd ?? ''}
              onChange={(e) => onChange({ audio: { ...aud, trimEnd: e.target.value || undefined } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
        </div>

        {/* Audio Pro Effects Strip */}
        <div
          className={`grid grid-cols-1 gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 p-3 sm:grid-cols-2 lg:grid-cols-5 ${
            isStreamCopy ? 'pointer-events-none opacity-45' : ''
          }`}
        >
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)]">
                <Volume2 className="h-3 w-3" />
                {t.options.audio.volume}
              </span>
              <span className="tabular-nums font-mono font-semibold">{aud.volumePercent ?? 100}%</span>
            </div>
            <input
              type="range"
              min={25}
              max={300}
              step={5}
              value={aud.volumePercent ?? 100}
              onChange={(e) => onChange({ audio: { ...aud, volumePercent: Number(e.target.value) } })}
              className="ff-range mt-1 w-full"
            />
          </div>

          <div>
            <FieldLabel>{t.options.audio.speed}</FieldLabel>
            <select
              value={aud.speed ?? 1}
              onChange={(e) => onChange({ audio: { ...aud, speed: Number(e.target.value) } })}
              className={SELECT_CLASS}
            >
              {SPEED_OPTIONS.map((sp) => (
                <option key={sp} value={sp}>
                  {sp}×
                </option>
              ))}
            </select>
          </div>

          <div>
            <FieldLabel>{t.options.audio.fadeIn}</FieldLabel>
            <input
              type="number"
              min={0}
              max={15}
              step={0.5}
              value={aud.fadeInSec ?? 0}
              onChange={(e) => onChange({ audio: { ...aud, fadeInSec: Number(e.target.value) || 0 } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>

          <div>
            <FieldLabel>{t.options.audio.fadeOut}</FieldLabel>
            <input
              type="number"
              min={0}
              max={15}
              step={0.5}
              value={aud.fadeOutSec ?? 0}
              onChange={(e) => onChange({ audio: { ...aud, fadeOutSec: Number(e.target.value) || 0 } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>

          <div className="flex items-end pb-1">
            <label
              title={t.options.audio.normalizeHint}
              className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]"
            >
              <input
                type="checkbox"
                checked={Boolean(aud.normalize)}
                onChange={(e) => onChange({ audio: { ...aud, normalize: e.target.checked } })}
                className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
              />
              <span>{t.options.audio.normalize}</span>
            </label>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <Info className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
          <span>{t.options.video.ffmpegFirstLoadHint}</span>
        </div>
        <PanelActionFooter onSyncAllToCategory={onSyncAllToCategory} onSaveCustomPreset={onSaveCustomPreset} />
      </div>
    );
  }

  // Video options (Pro Studio)
  if (item.category === 'video') {
    const vid = item.options.video;
    return (
      <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="font-medium text-[var(--text-secondary)]">{t.options.video.qualityCrf}</span>
              <span className="tabular-nums font-mono font-semibold text-[var(--text-primary)]">
                {vid.crf}
              </span>
            </div>
            <input
              type="range"
              min={18}
              max={35}
              value={vid.crf}
              onChange={(e) => onChange({ video: { ...vid, crf: Number(e.target.value) } })}
              className="ff-range mt-1.5 w-full"
            />
            <p className="mt-1 text-[10px] text-[var(--text-muted)]">{t.options.video.crfHint}</p>
          </div>
          <div>
            <FieldLabel>{t.options.video.resolution}</FieldLabel>
            <select
              value={vid.resolution}
              onChange={(e) =>
                onChange({
                  video: {
                    ...vid,
                    resolution: e.target.value as 'original' | '1080p' | '720p' | '480p',
                  },
                })
              }
              className={SELECT_CLASS}
            >
              <option value="original">{t.options.video.original}</option>
              <option value="1080p">1080p</option>
              <option value="720p">720p</option>
              <option value="480p">480p</option>
            </select>
          </div>
          <div>
            <FieldLabel>{t.options.video.fps}</FieldLabel>
            <input
              type="number"
              min={1}
              max={120}
              placeholder="auto"
              value={vid.fps ?? ''}
              onChange={(e) =>
                onChange({ video: { ...vid, fps: e.target.value ? Number(e.target.value) : undefined } })
              }
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
          <div>
            <FieldLabel>{t.options.video.trimStart}</FieldLabel>
            <input
              type="text"
              placeholder="00:00"
              value={vid.trimStart ?? ''}
              onChange={(e) => onChange({ video: { ...vid, trimStart: e.target.value || undefined } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
          <div>
            <FieldLabel>{t.options.video.trimEnd}</FieldLabel>
            <input
              type="text"
              placeholder="00:30"
              value={vid.trimEnd ?? ''}
              onChange={(e) => onChange({ video: { ...vid, trimEnd: e.target.value || undefined } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
        </div>

        {/* Speed + Rotate + Flip + Mute */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 p-2.5">
          <div className="flex items-center gap-1.5">
            <FastForward className="h-3.5 w-3.5 text-[var(--accent-text)]" />
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              {t.options.video.speed}:
            </span>
            <div className="flex items-center gap-1">
              {SPEED_OPTIONS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => onChange({ video: { ...vid, speed: sp } })}
                  className={`focus-ring h-7 rounded-md border px-2 font-mono text-[10px] font-medium transition-colors ${
                    (vid.speed ?? 1) === sp
                      ? 'accent-pill-active'
                      : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {sp}×
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onChange({
                video: {
                  ...vid,
                  rotate: ((((vid.rotate ?? 0) + 90) % 360) as 0 | 90 | 180 | 270),
                },
              })
            }
            className={`focus-ring inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
              (vid.rotate ?? 0) !== 0
                ? 'accent-pill-active'
                : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
            }`}
          >
            <RotateCw className="h-3 w-3" />
            <span>{vid.rotate ?? 0}°</span>
          </button>

          <button
            type="button"
            onClick={() => onChange({ video: { ...vid, flipH: !vid.flipH } })}
            className={`focus-ring inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
              vid.flipH
                ? 'accent-pill-active'
                : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
            }`}
          >
            <FlipHorizontal2 className="h-3 w-3" />
            <span>{t.options.video.flipH}</span>
          </button>

          <button
            type="button"
            onClick={() => onChange({ video: { ...vid, flipV: !vid.flipV } })}
            className={`focus-ring inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors ${
              vid.flipV
                ? 'accent-pill-active'
                : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
            }`}
          >
            <FlipVertical2 className="h-3 w-3" />
            <span>{t.options.video.flipV}</span>
          </button>

          <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={vid.muteAudio}
              onChange={(e) => onChange({ video: { ...vid, muteAudio: e.target.checked } })}
              className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
            />
            {t.options.video.muteAudio}
          </label>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <Info className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
          <span>{t.options.video.ffmpegFirstLoadHint}</span>
        </div>
        <PanelActionFooter onSyncAllToCategory={onSyncAllToCategory} onSaveCustomPreset={onSaveCustomPreset} />
      </div>
    );
  }

  // PDF Pro Options
  if (item.category === 'pdf') {
    const pdf = item.options.pdf;
    const isToImages = target === 'png' || target === 'jpg' || target === 'webp';
    const isPdfOut = target === 'pdf';
    const isCompress = isPdfOut && pdf.mode === 'compress';

    return (
      <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3.5">
        {isPdfOut && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">{t.options.pdf.mode}:</span>
            <button
              type="button"
              onClick={() => onChange({ pdf: { ...pdf, mode: 'split' } })}
              className={`focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                !isCompress
                  ? 'accent-pill-active'
                  : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
              }`}
            >
              <Scissors className="h-3.5 w-3.5" />
              {t.options.pdf.split}
            </button>
            <button
              type="button"
              onClick={() => onChange({ pdf: { ...pdf, mode: 'compress' } })}
              className={`focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                isCompress
                  ? 'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                  : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
              }`}
            >
              <Minimize2 className="h-3.5 w-3.5" />
              {t.options.pdf.compress}
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {isToImages && (
            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="font-medium text-[var(--text-secondary)]">{t.options.pdf.renderScale}</span>
                <span className="tabular-nums font-mono font-semibold text-[var(--text-primary)]">
                  {pdf.scale}×
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={4}
                step={0.5}
                value={pdf.scale}
                onChange={(e) => onChange({ pdf: { ...pdf, scale: Number(e.target.value) } })}
                className="ff-range mt-1.5 w-full"
              />
            </div>
          )}

          {isCompress && (
            <>
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-medium text-[var(--text-secondary)]">{t.options.pdf.compressQuality}</span>
                  <span className="tabular-nums font-mono font-semibold">{pdf.compressQuality ?? 65}%</span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={90}
                  step={5}
                  value={pdf.compressQuality ?? 65}
                  onChange={(e) => onChange({ pdf: { ...pdf, compressQuality: Number(e.target.value) } })}
                  className="ff-range mt-1.5 w-full"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-medium text-[var(--text-secondary)]">{t.options.pdf.compressScale}</span>
                  <span className="tabular-nums font-mono font-semibold">{pdf.compressScale ?? 1.25}×</span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={2}
                  step={0.25}
                  value={pdf.compressScale ?? 1.25}
                  onChange={(e) => onChange({ pdf: { ...pdf, compressScale: Number(e.target.value) } })}
                  className="ff-range mt-1.5 w-full"
                />
              </div>
            </>
          )}

          <div className={isToImages ? 'sm:col-span-2' : isCompress ? '' : 'sm:col-span-3'}>
            <FieldLabel>{t.options.pdf.pageRange}</FieldLabel>
            <input
              type="text"
              placeholder={t.options.pdf.pageRangePlaceholder}
              value={pdf.pageRange ?? ''}
              onChange={(e) => onChange({ pdf: { ...pdf, pageRange: e.target.value || undefined } })}
              className={`${INPUT_CLASS} font-mono`}
            />
            {isToImages && (
              <p className="mt-1 text-[10px] text-[var(--text-muted)]">{t.queue.multiFileZipHint}</p>
            )}
          </div>
        </div>

        {/* PDF Enhancement Strip: Rotate, Watermark, Page Numbers, Strip Meta */}
        {isPdfOut && (
          <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <FieldLabel>{t.options.pdf.watermarkText}</FieldLabel>
                <input
                  type="text"
                  placeholder={t.options.pdf.watermarkPlaceholder}
                  value={pdf.watermarkText ?? ''}
                  onChange={(e) => onChange({ pdf: { ...pdf, watermarkText: e.target.value } })}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-secondary)]">{t.options.pdf.watermarkOpacity}</span>
                  <span className="tabular-nums font-mono font-semibold">{pdf.watermarkOpacity ?? 22}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={70}
                  value={pdf.watermarkOpacity ?? 22}
                  onChange={(e) => onChange({ pdf: { ...pdf, watermarkOpacity: Number(e.target.value) } })}
                  className="ff-range mt-2 w-full"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  onChange({
                    pdf: { ...pdf, rotate: ((((pdf.rotate ?? 0) + 90) % 360) as 0 | 90 | 180 | 270) },
                  })
                }
                className={`focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                  (pdf.rotate ?? 0) !== 0
                    ? 'accent-pill-active'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>
                  {t.options.pdf.rotate} {pdf.rotate ?? 0}°
                </span>
              </button>

              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={Boolean(pdf.addPageNumbers)}
                  onChange={(e) => onChange({ pdf: { ...pdf, addPageNumbers: e.target.checked } })}
                  className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
                />
                {t.options.pdf.addPageNumbers}
              </label>

              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={Boolean(pdf.stripMetadata)}
                  onChange={(e) => onChange({ pdf: { ...pdf, stripMetadata: e.target.checked } })}
                  className="h-3.5 w-3.5 rounded accent-emerald-500"
                />
                {t.options.pdf.stripMetadata}
              </label>
            </div>

            {isCompress && (
              <p className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <Info className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                <span>{t.options.pdf.compressHint}</span>
              </p>
            )}
          </div>
        )}

        <PanelActionFooter onSyncAllToCategory={onSyncAllToCategory} onSaveCustomPreset={onSaveCustomPreset} />
      </div>
    );
  }

  // Data & Text options
  const data = item.options.data;
  return (
    <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3.5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <FieldLabel>{t.options.data.indent}</FieldLabel>
          <select
            value={data.indent}
            onChange={(e) => onChange({ data: { ...data, indent: Number(e.target.value) as 2 | 4 } })}
            className={SELECT_CLASS}
          >
            <option value={2}>2 spaces</option>
            <option value={4}>4 spaces</option>
          </select>
        </div>
        <div>
          <FieldLabel>{t.options.data.csvDelimiter}</FieldLabel>
          <select
            value={data.csvDelimiter}
            onChange={(e) =>
              onChange({ data: { ...data, csvDelimiter: e.target.value as ',' | ';' | '\t' } })
            }
            className={SELECT_CLASS}
          >
            <option value=",">{t.options.data.delimiterComma}</option>
            <option value=";">{t.options.data.delimiterSemicolon}</option>
            <option value={'\t'}>{t.options.data.delimiterTab}</option>
          </select>
        </div>
        <div>
          <FieldLabel>{t.options.data.sourceEncoding}</FieldLabel>
          <select
            value={data.sourceEncoding}
            onChange={(e) => onChange({ data: { ...data, sourceEncoding: e.target.value } })}
            className={SELECT_CLASS}
          >
            <option value="auto">Auto-detect</option>
            {TEXT_ENCODINGS.map((enc) => (
              <option key={enc.id} value={enc.id}>
                {enc.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <FieldLabel>{t.options.data.targetEncoding}</FieldLabel>
          <select
            value={data.targetEncoding}
            onChange={(e) => onChange({ data: { ...data, targetEncoding: e.target.value } })}
            className={SELECT_CLASS}
          >
            {TEXT_ENCODINGS.map((enc) => (
              <option key={enc.id} value={enc.id}>
                {enc.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={data.pretty}
            onChange={(e) => onChange({ data: { ...data, pretty: e.target.checked } })}
            className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
          />
          {t.options.data.prettyPrint}
        </label>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={Boolean(data.sortKeys)}
            onChange={(e) => onChange({ data: { ...data, sortKeys: e.target.checked } })}
            className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
          />
          {t.options.data.sortKeys}
        </label>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={data.addBom}
            onChange={(e) => onChange({ data: { ...data, addBom: e.target.checked } })}
            className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
          />
          {t.options.data.addBom}
        </label>
      </div>
      <PanelActionFooter onSyncAllToCategory={onSyncAllToCategory} onSaveCustomPreset={onSaveCustomPreset} />
    </div>
  );
}
