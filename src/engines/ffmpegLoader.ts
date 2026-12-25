import { FFmpeg } from '@ffmpeg/ffmpeg';
import type { EngineProgressCallback } from '@/types/converter';

export type LoadedFfmpegMode = 'mt' | 'st';
export type FfmpegRuntimeMode = LoadedFfmpegMode | 'unloaded';

export const FFMPEG_CORE_VERSION = '0.12.6';

export const FFMPEG_CORE_SOURCES: Readonly<Record<LoadedFfmpegMode, readonly string[]>> = {
  mt: [
    `https://cdn.jsdelivr.net/npm/@ffmpeg/core-mt@${FFMPEG_CORE_VERSION}/dist/esm`,
    `https://unpkg.com/@ffmpeg/core-mt@${FFMPEG_CORE_VERSION}/dist/esm`,
  ],
  st: [
    `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${FFMPEG_CORE_VERSION}/dist/esm`,
    `https://unpkg.com/@ffmpeg/core@${FFMPEG_CORE_VERSION}/dist/esm`,
  ],
};

interface CoreAssetSpec {
  fileName: string;
  mimeType: string;
  estimatedBytes: number;
  key: 'coreURL' | 'wasmURL' | 'workerURL';
}

const ST_ASSETS: readonly CoreAssetSpec[] = [
  { fileName: 'ffmpeg-core.js', mimeType: 'text/javascript', estimatedBytes: 120_000, key: 'coreURL' },
  { fileName: 'ffmpeg-core.wasm', mimeType: 'application/wasm', estimatedBytes: 32_000_000, key: 'wasmURL' },
];

const MT_ASSETS: readonly CoreAssetSpec[] = [
  { fileName: 'ffmpeg-core.js', mimeType: 'text/javascript', estimatedBytes: 120_000, key: 'coreURL' },
  { fileName: 'ffmpeg-core.wasm', mimeType: 'application/wasm', estimatedBytes: 33_000_000, key: 'wasmURL' },
  { fileName: 'ffmpeg-core.worker.js', mimeType: 'text/javascript', estimatedBytes: 12_000, key: 'workerURL' },
];

interface CachedCoreBundle {
  coreURL: string;
  wasmURL: string;
  workerURL?: string;
}

let ffmpegInstance: FFmpeg | null = null;
let runtimeMode: FfmpegRuntimeMode = 'unloaded';
let loadPromise: Promise<{ ffmpeg: FFmpeg; mode: LoadedFfmpegMode }> | null = null;
let queueTail: Promise<void> = Promise.resolve();
const cachedBundles: Partial<Record<LoadedFfmpegMode, CachedCoreBundle>> = {};

export function createAbortError(message = 'Operation aborted'): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException(message, 'AbortError');
  }
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

export function isAbortError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === 'AbortError') return true;
  if (error instanceof Error && error.name === 'AbortError') return true;
  return false;
}

export function canUseMultiThread(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.crossOriginIsolated) &&
    typeof SharedArrayBuffer !== 'undefined'
  );
}

export function getFfmpegRuntimeMode(): FfmpegRuntimeMode {
  return runtimeMode;
}

function revokeBundle(bundle?: CachedCoreBundle): void {
  if (!bundle) return;
  try {
    URL.revokeObjectURL(bundle.coreURL);
  } catch {
    // Ignore revoke failures
  }
  try {
    URL.revokeObjectURL(bundle.wasmURL);
  } catch {
    // Ignore revoke failures
  }
  if (bundle.workerURL) {
    try {
      URL.revokeObjectURL(bundle.workerURL);
    } catch {
      // Ignore revoke failures
    }
  }
}

export function resetFfmpeg(options?: { revokeCache?: boolean }): void {
  const instance = ffmpegInstance;
  ffmpegInstance = null;
  runtimeMode = 'unloaded';
  loadPromise = null;

  if (instance) {
    try {
      instance.terminate();
    } catch {
      // Ignore terminate failures
    }
  }

  if (options?.revokeCache) {
    revokeBundle(cachedBundles.mt);
    revokeBundle(cachedBundles.st);
    delete cachedBundles.mt;
    delete cachedBundles.st;
  }
}

export function runExclusive<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError('Conversion cancelled before starting'));
  }

  let abortListener: (() => void) | null = null;
  let cancelledWhileQueued = false;

  const execution = new Promise<T>((resolve, reject) => {
    const waitForTurn = queueTail;

    if (signal) {
      abortListener = () => {
        cancelledWhileQueued = true;
        reject(createAbortError('Conversion cancelled while queued'));
      };
      signal.addEventListener('abort', abortListener, { once: true });
    }

    let releaseTurn: () => void = () => {};
    const currentTurn = new Promise<void>((turnResolve) => {
      releaseTurn = turnResolve;
    });
    queueTail = waitForTurn.then(() => currentTurn);

    waitForTurn.then(async () => {
      if (signal && abortListener) {
        signal.removeEventListener('abort', abortListener);
        abortListener = null;
      }

      if (cancelledWhileQueued || signal?.aborted) {
        releaseTurn();
        if (!cancelledWhileQueued) {
          reject(createAbortError('Conversion cancelled before starting'));
        }
        return;
      }

      try {
        const result = await task();
        resolve(result);
      } catch (error) {
        reject(error);
      } finally {
        releaseTurn();
      }
    });
  });

  return execution;
}

async function fetchAssetAsBlobUrl(
  url: string,
  mimeType: string,
  estimatedBytes: number,
  onChunk: (received: number, total: number, done: boolean) => void,
  signal?: AbortSignal,
): Promise<string> {
  if (signal?.aborted) {
    throw createAbortError('Engine download cancelled');
  }

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url} (HTTP ${response.status})`);
  }

  const contentLengthHeader = response.headers.get('content-length');
  const parsedLength = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : NaN;
  const headerTotal = Number.isFinite(parsedLength) && parsedLength > 0 ? parsedLength : 0;
  const hasContentEncoding = Boolean(response.headers.get('content-encoding'));

  let bytes: Uint8Array<ArrayBuffer>;
  const reader = response.body?.getReader();

  if (!reader) {
    const buffer = await response.arrayBuffer();
    if (signal?.aborted) {
      throw createAbortError('Engine download cancelled');
    }
    bytes = new Uint8Array(buffer);
    onChunk(bytes.byteLength, bytes.byteLength, true);
  } else {
    const chunks: Uint8Array[] = [];
    let received = 0;

    try {
      for (;;) {
        if (signal?.aborted) {
          await reader.cancel().catch(() => {});
          throw createAbortError('Engine download cancelled');
        }
        const { done, value } = await reader.read();
        if (done) {
          onChunk(received, Math.max(received, headerTotal || estimatedBytes), true);
          break;
        }
        if (value && value.byteLength > 0) {
          chunks.push(value);
          received += value.byteLength;
          // When CDN serves compressed bodies, Content-Length reflects transfer size,
          // which can be smaller than decompressed bytes yielded by reader.read().
          const effectiveTotal =
            headerTotal > 0 && (!hasContentEncoding || received <= headerTotal)
              ? headerTotal
              : Math.max(estimatedBytes, Math.ceil(received * 1.05));
          onChunk(received, effectiveTotal, false);
        }
      }
    } catch (error) {
      await reader.cancel().catch(() => {});
      throw error;
    }

    bytes = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  }

  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

async function downloadBundleFromBaseUrl(
  baseUrl: string,
  mode: LoadedFfmpegMode,
  onProgress?: EngineProgressCallback,
  signal?: AbortSignal,
): Promise<CachedCoreBundle> {
  const assets = mode === 'mt' ? MT_ASSETS : ST_ASSETS;
  const label = mode === 'mt' ? 'FFmpeg WASM (MT)' : 'FFmpeg WASM (ST)';
  const tracker = new Map<string, { received: number; total: number; done: boolean }>();

  for (const asset of assets) {
    tracker.set(asset.fileName, { received: 0, total: asset.estimatedBytes, done: false });
  }

  const emitProgress = () => {
    if (!onProgress) return;
    let totalReceived = 0;
    let totalExpected = 0;
    let allDone = true;

    for (const state of tracker.values()) {
      totalReceived += state.received;
      totalExpected += Math.max(state.total, state.received, 1);
      if (!state.done) allDone = false;
    }

    const ratio = totalExpected > 0 ? Math.min(1, totalReceived / totalExpected) : 0;
    const pct = allDone ? 95 : Math.min(94, Math.round(ratio * 94));
    onProgress(pct, `Downloading ${label}... ${pct}%`);
  };

  const createdUrls: Partial<CachedCoreBundle> = {};

  try {
    await Promise.all(
      assets.map(async (asset) => {
        const assetUrl = `${baseUrl}/${asset.fileName}`;
        const blobUrl = await fetchAssetAsBlobUrl(
          assetUrl,
          asset.mimeType,
          asset.estimatedBytes,
          (received, total, done) => {
            tracker.set(asset.fileName, { received, total, done });
            emitProgress();
          },
          signal,
        );
        createdUrls[asset.key] = blobUrl;
      }),
    );

    if (!createdUrls.coreURL || !createdUrls.wasmURL) {
      throw new Error(`Incomplete ${label} bundle downloaded from ${baseUrl}`);
    }

    return createdUrls as CachedCoreBundle;
  } catch (error) {
    revokeBundle(createdUrls as CachedCoreBundle);
    throw error;
  }
}

async function initFfmpegWithBundle(
  bundle: CachedCoreBundle,
  mode: LoadedFfmpegMode,
  onProgress?: EngineProgressCallback,
  signal?: AbortSignal,
): Promise<FFmpeg> {
  if (signal?.aborted) {
    throw createAbortError('Engine initialization cancelled');
  }

  const label = mode === 'mt' ? 'FFmpeg WASM (MT)' : 'FFmpeg WASM (ST)';
  onProgress?.(96, `Initializing ${label}...`);

  const ffmpeg = new FFmpeg();
  let aborted = false;
  let rejectAbort: ((reason?: unknown) => void) | null = null;
  const abortPromise = new Promise<never>((_resolve, reject) => {
    rejectAbort = reject;
  });
  abortPromise.catch(() => {});

  const onAbort = () => {
    aborted = true;
    try {
      ffmpeg.terminate();
    } catch {
      // Ignore terminate failures
    }
    rejectAbort?.(createAbortError('Engine initialization cancelled'));
  };

  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    await Promise.race([
      ffmpeg.load(
        mode === 'mt'
          ? {
              coreURL: bundle.coreURL,
              wasmURL: bundle.wasmURL,
              workerURL: bundle.workerURL,
            }
          : {
              coreURL: bundle.coreURL,
              wasmURL: bundle.wasmURL,
            },
        { signal },
      ),
      abortPromise,
    ]);

    if (aborted || signal?.aborted) {
      try {
        ffmpeg.terminate();
      } catch {
        // Ignore terminate failures
      }
      throw createAbortError('Engine initialization cancelled');
    }

    onProgress?.(100, `${label} ready`);
    return ffmpeg;
  } catch (error) {
    try {
      ffmpeg.terminate();
    } catch {
      // Ignore terminate failures
    }
    if (aborted || signal?.aborted || isAbortError(error)) {
      throw createAbortError('Engine initialization cancelled');
    }
    throw error;
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

async function tryLoadMode(
  mode: LoadedFfmpegMode,
  onProgress?: EngineProgressCallback,
  signal?: AbortSignal,
): Promise<FFmpeg> {
  const existingBundle = cachedBundles[mode];
  if (existingBundle) {
    try {
      return await initFfmpegWithBundle(existingBundle, mode, onProgress, signal);
    } catch (error) {
      if (isAbortError(error)) throw error;
      console.warn(`[FormatForge] Cached ${mode.toUpperCase()} bundle failed, re-fetching:`, error);
      revokeBundle(existingBundle);
      delete cachedBundles[mode];
    }
  }

  const sources = FFMPEG_CORE_SOURCES[mode];
  let lastError: unknown = null;

  for (let i = 0; i < sources.length; i += 1) {
    const baseUrl = sources[i];
    if (signal?.aborted) {
      throw createAbortError('Engine download cancelled');
    }

    if (i > 0) {
      onProgress?.(5, `Retrying ${mode.toUpperCase()} core from fallback CDN...`);
    }

    let bundle: CachedCoreBundle | null = null;
    try {
      bundle = await downloadBundleFromBaseUrl(baseUrl, mode, onProgress, signal);
      const ffmpeg = await initFfmpegWithBundle(bundle, mode, onProgress, signal);
      cachedBundles[mode] = bundle;
      return ffmpeg;
    } catch (error) {
      if (bundle && cachedBundles[mode] !== bundle) {
        revokeBundle(bundle);
      }
      if (isAbortError(error)) throw error;
      lastError = error;
      console.warn(`[FormatForge] Failed to load FFmpeg ${mode.toUpperCase()} from ${baseUrl}:`, error);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Failed to load FFmpeg ${mode.toUpperCase()} core from all CDNs`);
}

export async function ensureFfmpegLoaded(
  onProgress?: EngineProgressCallback,
  signal?: AbortSignal,
): Promise<{ ffmpeg: FFmpeg; mode: LoadedFfmpegMode }> {
  if (signal?.aborted) {
    throw createAbortError('Engine load cancelled');
  }

  if (ffmpegInstance && ffmpegInstance.loaded && runtimeMode !== 'unloaded') {
    onProgress?.(100, `FFmpeg WASM (${runtimeMode.toUpperCase()}) ready`);
    return { ffmpeg: ffmpegInstance, mode: runtimeMode };
  }

  if (loadPromise) {
    return loadPromise;
  }

  const promise = (async (): Promise<{ ffmpeg: FFmpeg; mode: LoadedFfmpegMode }> => {
    const preferMt = canUseMultiThread();

    if (preferMt) {
      onProgress?.(0, 'Loading FFmpeg WASM core (MT)...');
      try {
        const ffmpeg = await tryLoadMode('mt', onProgress, signal);
        ffmpegInstance = ffmpeg;
        runtimeMode = 'mt';
        return { ffmpeg, mode: 'mt' };
      } catch (error) {
        if (isAbortError(error)) throw error;
        console.warn('[FormatForge] Multi-threaded FFmpeg failed; falling back to single-threaded:', error);
        onProgress?.(0, 'MT unavailable, falling back to FFmpeg ST...');
      }
    } else {
      onProgress?.(0, 'Loading FFmpeg WASM core (ST)...');
    }

    const ffmpeg = await tryLoadMode('st', onProgress, signal);
    ffmpegInstance = ffmpeg;
    runtimeMode = 'st';
    return { ffmpeg, mode: 'st' };
  })();

  loadPromise = promise;

  try {
    return await promise;
  } finally {
    if (loadPromise === promise) {
      loadPromise = null;
    }
  }
}
