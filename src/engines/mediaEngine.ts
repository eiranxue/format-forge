import { buildOutputFileName } from '@/lib/fileUtils';
import { getFormatSpec, getMimeType } from '@/lib/formats';
import type {
  ConversionEngine,
  ConversionOptions,
  ConversionResult,
  EngineProgressCallback,
  QueueItem,
} from '@/types/converter';
import {
  createAbortError,
  ensureFfmpegLoaded,
  getFfmpegRuntimeMode as getLoaderRuntimeMode,
  isAbortError,
  resetFfmpeg,
  runExclusive,
  type FfmpegRuntimeMode,
  type LoadedFfmpegMode,
} from './ffmpegLoader';

const AUDIO_OUTPUT_FORMATS = new Set(['mp3', 'wav', 'aac', 'm4a', 'flac', 'ogg']);
const IMAGE_OUTPUT_FORMATS = new Set(['jpg', 'png', 'webp']);
const RESOLUTION_HEIGHT_MAP: Record<string, number> = {
  '1080p': 1080,
  '720p': 720,
  '480p': 480,
};
const MAX_LOG_LINES = 25;

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function formatSecondsArg(seconds: number): string {
  return Number(seconds.toFixed(3)).toString();
}

function sanitizeExt(raw: string, fallback = 'bin'): string {
  const cleaned = raw.toLowerCase().replace(/^\./, '').replace(/[^a-z0-9]/g, '');
  return cleaned || fallback;
}

function resolveInputExt(item: QueueItem): string {
  const fromSource = sanitizeExt(item.sourceFormat, '');
  if (fromSource) return fromSource;
  const dotIndex = item.name.lastIndexOf('.');
  if (dotIndex !== -1 && dotIndex < item.name.length - 1) {
    return sanitizeExt(item.name.slice(dotIndex + 1), 'bin');
  }
  return 'bin';
}

function resolveOutputExt(targetFormat: string): string {
  const spec = getFormatSpec(targetFormat);
  if (spec) return spec.ext;
  return sanitizeExt(targetFormat, 'bin');
}

function getCodecLabel(format: string): string {
  switch (format) {
    case 'mp4':
    case 'mov':
    case 'mkv':
      return 'H.264 / AAC';
    case 'webm':
      return 'VP8 / Vorbis';
    case 'avi':
      return 'MPEG-4 / MP3';
    case 'gif':
      return 'GIF (Palette)';
    case 'jpg':
      return 'JPEG Frame';
    case 'png':
      return 'PNG Frame';
    case 'webp':
      return 'WebP Frame';
    case 'mp3':
      return 'MP3 (LAME)';
    case 'wav':
      return 'PCM S16LE';
    case 'aac':
    case 'm4a':
      return 'AAC';
    case 'flac':
      return 'FLAC';
    case 'ogg':
      return 'Vorbis';
    default:
      return format.toUpperCase();
  }
}

export function getFfmpegRuntimeMode(): FfmpegRuntimeMode {
  return getLoaderRuntimeMode();
}

export async function preloadFfmpeg(
  onProgress?: EngineProgressCallback,
): Promise<LoadedFfmpegMode> {
  const { mode } = await ensureFfmpegLoaded(onProgress);
  return mode;
}

/**
 * Parses a timestamp string (`SS`, `SS.ms`, `MM:SS`, `MM:SS.ms`, `HH:MM:SS`, `HH:MM:SS.ms`)
 * into total seconds, returning `null` for empty or malformed inputs.
 */
export function parseTimeToSeconds(ts?: string): number | null {
  if (typeof ts !== 'string') return null;
  const trimmed = ts.trim();
  if (!trimmed) return null;

  const parts = trimmed.split(':');
  if (parts.length > 3) return null;

  const secondsPart = parts[parts.length - 1];
  if (!/^\d+(?:\.\d+)?$/.test(secondsPart)) return null;
  const seconds = Number.parseFloat(secondsPart);
  if (!Number.isFinite(seconds) || seconds < 0) return null;

  if (parts.length === 1) {
    return seconds;
  }

  if (seconds >= 60) return null;

  if (parts.length === 2) {
    const minutesPart = parts[0];
    if (!/^\d+$/.test(minutesPart)) return null;
    const minutes = Number.parseInt(minutesPart, 10);
    return minutes * 60 + seconds;
  }

  const hoursPart = parts[0];
  const minutesPart = parts[1];
  if (!/^\d+$/.test(hoursPart) || !/^\d+$/.test(minutesPart)) return null;
  const hours = Number.parseInt(hoursPart, 10);
  const minutes = Number.parseInt(minutesPart, 10);
  if (minutes >= 60) return null;

  return hours * 3600 + minutes * 60 + seconds;
}

function resolveTrimRange(
  category: 'video' | 'audio',
  isAudioOutput: boolean,
  options: ConversionOptions,
): { start: number | null; end: number | null } {
  const rawStart = isAudioOutput
    ? options.audio.trimStart || (category === 'video' ? options.video.trimStart : undefined)
    : options.video.trimStart;
  const rawEnd = isAudioOutput
    ? options.audio.trimEnd || (category === 'video' ? options.video.trimEnd : undefined)
    : options.video.trimEnd;

  const parsedStart = parseTimeToSeconds(rawStart);
  const parsedEnd = parseTimeToSeconds(rawEnd);

  const start = parsedStart !== null && parsedStart > 0 ? parsedStart : null;
  const end =
    parsedEnd !== null && parsedEnd > 0 && (start === null || parsedEnd > start)
      ? parsedEnd
      : null;

  return { start, end };
}

export function buildFfmpegArgs(
  inputPath: string,
  outputPath: string,
  category: 'video' | 'audio',
  targetFormat: string,
  options: ConversionOptions,
): string[] {
  const format = targetFormat.toLowerCase().replace(/^\./, '');
  const isAudioOutput = category === 'audio' || AUDIO_OUTPUT_FORMATS.has(format);
  const args: string[] = ['-i', inputPath];

  // Place -ss / -to after -i for frame-accurate timeline trimming
  const { start, end } = resolveTrimRange(category, isAudioOutput, options);
  if (start !== null) {
    args.push('-ss', formatSecondsArg(start));
  }
  if (end !== null) {
    args.push('-to', formatSecondsArg(end));
  }

  if (isAudioOutput) {
    args.push('-vn');

    if (options.audio.streamCopy) {
      if (!AUDIO_OUTPUT_FORMATS.has(format)) {
        throw new Error(`Unsupported audio output format: ${targetFormat}`);
      }
      args.push('-c:a', 'copy');
      if (format === 'm4a') {
        args.push('-movflags', '+faststart');
      }
      args.push(outputPath);
      return args;
    }

    const bitrate = options.audio.bitrate || '192k';

    switch (format) {
      case 'mp3':
        args.push('-c:a', 'libmp3lame', '-b:a', bitrate);
        break;
      case 'wav':
        args.push('-c:a', 'pcm_s16le');
        break;
      case 'aac':
        args.push('-c:a', 'aac', '-b:a', bitrate);
        break;
      case 'm4a':
        args.push('-c:a', 'aac', '-b:a', bitrate, '-movflags', '+faststart');
        break;
      case 'flac':
        args.push('-c:a', 'flac');
        break;
      case 'ogg':
        args.push('-c:a', 'libvorbis', '-b:a', bitrate);
        break;
      default:
        throw new Error(`Unsupported audio output format: ${targetFormat}`);
    }

    const audioFilters: string[] = [];
    if (
      typeof options.audio.volumePercent === 'number' &&
      Number.isFinite(options.audio.volumePercent) &&
      options.audio.volumePercent !== 100
    ) {
      const vol = Math.max(0.1, Math.min(4, options.audio.volumePercent / 100));
      audioFilters.push(`volume=${Number(vol.toFixed(2))}`);
    }
    if (options.audio.normalize) {
      audioFilters.push('loudnorm');
    }
    if (
      typeof options.audio.speed === 'number' &&
      Number.isFinite(options.audio.speed) &&
      options.audio.speed !== 1
    ) {
      const tempo = Math.max(0.5, Math.min(2, options.audio.speed));
      audioFilters.push(`atempo=${Number(tempo.toFixed(3))}`);
    }
    if (
      typeof options.audio.fadeInSec === 'number' &&
      Number.isFinite(options.audio.fadeInSec) &&
      options.audio.fadeInSec > 0
    ) {
      const d = Math.min(30, options.audio.fadeInSec);
      audioFilters.push(`afade=t=in:st=0:d=${Number(d.toFixed(2))}`);
    }
    if (
      typeof options.audio.fadeOutSec === 'number' &&
      Number.isFinite(options.audio.fadeOutSec) &&
      options.audio.fadeOutSec > 0
    ) {
      const d = Math.min(30, options.audio.fadeOutSec);
      audioFilters.push(`areverse,afade=t=in:st=0:d=${Number(d.toFixed(2))},areverse`);
    }
    if (audioFilters.length > 0) {
      args.push('-af', audioFilters.join(','));
    }

    if (options.audio.sampleRate && options.audio.sampleRate !== 'original') {
      args.push('-ar', options.audio.sampleRate);
    }
    if (options.audio.channels && options.audio.channels !== 'original') {
      args.push('-ac', options.audio.channels);
    }

    args.push(outputPath);
    return args;
  }

  // Video -> Poster Image Frame (JPG / PNG / WebP)
  if (category === 'video' && IMAGE_OUTPUT_FORMATS.has(format)) {
    const frameFilters: string[] = [];
    const maxHeight = RESOLUTION_HEIGHT_MAP[options.video.resolution];
    if (maxHeight) {
      frameFilters.push(`scale=-2:'trunc(min(${maxHeight},ih)/2)*2'`);
    }
    if (options.video.rotate === 90) frameFilters.push('transpose=1');
    else if (options.video.rotate === 180) frameFilters.push('transpose=2,transpose=2');
    else if (options.video.rotate === 270) frameFilters.push('transpose=2');
    if (options.video.flipH) frameFilters.push('hflip');
    if (options.video.flipV) frameFilters.push('vflip');

    if (frameFilters.length > 0) {
      args.push('-vf', frameFilters.join(','));
    }
    args.push('-vframes', '1');
    if (format === 'jpg') {
      args.push('-q:v', '2');
    } else if (format === 'webp') {
      args.push('-quality', '90');
    }
    args.push(outputPath);
    return args;
  }

  if (format === 'gif') {
    const gifFps = clampInt(options.video.gifFps ?? 12, 1, 30);
    const gifWidth = clampInt(options.video.gifWidth ?? 480, 64, 1920);
    const preChain: string[] = [];
    if (
      typeof options.video.speed === 'number' &&
      Number.isFinite(options.video.speed) &&
      options.video.speed !== 1
    ) {
      const factor = Number((1 / Math.max(0.25, Math.min(4, options.video.speed))).toFixed(4));
      preChain.push(`setpts=${factor}*PTS`);
    }
    if (options.video.rotate === 90) preChain.push('transpose=1');
    else if (options.video.rotate === 180) preChain.push('transpose=2,transpose=2');
    else if (options.video.rotate === 270) preChain.push('transpose=2');
    if (options.video.flipH) preChain.push('hflip');
    if (options.video.flipV) preChain.push('vflip');
    preChain.push(`fps=${gifFps}`, `scale=${gifWidth}:-1:flags=lanczos`);

    const paletteGraph = `${preChain.join(',')},split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`;
    args.push('-vf', paletteGraph, '-loop', '0', outputPath);
    return args;
  }

  const videoFilters: string[] = [];
  const maxHeight = RESOLUTION_HEIGHT_MAP[options.video.resolution];
  if (maxHeight) {
    // Keep dimensions even for yuv420p encoders while preventing unnecessary upscaling.
    videoFilters.push(`scale=-2:'trunc(min(${maxHeight},ih)/2)*2'`);
  }
  if (typeof options.video.fps === 'number' && Number.isFinite(options.video.fps) && options.video.fps > 0) {
    videoFilters.push(`fps=${clampInt(options.video.fps, 1, 120)}`);
  }
  if (options.video.rotate === 90) videoFilters.push('transpose=1');
  else if (options.video.rotate === 180) videoFilters.push('transpose=2,transpose=2');
  else if (options.video.rotate === 270) videoFilters.push('transpose=2');
  if (options.video.flipH) videoFilters.push('hflip');
  if (options.video.flipV) videoFilters.push('vflip');

  const hasVideoSpeed =
    typeof options.video.speed === 'number' &&
    Number.isFinite(options.video.speed) &&
    options.video.speed !== 1;
  const clampedVideoSpeed = hasVideoSpeed ? Math.max(0.5, Math.min(2, options.video.speed!)) : 1;
  if (hasVideoSpeed) {
    const ptsFactor = Number((1 / clampedVideoSpeed).toFixed(4));
    videoFilters.push(`setpts=${ptsFactor}*PTS`);
  }

  if (videoFilters.length > 0) {
    args.push('-vf', videoFilters.join(','));
  }

  const crf = clampInt(options.video.crf ?? 23, 0, 51);
  const mute = Boolean(options.video.muteAudio);

  switch (format) {
    case 'mp4':
      args.push(
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        String(crf),
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
      );
      if (mute) {
        args.push('-an');
      } else {
        if (hasVideoSpeed) {
          args.push('-af', `atempo=${Number(clampedVideoSpeed.toFixed(3))}`);
        }
        args.push('-c:a', 'aac', '-b:a', '192k');
      }
      break;
    case 'webm':
      args.push(
        '-c:v',
        'libvpx',
        '-crf',
        String(clampInt(crf, 4, 63)),
        '-b:v',
        '0',
        '-deadline',
        'realtime',
        '-cpu-used',
        '4',
      );
      if (mute) {
        args.push('-an');
      } else {
        if (hasVideoSpeed) {
          args.push('-af', `atempo=${Number(clampedVideoSpeed.toFixed(3))}`);
        }
        args.push('-c:a', 'libvorbis');
      }
      break;
    case 'mov':
    case 'mkv':
      args.push(
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        String(crf),
        '-pix_fmt',
        'yuv420p',
      );
      if (mute) {
        args.push('-an');
      } else {
        if (hasVideoSpeed) {
          args.push('-af', `atempo=${Number(clampedVideoSpeed.toFixed(3))}`);
        }
        args.push('-c:a', 'aac');
      }
      break;
    case 'avi': {
      const mpeg4Quality = clampInt(Math.round(2 + (crf / 51) * 29), 2, 31);
      args.push('-c:v', 'mpeg4', '-q:v', String(mpeg4Quality));
      if (mute) {
        args.push('-an');
      } else {
        if (hasVideoSpeed) {
          args.push('-af', `atempo=${Number(clampedVideoSpeed.toFixed(3))}`);
        }
        args.push('-c:a', 'libmp3lame');
      }
      break;
    }
    default:
      throw new Error(`Unsupported video output format: ${targetFormat}`);
  }

  args.push(outputPath);
  return args;
}

function readFileBytes(file: Blob): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer().then((buffer) => new Uint8Array(buffer));
  }
  return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (result instanceof ArrayBuffer) {
        resolve(new Uint8Array(result));
      } else {
        resolve(new Uint8Array(0));
      }
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('Failed to read input file'));
    };
    reader.readAsArrayBuffer(file);
  });
}

function normalizeToOwnedBytes(data: Uint8Array | string): Uint8Array<ArrayBuffer> {
  if (typeof data === 'string') {
    const encoded = new TextEncoder().encode(data);
    return new Uint8Array(encoded);
  }
  // Always copy into a fresh non-shared ArrayBuffer so Blob construction
  // never fails under multi-threaded SharedArrayBuffer WASM memory.
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy;
}

function formatFfmpegFailure(exitCode: number, logs: readonly string[]): string {
  const meaningful = logs
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(-5);
  if (meaningful.length === 0) {
    return `FFmpeg exited with code ${exitCode}`;
  }
  return `FFmpeg exited with code ${exitCode}: ${meaningful.join(' | ')}`;
}

export const mediaEngine: ConversionEngine = {
  async convert(
    item: QueueItem,
    onProgress: EngineProgressCallback,
    signal?: AbortSignal,
  ): Promise<ConversionResult> {
    if (item.category !== 'video' && item.category !== 'audio') {
      throw new Error(`Media engine does not support category "${item.category}"`);
    }

    if (signal?.aborted) {
      throw createAbortError('Conversion cancelled');
    }

    const startTime = performance.now();
    const category = item.category;
    const targetFormat = item.targetFormat.toLowerCase().replace(/^\./, '');
    const inputExt = resolveInputExt(item);
    const outputExt = resolveOutputExt(targetFormat);
    const uniqueId = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const inputPath = `in_${uniqueId}.${inputExt}`;
    const outputPath = `out_${uniqueId}.${outputExt}`;

    const args = buildFfmpegArgs(inputPath, outputPath, category, targetFormat, item.options);
    const isAudioOutput = category === 'audio' || AUDIO_OUTPUT_FORMATS.has(targetFormat);
    const useStreamCopy = isAudioOutput && Boolean(item.options.audio.streamCopy);
    const trimRange = resolveTrimRange(category, isAudioOutput, item.options);

    return runExclusive(async () => {
      if (signal?.aborted) {
        throw createAbortError('Conversion cancelled');
      }

      const { ffmpeg, mode } = await ensureFfmpegLoaded(onProgress, signal);

      if (signal?.aborted) {
        throw createAbortError('Conversion cancelled');
      }

      const recentLogs: string[] = [];
      let aborted = false;
      let rejectAbort: ((reason?: unknown) => void) | null = null;
      const abortPromise = new Promise<never>((_resolve, reject) => {
        rejectAbort = reject;
      });
      // Prevent unhandled rejection if abort fires outside Promise.race
      abortPromise.catch(() => {});

      const onLog = ({ message }: { type: string; message: string }) => {
        if (!message) return;
        recentLogs.push(message);
        if (recentLogs.length > MAX_LOG_LINES) {
          recentLogs.shift();
        }
      };

      const onFfmpegProgress = ({ progress }: { progress: number; time: number }) => {
        if (aborted || !Number.isFinite(progress)) return;
        const pct = Math.max(0, Math.min(99, Math.round(progress * 100)));
        onProgress(pct, `Encoding (${mode.toUpperCase()})... ${pct}%`);
      };

      const onAbort = () => {
        aborted = true;
        resetFfmpeg();
        rejectAbort?.(createAbortError('Conversion cancelled'));
      };

      let inputWritten = false;
      let outputProduced = false;

      signal?.addEventListener('abort', onAbort, { once: true });
      ffmpeg.on('log', onLog);
      ffmpeg.on('progress', onFfmpegProgress);

      try {
        onProgress(0, 'Preparing input file...');
        const inputBytes = await Promise.race([readFileBytes(item.file), abortPromise]);
        if (aborted || signal?.aborted) {
          throw createAbortError('Conversion cancelled');
        }

        await Promise.race([
          ffmpeg.writeFile(inputPath, inputBytes, { signal }),
          abortPromise,
        ]);
        inputWritten = true;

        if (aborted || signal?.aborted) {
          throw createAbortError('Conversion cancelled');
        }

        let audioMode: 'stream-copy' | 'stream-copy-fallback' | 'transcode' | undefined =
          isAudioOutput ? (useStreamCopy ? 'stream-copy' : 'transcode') : undefined;
        let rawOutput: Uint8Array | string | null = null;

        if (useStreamCopy) {
          onProgress(0, `Stream copying (${mode.toUpperCase()})...`);
          const copyExitCode = await Promise.race([
            ffmpeg.exec(args, -1, { signal }),
            abortPromise,
          ]);
          if (aborted || signal?.aborted) {
            throw createAbortError('Conversion cancelled');
          }

          let copyBytes: Uint8Array | string | null = null;
          if (copyExitCode === 0) {
            try {
              const candidate = await Promise.race([
                ffmpeg.readFile(outputPath, undefined, { signal }),
                abortPromise,
              ]);
              if (aborted || signal?.aborted) {
                throw createAbortError('Conversion cancelled');
              }
              const hasBytes =
                typeof candidate === 'string'
                  ? candidate.length > 0
                  : candidate.byteLength > 0;
              if (hasBytes) {
                copyBytes = candidate;
                outputProduced = true;
              }
            } catch (readErr) {
              if (aborted || signal?.aborted || isAbortError(readErr)) {
                throw readErr;
              }
              // Output unreadable after stream copy; retry cleanly with transcode
            }
          }

          if (copyBytes !== null) {
            rawOutput = copyBytes;
            audioMode = 'stream-copy';
          } else {
            await ffmpeg.deleteFile(outputPath).catch(() => {});
            outputProduced = false;
            recentLogs.length = 0;

            if (aborted || signal?.aborted) {
              throw createAbortError('Conversion cancelled');
            }

            const fallbackOptions: ConversionOptions = {
              ...item.options,
              audio: { ...item.options.audio, streamCopy: false },
            };
            const transcodeArgs = buildFfmpegArgs(
              inputPath,
              outputPath,
              category,
              targetFormat,
              fallbackOptions,
            );
            audioMode = 'stream-copy-fallback';
            onProgress(0, 'Container mismatch — transcoding cleanly...');
            const fallbackExitCode = await Promise.race([
              ffmpeg.exec(transcodeArgs, -1, { signal }),
              abortPromise,
            ]);
            if (aborted || signal?.aborted) {
              throw createAbortError('Conversion cancelled');
            }
            if (fallbackExitCode !== 0) {
              throw new Error(formatFfmpegFailure(fallbackExitCode, recentLogs));
            }
            outputProduced = true;
          }
        } else {
          onProgress(0, `Encoding (${mode.toUpperCase()})...`);
          const exitCode = await Promise.race([ffmpeg.exec(args, -1, { signal }), abortPromise]);
          if (aborted || signal?.aborted) {
            throw createAbortError('Conversion cancelled');
          }
          if (exitCode !== 0) {
            throw new Error(formatFfmpegFailure(exitCode, recentLogs));
          }
          outputProduced = true;
        }

        onProgress(99, 'Finalizing output...');
        if (rawOutput === null) {
          rawOutput = await Promise.race([
            ffmpeg.readFile(outputPath, undefined, { signal }),
            abortPromise,
          ]);
          if (aborted || signal?.aborted) {
            throw createAbortError('Conversion cancelled');
          }
        }

        const ownedBytes = normalizeToOwnedBytes(rawOutput);
        const mimeType = getMimeType(targetFormat);
        const blob = new Blob([ownedBytes], { type: mimeType });
        const durationMs = Math.max(0, Math.round(performance.now() - startTime));

        onProgress(100, 'Complete');

        return {
          blob,
          fileName: buildOutputFileName(item.name, outputExt),
          mimeType,
          size: blob.size,
          durationMs,
          metadata: {
            engine: mode === 'mt' ? 'FFmpeg WASM (MT)' : 'FFmpeg WASM (ST)',
            codec: getCodecLabel(targetFormat),
            targetFormat: outputExt.toUpperCase(),
            ...(audioMode ? { audioMode } : {}),
            ...(trimRange.start !== null ? { trimStart: trimRange.start } : {}),
            ...(trimRange.end !== null ? { trimEnd: trimRange.end } : {}),
          },
        };
      } catch (error) {
        if (aborted || signal?.aborted || isAbortError(error)) {
          resetFfmpeg();
          throw createAbortError('Conversion cancelled');
        }
        throw error;
      } finally {
        signal?.removeEventListener('abort', onAbort);
        ffmpeg.off('log', onLog);
        ffmpeg.off('progress', onFfmpegProgress);

        if (!aborted && getLoaderRuntimeMode() !== 'unloaded') {
          if (inputWritten) {
            await ffmpeg.deleteFile(inputPath).catch(() => {});
          }
          if (outputProduced) {
            await ffmpeg.deleteFile(outputPath).catch(() => {});
          }
        }
      }
    }, signal);
  },
};
