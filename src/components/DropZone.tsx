import { useEffect, useRef, useState } from 'react';
import {
  UploadCloud,
  FolderOpen,
  FolderInput,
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
import { extractFilesFromDataTransfer } from '@/lib/fileUtils';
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
  {
    key: 'image',
    icon: Image,
    label: 'PNG · JPG · WebP · AVIF · HEIC · SVG · ICO',
    color: 'text-indigo-500 dark:text-indigo-400',
    glow: 'hover:border-indigo-500/40 hover:bg-indigo-500/[0.06]',
  },
  {
    key: 'video',
    icon: Film,
    label: 'MP4 · WebM · MOV · MKV · GIF · 2× · Poster',
    color: 'text-violet-500 dark:text-violet-400',
    glow: 'hover:border-violet-500/40 hover:bg-violet-500/[0.06]',
  },
  {
    key: 'audio',
    icon: Music,
    label: 'MP3 · WAV · FLAC · M4A · OGG · Copy',
    color: 'text-fuchsia-500 dark:text-fuchsia-400',
    glow: 'hover:border-fuchsia-500/40 hover:bg-fuchsia-500/[0.06]',
  },
  {
    key: 'pdf',
    icon: FileText,
    label: 'PDF ⇄ PNG · Compress · Watermark · Merge',
    color: 'text-rose-500 dark:text-rose-400',
    glow: 'hover:border-rose-500/40 hover:bg-rose-500/[0.06]',
  },
  {
    key: 'data',
    icon: Braces,
    label: 'JSON · YAML · TOML · CSV · XML · TS · SQL',
    color: 'text-emerald-500 dark:text-emerald-400',
    glow: 'hover:border-emerald-500/40 hover:bg-emerald-500/[0.06]',
  },
  {
    key: 'text',
    icon: Type,
    label: 'Markdown · HTML · TXT · UTF-8 / GBK',
    color: 'text-sky-500 dark:text-sky-400',
    glow: 'hover:border-sky-500/40 hover:bg-sky-500/[0.06]',
  },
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
  const [spot, setSpot] = useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 25,
    active: false,
  });
  const dragDepthRef = useRef(0);
  const acceptAttr = getAcceptAttribute();

  // Full-window drag & drop listener (with recursive folder traversal)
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
      if (e.dataTransfer) {
        void extractFilesFromDataTransfer(e.dataTransfer).then((files) => {
          if (files.length > 0) {
            onFilesSelected(files);
          }
        });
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

  const handleHeroPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    setSpot({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      active: true,
    });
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
        <div className="animate-ff-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6 backdrop-blur-md">
          <div className="surface-studio flex w-full max-w-xl flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[var(--accent)] px-10 py-16 text-center shadow-2xl">
            <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-text)] ring-1 ring-[var(--accent-border)]">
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
        <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2 text-[var(--accent-text)]">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate font-medium">
              {t.presets.title}: <strong className="font-semibold text-[var(--text-primary)]">{activePresetLabel}</strong>
            </span>
            <span className="hidden rounded bg-[var(--bg-surface)]/70 px-1.5 py-0.5 font-mono text-[10px] uppercase sm:inline">
              → {activePreset.preserveSourceFormat ? 'SAME' : activePreset.targetFormat}
            </span>
          </div>
          <button
            type="button"
            onClick={onClearPreset}
            className="focus-ring rounded p-0.5 text-[var(--accent-text)] transition-colors hover:bg-[var(--bg-surface)]/50"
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
          className={`surface-studio group flex flex-col items-stretch justify-between gap-3 rounded-2xl border-dashed px-4 py-3 transition-all sm:flex-row sm:items-center ${
            isDraggingZone
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
              : 'hover:border-[var(--accent-border)]'
          }`}
        >
          <button
            type="button"
            onClick={openPicker}
            className="focus-ring flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)] transition-transform group-hover:scale-105">
              <UploadCloud className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                {t.dropzone.title}
              </p>
              <p className="truncate text-xs text-[var(--text-muted)]">
                {t.dropzone.pasteHint} · {t.dropzone.folderHint}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={openPicker}
              className="focus-ring accent-btn inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-medium"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              {t.queue.addMore}
            </button>
            <button
              type="button"
              onClick={onLoadDemoFiles}
              disabled={isDemoLoading}
              className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-60"
            >
              {isDemoLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              )}
              <span className="hidden sm:inline">{t.dropzone.tryDemoFiles}</span>
            </button>
          </div>
        </div>
      ) : (
        /* Flagship Studio Hero Drop Zone */
        <section
          onDragEnter={() => setIsDraggingZone(true)}
          onDragLeave={() => setIsDraggingZone(false)}
          onDrop={() => setIsDraggingZone(false)}
          onPointerMove={handleHeroPointerMove}
          onPointerLeave={() => setSpot((s) => ({ ...s, active: false }))}
          className={`surface-studio relative overflow-hidden rounded-3xl transition-all duration-200 ${
            isDraggingZone
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
              : 'hover:border-[var(--border-strong)]'
          }`}
        >
          {/* Cursor-following studio spotlight */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 transition-opacity duration-300"
            style={{
              opacity: spot.active ? 1 : 0.45,
              background: `radial-gradient(520px circle at ${spot.x}% ${spot.y}%, var(--aurora-1), transparent 62%)`,
            }}
          />
          {/* Top atmospheric highlight */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-28 left-1/2 h-56 w-[680px] -translate-x-1/2 rounded-full blur-3xl"
            style={{
              background: 'linear-gradient(90deg, var(--aurora-1), var(--aurora-2), var(--aurora-3))',
            }}
          />

          <div className="relative px-6 py-11 text-center sm:px-10 sm:py-14">
            {/* Floating Emblem */}
            <div className="relative mx-auto mb-5 flex h-16 w-16 items-center justify-center">
              <div
                aria-hidden="true"
                className="absolute inset-0 rounded-2xl opacity-60 blur-lg"
                style={{ backgroundColor: 'var(--accent-glow)' }}
              />
              <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)] shadow-inner">
                <UploadCloud className="h-7 w-7" />
              </div>
            </div>

            <h1 className="mx-auto max-w-2xl text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[32px] sm:leading-tight">
              {t.dropzone.title}
            </h1>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[var(--text-secondary)]">
              {t.app.subtitle}
            </p>

            {/* Primary CTA row */}
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={openPicker}
                className="focus-ring accent-btn inline-flex h-11 items-center gap-2 rounded-xl px-6 text-sm font-semibold"
              >
                <FolderOpen className="h-4 w-4" />
                {t.dropzone.browseFiles}
              </button>

              <button
                type="button"
                onClick={onLoadDemoFiles}
                disabled={isDemoLoading}
                className="focus-ring inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-elevated)]/90 px-5 text-sm font-medium text-[var(--text-primary)] transition-all hover:border-[var(--accent-border)] hover:bg-[var(--bg-surface-hover)] active:scale-[0.985] disabled:opacity-60"
              >
                {isDemoLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-text)]" />
                ) : (
                  <Sparkles className="h-4 w-4 text-[var(--accent-text)]" />
                )}
                {t.dropzone.tryDemoFiles}
              </button>
            </div>

            {/* Hints strip */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <Clipboard className="h-3.5 w-3.5" />
                <span>{t.dropzone.pasteHint}</span>
                <kbd className="rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
                  Ctrl+V
                </kbd>
              </span>
              <span className="hidden text-[var(--border-strong)] sm:inline">·</span>
              <span className="inline-flex items-center gap-1.5">
                <FolderInput className="h-3.5 w-3.5" />
                <span>{t.dropzone.folderHint}</span>
              </span>
            </div>

            {/* Interactive 6-category capability matrix */}
            <div className="mx-auto mt-8 grid max-w-4xl grid-cols-1 gap-2.5 border-t border-[var(--border-subtle)] pt-6 text-left sm:grid-cols-2 lg:grid-cols-3">
              {CAPABILITY_CHIPS.map(({ key, icon: Icon, label, color, glow }) => (
                <button
                  key={key}
                  type="button"
                  onClick={openPicker}
                  className={`focus-ring group flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3.5 py-2.5 text-left transition-all duration-150 hover:-translate-y-0.5 ${glow}`}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-transform group-hover:scale-105">
                    <Icon className={`h-4 w-4 ${color}`} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11.5px] font-semibold text-[var(--text-primary)]">
                      {t.categories[key]}
                    </div>
                    <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                      {label}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
