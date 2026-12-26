import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  X,
  Download,
  Columns2,
  SlidersHorizontal,
  Copy,
  Check,
  Archive,
  FileText,
  ArrowRight,
  Clock,
  ShieldCheck,
  MoveHorizontal,
  Gauge,
  Zap,
  ArrowRightLeft,
  ZoomIn,
  ZoomOut,
  Palette,
  Code2,
  Eye,
  Play,
  Pause,
} from 'lucide-react';
import { marked } from 'marked';
import { useI18n } from '@/i18n';
import { blobToDataUrl, computeSavings, downloadBlob, formatBytes } from '@/lib/fileUtils';
import { extractPaletteFromImageUrl, type SwatchEntry } from '@/lib/colorUtils';
import type { ConversionResult, QueueItem } from '@/types/converter';

export interface PreviewTarget {
  item?: QueueItem;
  result: ConversionResult;
  title?: string;
}

interface PreviewModalProps {
  target: PreviewTarget | null;
  onClose: () => void;
  onDownloadZip?: () => void;
}

const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, rgba(128,128,128,0.14) 25%, transparent 25%), linear-gradient(-45deg, rgba(128,128,128,0.14) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(128,128,128,0.14) 75%), linear-gradient(-45deg, transparent 75%, rgba(128,128,128,0.14) 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
};

const ZOOM_STEPS = [1, 1.5, 2, 3, 4] as const;

function isImageMime(mime: string): boolean {
  return mime.startsWith('image/') && !mime.includes('svg');
}

function isVideoMime(mime: string): boolean {
  return mime.startsWith('video/');
}

function isAudioMime(mime: string): boolean {
  return mime.startsWith('audio/');
}

function isTextLike(mime: string, result: ConversionResult): boolean {
  return (
    Boolean(result.previewText) ||
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/yaml' ||
    mime === 'application/xml'
  );
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function AudioWaveformPlayer({ blob, url }: { blob: Blob; url: string }) {
  const { t } = useI18n();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setPeaks(null);

    const decodePeaks = async () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        try {
          const arrBuf = await blob.arrayBuffer();
          const audioBuf = await ctx.decodeAudioData(arrBuf.slice(0));
          const channel = audioBuf.getChannelData(0);
          const barCount = 96;
          const step = Math.max(1, Math.floor(channel.length / barCount));
          const computed: number[] = [];
          let maxVal = 0.001;
          for (let i = 0; i < barCount; i += 1) {
            let peak = 0;
            const start = i * step;
            const end = Math.min(channel.length, start + step);
            for (let j = start; j < end; j += 1) {
              const abs = Math.abs(channel[j]);
              if (abs > peak) peak = abs;
            }
            if (peak > maxVal) maxVal = peak;
            computed.push(peak);
          }
          if (!cancelled) {
            setPeaks(computed.map((v) => Math.max(0.08, v / maxVal)));
            setDuration(audioBuf.duration);
          }
        } finally {
          await ctx.close().catch(() => {});
        }
      } catch {
        // Fallback silently to native audio controls
      }
    };

    void decodePeaks();
    return () => {
      cancelled = true;
    };
  }, [blob]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !peaks) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || 560;
    const h = canvas.clientHeight || 64;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const progress = duration > 0 ? currentTime / duration : 0;
    const barW = w / peaks.length;
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#6366f1';

    peaks.forEach((amp, idx) => {
      const barH = Math.max(4, amp * (h - 10));
      const x = idx * barW + 1;
      const y = (h - barH) / 2;
      const played = idx / peaks.length <= progress;
      ctx.fillStyle = played ? accent : 'rgba(148, 163, 184, 0.35)';
      ctx.beginPath();
      ctx.roundRect(x, y, Math.max(2, barW - 2.2), barH, 2);
      ctx.fill();
    });
  }, [peaks, currentTime, duration]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
    } else {
      el.pause();
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const el = audioRef.current;
    if (!el || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    el.currentTime = ratio * duration;
    setCurrentTime(el.currentTime);
  };

  return (
    <div className="space-y-2.5">
      <audio
        ref={audioRef}
        src={url}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || duration)}
        controls={!peaks}
        className={peaks ? 'hidden' : 'w-full'}
      />

      {peaks ? (
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={togglePlay}
            className="focus-ring accent-btn flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
          >
            {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 translate-x-0.5 fill-current" />}
          </button>
          <div className="min-w-0 flex-1">
            <canvas
              ref={canvasRef}
              onClick={handleSeek}
              className="h-16 w-full cursor-pointer rounded-lg"
            />
            <div className="mt-1 flex justify-between font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
              <span>{formatClock(currentTime)}</span>
              <span>{formatClock(duration)}</span>
            </div>
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-[var(--text-muted)]">{t.preview.waveformLoading}</p>
      )}
    </div>
  );
}

export function PreviewModal({ target, onClose, onDownloadZip }: PreviewModalProps) {
  const { t } = useI18n();
  const [compareMode, setCompareMode] = useState<'split' | 'side'>('split');
  const [splitPos, setSplitPos] = useState(50);
  const [zoom, setZoom] = useState<number>(1);
  const [textViewMode, setTextViewMode] = useState<'code' | 'rendered'>('code');
  const [origUrl, setOrigUrl] = useState<string | null>(null);
  const [convUrl, setConvUrl] = useState<string | null>(null);
  const [extraUrls, setExtraUrls] = useState<Array<{ name: string; blob: Blob; url: string }>>([]);
  const [origText, setOrigText] = useState<string>('');
  const [convText, setConvText] = useState<string>('');
  const [palette, setPalette] = useState<SwatchEntry[]>([]);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [copiedBase64, setCopiedBase64] = useState(false);
  const [copied, setCopied] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!target) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [target, onClose]);

  useEffect(() => {
    if (!target) {
      setOrigUrl(null);
      setConvUrl(null);
      setExtraUrls([]);
      setOrigText('');
      setConvText('');
      setPalette([]);
      return;
    }

    setSplitPos(50);
    setZoom(1);
    setCompareMode('split');
    setTextViewMode('code');
    setCopied(false);
    setCopiedBase64(false);
    setCopiedHex(null);
    setPalette([]);

    const createdUrls: string[] = [];
    const { item, result } = target;

    if (item && item.sourceFormat !== 'heic') {
      const url = URL.createObjectURL(item.file);
      createdUrls.push(url);
      setOrigUrl(url);
    } else {
      setOrigUrl(null);
    }

    let nextConvUrl: string | null = null;
    if (result.blob && result.blob.size > 0) {
      nextConvUrl = URL.createObjectURL(result.blob);
      createdUrls.push(nextConvUrl);
      setConvUrl(nextConvUrl);
    } else {
      setConvUrl(null);
    }

    if (result.extraFiles && result.extraFiles.length > 0) {
      const mapped = result.extraFiles.map((extra) => {
        const url = URL.createObjectURL(extra.blob);
        createdUrls.push(url);
        return { name: extra.name, blob: extra.blob, url };
      });
      setExtraUrls(mapped);
    } else {
      setExtraUrls([]);
    }

    let cancelled = false;
    if (nextConvUrl && isImageMime(result.mimeType)) {
      void extractPaletteFromImageUrl(nextConvUrl, 6)
        .then((swatches) => {
          if (!cancelled) setPalette(swatches);
        })
        .catch(() => {});
    }

    if (isTextLike(result.mimeType, result)) {
      if (result.previewText !== undefined) {
        setConvText(result.previewText);
      } else {
        void result.blob.text().then((txt) => {
          if (!cancelled) setConvText(txt.slice(0, 80_000));
        });
      }
      if (item && (item.category === 'data' || item.category === 'text')) {
        void item.file.text().then((txt) => {
          if (!cancelled) setOrigText(txt.slice(0, 80_000));
        });
      } else {
        setOrigText('');
      }
    } else {
      setOrigText('');
      setConvText('');
    }

    return () => {
      cancelled = true;
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
    };
  }, [target]);

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPos(Math.max(0, Math.min(100, pct)));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSplitFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateSplitFromClientX(e.clientX);
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  const handleCopyText = async () => {
    if (!convText) return;
    try {
      await navigator.clipboard.writeText(convText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCopyBase64 = async () => {
    if (!target?.result.blob) return;
    try {
      const dataUrl = await blobToDataUrl(target.result.blob);
      await navigator.clipboard.writeText(dataUrl);
      setCopiedBase64(true);
      window.setTimeout(() => setCopiedBase64(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCopySwatch = async (hex: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      setCopiedHex(hex);
      window.setTimeout(() => setCopiedHex(null), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const canRenderRichText = useMemo(() => {
    if (!target) return false;
    const mime = target.result.mimeType.toLowerCase();
    return mime.includes('markdown') || mime.includes('html') || /\.md$|\.html?$/i.test(target.result.fileName);
  }, [target]);

  const renderedHtml = useMemo(() => {
    if (!canRenderRichText || textViewMode !== 'rendered' || !convText) return '';
    const isMd =
      target?.result.mimeType.includes('markdown') || /\.md$/i.test(target?.result.fileName ?? '');
    const raw = isMd
      ? (marked.parse(convText, { gfm: true, breaks: false, async: false }) as string)
      : convText;
    // Strip scripts for safe local rendering
    return raw.replace(/<script\b[\s\S]*?<\/script>/gi, '');
  }, [canRenderRichText, textViewMode, convText, target]);

  if (!target) return null;

  const { item, result } = target;
  const heading = target.title ?? result.fileName;
  const hasOrigin = Boolean(item);
  const savings = item ? computeSavings(item.size, result.size) : null;
  const hasExtraFiles = extraUrls.length > 0;
  const isImageCompare =
    !hasExtraFiles &&
    isImageMime(result.mimeType) &&
    Boolean(convUrl) &&
    Boolean(origUrl) &&
    item?.category === 'image';
  const isSingleImage = !hasExtraFiles && isImageMime(result.mimeType) && Boolean(convUrl) && !isImageCompare;
  const isVideoCompare = !hasExtraFiles && isVideoMime(result.mimeType) && Boolean(convUrl);
  const isAudioCompare = !hasExtraFiles && isAudioMime(result.mimeType) && Boolean(convUrl);
  const isPdfSingle = !hasExtraFiles && result.mimeType === 'application/pdf' && Boolean(convUrl);
  const isTextPreview = !hasExtraFiles && isTextLike(result.mimeType, result);
  const metadataEntries = result.metadata ? Object.entries(result.metadata) : [];

  const stepZoom = (delta: number) => {
    const idx = ZOOM_STEPS.findIndex((z) => z >= zoom);
    const cur = idx === -1 ? 0 : idx;
    const next = Math.max(0, Math.min(ZOOM_STEPS.length - 1, cur + delta));
    setZoom(ZOOM_STEPS[next]);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.preview.title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="animate-ff-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-3 backdrop-blur-sm sm:p-6"
    >
      <div className="animate-ff-scale-in surface-studio flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
              {heading}
            </h2>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              {t.preview.title}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {/* Image Zoom + Base64 controls */}
            {(isImageCompare || isSingleImage) && (
              <>
                <div className="flex items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5 font-mono text-[11px]">
                  <button
                    type="button"
                    onClick={() => stepZoom(-1)}
                    disabled={zoom <= 1}
                    aria-label="Zoom out"
                    className="focus-ring rounded-md p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    className="focus-ring rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]"
                  >
                    {zoom === 1 ? t.preview.zoomFit : `${Math.round(zoom * 100)}%`}
                  </button>
                  <button
                    type="button"
                    onClick={() => stepZoom(1)}
                    disabled={zoom >= 4}
                    aria-label="Zoom in"
                    className="focus-ring rounded-md p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    void handleCopyBase64();
                  }}
                  className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-border)] hover:text-[var(--text-primary)]"
                >
                  {copiedBase64 ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                  <span className="hidden sm:inline">
                    {copiedBase64 ? t.preview.copiedDataUrl : t.preview.copyDataUrl}
                  </span>
                </button>
              </>
            )}

            {isImageCompare && (
              <div className="flex items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5">
                <button
                  type="button"
                  onClick={() => setCompareMode('split')}
                  className={`focus-ring inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    compareMode === 'split'
                      ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  {t.preview.splitCompare}
                </button>
                <button
                  type="button"
                  onClick={() => setCompareMode('side')}
                  className={`focus-ring inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    compareMode === 'side'
                      ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Columns2 className="h-3 w-3" />
                  {t.preview.sideBySide}
                </button>
              </div>
            )}

            {isTextPreview && canRenderRichText && (
              <div className="flex items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5">
                <button
                  type="button"
                  onClick={() => setTextViewMode('code')}
                  className={`focus-ring inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
                    textViewMode === 'code'
                      ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <Code2 className="h-3 w-3" />
                  {t.preview.codeView}
                </button>
                <button
                  type="button"
                  onClick={() => setTextViewMode('rendered')}
                  className={`focus-ring inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
                    textViewMode === 'rendered'
                      ? 'bg-[var(--bg-surface-elevated)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  {t.preview.renderedView}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label={t.preview.close}
              className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-auto p-4 sm:p-5">
          {/* Interactive Image Split Slider or Side-by-Side */}
          {isImageCompare && origUrl && convUrl && compareMode === 'split' && (
            <div
              ref={stageRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={(e) => {
                if (e.ctrlKey || e.metaKey) {
                  e.preventDefault();
                  stepZoom(e.deltaY < 0 ? 1 : -1);
                }
              }}
              style={CHECKERBOARD_STYLE}
              className="relative mx-auto flex h-[52vh] min-h-[280px] max-h-[540px] w-full cursor-ew-resize touch-none select-none items-center justify-center overflow-hidden rounded-xl border border-[var(--border-default)]"
            >
              {/* Converted (background full) */}
              <img
                src={convUrl}
                alt={t.preview.converted}
                draggable={false}
                style={{ transform: `scale(${zoom})` }}
                className="pointer-events-none h-full w-full object-contain transition-transform duration-150"
              />

              {/* Original (clipped left side) */}
              <div
                className="pointer-events-none absolute inset-0"
                style={{ clipPath: `inset(0 ${100 - splitPos}% 0 0)` }}
              >
                <img
                  src={origUrl}
                  alt={t.preview.original}
                  draggable={false}
                  style={{ transform: `scale(${zoom})` }}
                  className="h-full w-full object-contain transition-transform duration-150"
                />
              </div>

              {/* Labels */}
              <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                {t.preview.original} · {formatBytes(item?.size ?? 0)}
              </span>
              <span
                className="pointer-events-none absolute right-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm"
                style={{ backgroundColor: 'color-mix(in srgb, var(--accent) 88%, black)' }}
              >
                {t.preview.converted} · {formatBytes(result.size)}
              </span>

              {/* Draggable Divider */}
              <div
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,0.65)]"
                style={{ left: `${splitPos}%` }}
              >
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label={t.preview.splitCompare}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(splitPos)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft') setSplitPos((p) => Math.max(0, p - 5));
                    if (e.key === 'ArrowRight') setSplitPos((p) => Math.min(100, p + 5));
                  }}
                  style={{ backgroundColor: 'var(--accent)' }}
                  className="pointer-events-auto absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-white shadow-lg focus:outline-none"
                >
                  <MoveHorizontal className="h-4 w-4" />
                </div>
              </div>
            </div>
          )}

          {isImageCompare && origUrl && convUrl && compareMode === 'side' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="overflow-hidden rounded-xl border border-[var(--border-default)]">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px]">
                  <span className="font-medium text-[var(--text-primary)]">{t.preview.original}</span>
                  <span className="tabular-nums font-mono text-[var(--text-muted)]">
                    {formatBytes(item?.size ?? 0)}
                  </span>
                </div>
                <div style={CHECKERBOARD_STYLE} className="flex h-[46vh] max-h-[460px] items-center justify-center overflow-auto p-2">
                  <img
                    src={origUrl}
                    alt={t.preview.original}
                    style={{ transform: `scale(${zoom})` }}
                    className="h-full w-full object-contain transition-transform duration-150"
                  />
                </div>
              </div>
              <div className="overflow-hidden rounded-xl border border-[var(--accent-border)]">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--accent-soft)] px-3 py-1.5 text-[11px]">
                  <span className="font-medium text-[var(--accent-text)]">{t.preview.converted}</span>
                  <span className="tabular-nums font-mono text-[var(--accent-text)]">
                    {formatBytes(result.size)}
                  </span>
                </div>
                <div style={CHECKERBOARD_STYLE} className="flex h-[46vh] max-h-[460px] items-center justify-center overflow-auto p-2">
                  <img
                    src={convUrl}
                    alt={t.preview.converted}
                    style={{ transform: `scale(${zoom})` }}
                    className="h-full w-full object-contain transition-transform duration-150"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Single image preview (e.g. GIF/Poster from video or HEIC source) */}
          {isSingleImage && convUrl && (
            <div
              style={CHECKERBOARD_STYLE}
              className="flex h-[52vh] min-h-[260px] max-h-[520px] items-center justify-center overflow-auto rounded-xl border border-[var(--border-default)] p-2"
            >
              <img
                src={convUrl}
                alt={result.fileName}
                style={{ transform: `scale(${zoom})` }}
                className="h-full w-full object-contain transition-transform duration-150"
              />
            </div>
          )}

          {/* Dominant Color Palette Swatch Strip for Images */}
          {palette.length > 0 && (isImageCompare || isSingleImage) && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/65 px-3 py-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
                <Palette className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                {t.preview.dominantColors}:
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {palette.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    onClick={() => {
                      void handleCopySwatch(sw.hex);
                    }}
                    className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-[10px] font-medium text-[var(--text-primary)] transition-transform hover:-translate-y-0.5"
                  >
                    <span
                      className="h-3.5 w-3.5 rounded border border-black/15"
                      style={{ backgroundColor: sw.hex }}
                    />
                    <span>{copiedHex === sw.hex ? 'Copied!' : sw.hex.toUpperCase()}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Video preview */}
          {isVideoCompare && convUrl && (
            <div className={`grid grid-cols-1 gap-4 ${origUrl && item?.category === 'video' ? 'md:grid-cols-2' : ''}`}>
              {origUrl && item?.category === 'video' && (
                <div className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-black">
                  <div className="flex items-center justify-between bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px]">
                    <span className="font-medium text-[var(--text-primary)]">{t.preview.original}</span>
                    <span className="tabular-nums font-mono text-[var(--text-muted)]">
                      {formatBytes(item.size)}
                    </span>
                  </div>
                  <video src={origUrl} controls className="max-h-[46vh] w-full bg-black" />
                </div>
              )}
              <div className="overflow-hidden rounded-xl border border-[var(--accent-border)] bg-black">
                <div className="flex items-center justify-between bg-[var(--accent-soft)] px-3 py-1.5 text-[11px]">
                  <span className="font-medium text-[var(--accent-text)]">{t.preview.converted}</span>
                  <span className="tabular-nums font-mono text-[var(--accent-text)]">
                    {formatBytes(result.size)}
                  </span>
                </div>
                <video src={convUrl} controls className="max-h-[46vh] w-full bg-black" />
              </div>
            </div>
          )}

          {/* Audio preview with Web Audio Waveform */}
          {isAudioCompare && convUrl && (
            <div className="space-y-4">
              {origUrl && (item?.category === 'audio' || item?.category === 'video') && (
                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--text-primary)]">{t.preview.original}</span>
                    <span className="tabular-nums font-mono text-[var(--text-muted)]">
                      {formatBytes(item.size)}
                    </span>
                  </div>
                  {item.category === 'audio' ? (
                    <audio src={origUrl} controls className="w-full" />
                  ) : (
                    <video src={origUrl} controls className="max-h-56 w-full rounded-lg bg-black" />
                  )}
                </div>
              )}
              <div className="rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 p-4">
                <div className="mb-3 flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--accent-text)]">
                    {t.preview.converted} · {result.fileName}
                  </span>
                  <span className="tabular-nums font-mono text-[var(--accent-text)]">
                    {formatBytes(result.size)}
                  </span>
                </div>
                <AudioWaveformPlayer blob={result.blob} url={convUrl} />
              </div>
            </div>
          )}

          {/* Single PDF Preview */}
          {isPdfSingle && convUrl && (
            <div className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]">
              <iframe
                src={convUrl}
                title={result.fileName}
                className="h-[58vh] w-full border-0 bg-white"
              />
            </div>
          )}

          {/* Multi-file Gallery (PDF -> Images / Split PDF) */}
          {hasExtraFiles && (
            <div className="space-y-3">
              <p className="text-xs text-[var(--text-muted)]">{t.queue.multiFileZipHint}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {extraUrls.map((extra) => {
                  const isImg = isImageMime(extra.blob.type);
                  return (
                    <div
                      key={extra.name}
                      className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)]"
                    >
                      {isImg ? (
                        <div style={CHECKERBOARD_STYLE} className="flex aspect-[3/4] items-center justify-center p-1.5">
                          <img
                            src={extra.url}
                            alt={extra.name}
                            className="h-full w-full object-contain"
                            loading="lazy"
                          />
                        </div>
                      ) : (
                        <div className="flex aspect-[3/4] flex-col items-center justify-center gap-2 p-4 text-[var(--text-muted)]">
                          <FileText className="h-9 w-9 text-rose-500/80" />
                          <span className="tabular-nums font-mono text-[10px]">
                            {formatBytes(extra.blob.size)}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2">
                        <span className="truncate font-mono text-[10px] text-[var(--text-secondary)]">
                          {extra.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => downloadBlob(extra.blob, extra.name)}
                          className="focus-ring shrink-0 rounded p-1 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                          title={t.queue.download}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Text / Data side-by-side preview (with Code vs Rendered toggle) */}
          {isTextPreview && (
            <div className={`grid grid-cols-1 gap-3 ${origText ? 'md:grid-cols-2' : ''}`}>
              {origText && (
                <div className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]">
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 text-[11px]">
                    <span className="font-medium text-[var(--text-primary)]">{t.preview.original}</span>
                    <span className="tabular-nums font-mono text-[var(--text-muted)]">
                      {formatBytes(item?.size ?? origText.length)}
                    </span>
                  </div>
                  <pre className="h-[46vh] overflow-auto p-3 font-mono text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                    {origText}
                  </pre>
                </div>
              )}
              <div className="flex flex-col overflow-hidden rounded-xl border border-[var(--accent-border)] bg-[var(--bg-canvas)]">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--accent-soft)] px-3 py-1.5 text-[11px]">
                  <span className="font-medium text-[var(--accent-text)]">
                    {t.preview.converted} · {result.fileName}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyText}
                    className="focus-ring inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-text)] transition-colors hover:bg-[var(--bg-surface)]/50"
                  >
                    {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copied ? t.scratchpad.copied : t.scratchpad.copy}
                  </button>
                </div>
                {textViewMode === 'rendered' && renderedHtml ? (
                  <div
                    className="ff-prose h-[46vh] overflow-auto p-4"
                    dangerouslySetInnerHTML={{ __html: renderedHtml }}
                  />
                ) : (
                  <pre className="h-[46vh] overflow-auto p-3 font-mono text-[11.5px] leading-relaxed text-[var(--text-primary)]">
                    {convText}
                  </pre>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer metadata & download bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/65 px-5 py-3 sm:flex-nowrap">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
            {hasOrigin && item && savings ? (
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="text-[var(--text-muted)]">{t.preview.sizeBefore}:</span>
                <span className="tabular-nums font-mono font-medium text-[var(--text-secondary)]">
                  {formatBytes(item.size)}
                </span>
                <ArrowRight className="h-3 w-3 text-[var(--text-muted)]" />
                <span className="tabular-nums font-mono font-semibold text-[var(--text-primary)]">
                  {formatBytes(result.size)}
                </span>
                <span
                  className={`tabular-nums rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                    savings.isSmaller
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : savings.percent === 0
                        ? 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {savings.percent === 0
                    ? '0%'
                    : `${savings.isSmaller ? '-' : '+'}${savings.percent}%`}
                </span>
              </div>
            ) : (
              <span className="tabular-nums shrink-0 font-mono text-[var(--text-primary)]">
                {formatBytes(result.size)}
              </span>
            )}

            <span className="inline-flex shrink-0 items-center gap-1 tabular-nums font-mono text-[11px] text-[var(--text-muted)]">
              <Clock className="h-3 w-3" />
              {formatDuration(result.durationMs)}
            </span>

            {result.metadata?.exifStripped === 'yes' && (
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                {t.queue.exifStripped}
              </span>
            )}

            {typeof result.metadata?.achievedQuality === 'number' && (
              <span
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums ${
                  result.metadata.targetSizeMet === 'best-effort'
                    ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                    : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <Gauge className="h-3 w-3 shrink-0" />
                Q{result.metadata.achievedQuality}%
              </span>
            )}

            {result.metadata?.audioMode === 'stream-copy' && (
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                <Zap className="h-3 w-3 shrink-0" />
                {t.options.audio.streamCopyBadge}
              </span>
            )}

            {result.metadata?.audioMode === 'stream-copy-fallback' && (
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                <ArrowRightLeft className="h-3 w-3 shrink-0" />
                {t.options.audio.streamCopyFallbackBadge}
              </span>
            )}

            {result.metadata?.originalWidth !== undefined &&
            result.metadata?.originalHeight !== undefined &&
            result.metadata?.outputWidth !== undefined &&
            result.metadata?.outputHeight !== undefined ? (
              <span className="tabular-nums shrink-0 whitespace-nowrap font-mono text-[10px] text-[var(--text-muted)]">
                {String(result.metadata.originalWidth)}×{String(result.metadata.originalHeight)}
                {' → '}
                <span className="text-[var(--text-secondary)]">
                  {String(result.metadata.outputWidth)}×{String(result.metadata.outputHeight)}
                </span>
              </span>
            ) : (
              metadataEntries
                .filter(
                  ([k]) =>
                    k !== 'exifStripped' &&
                    k !== 'originalWidth' &&
                    k !== 'originalHeight' &&
                    k !== 'outputWidth' &&
                    k !== 'outputHeight' &&
                    k !== 'targetSizeKB' &&
                    k !== 'achievedQuality' &&
                    k !== 'achievedScale' &&
                    k !== 'targetSizeMet' &&
                    k !== 'audioMode',
                )
                .slice(0, 3)
                .map(([k, v]) => (
                  <span key={k} className="shrink-0 whitespace-nowrap font-mono text-[10px] text-[var(--text-muted)]">
                    <span className="opacity-70">{k}:</span>{' '}
                    <span className="text-[var(--text-secondary)]">{String(v)}</span>
                  </span>
                ))
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {hasExtraFiles && onDownloadZip && (
              <button
                type="button"
                onClick={onDownloadZip}
                className="focus-ring inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
              >
                <Archive className="h-3.5 w-3.5 shrink-0" />
                {t.queue.downloadZip}
              </button>
            )}
            <button
              type="button"
              onClick={() => downloadBlob(result.blob, result.fileName)}
              className="focus-ring accent-btn inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-4 text-xs font-medium"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              {t.preview.downloadResult}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
