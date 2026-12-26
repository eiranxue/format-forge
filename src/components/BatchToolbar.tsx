import { useState } from 'react';
import {
  Play,
  Square,
  Archive,
  Trash2,
  CheckCheck,
  FilePlus2,
  Merge,
  Loader2,
  TrendingDown,
  TrendingUp,
  Tag,
  X,
} from 'lucide-react';
import { useI18n, formatMessage } from '@/i18n';
import { formatBytes } from '@/lib/fileUtils';
import type { FileCategory } from '@/types/converter';
import type { AggregateStats } from '@/hooks/useConverterQueue';

export type FilterCategory = FileCategory | 'all';

interface BatchToolbarProps {
  stats: AggregateStats;
  filter: FilterCategory;
  onFilterChange: (cat: FilterCategory) => void;
  renamePattern: string;
  onRenamePatternChange: (pattern: string) => void;
  isBatchRunning: boolean;
  isBatchPdfBusy: boolean;
  onConvertAll: () => void;
  onCancelAll: () => void;
  onDownloadAllZip: () => void;
  onClearCompleted: () => void;
  onClearAll: () => void;
  onMergePdfs: () => void;
  onImagesToPdf: () => void;
}

const FILTER_ORDER: FilterCategory[] = ['all', 'image', 'video', 'audio', 'pdf', 'data', 'text'];
const RENAME_QUICK_PATTERNS = ['{name}', '{name}_{index}', '{date}_{name}', 'ff_{index}_{name}'] as const;

export function BatchToolbar({
  stats,
  filter,
  onFilterChange,
  renamePattern,
  onRenamePatternChange,
  isBatchRunning,
  isBatchPdfBusy,
  onConvertAll,
  onCancelAll,
  onDownloadAllZip,
  onClearCompleted,
  onClearAll,
  onMergePdfs,
  onImagesToPdf,
}: BatchToolbarProps) {
  const { t } = useI18n();
  const [renameOpen, setRenameOpen] = useState(false);

  const pdfCount = stats.categoryCounts.pdf;
  const imageCount = stats.categoryCounts.image;
  const runnableCount = stats.queuedCount + stats.errorCount;
  const hasCustomRename = renamePattern.trim() !== '' && renamePattern.trim() !== '{name}';

  const outputRatioPct =
    stats.totalInputBytes > 0
      ? Math.max(4, Math.min(100, Math.round((stats.totalOutputBytes / stats.totalInputBytes) * 100)))
      : 100;

  return (
    <div className="surface-studio space-y-3 rounded-2xl p-3.5">
      {/* Top row: Category filter tabs + Primary batch actions */}
      <div className="flex flex-col justify-between gap-2.5 xl:flex-row xl:items-center">
        {/* Category pills */}
        <div className="flex min-w-0 items-center gap-1 overflow-x-auto pb-0.5 xl:pb-0">
          {FILTER_ORDER.map((cat) => {
            const count = stats.categoryCounts[cat];
            if (cat !== 'all' && count === 0) return null;
            const active = filter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onFilterChange(cat)}
                className={`focus-ring inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all ${
                  active
                    ? 'accent-pill-active'
                    : 'border-transparent bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{t.categories[cat]}</span>
                <span
                  className={`tabular-nums rounded-full px-1.5 font-mono text-[10px] leading-4 ${
                    active
                      ? 'bg-[var(--bg-surface)]/75 text-[var(--accent-text)]'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-1.5 xl:shrink-0 xl:flex-nowrap">
          {/* Batch Rename Toggle */}
          <button
            type="button"
            onClick={() => setRenameOpen((prev) => !prev)}
            title={t.queue.renameRule}
            className={`focus-ring inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
              renameOpen || hasCustomRename
                ? 'accent-pill-active'
                : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Tag className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">{t.queue.renameRule}</span>
            {hasCustomRename && <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />}
          </button>

          {/* Special multi-file PDF batch buttons */}
          {pdfCount >= 2 && (
            <button
              type="button"
              onClick={onMergePdfs}
              disabled={isBatchPdfBusy}
              className="focus-ring inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-500/20 disabled:opacity-60 dark:text-rose-300"
            >
              {isBatchPdfBusy ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              ) : (
                <Merge className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>
                {t.options.pdf.mergeSelectedBtn} ({pdfCount})
              </span>
            </button>
          )}

          {imageCount >= 1 && (
            <button
              type="button"
              onClick={onImagesToPdf}
              disabled={isBatchPdfBusy}
              className="focus-ring inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 text-xs font-medium text-[var(--accent-text)] transition-colors hover:opacity-90 disabled:opacity-60"
            >
              {isBatchPdfBusy ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              ) : (
                <FilePlus2 className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>
                {t.options.pdf.imagesToPdfBtn} ({imageCount})
              </span>
            </button>
          )}

          {stats.doneCount > 0 && (
            <button
              type="button"
              onClick={onDownloadAllZip}
              className="focus-ring inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
            >
              <Archive className="h-3.5 w-3.5 shrink-0" />
              <span>{t.queue.downloadAllZip}</span>
            </button>
          )}

          {isBatchRunning ? (
            <button
              type="button"
              onClick={onCancelAll}
              className="focus-ring inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-rose-600 px-3 text-xs font-medium text-white shadow-sm transition-colors hover:bg-rose-500"
            >
              <Square className="h-3 w-3 shrink-0 fill-current" />
              <span>{t.queue.cancelAll}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onConvertAll}
              disabled={runnableCount === 0}
              className="focus-ring accent-btn inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Play className="h-3 w-3 shrink-0 fill-current" />
              <span>{t.queue.convertAll}</span>
              {runnableCount > 0 && (
                <span className="tabular-nums rounded bg-white/20 px-1 font-mono text-[10px]">
                  {runnableCount}
                </span>
              )}
              <kbd className="ml-0.5 hidden rounded bg-white/15 px-1 font-mono text-[9px] text-white/90 sm:inline">
                ⌘↵
              </kbd>
            </button>
          )}

          {stats.doneCount > 0 && (
            <button
              type="button"
              onClick={onClearCompleted}
              title={t.queue.clearCompleted}
              aria-label={t.queue.clearCompleted}
              className="focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              <CheckCheck className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onClearAll}
            title={t.queue.clearAll}
            aria-label={t.queue.clearAll}
            className="focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] transition-colors hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Expandable Batch Rename Pattern Bar */}
      {renameOpen && (
        <div className="animate-ff-fade-in flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 p-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              {t.queue.renameRule}:
            </span>
            <input
              type="text"
              value={renamePattern}
              onChange={(e) => onRenamePatternChange(e.target.value)}
              placeholder={t.queue.renamePlaceholder}
              className="focus-ring h-7 w-44 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 font-mono text-xs text-[var(--text-primary)]"
            />
            <div className="flex flex-wrap items-center gap-1">
              {RENAME_QUICK_PATTERNS.map((pat) => (
                <button
                  key={pat}
                  type="button"
                  onClick={() => onRenamePatternChange(pat)}
                  className={`focus-ring rounded-md border px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                    renamePattern === pat
                      ? 'accent-pill-active'
                      : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {pat}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--text-muted)]">
            <span>{t.queue.renameTokensHint}</span>
            <button
              type="button"
              onClick={() => setRenameOpen(false)}
              className="focus-ring rounded p-0.5 hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Bottom aggregate savings bar + Visual ratio meter */}
      {stats.doneCount > 0 && (
        <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-primary)]">
                {formatMessage(t.queue.itemCount, { count: stats.doneCount })}
              </span>
              <span className="text-[var(--border-strong)]">·</span>
              <span className="text-[var(--text-muted)]">{t.queue.totalInput}</span>
              <span className="tabular-nums font-mono font-medium text-[var(--text-primary)]">
                {formatBytes(stats.totalInputBytes)}
              </span>
              <span className="text-[var(--text-muted)]">→</span>
              <span className="text-[var(--text-muted)]">{t.queue.totalOutput}</span>
              <span className="tabular-nums font-mono font-medium text-[var(--text-primary)]">
                {formatBytes(stats.totalOutputBytes)}
              </span>
            </div>

            <span
              className={`tabular-nums inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                stats.isSmaller
                  ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : stats.savedPercent === 0
                    ? 'border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                    : 'border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-300'
              }`}
            >
              {stats.isSmaller ? (
                <TrendingDown className="h-3 w-3" />
              ) : (
                <TrendingUp className="h-3 w-3" />
              )}
              {t.queue.totalSaved}:{' '}
              {stats.savedPercent === 0
                ? '0%'
                : `${stats.isSmaller ? '-' : '+'}${stats.savedPercent}%`}
            </span>
          </div>

          {/* Visual compression meter */}
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                stats.isSmaller
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                  : 'bg-gradient-to-r from-amber-500 to-orange-400'
              }`}
              style={{ width: `${outputRatioPct}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
