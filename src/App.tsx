import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { BookmarkPlus, X } from 'lucide-react';
import { useI18n } from '@/i18n';
import {
  getRuntimeCapabilities,
  getSyncRuntimeCapabilities,
  registerServiceWorker,
  type RuntimeCapabilities,
} from '@/lib/swRegister';
import { applyRenamePattern, downloadAllAsZip, downloadBlob } from '@/lib/fileUtils';
import type { ConversionOptions, FileCategory, QuickPreset, QueueItem } from '@/types/converter';
import { useTheme } from '@/hooks/useTheme';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { useConverterQueue } from '@/hooks/useConverterQueue';
import { useCustomPresets } from '@/hooks/useCustomPresets';
import { Header, type ActiveTab } from '@/components/Header';
import { DropZone } from '@/components/DropZone';
import { PresetBar, getPresetCopy } from '@/components/PresetBar';
import { BatchToolbar, type FilterCategory } from '@/components/BatchToolbar';
import { QueueList } from '@/components/QueueList';
import { PreviewModal, type PreviewTarget } from '@/components/PreviewModal';
import { ScratchpadView, type ScratchpadExternalInput } from '@/components/ScratchpadView';
import { ToolboxView } from '@/components/ToolboxView';
import { CommandPalette } from '@/components/CommandPalette';
import { ToastContainer } from '@/components/ToastContainer';
import { Footer } from '@/components/Footer';

function detectPastedTextFormat(text: string): { ext: string; mime: string } {
  const trimmed = text.trim();
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      JSON.parse(trimmed);
      return { ext: 'json', mime: 'application/json' };
    } catch {
      // Fall through
    }
  }
  if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html') || /^<(div|section|article|h1|p|ul)\b/i.test(trimmed)) {
    return { ext: 'html', mime: 'text/html' };
  }
  if (trimmed.startsWith('<?xml') || (/^<[a-zA-Z][\w:-]*[\s>]/.test(trimmed) && trimmed.endsWith('>'))) {
    return { ext: 'xml', mime: 'application/xml' };
  }
  if (/^#{1,6}\s/m.test(trimmed) || /```/.test(trimmed)) {
    return { ext: 'md', mime: 'text/markdown' };
  }
  if (/^[a-zA-Z0-9_-]+\s*=\s*/m.test(trimmed) && /^\[[a-zA-Z0-9_.-]+\]/m.test(trimmed)) {
    return { ext: 'toml', mime: 'application/toml' };
  }
  if (/^[a-zA-Z0-9_-]+:\s+/m.test(trimmed) && !trimmed.includes(';')) {
    return { ext: 'yaml', mime: 'application/yaml' };
  }
  const firstLine = trimmed.split('\n')[0] ?? '';
  if (firstLine.includes(',') && trimmed.split('\n').length >= 2) {
    return { ext: 'csv', mime: 'text/csv' };
  }
  return { ext: 'txt', mime: 'text/plain' };
}

export function App() {
  const { t } = useI18n();
  const { theme, toggleTheme, accent, setAccent } = useTheme();
  const { canInstall, promptInstall } = usePwaInstall();
  const { customPresets, saveCustomPreset, deleteCustomPreset } = useCustomPresets();

  const [activeTab, setActiveTab] = useState<ActiveTab>('workbench');
  const [filter, setFilter] = useState<FilterCategory>('all');
  const [commandOpen, setCommandOpen] = useState(false);
  const [presetModalItem, setPresetModalItem] = useState<QueueItem | null>(null);
  const [presetNameDraft, setPresetNameDraft] = useState('');
  const [capabilities, setCapabilities] = useState<RuntimeCapabilities>(() =>
    getSyncRuntimeCapabilities(),
  );
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [scratchpadInput, setScratchpadInput] = useState<ScratchpadExternalInput | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pasteSeqRef = useRef(0);

  const queue = useConverterQueue();

  // Register unified COI + PWA Service Worker and detect capabilities
  useEffect(() => {
    let mounted = true;
    const refresh = () => {
      void getRuntimeCapabilities().then((caps) => {
        if (mounted) setCapabilities(caps);
      });
    };

    refresh();
    void registerServiceWorker().then(() => {
      refresh();
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', refresh);
      return () => {
        mounted = false;
        navigator.serviceWorker.removeEventListener('controllerchange', refresh);
      };
    }

    return () => {
      mounted = false;
    };
  }, []);

  const handleFilesAdded = useCallback(
    (files: FileList | File[]) => {
      const result = queue.addFiles(files);
      if (result.addedCount > 0) {
        setActiveTab('workbench');
      }
      if (result.unsupportedNames.length > 0) {
        queue.pushToast(
          'warning',
          `${t.errors.unsupportedFormat}: ${result.unsupportedNames.slice(0, 3).join(', ')}`,
        );
      }
    },
    [queue, t.errors.unsupportedFormat],
  );

  const handleLoadDemoFiles = useCallback(async () => {
    const res = await queue.loadDemoFiles();
    if (res.addedCount > 0) {
      setActiveTab('workbench');
      queue.pushToast('success', `+${res.addedCount} demo files added`);
    }
  }, [queue]);

  const handleSelectPreset = useCallback(
    (preset: QuickPreset, title: string) => {
      const matched = queue.applyPresetToQueue(preset);
      if (matched > 0) {
        queue.pushToast(
          'success',
          `${title} → ${matched} file${matched > 1 ? 's' : ''}`,
        );
        setActiveTab('workbench');
      } else {
        setActiveTab('workbench');
        queue.pushToast('info', `${title} · ${t.dropzone.title}`);
        window.setTimeout(() => fileInputRef.current?.click(), 50);
      }
    },
    [queue, t.dropzone.title],
  );

  const handleDownloadItem = useCallback(
    (item: QueueItem, index: number) => {
      if (item.result) {
        const finalName = applyRenamePattern(item.result.fileName, queue.renamePattern, index);
        downloadBlob(item.result.blob, finalName);
      }
    },
    [queue.renamePattern],
  );

  const handleDownloadAllZip = useCallback(async () => {
    try {
      await downloadAllAsZip(queue.items, 'formatforge-converted.zip', queue.renamePattern);
      queue.pushToast('success', t.queue.downloadAllZip);
    } catch (err) {
      queue.pushToast('error', err instanceof Error ? err.message : t.errors.conversionFailed);
    }
  }, [queue, t.errors.conversionFailed, t.queue.downloadAllZip]);

  const handleMergePdfs = useCallback(async () => {
    try {
      const result = await queue.mergeQueuedPdfs();
      if (!result) return;
      setPreviewTarget({ result, title: result.fileName });
      queue.pushToast('success', `${t.options.pdf.mergeSelectedBtn} (${result.fileName})`);
    } catch (err) {
      queue.pushToast('error', err instanceof Error ? err.message : t.errors.pdfInvalid);
    }
  }, [queue, t.errors.pdfInvalid, t.options.pdf.mergeSelectedBtn]);

  const handleImagesToPdf = useCallback(async () => {
    try {
      const result = await queue.combineQueuedImagesToPdf();
      if (!result) return;
      setPreviewTarget({ result, title: result.fileName });
      queue.pushToast('success', `${t.options.pdf.imagesToPdfBtn} (${result.fileName})`);
    } catch (err) {
      queue.pushToast('error', err instanceof Error ? err.message : t.errors.conversionFailed);
    }
  }, [queue, t.errors.conversionFailed, t.options.pdf.imagesToPdfBtn]);

  const handlePreviewItem = useCallback((item: QueueItem) => {
    if (item.result) {
      setPreviewTarget({ item, result: item.result, title: item.result.fileName });
    }
  }, []);

  const handleApplyOptionsToCategory = useCallback(
    (cat: FileCategory, targetFormat: string, options: ConversionOptions) => {
      const count = queue.applyOptionsToCategory(cat, targetFormat, options);
      queue.pushToast('success', `${t.queue.syncOptionsToast} (${count})`);
    },
    [queue, t.queue.syncOptionsToast],
  );

  const handleOpenSavePreset = useCallback((item: QueueItem) => {
    setPresetModalItem(item);
    setPresetNameDraft(`${item.category.toUpperCase()} → ${item.targetFormat.toUpperCase()}`);
  }, []);

  const handleConfirmSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetModalItem) return;
    const saved = saveCustomPreset(
      presetNameDraft,
      `${presetModalItem.sourceFormat.toUpperCase()} → ${presetModalItem.targetFormat.toUpperCase()}`,
      presetModalItem.category,
      presetModalItem.targetFormat,
      presetModalItem.options,
    );
    queue.pushToast('success', `${t.presets.savedToast}: ${saved.customTitle}`);
    setPresetModalItem(null);
  };

  const handleDownloadPreviewZip = useCallback(async () => {
    if (!previewTarget?.result.extraFiles?.length) return;
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    for (const extra of previewTarget.result.extraFiles) {
      zip.file(extra.name, extra.blob);
    }
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    const baseName = previewTarget.result.fileName.replace(/\.[^.]+$/, '');
    downloadBlob(blob, `${baseName}.zip`);
  }, [previewTarget]);

  // Global keyboard shortcuts (Ctrl/Cmd+K, Ctrl/Cmd+Enter) and clipboard paste (Ctrl/Cmd+V)
  useEffect(() => {
    const isEditableElement = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && activeTab === 'workbench') {
        if (queue.stats.queuedCount + queue.stats.errorCount > 0 && !queue.isBatchRunning) {
          e.preventDefault();
          void queue.convertAll();
        }
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      if (isEditableElement(e.target) || previewTarget || commandOpen || presetModalItem) return;
      const clipboard = e.clipboardData;
      if (!clipboard) return;

      const files: File[] = [];
      for (const entry of Array.from(clipboard.items)) {
        if (entry.kind === 'file') {
          const f = entry.getAsFile();
          if (f) {
            const name =
              f.name && f.name !== 'image.png'
                ? f.name
                : `clipboard-${Date.now()}.${f.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png'}`;
            files.push(new File([f], name, { type: f.type }));
          }
        }
      }

      if (files.length > 0) {
        e.preventDefault();
        handleFilesAdded(files);
        queue.pushToast('info', `+${files.length} pasted file${files.length > 1 ? 's' : ''}`);
        return;
      }

      const text = clipboard.getData('text/plain');
      if (text && text.trim()) {
        e.preventDefault();
        const detected = detectPastedTextFormat(text);
        if (activeTab === 'scratchpad') {
          pasteSeqRef.current += 1;
          setScratchpadInput({ text, format: detected.ext, seq: pasteSeqRef.current });
        } else {
          const pastedFile = new File(
            [text],
            `clipboard-${Date.now()}.${detected.ext}`,
            { type: detected.mime },
          );
          handleFilesAdded([pastedFile]);
          queue.pushToast('info', `Pasted ${detected.ext.toUpperCase()} snippet added to queue`);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [activeTab, commandOpen, handleFilesAdded, presetModalItem, previewTarget, queue]);

  useEffect(() => {
    if (filter !== 'all' && queue.stats.categoryCounts[filter] === 0) {
      setFilter('all');
    }
  }, [filter, queue.stats.categoryCounts]);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return queue.items;
    return queue.items.filter((item) => item.category === filter);
  }, [filter, queue.items]);

  const activePresetLabel = queue.activePreset
    ? getPresetCopy(queue.activePreset, t).title
    : undefined;

  return (
    <div className="relative flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Studio atmospheric dot grid + drifting aurora mesh */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[480px] bg-grid-subtle opacity-65 [mask-image:linear-gradient(to_bottom,white,transparent)]"
      />
      <div
        aria-hidden="true"
        className="animate-ff-aurora pointer-events-none fixed left-1/2 top-[-160px] h-[380px] w-[920px] -translate-x-1/2 rounded-full blur-[110px]"
        style={{
          background:
            'radial-gradient(ellipse at 35% 45%, var(--aurora-1), transparent 60%), radial-gradient(ellipse at 70% 55%, var(--aurora-2), transparent 60%), radial-gradient(ellipse at 50% 80%, var(--aurora-3), transparent 65%)',
        }}
      />

      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        capabilities={capabilities}
        theme={theme}
        onToggleTheme={toggleTheme}
        accent={accent}
        onAccentChange={setAccent}
        onOpenCommandPalette={() => setCommandOpen(true)}
        canInstallPwa={canInstall}
        onInstallPwa={() => {
          void promptInstall();
        }}
        queueCount={queue.items.length}
      />

      <main className="relative mx-auto w-full max-w-6xl flex-1 px-4 pt-6 sm:px-6 sm:pt-8">
        {activeTab === 'workbench' && (
          <div className="space-y-5">
            <DropZone
              compact={queue.items.length > 0}
              onFilesSelected={handleFilesAdded}
              onLoadDemoFiles={() => {
                void handleLoadDemoFiles();
              }}
              isDemoLoading={queue.isDemoLoading}
              activePreset={queue.activePreset}
              activePresetLabel={activePresetLabel}
              onClearPreset={() => queue.setActivePreset(null)}
              fileInputRef={fileInputRef}
            />

            {queue.items.length > 0 && (
              <div className="space-y-3.5">
                <BatchToolbar
                  stats={queue.stats}
                  filter={filter}
                  onFilterChange={setFilter}
                  renamePattern={queue.renamePattern}
                  onRenamePatternChange={queue.setRenamePattern}
                  isBatchRunning={queue.isBatchRunning}
                  isBatchPdfBusy={queue.isBatchPdfBusy}
                  onConvertAll={() => {
                    void queue.convertAll();
                  }}
                  onCancelAll={queue.cancelAll}
                  onDownloadAllZip={() => {
                    void handleDownloadAllZip();
                  }}
                  onClearCompleted={queue.clearCompleted}
                  onClearAll={queue.clearAll}
                  onMergePdfs={() => {
                    void handleMergePdfs();
                  }}
                  onImagesToPdf={() => {
                    void handleImagesToPdf();
                  }}
                />

                <QueueList
                  items={filteredItems}
                  avifEncodeSupported={capabilities.avifEncodeSupported}
                  onTargetChange={queue.updateItemTarget}
                  onApplyTargetToCategory={(cat, target) => {
                    queue.applyTargetToCategory(cat, target);
                    queue.pushToast(
                      'info',
                      `${t.categories[cat]} → ${target.toUpperCase()}`,
                    );
                  }}
                  onApplyOptionsToCategory={handleApplyOptionsToCategory}
                  onSaveCustomPreset={handleOpenSavePreset}
                  onReorderItems={queue.reorderItems}
                  onMoveItem={queue.moveItem}
                  onOptionsChange={queue.updateItemOptions}
                  onConvert={(id) => {
                    void queue.convertSingleItem(id);
                  }}
                  onPreview={handlePreviewItem}
                  onDownload={handleDownloadItem}
                  onRemove={queue.removeItem}
                />
              </div>
            )}

            <PresetBar
              activePresetId={queue.activePreset?.id ?? null}
              customPresets={customPresets}
              onSelectPreset={handleSelectPreset}
              onDeleteCustomPreset={deleteCustomPreset}
            />
          </div>
        )}

        {activeTab === 'scratchpad' && (
          <ScratchpadView
            externalInput={scratchpadInput}
            onSendToQueue={(file) => {
              handleFilesAdded([file]);
              queue.pushToast('success', t.scratchpad.sentToQueueToast);
            }}
          />
        )}

        {activeTab === 'toolbox' && <ToolboxView />}
      </main>

      <Footer />

      <PreviewModal
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
        onDownloadZip={
          previewTarget?.result.extraFiles?.length
            ? () => {
                void handleDownloadPreviewZip();
              }
            : undefined
        }
      />

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        theme={theme}
        onToggleTheme={toggleTheme}
        accent={accent}
        onAccentChange={setAccent}
        customPresets={customPresets}
        onSelectPreset={handleSelectPreset}
        onLoadDemoFiles={() => void handleLoadDemoFiles()}
        onConvertAll={() => void queue.convertAll()}
        onDownloadAllZip={() => void handleDownloadAllZip()}
        onClearAll={queue.clearAll}
        hasQueueItems={queue.items.length > 0}
        hasDoneItems={queue.stats.doneCount > 0}
      />

      {/* Save Custom Preset Modal */}
      {presetModalItem && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPresetModalItem(null);
          }}
          className="animate-ff-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleConfirmSavePreset}
            className="animate-ff-scale-in surface-studio w-full max-w-sm rounded-2xl p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                <BookmarkPlus className="h-4 w-4 text-[var(--accent-text)]" />
                <span>{t.presets.savePreset}</span>
              </div>
              <button
                type="button"
                onClick={() => setPresetModalItem(null)}
                className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs text-[var(--text-muted)]">{t.presets.savePresetPrompt}</p>
            <input
              type="text"
              autoFocus
              value={presetNameDraft}
              onChange={(e) => setPresetNameDraft(e.target.value)}
              className="focus-ring mt-3 h-9 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPresetModalItem(null)}
                className="focus-ring h-8 rounded-lg border border-[var(--border-default)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {t.preview.close}
              </button>
              <button
                type="submit"
                className="focus-ring accent-btn h-8 rounded-lg px-4 text-xs font-medium"
              >
                {t.presets.savePreset}
              </button>
            </div>
          </form>
        </div>
      )}

      <ToastContainer toasts={queue.toasts} onDismiss={queue.dismissToast} />
    </div>
  );
}
export default App;
