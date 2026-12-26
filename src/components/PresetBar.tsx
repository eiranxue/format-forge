import { useState, useMemo } from 'react';
import {
  Image,
  Film,
  Music,
  FileDown,
  FileImage,
  FileText,
  Braces,
  Table2,
  ShieldCheck,
  Gauge,
  AudioLines,
  ArrowRight,
  Stamp,
  Crop,
  Minimize2,
  FastForward,
  Camera,
  Bookmark,
  Search,
  Trash2,
} from 'lucide-react';
import { useI18n, type TranslationSchema } from '@/i18n';
import { QUICK_PRESETS } from '@/lib/formats';
import type { FileCategory, QuickPreset } from '@/types/converter';

type PresetFilterTab = 'all' | FileCategory | 'custom';

interface PresetBarProps {
  activePresetId: string | null;
  customPresets: QuickPreset[];
  onSelectPreset: (preset: QuickPreset, title: string) => void;
  onDeleteCustomPreset: (id: string) => void;
}

const ACCENT_STYLES: Record<string, string> = {
  indigo: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 border-indigo-500/22',
  violet: 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/22',
  fuchsia: 'bg-fuchsia-500/12 text-fuchsia-600 dark:text-fuchsia-400 border-fuchsia-500/22',
  sky: 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/22',
  rose: 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/22',
  amber: 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/22',
  emerald: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/22',
  teal: 'bg-teal-500/12 text-teal-600 dark:text-teal-400 border-teal-500/22',
  cyan: 'bg-cyan-500/12 text-cyan-600 dark:text-cyan-400 border-cyan-500/22',
  slate: 'bg-slate-500/12 text-slate-600 dark:text-slate-300 border-slate-500/25',
};

const PRESET_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  'webp-compress': Image,
  'video-to-gif': Film,
  'extract-mp3': Music,
  'compress-mp4': FileDown,
  'images-to-pdf': FileText,
  'pdf-to-png': FileImage,
  'json-to-yaml': Braces,
  'csv-to-json': Table2,
  'strip-exif': ShieldCheck,
  'compress-under-500kb': Gauge,
  'extract-lossless-audio': AudioLines,
  'id-watermark': Stamp,
  'square-avatar': Crop,
  'pdf-compress': Minimize2,
  'pdf-watermark': Stamp,
  'video-speed-2x': FastForward,
  'video-poster': Camera,
};

const FILTER_TABS: PresetFilterTab[] = ['all', 'image', 'video', 'pdf', 'data', 'custom'];

export function getPresetCopy(preset: QuickPreset | string, t: TranslationSchema) {
  if (typeof preset !== 'string' && preset.isCustom) {
    return {
      title: preset.customTitle ?? preset.id,
      description: preset.customDescription ?? '',
    };
  }
  const presetId = typeof preset === 'string' ? preset : preset.id;
  switch (presetId) {
    case 'webp-compress':
      return t.presets.items.webpCompress;
    case 'video-to-gif':
      return t.presets.items.videoToGif;
    case 'extract-mp3':
      return t.presets.items.extractMp3;
    case 'compress-mp4':
      return t.presets.items.compressMp4;
    case 'images-to-pdf':
      return t.presets.items.imagesToPdf;
    case 'pdf-to-png':
      return t.presets.items.pdfToPng;
    case 'json-to-yaml':
      return t.presets.items.jsonToYaml;
    case 'csv-to-json':
      return t.presets.items.csvToJson;
    case 'strip-exif':
      return t.presets.items.stripExif;
    case 'compress-under-500kb':
      return t.presets.items.compressUnder500kb;
    case 'extract-lossless-audio':
      return t.presets.items.extractLosslessAudio;
    case 'id-watermark':
      return t.presets.items.idWatermark;
    case 'square-avatar':
      return t.presets.items.squareAvatar;
    case 'pdf-compress':
      return t.presets.items.pdfCompress;
    case 'pdf-watermark':
      return t.presets.items.pdfWatermark;
    case 'video-speed-2x':
      return t.presets.items.videoSpeed2x;
    case 'video-poster':
      return t.presets.items.videoPoster;
    default:
      return { title: presetId, description: '' };
  }
}

export function PresetBar({
  activePresetId,
  customPresets,
  onSelectPreset,
  onDeleteCustomPreset,
}: PresetBarProps) {
  const { t } = useI18n();
  const [tab, setTab] = useState<PresetFilterTab>('all');
  const [query, setQuery] = useState('');

  const allPresets = useMemo(
    () => [...customPresets, ...QUICK_PRESETS],
    [customPresets],
  );

  const visiblePresets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allPresets.filter((preset) => {
      if (tab === 'custom') {
        if (!preset.isCustom) return false;
      } else if (tab !== 'all') {
        if (preset.category !== tab) return false;
      }
      if (!q) return true;
      const copy = getPresetCopy(preset, t);
      return (
        copy.title.toLowerCase().includes(q) ||
        copy.description.toLowerCase().includes(q) ||
        preset.targetFormat.toLowerCase().includes(q)
      );
    });
  }, [allPresets, tab, query, t]);

  return (
    <section className="mt-7">
      {/* Header + Filter Pills + Search */}
      <div className="mb-3.5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            {t.presets.title}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {t.presets.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-0.5">
            {FILTER_TABS.map((filterKey) => {
              const active = tab === filterKey;
              const badge = filterKey === 'custom' && customPresets.length > 0 ? customPresets.length : null;
              return (
                <button
                  key={filterKey}
                  type="button"
                  onClick={() => setTab(filterKey)}
                  className={`focus-ring inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-medium transition-all ${
                    active
                      ? 'accent-pill-active border shadow-xs'
                      : 'border border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{t.categories[filterKey]}</span>
                  {badge !== null && (
                    <span className="tabular-nums rounded-full bg-[var(--accent-soft)] px-1 font-mono text-[9px] text-[var(--accent-text)]">
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.presets.searchPlaceholder}
              className="focus-ring h-8 w-36 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-all focus:w-48"
            />
          </div>
        </div>
      </div>

      {visiblePresets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)]/50 px-5 py-7 text-center text-xs text-[var(--text-muted)]">
          {tab === 'custom' ? t.presets.emptyCustom : t.commandPalette.empty}
        </div>
      ) : (
        <div className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
          {visiblePresets.map((preset) => {
            const copy = getPresetCopy(preset, t);
            const Icon = preset.isCustom ? Bookmark : (PRESET_ICONS[preset.id] ?? Image);
            const accentClass = ACCENT_STYLES[preset.accent] ?? ACCENT_STYLES.indigo;
            const isActive = activePresetId === preset.id;

            return (
              <div
                key={preset.id}
                className={`surface-studio group relative flex min-w-[245px] snap-start items-start gap-3 rounded-xl p-3 text-left transition-all duration-150 hover:-translate-y-0.5 sm:min-w-0 ${
                  isActive
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'hover:border-[var(--accent-border)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectPreset(preset, copy.title)}
                  className="focus-ring flex min-w-0 flex-1 items-start gap-3 rounded-lg text-left"
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-transform group-hover:scale-105 ${accentClass}`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {copy.title}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase text-[var(--text-secondary)]">
                        <ArrowRight className="h-2.5 w-2.5 text-[var(--text-muted)]" />
                        {preset.preserveSourceFormat ? 'CLEAN' : preset.targetFormat}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[var(--text-muted)]">
                      {copy.description}
                    </p>
                  </div>
                </button>

                {preset.isCustom && (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomPreset(preset.id)}
                    title={t.presets.deleteCustom}
                    aria-label={t.presets.deleteCustom}
                    className="focus-ring shrink-0 rounded-md p-1 text-[var(--text-muted)] opacity-70 transition-colors hover:bg-rose-500/12 hover:text-rose-500 hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
