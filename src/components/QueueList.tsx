import { useI18n } from '@/i18n';
import type { ConversionOptions, FileCategory, QueueItem } from '@/types/converter';
import { QueueItemCard } from './QueueItemCard';

interface QueueListProps {
  items: QueueItem[];
  avifEncodeSupported: boolean;
  onTargetChange: (id: string, targetFormat: string) => void;
  onApplyTargetToCategory: (category: FileCategory, targetFormat: string) => void;
  onOptionsChange: (id: string, patch: Partial<ConversionOptions>) => void;
  onConvert: (id: string) => void;
  onPreview: (item: QueueItem) => void;
  onDownload: (item: QueueItem) => void;
  onRemove: (id: string) => void;
}

export function QueueList({
  items,
  avifEncodeSupported,
  onTargetChange,
  onApplyTargetToCategory,
  onOptionsChange,
  onConvert,
  onPreview,
  onDownload,
  onRemove,
}: QueueListProps) {
  const { t } = useI18n();

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)]/50 px-6 py-10 text-center">
        <p className="text-sm font-medium text-[var(--text-primary)]">{t.queue.emptyTitle}</p>
        <p className="mt-1 text-xs text-[var(--text-muted)]">{t.queue.emptySubtitle}</p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {items.map((item) => (
        <QueueItemCard
          key={item.id}
          item={item}
          avifEncodeSupported={avifEncodeSupported}
          onTargetChange={onTargetChange}
          onApplyTargetToCategory={onApplyTargetToCategory}
          onOptionsChange={onOptionsChange}
          onConvert={onConvert}
          onPreview={onPreview}
          onDownload={onDownload}
          onRemove={onRemove}
        />
      ))}
    </div>
  );
}
