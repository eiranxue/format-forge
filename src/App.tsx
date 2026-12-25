import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useI18n } from '@/i18n';
import {
  getRuntimeCapabilities,
  getSyncRuntimeCapabilities,
  registerServiceWorker,
  type RuntimeCapabilities,
} from '@/lib/swRegister';
import { downloadAllAsZip, downloadBlob } from '@/lib/fileUtils';
import type { QuickPreset, QueueItem } from '@/types/converter';
import { useTheme } from '@/hooks/useTheme';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { useConverterQueue } from '@/hooks/useConverterQueue';
import { Header, type ActiveTab } from '@/components/Header';
import { DropZone } from '@/components/DropZone';
import { PresetBar, getPresetCopy } from '@/components/PresetBar';
import { BatchToolbar, type FilterCategory } from '@/components/BatchToolbar';
import { QueueList } from '@/components/QueueList';
import { PreviewModal, type PreviewTarget } from '@/components/PreviewModal';
import { ScratchpadView, type ScratchpadExternalInput } from '@/components/ScratchpadView';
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
  const { theme, toggleTheme } = useTheme();
  const { canInstall, promptInstall } = usePwaInstall();

  const [activeTab, setActiveTab] = useState<ActiveTab>('workbench');
  const [filter, setFilter] = useState<FilterCategory>('all');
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
        queue.pushToast('info', `${title} · ${t.dropzone.title}`);
        fileInputRef.current?.click();
      }
    },
    [queue, t.dropzone.title],
  );

  const handleDownloadItem = useCallback((item: QueueItem) => {
    if (item.result) {
      downloadBlob(item.result.blob, item.result.fileName);
    }
  }, []);

  const handleDownloadAllZip = useCallback(async () => {
    try {
      await downloadAllAsZip(queue.items);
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

  // Global keyboard shortcuts (Ctrl/Cmd+Enter) and clipboard paste (Ctrl/Cmd+V)
  useEffect(() => {
    const isEditableElement = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && activeTab === 'workbench') {
        if (queue.stats.queuedCount + queue.stats.errorCount > 0 && !queue.isBatchRunning) {
          e.preventDefault();
          void queue.convertAll();
        }
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      if (isEditableElement(e.target) || previewTarget) return;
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
  }, [activeTab, handleFilesAdded, previewTarget, queue]);

  // Reset filter if current category becomes empty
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
    ? getPresetCopy(queue.activePreset.id, t).title
    : undefined;

  return (
    <div className="relative flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Subtle top ambient aura + dot grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[420px] bg-grid-subtle opacity-60 [mask-image:linear-gradient(to_bottom,white,transparent)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed left-1/2 top-[-140px] h-[340px] w-[780px] -translate-x-1/2 rounded-full bg-indigo-500/[0.09] blur-[100px]"
      />

      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        capabilities={capabilities}
        theme={theme}
        onToggleTheme={toggleTheme}
        canInstallPwa={canInstall}
        onInstallPwa={() => {
          void promptInstall();
        }}
        queueCount={queue.items.length}
      />

      <main className="relative mx-auto w-full max-w-6xl flex-1 px-4 pt-6 sm:px-6 sm:pt-8">
        {activeTab === 'workbench' ? (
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
              onSelectPreset={handleSelectPreset}
            />
          </div>
        ) : (
          <ScratchpadView externalInput={scratchpadInput} />
        )}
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

      <ToastContainer toasts={queue.toasts} onDismiss={queue.dismissToast} />
    </div>
  );
}
export default App;
