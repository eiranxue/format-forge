import {
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { TEXT_ENCODINGS } from '@/lib/formats';
import type { ConversionOptions, QueueItem } from '@/types/converter';

interface OptionsPanelProps {
  item: QueueItem;
  avifEncodeSupported: boolean;
  onChange: (patch: Partial<ConversionOptions>) => void;
}

const ICO_PRESET_SIZES = [16, 32, 48, 64, 128, 256] as const;
const AUDIO_TARGETS = new Set(['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg']);

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
      {children}
    </label>
  );
}

const INPUT_CLASS =
  'focus-ring h-8 w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)]';

const SELECT_CLASS =
  'focus-ring h-8 w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-xs text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]';

export function OptionsPanel({ item, avifEncodeSupported, onChange }: OptionsPanelProps) {
  const { t } = useI18n();
  const target = item.targetFormat.toLowerCase();

  // Image -> PDF options
  if (item.category === 'image' && target === 'pdf') {
    const pdfOpts = item.options.pdf;
    return (
      <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3.5 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <FieldLabel>{t.options.pdf.pageSize}</FieldLabel>
          <select
            value={pdfOpts.pageSize}
            onChange={(e) =>
              onChange({
                pdf: { ...pdfOpts, mode: 'images-to-pdf', pageSize: e.target.value as 'fit' | 'a4' | 'letter' },
              })
            }
            className={SELECT_CLASS}
          >
            <option value="fit">{t.options.pdf.pageSizeFit}</option>
            <option value="a4">A4</option>
            <option value="letter">Letter</option>
          </select>
        </div>
        <div>
          <FieldLabel>
            {t.options.pdf.margin} <span className="tabular-nums font-mono text-[var(--text-muted)]">{pdfOpts.margin}pt</span>
          </FieldLabel>
          <input
            type="range"
            min={0}
            max={72}
            step={4}
            value={pdfOpts.margin}
            onChange={(e) =>
              onChange({ pdf: { ...pdfOpts, mode: 'images-to-pdf', margin: Number(e.target.value) } })
            }
            className="ff-range mt-2 w-full"
          />
        </div>
      </div>
    );
  }

  // Image options
  if (item.category === 'image') {
    const img = item.options.image;
    const icoSizes = img.icoSizes ?? [16, 32, 48, 256];
    const showQuality = target === 'jpg' || target === 'webp' || target === 'avif';
    const showBgColor = target === 'jpg' || target === 'bmp';

    const toggleIcoSize = (size: number) => {
      const exists = icoSizes.includes(size);
      const next = exists ? icoSizes.filter((s) => s !== size) : [...icoSizes, size].sort((a, b) => a - b);
      if (next.length === 0) return;
      onChange({ image: { ...img, icoSizes: next } });
    };

    return (
      <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3.5">
        {target === 'avif' && !avifEncodeSupported && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{t.options.image.avifUnsupportedNote}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {showQuality && (
            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="font-medium text-[var(--text-secondary)]">{t.options.image.quality}</span>
                <span className="tabular-nums font-mono font-semibold text-[var(--text-primary)]">
                  {img.quality}%
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={img.quality}
                onChange={(e) => onChange({ image: { ...img, quality: Number(e.target.value) } })}
                className="ff-range mt-1.5 w-full"
              />
            </div>
          )}

          {target !== 'ico' && (
            <>
              <div>
                <FieldLabel>{t.options.image.scalePercent}</FieldLabel>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={5}
                    max={400}
                    placeholder="100"
                    value={img.scalePercent ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      onChange({
                        image: {
                          ...img,
                          scalePercent: val ? Number(val) : undefined,
                          width: val ? undefined : img.width,
                          height: val ? undefined : img.height,
                        },
                      });
                    }}
                    className={`${INPUT_CLASS} tabular-nums font-mono`}
                  />
                  {[50, 75].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() =>
                        onChange({
                          image: { ...img, scalePercent: pct, width: undefined, height: undefined },
                        })
                      }
                      className={`focus-ring h-8 shrink-0 rounded-lg border px-2 font-mono text-[10px] transition-colors ${
                        img.scalePercent === pct
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-indigo-600 dark:text-indigo-300'
                          : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <FieldLabel>{t.options.image.width}</FieldLabel>
                <input
                  type="number"
                  min={1}
                  max={16384}
                  placeholder="auto"
                  value={img.width ?? ''}
                  onChange={(e) =>
                    onChange({
                      image: {
                        ...img,
                        width: e.target.value ? Number(e.target.value) : undefined,
                        scalePercent: e.target.value ? undefined : img.scalePercent,
                      },
                    })
                  }
                  className={`${INPUT_CLASS} tabular-nums font-mono`}
                />
              </div>

              <div>
                <FieldLabel>{t.options.image.height}</FieldLabel>
                <input
                  type="number"
                  min={1}
                  max={16384}
                  placeholder="auto"
                  value={img.height ?? ''}
                  onChange={(e) =>
                    onChange({
                      image: {
                        ...img,
                        height: e.target.value ? Number(e.target.value) : undefined,
                        scalePercent: e.target.value ? undefined : img.scalePercent,
                      },
                    })
                  }
                  className={`${INPUT_CLASS} tabular-nums font-mono`}
                />
              </div>
            </>
          )}

          {target === 'ico' && (
            <div className="sm:col-span-2 lg:col-span-3">
              <FieldLabel>{t.options.image.icoSizes}</FieldLabel>
              <div className="flex flex-wrap gap-1.5">
                {ICO_PRESET_SIZES.map((sz) => {
                  const selected = icoSizes.includes(sz);
                  return (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => toggleIcoSize(sz)}
                      className={`focus-ring h-8 rounded-lg border px-2.5 font-mono text-[11px] font-medium transition-colors ${
                        selected
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-indigo-700 dark:text-indigo-300'
                          : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {sz}px
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {showBgColor && (
            <div>
              <FieldLabel>{t.options.image.backgroundColor}</FieldLabel>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={img.backgroundColor ?? '#ffffff'}
                  onChange={(e) => onChange({ image: { ...img, backgroundColor: e.target.value } })}
                  className="h-8 w-10 cursor-pointer rounded-md border border-[var(--border-default)] bg-transparent p-0.5"
                />
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {img.backgroundColor ?? '#ffffff'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Transform & privacy strip */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() =>
              onChange({
                image: {
                  ...img,
                  rotate: (((img.rotate + 90) % 360) as 0 | 90 | 180 | 270),
                },
              })
            }
            className={`focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
              img.rotate !== 0
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-indigo-700 dark:text-indigo-300'
                : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
            }`}
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span>
              {t.options.image.rotate} {img.rotate}°
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChange({ image: { ...img, flipH: !img.flipH } })}
            className={`focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
              img.flipH
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-indigo-700 dark:text-indigo-300'
                : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
            }`}
          >
            <FlipHorizontal2 className="h-3.5 w-3.5" />
            <span>{t.options.image.flipH}</span>
          </button>

          <button
            type="button"
            onClick={() => onChange({ image: { ...img, flipV: !img.flipV } })}
            className={`focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
              img.flipV
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-indigo-700 dark:text-indigo-300'
                : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
            }`}
          >
            <FlipVertical2 className="h-3.5 w-3.5" />
            <span>{t.options.image.flipV}</span>
          </button>

          {target !== 'ico' && (
            <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={img.keepAspectRatio}
                onChange={(e) => onChange({ image: { ...img, keepAspectRatio: e.target.checked } })}
                className="h-3.5 w-3.5 rounded accent-indigo-500"
              />
              {t.options.image.keepAspectRatio}
            </label>
          )}

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={img.stripMetadata}
              onChange={(e) => onChange({ image: { ...img, stripMetadata: e.target.checked } })}
              className="h-3.5 w-3.5 rounded accent-emerald-500"
            />
            {t.options.image.stripMetadata}
          </label>
        </div>
      </div>
    );
  }

  // Video -> GIF options
  if (item.category === 'video' && target === 'gif') {
    const vid = item.options.video;
    return (
      <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <FieldLabel>{t.options.video.gifWidth}</FieldLabel>
            <input
              type="number"
              min={120}
              max={1280}
              step={40}
              value={vid.gifWidth ?? 480}
              onChange={(e) => onChange({ video: { ...vid, gifWidth: Number(e.target.value) || 480 } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
          <div>
            <FieldLabel>{t.options.video.gifFps}</FieldLabel>
            <input
              type="number"
              min={5}
              max={30}
              value={vid.gifFps ?? 12}
              onChange={(e) => onChange({ video: { ...vid, gifFps: Number(e.target.value) || 12 } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
          <div>
            <FieldLabel>{t.options.video.trimStart}</FieldLabel>
            <input
              type="text"
              placeholder="00:00"
              value={vid.trimStart ?? ''}
              onChange={(e) => onChange({ video: { ...vid, trimStart: e.target.value || undefined } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
          <div>
            <FieldLabel>{t.options.video.trimEnd}</FieldLabel>
            <input
              type="text"
              placeholder="00:08"
              value={vid.trimEnd ?? ''}
              onChange={(e) => onChange({ video: { ...vid, trimEnd: e.target.value || undefined } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <Info className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
          <span>{t.options.video.ffmpegFirstLoadHint}</span>
        </div>
      </div>
    );
  }

  // Audio extraction OR audio-to-audio options
  if (item.category === 'audio' || (item.category === 'video' && AUDIO_TARGETS.has(target))) {
    const aud = item.options.audio;
    const isLossless = target === 'wav' || target === 'flac';
    return (
      <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {!isLossless && (
            <div>
              <FieldLabel>{t.options.audio.bitrate}</FieldLabel>
              <select
                value={aud.bitrate}
                onChange={(e) =>
                  onChange({
                    audio: { ...aud, bitrate: e.target.value as '128k' | '192k' | '256k' | '320k' },
                  })
                }
                className={SELECT_CLASS}
              >
                <option value="128k">128 kbps</option>
                <option value="192k">192 kbps</option>
                <option value="256k">256 kbps</option>
                <option value="320k">320 kbps</option>
              </select>
            </div>
          )}
          <div>
            <FieldLabel>{t.options.audio.sampleRate}</FieldLabel>
            <select
              value={aud.sampleRate}
              onChange={(e) =>
                onChange({
                  audio: { ...aud, sampleRate: e.target.value as 'original' | '44100' | '48000' },
                })
              }
              className={SELECT_CLASS}
            >
              <option value="original">{t.options.video.original}</option>
              <option value="44100">44.1 kHz</option>
              <option value="48000">48 kHz</option>
            </select>
          </div>
          <div>
            <FieldLabel>{t.options.audio.channels}</FieldLabel>
            <select
              value={aud.channels}
              onChange={(e) =>
                onChange({ audio: { ...aud, channels: e.target.value as 'original' | '1' | '2' } })
              }
              className={SELECT_CLASS}
            >
              <option value="original">{t.options.video.original}</option>
              <option value="1">{t.options.audio.mono}</option>
              <option value="2">{t.options.audio.stereo}</option>
            </select>
          </div>
          <div>
            <FieldLabel>{t.options.audio.trimStart}</FieldLabel>
            <input
              type="text"
              placeholder="00:00"
              value={aud.trimStart ?? ''}
              onChange={(e) => onChange({ audio: { ...aud, trimStart: e.target.value || undefined } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
          <div>
            <FieldLabel>{t.options.audio.trimEnd}</FieldLabel>
            <input
              type="text"
              placeholder="01:30"
              value={aud.trimEnd ?? ''}
              onChange={(e) => onChange({ audio: { ...aud, trimEnd: e.target.value || undefined } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <Info className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
          <span>{t.options.video.ffmpegFirstLoadHint}</span>
        </div>
      </div>
    );
  }

  // Video options
  if (item.category === 'video') {
    const vid = item.options.video;
    return (
      <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="font-medium text-[var(--text-secondary)]">{t.options.video.qualityCrf}</span>
              <span className="tabular-nums font-mono font-semibold text-[var(--text-primary)]">
                {vid.crf}
              </span>
            </div>
            <input
              type="range"
              min={18}
              max={35}
              value={vid.crf}
              onChange={(e) => onChange({ video: { ...vid, crf: Number(e.target.value) } })}
              className="ff-range mt-1.5 w-full"
            />
            <p className="mt-1 text-[10px] text-[var(--text-muted)]">{t.options.video.crfHint}</p>
          </div>
          <div>
            <FieldLabel>{t.options.video.resolution}</FieldLabel>
            <select
              value={vid.resolution}
              onChange={(e) =>
                onChange({
                  video: {
                    ...vid,
                    resolution: e.target.value as 'original' | '1080p' | '720p' | '480p',
                  },
                })
              }
              className={SELECT_CLASS}
            >
              <option value="original">{t.options.video.original}</option>
              <option value="1080p">1080p</option>
              <option value="720p">720p</option>
              <option value="480p">480p</option>
            </select>
          </div>
          <div>
            <FieldLabel>{t.options.video.fps}</FieldLabel>
            <input
              type="number"
              min={1}
              max={120}
              placeholder="auto"
              value={vid.fps ?? ''}
              onChange={(e) =>
                onChange({ video: { ...vid, fps: e.target.value ? Number(e.target.value) : undefined } })
              }
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
          <div>
            <FieldLabel>{t.options.video.trimStart}</FieldLabel>
            <input
              type="text"
              placeholder="00:00"
              value={vid.trimStart ?? ''}
              onChange={(e) => onChange({ video: { ...vid, trimStart: e.target.value || undefined } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
          <div>
            <FieldLabel>{t.options.video.trimEnd}</FieldLabel>
            <input
              type="text"
              placeholder="00:30"
              value={vid.trimEnd ?? ''}
              onChange={(e) => onChange({ video: { ...vid, trimEnd: e.target.value || undefined } })}
              className={`${INPUT_CLASS} tabular-nums font-mono`}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <Info className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
            <span>{t.options.video.ffmpegFirstLoadHint}</span>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={vid.muteAudio}
              onChange={(e) => onChange({ video: { ...vid, muteAudio: e.target.checked } })}
              className="h-3.5 w-3.5 rounded accent-indigo-500"
            />
            {t.options.video.muteAudio}
          </label>
        </div>
      </div>
    );
  }

  // PDF options
  if (item.category === 'pdf') {
    const pdf = item.options.pdf;
    const isToImages = target === 'png' || target === 'jpg' || target === 'webp';
    return (
      <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {isToImages && (
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="font-medium text-[var(--text-secondary)]">{t.options.pdf.renderScale}</span>
              <span className="tabular-nums font-mono font-semibold text-[var(--text-primary)]">
                {pdf.scale}×
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={4}
              step={0.5}
              value={pdf.scale}
              onChange={(e) => onChange({ pdf: { ...pdf, scale: Number(e.target.value) } })}
              className="ff-range mt-1.5 w-full"
            />
          </div>
        )}
        <div className={isToImages ? 'sm:col-span-2' : 'sm:col-span-3'}>
          <FieldLabel>{t.options.pdf.pageRange}</FieldLabel>
          <input
            type="text"
            placeholder={t.options.pdf.pageRangePlaceholder}
            value={pdf.pageRange ?? ''}
            onChange={(e) => onChange({ pdf: { ...pdf, pageRange: e.target.value || undefined } })}
            className={`${INPUT_CLASS} font-mono`}
          />
          {isToImages && (
            <p className="mt-1 text-[10px] text-[var(--text-muted)]">{t.queue.multiFileZipHint}</p>
          )}
        </div>
      </div>
    );
  }

  // Data & Text options
  const data = item.options.data;
  return (
    <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 p-3.5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <FieldLabel>{t.options.data.indent}</FieldLabel>
          <select
            value={data.indent}
            onChange={(e) => onChange({ data: { ...data, indent: Number(e.target.value) as 2 | 4 } })}
            className={SELECT_CLASS}
          >
            <option value={2}>2 spaces</option>
            <option value={4}>4 spaces</option>
          </select>
        </div>
        <div>
          <FieldLabel>{t.options.data.csvDelimiter}</FieldLabel>
          <select
            value={data.csvDelimiter}
            onChange={(e) =>
              onChange({ data: { ...data, csvDelimiter: e.target.value as ',' | ';' | '\t' } })
            }
            className={SELECT_CLASS}
          >
            <option value=",">{t.options.data.delimiterComma}</option>
            <option value=";">{t.options.data.delimiterSemicolon}</option>
            <option value={'\t'}>{t.options.data.delimiterTab}</option>
          </select>
        </div>
        <div>
          <FieldLabel>{t.options.data.sourceEncoding}</FieldLabel>
          <select
            value={data.sourceEncoding}
            onChange={(e) => onChange({ data: { ...data, sourceEncoding: e.target.value } })}
            className={SELECT_CLASS}
          >
            <option value="auto">Auto-detect</option>
            {TEXT_ENCODINGS.map((enc) => (
              <option key={enc.id} value={enc.id}>
                {enc.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <FieldLabel>{t.options.data.targetEncoding}</FieldLabel>
          <select
            value={data.targetEncoding}
            onChange={(e) => onChange({ data: { ...data, targetEncoding: e.target.value } })}
            className={SELECT_CLASS}
          >
            {TEXT_ENCODINGS.map((enc) => (
              <option key={enc.id} value={enc.id}>
                {enc.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={data.pretty}
            onChange={(e) => onChange({ data: { ...data, pretty: e.target.checked } })}
            className="h-3.5 w-3.5 rounded accent-indigo-500"
          />
          {t.options.data.prettyPrint}
        </label>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={data.addBom}
            onChange={(e) => onChange({ data: { ...data, addBom: e.target.checked } })}
            className="h-3.5 w-3.5 rounded accent-indigo-500"
          />
          {t.options.data.addBom}
        </label>
      </div>
    </div>
  );
}
