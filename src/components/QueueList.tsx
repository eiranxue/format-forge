import { useState } from 'react';
import { useI18n } from '@/i18n';
import type { ConversionOptions, FileCategory, QueueItem } from '@/types/converter';
import { QueueItemCard } from './QueueItemCard';

interface QueueListProps {
  items: QueueItem[];
  avifEncodeSupported: boolean;
  onTargetChange: (id: string, targetFormat: string) => void;
  onApplyTargetToCategory: (category: FileCategory, targetFormat: string) => void;
  onApplyOptionsToCategory: (category: FileCategory, targetFormat: string, options: ConversionOptions) => void;
  onSaveCustomPreset: (item: QueueItem) => void;
  onReorderItems: (fromId: string, toId: string) => void;
  onMoveItem: (id: string, direction: 'up' | 'down') => void;
  onOptionsChange: (id: string, patch: Partial<ConversionOptions>) => void;
  onConvert: (id: string) => void;
  onPreview: (item: QueueItem) => void;
  onDownload: (item: QueueItem, index: number) => void;
  onRemove: (id: string) => void;
}

export function QueueList({
  items,
  avifEncodeSupported,
  onTargetChange,
  onApplyTargetToCategory,
  onApplyOptionsToCategory,
  onSaveCustomPreset,
  onReorderItems,
  onMoveItem,
  onOptionsChange,
  onConvert,
  onPreview,
  onDownload,
  onRemove,
}: QueueListProps) {
  const { t } = useI18n();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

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
      {items.map((item, idx) => (
        <QueueItemCard
          key={item.id}
          item={item}
          index={idx}
          totalItems={items.length}
          isDragOver={dragOverId === item.id && draggingId !== item.id}
          avifEncodeSupported={avifEncodeSupported}
          onDragStartItem={() => setDraggingId(item.id)}
          onDragOverItem={() => {
            if (draggingId && draggingId !== item.id) {
              setDragOverId(item.id);
            }
          }}
          onDropOnItem={() => {
            if (draggingId && draggingId !== item.id) {
              onReorderItems(draggingId, item.id);
            }
            setDraggingId(null);
            setDragOverId(null);
          }}
          onDragEndItem={() => {
            setDraggingId(null);
            setDragOverId(null);
          }}
          onMoveUp={() => onMoveItem(item.id, 'up')}
          onMoveDown={() => onMoveItem(item.id, 'down')}
          onTargetChange={onTargetChange}
          onApplyTargetToCategory={onApplyTargetToCategory}
          onApplyOptionsToCategory={onApplyOptionsToCategory}
          onSaveCustomPreset={onSaveCustomPreset}
          onOptionsChange={onOptionsChange}
          onConvert={onConvert}
          onPreview={onPreview}
          onDownload={(queueItem) => onDownload(queueItem, idx)}
          onRemove={onRemove}
        />
      ))}
    </div>
  );
}
