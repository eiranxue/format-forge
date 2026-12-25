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
} from 'lucide-react';
import { useI18n, type TranslationSchema } from '@/i18n';
import { QUICK_PRESETS } from '@/lib/formats';
import type { QuickPreset } from '@/types/converter';

interface PresetBarProps {
  activePresetId: string | null;
  onSelectPreset: (preset: QuickPreset, title: string) => void;
}

const ACCENT_STYLES: Record<string, string> = {
  indigo: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
  violet: 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/20',
  fuchsia: 'bg-fuchsia-500/12 text-fuchsia-600 dark:text-fuchsia-400 border-fuchsia-500/20',
  sky: 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/20',
  rose: 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/20',
  amber: 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/20',
  emerald: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
  teal: 'bg-teal-500/12 text-teal-600 dark:text-teal-400 border-teal-500/20',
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
};

export function getPresetCopy(presetId: string, t: TranslationSchema) {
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
    default:
      return { title: presetId, description: '' };
  }
}

export function PresetBar({ activePresetId, onSelectPreset }: PresetBarProps) {
  const { t } = useI18n();

  return (
    <section className="mt-6">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            {t.presets.title}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {t.presets.subtitle}
          </p>
        </div>
      </div>

      <div className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
        {QUICK_PRESETS.map((preset) => {
          const copy = getPresetCopy(preset.id, t);
          const Icon = PRESET_ICONS[preset.id] ?? Image;
          const accentClass = ACCENT_STYLES[preset.accent] ?? ACCENT_STYLES.indigo;
          const isActive = activePresetId === preset.id;

          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectPreset(preset, copy.title)}
              className={`focus-ring group flex min-w-[235px] snap-start items-start gap-3 rounded-xl border p-3 text-left transition-all sm:min-w-0 ${
                isActive
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-sm shadow-indigo-500/15'
                  : 'border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-elevated)]'
              }`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${accentClass}`}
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
          );
        })}
      </div>
    </section>
  );
}
