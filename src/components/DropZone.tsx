import { useEffect, useRef, useState } from 'react';
import {
  UploadCloud,
  FolderOpen,
  Sparkles,
  Image,
  Film,
  Music,
  FileText,
  Braces,
  Type,
  Loader2,
  Clipboard,
  X,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { getAcceptAttribute } from '@/lib/formats';
import type { QuickPreset } from '@/types/converter';

interface DropZoneProps {
  compact: boolean;
  onFilesSelected: (files: FileList | File[]) => void;
  onLoadDemoFiles: () => void;
  isDemoLoading: boolean;
  activePreset: QuickPreset | null;
  activePresetLabel?: string;
  onClearPreset: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

const CAPABILITY_CHIPS = [
  { key: 'image', icon: Image, label: 'PNG/JPG/WebP/AVIF/HEIC/SVG/ICO/BMP', color: 'text-indigo-500 dark:text-indigo-400' },
  { key: 'video', icon: Film, label: 'MP4 · WebM · MOV · MKV · GIF', color: 'text-violet-500 dark:text-violet-400' },
  { key: 'audio', icon: Music, label: 'MP3 · WAV · FLAC · M4A · AAC · OGG', color: 'text-fuchsia-500 dark:text-fuchsia-400' },
  { key: 'pdf', icon: FileText, label: 'PDF ⇄ PNG · Split · Merge · TXT', color: 'text-rose-500 dark:text-rose-400' },
  { key: 'data', icon: Braces, label: 'JSON · YAML · CSV · TSV · XML', color: 'text-emerald-500 dark:text-emerald-400' },
  { key: 'text', icon: Type, label: 'Markdown · HTML · TXT · UTF-8/GBK', color: 'text-sky-500 dark:text-sky-400' },
] as const;

export function DropZone({
  compact,
  onFilesSelected,
  onLoadDemoFiles,
  isDemoLoading,
  activePreset,
  activePresetLabel,
  onClearPreset,
  fileInputRef,
}: DropZoneProps) {
  const { t } = useI18n();
  const [isDraggingWindow, setIsDraggingWindow] = useState(false);
  const [isDraggingZone, setIsDraggingZone] = useState(false);
  const dragDepthRef = useRef(0);
  const acceptAttr = getAcceptAttribute();

  // Full-window drag & drop listener
  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      Boolean(e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files'));

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current += 1;
      setIsDraggingWindow(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setIsDraggingWindow(false);
        setIsDraggingZone(false);
      }
    };

    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDraggingWindow(false);
      setIsDraggingZone(false);
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        onFilesSelected(e.dataTransfer.files);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [onFilesSelected]);

  const openPicker = () => {
    fileInputRef.current?.click();
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFilesSelected(e.target.files);
    }
    e.target.value = '';
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={acceptAttr}
        onChange={handleInputChange}
        className="hidden"
        aria-hidden="true"
      />

      {/* Full-window drop overlay */}
      {isDraggingWindow && (
        <div className="animate-ff-fade-in fixed inset-0 z-50 flex items-center justify-center bg-indigo-950/50 p-6 backdrop-blur-md">
          <div className="flex w-full max-w-xl flex-col items-center justify-center rounded-3xl border-2 border-dashed border-indigo-400 bg-[var(--bg-surface)]/95 px-10 py-16 text-center shadow-2xl shadow-indigo-500/20">
            <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30">
              <UploadCloud className="h-8 w-8 animate-bounce" />
            </div>
            <p className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              {t.dropzone.draggingTitle}
            </p>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              {t.dropzone.subtitle}
            </p>
          </div>
        </div>
      )}

      {/* Active preset hint banner */}
      {activePreset && activePresetLabel && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2 text-indigo-700 dark:text-indigo-200">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate font-medium">
              {t.presets.title}: <strong className="font-semibold">{activePresetLabel}</strong>
            </span>
            <span className="hidden rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] uppercase sm:inline">
              → {activePreset.preserveSourceFormat ? 'SAME' : activePreset.targetFormat}
            </span>
          </div>
          <button
            type="button"
            onClick={onClearPreset}
            className="focus-ring rounded p-0.5 text-indigo-600 transition-colors hover:bg-indigo-500/20 dark:text-indigo-300"
            aria-label={t.preview.close}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {compact ? (
        /* Compact horizontal drop bar when queue has items */
        <div
          onDragEnter={() => setIsDraggingZone(true)}
          onDragLeave={() => setIsDraggingZone(false)}
          onDrop={() => setIsDraggingZone(false)}
          className={`group flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-dashed px-4 py-3 transition-all sm:flex-row sm:items-center ${
            isDraggingZone
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
              : 'border-[var(--border-strong)] bg-[var(--bg-surface)]/80 hover:border-indigo-500/50 hover:bg-[var(--bg-surface)]'
          }`}
        >
          <button
            type="button"
            onClick={openPicker}
            className="focus-ring flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-500/25 bg-indigo-500/10 text-indigo-600 transition-transform group-hover:scale-105 dark:text-indigo-400">
              <UploadCloud className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                {t.dropzone.title}
              </p>
              <p className="truncate text-xs text-[var(--text-muted)]">
                {t.dropzone.pasteHint}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={openPicker}
              className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white shadow-sm shadow-indigo-500/25 transition-colors hover:bg-[var(--accent-hover)]"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              {t.queue.addMore}
            </button>
            <button
              type="button"
              onClick={onLoadDemoFiles}
              disabled={isDemoLoading}
              className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-60"
            >
              {isDemoLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
              )}
              <span className="hidden sm:inline">{t.dropzone.tryDemoFiles}</span>
            </button>
          </div>
        </div>
      ) : (
        /* Hero drop zone when queue is empty */
        <section
          onDragEnter={() => setIsDraggingZone(true)}
          onDragLeave={() => setIsDraggingZone(false)}
          onDrop={() => setIsDraggingZone(false)}
          className={`relative overflow-hidden rounded-3xl border transition-all duration-200 ${
            isDraggingZone
              ? 'border-[var(--accent)] bg-[var(--accent-soft)] shadow-xl shadow-indigo-500/10'
              : 'border-[var(--border-default)] bg-[var(--bg-surface)]/85 shadow-lg shadow-black/[0.03] dark:shadow-black/30'
          }`}
        >
          {/* Decorative corner sheen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-48 w-[640px] -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-500/15 via-violet-500/20 to-emerald-500/10 blur-3xl"
          />

          <div className="relative px-6 py-12 text-center sm:px-10 sm:py-14">
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-indigo-500/25 bg-gradient-to-br from-indigo-500/15 to-violet-500/15 text-indigo-600 shadow-inner shadow-indigo-500/10 dark:text-indigo-400">
              <UploadCloud className="h-7 w-7" />
            </div>

            <h1 className="mx-auto max-w-2xl text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
              {t.dropzone.title}
            </h1>
            <p className="mx-auto mt-2.5 max-w-xl text-sm leading-relaxed text-[var(--text-secondary)]">
              {t.app.subtitle}
            </p>

            {/* Primary CTA row */}
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={openPicker}
                className="focus-ring inline-flex h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-6 text-sm font-medium text-white shadow-md shadow-indigo-500/25 transition-all hover:bg-[var(--accent-hover)] hover:shadow-lg hover:shadow-indigo-500/30 active:scale-[0.98]"
              >
                <FolderOpen className="h-4 w-4" />
                {t.dropzone.browseFiles}
              </button>

              <button
                type="button"
                onClick={onLoadDemoFiles}
                disabled={isDemoLoading}
                className="focus-ring inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)] px-5 text-sm font-medium text-[var(--text-primary)] transition-all hover:border-indigo-500/40 hover:bg-[var(--bg-surface-hover)] active:scale-[0.98] disabled:opacity-60"
              >
                {isDemoLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
                ) : (
                  <Sparkles className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
                )}
                {t.dropzone.tryDemoFiles}
              </button>
            </div>

            {/* Paste hint */}
            <div className="mt-4 inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <Clipboard className="h-3.5 w-3.5" />
              <span>{t.dropzone.pasteHint}</span>
              <kbd className="rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                Ctrl+V
              </kbd>
            </div>

            {/* Supported formats strip */}
            <div className="mx-auto mt-8 grid max-w-4xl grid-cols-1 gap-2 border-t border-[var(--border-subtle)] pt-6 text-left sm:grid-cols-2 lg:grid-cols-3">
              {CAPABILITY_CHIPS.map(({ key, icon: Icon, label, color }) => (
                <div
                  key={key}
                  className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/65 px-3 py-2"
                >
                  <Icon className={`h-4 w-4 shrink-0 ${color}`} />
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[var(--text-primary)]">
                      {t.categories[key]}
                    </div>
                    <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                      {label}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
