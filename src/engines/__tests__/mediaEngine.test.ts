import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultOptions } from '@/lib/formats';
import type { QueueItem } from '@/types/converter';

const mockFfmpegState = vi.hoisted(() => {
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  const instances: Array<{
    loaded: boolean;
    load: ReturnType<typeof vi.fn>;
    exec: ReturnType<typeof vi.fn>;
    writeFile: ReturnType<typeof vi.fn>;
    readFile: ReturnType<typeof vi.fn>;
    deleteFile: ReturnType<typeof vi.fn>;
    terminate: ReturnType<typeof vi.fn>;
  }> = [];

  return {
    listeners,
    instances,
    loadImpl: null as null | ((config: Record<string, unknown>) => Promise<boolean>),
    execImpl: null as null | ((args: string[]) => Promise<number>),
    readFileImpl: null as null | ((path: string) => Promise<Uint8Array | string>),
    reset() {
      listeners.clear();
      instances.length = 0;
      this.loadImpl = null;
      this.execImpl = null;
      this.readFileImpl = null;
    },
    emit(event: string, payload: unknown) {
      const set = listeners.get(event);
      if (!set) return;
      for (const cb of set) cb(payload);
    },
  };
});

vi.mock('@ffmpeg/ffmpeg', () => ({
  FFmpeg: class MockFFmpeg {
    loaded = false;
    load = vi.fn(async (config: Record<string, unknown>) => {
      const result = mockFfmpegState.loadImpl ? await mockFfmpegState.loadImpl(config) : true;
      this.loaded = true;
      return result;
    });
    exec = vi.fn(async (args: string[]) => {
      if (mockFfmpegState.execImpl) return mockFfmpegState.execImpl(args);
      return 0;
    });
    writeFile = vi.fn(async () => true);
    readFile = vi.fn(async (path: string) => {
      if (mockFfmpegState.readFileImpl) return mockFfmpegState.readFileImpl(path);
      return new Uint8Array([1, 2, 3, 4]);
    });
    deleteFile = vi.fn(async () => true);
    terminate = vi.fn(() => {
      this.loaded = false;
    });
    on(event: string, cb: (payload: unknown) => void) {
      let set = mockFfmpegState.listeners.get(event);
      if (!set) {
        set = new Set();
        mockFfmpegState.listeners.set(event, set);
      }
      set.add(cb);
    }
    off(event: string, cb: (payload: unknown) => void) {
      mockFfmpegState.listeners.get(event)?.delete(cb);
    }
    constructor() {
      mockFfmpegState.instances.push(this);
    }
  },
}));

import { resetFfmpeg, runExclusive } from '../ffmpegLoader';
import {
  buildFfmpegArgs,
  getFfmpegRuntimeMode,
  mediaEngine,
  parseTimeToSeconds,
  preloadFfmpeg,
} from '../mediaEngine';

function createQueueItem(overrides: Partial<QueueItem> = {}): QueueItem {
  const file = new File([new Uint8Array([10, 20, 30])], 'clip.mov', { type: 'video/quicktime' });
  return {
    id: 'item-1',
    file,
    name: file.name,
    size: file.size,
    category: 'video',
    sourceFormat: 'mov',
    targetFormat: 'mp4',
    status: 'queued',
    progress: 0,
    options: createDefaultOptions(),
    addedAt: Date.now(),
    ...overrides,
  };
}

describe('parseTimeToSeconds', () => {
  it('parses valid SS, MM:SS, HH:MM:SS, and fractional formats', () => {
    expect(parseTimeToSeconds('0')).toBe(0);
    expect(parseTimeToSeconds('5')).toBe(5);
    expect(parseTimeToSeconds('90')).toBe(90);
    expect(parseTimeToSeconds('12.5')).toBe(12.5);
    expect(parseTimeToSeconds('01:30')).toBe(90);
    expect(parseTimeToSeconds('02:05.25')).toBe(125.25);
    expect(parseTimeToSeconds('1:02:03')).toBe(3723);
    expect(parseTimeToSeconds('01:02:03.5')).toBe(3723.5);
    expect(parseTimeToSeconds('  00:15.75  ')).toBe(15.75);
  });

  it('returns null for empty or invalid timestamps', () => {
    expect(parseTimeToSeconds(undefined)).toBeNull();
    expect(parseTimeToSeconds('')).toBeNull();
    expect(parseTimeToSeconds('   ')).toBeNull();
    expect(parseTimeToSeconds('abc')).toBeNull();
    expect(parseTimeToSeconds('-5')).toBeNull();
    expect(parseTimeToSeconds('01:60')).toBeNull();
    expect(parseTimeToSeconds('01:02:75')).toBeNull();
    expect(parseTimeToSeconds('01:60:00')).toBeNull();
    expect(parseTimeToSeconds('1:2:3:4')).toBeNull();
    expect(parseTimeToSeconds('1::2')).toBeNull();
    expect(parseTimeToSeconds('12.')).toBeNull();
  });
});

describe('buildFfmpegArgs', () => {
  it('builds MP4 compression args with 720p scale, fps, mute, and trim', () => {
    const opts = createDefaultOptions();
    opts.video = {
      ...opts.video,
      crf: 28,
      resolution: '720p',
      fps: 30,
      muteAudio: true,
      trimStart: '00:05',
      trimEnd: '01:15.5',
    };

    const args = buildFfmpegArgs('in_1.mov', 'out_1.mp4', 'video', 'mp4', opts);

    expect(args).toEqual([
      '-i',
      'in_1.mov',
      '-ss',
      '5',
      '-to',
      '75.5',
      '-vf',
      "scale=-2:'trunc(min(720,ih)/2)*2',fps=30",
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '28',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      '-an',
      'out_1.mp4',
    ]);
  });

  it('includes AAC audio for unmuted MP4, MOV, MKV, and MPEG-4/MP3 for AVI', () => {
    const opts = createDefaultOptions();
    opts.video.crf = 23;

    const mp4 = buildFfmpegArgs('in.mov', 'out.mp4', 'video', 'mp4', opts);
    expect(mp4).toContain('aac');
    expect(mp4).toContain('192k');
    expect(mp4).not.toContain('-an');
    expect(mp4).not.toContain('-vf');

    const mov = buildFfmpegArgs('in.mp4', 'out.mov', 'video', 'mov', opts);
    expect(mov).toContain('libx264');
    expect(mov).toContain('aac');

    const mkv = buildFfmpegArgs('in.mp4', 'out.mkv', 'video', 'mkv', opts);
    expect(mkv).toContain('libx264');
    expect(mkv).toContain('aac');

    const avi = buildFfmpegArgs('in.mp4', 'out.avi', 'video', 'avi', opts);
    expect(avi).toContain('mpeg4');
    expect(avi).toContain('-q:v');
    expect(avi).toContain('libmp3lame');
  });

  it('builds WebM VP8 + Vorbis args', () => {
    const opts = createDefaultOptions();
    opts.video.crf = 30;
    opts.video.resolution = '480p';

    const args = buildFfmpegArgs('in.mp4', 'out.webm', 'video', 'webm', opts);

    expect(args).toEqual([
      '-i',
      'in.mp4',
      '-vf',
      "scale=-2:'trunc(min(480,ih)/2)*2'",
      '-c:v',
      'libvpx',
      '-crf',
      '30',
      '-b:v',
      '0',
      '-deadline',
      'realtime',
      '-cpu-used',
      '4',
      '-c:a',
      'libvorbis',
      'out.webm',
    ]);
  });

  it('builds GIF palettegen filtergraph args with loop 0', () => {
    const opts = createDefaultOptions();
    opts.video.gifFps = 15;
    opts.video.gifWidth = 640;
    opts.video.trimStart = '2';
    opts.video.trimEnd = '6.5';

    const args = buildFfmpegArgs('in.mp4', 'out.gif', 'video', 'gif', opts);

    expect(args).toEqual([
      '-i',
      'in.mp4',
      '-ss',
      '2',
      '-to',
      '6.5',
      '-vf',
      'fps=15,scale=640:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse',
      '-loop',
      '0',
      'out.gif',
    ]);
  });

  it('builds video->MP3 extraction args with bitrate, sampleRate, channels, and trim fallback', () => {
    const opts = createDefaultOptions();
    opts.audio = {
      bitrate: '256k',
      sampleRate: '44100',
      channels: '2',
    };
    opts.video.trimStart = '00:10';
    opts.video.trimEnd = '00:40';

    const args = buildFfmpegArgs('in.mp4', 'out.mp3', 'video', 'mp3', opts);

    expect(args).toEqual([
      '-i',
      'in.mp4',
      '-ss',
      '10',
      '-to',
      '40',
      '-vn',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '256k',
      '-ar',
      '44100',
      '-ac',
      '2',
      'out.mp3',
    ]);
  });

  it('builds audio conversion args for FLAC, WAV, OGG, M4A, and AAC', () => {
    const opts = createDefaultOptions();
    opts.audio = {
      bitrate: '320k',
      sampleRate: '48000',
      channels: '1',
      trimStart: '00:05',
      trimEnd: '00:25',
    };

    expect(buildFfmpegArgs('in.wav', 'out.flac', 'audio', 'flac', opts)).toEqual([
      '-i',
      'in.wav',
      '-ss',
      '5',
      '-to',
      '25',
      '-vn',
      '-c:a',
      'flac',
      '-ar',
      '48000',
      '-ac',
      '1',
      'out.flac',
    ]);

    expect(buildFfmpegArgs('in.mp3', 'out.wav', 'audio', 'wav', opts)).toEqual([
      '-i',
      'in.mp3',
      '-ss',
      '5',
      '-to',
      '25',
      '-vn',
      '-c:a',
      'pcm_s16le',
      '-ar',
      '48000',
      '-ac',
      '1',
      'out.wav',
    ]);

    expect(buildFfmpegArgs('in.wav', 'out.ogg', 'audio', 'ogg', opts)).toEqual([
      '-i',
      'in.wav',
      '-ss',
      '5',
      '-to',
      '25',
      '-vn',
      '-c:a',
      'libvorbis',
      '-b:a',
      '320k',
      '-ar',
      '48000',
      '-ac',
      '1',
      'out.ogg',
    ]);

    expect(buildFfmpegArgs('in.wav', 'out.m4a', 'audio', 'm4a', opts)).toEqual([
      '-i',
      'in.wav',
      '-ss',
      '5',
      '-to',
      '25',
      '-vn',
      '-c:a',
      'aac',
      '-b:a',
      '320k',
      '-movflags',
      '+faststart',
      '-ar',
      '48000',
      '-ac',
      '1',
      'out.m4a',
    ]);

    expect(buildFfmpegArgs('in.wav', 'out.aac', 'audio', 'aac', opts)).toEqual([
      '-i',
      'in.wav',
      '-ss',
      '5',
      '-to',
      '25',
      '-vn',
      '-c:a',
      'aac',
      '-b:a',
      '320k',
      '-ar',
      '48000',
      '-ac',
      '1',
      'out.aac',
    ]);
  });

  it('ignores invalid trimEnd <= trimStart and starts unloaded', () => {
    const opts = createDefaultOptions();
    opts.video.trimStart = '00:30';
    opts.video.trimEnd = '00:10';
    opts.video.resolution = '1080p';

    const args = buildFfmpegArgs('in.mp4', 'out.mp4', 'video', 'mp4', opts);
    expect(args).toContain('-ss');
    expect(args).not.toContain('-to');
    expect(args).toContain("scale=-2:'trunc(min(1080,ih)/2)*2'");
    expect(getFfmpegRuntimeMode()).toBe('unloaded');
  });

  it('builds video->AAC and video->OGG extraction args with bitrate, sampleRate, channels, and trim', () => {
    const opts = createDefaultOptions();
    opts.audio = {
      bitrate: '256k',
      sampleRate: '44100',
      channels: '2',
      streamCopy: false,
    };
    opts.video.trimStart = '00:03';
    opts.video.trimEnd = '00:18.5';

    expect(buildFfmpegArgs('in.mp4', 'out.aac', 'video', 'aac', opts)).toEqual([
      '-i',
      'in.mp4',
      '-ss',
      '3',
      '-to',
      '18.5',
      '-vn',
      '-c:a',
      'aac',
      '-b:a',
      '256k',
      '-ar',
      '44100',
      '-ac',
      '2',
      'out.aac',
    ]);

    expect(buildFfmpegArgs('in.mp4', 'out.ogg', 'video', 'ogg', opts)).toEqual([
      '-i',
      'in.mp4',
      '-ss',
      '3',
      '-to',
      '18.5',
      '-vn',
      '-c:a',
      'libvorbis',
      '-b:a',
      '256k',
      '-ar',
      '44100',
      '-ac',
      '2',
      'out.ogg',
    ]);
  });

  it('builds lossless stream-copy args for video->M4A, AAC, and OGG without re-encode audio flags', () => {
    const opts = createDefaultOptions();
    opts.audio = {
      bitrate: '320k',
      sampleRate: '48000',
      channels: '1',
      streamCopy: true,
      trimStart: '00:10',
      trimEnd: '00:40',
    };

    const m4aArgs = buildFfmpegArgs('in.mp4', 'out.m4a', 'video', 'm4a', opts);
    expect(m4aArgs).toEqual([
      '-i',
      'in.mp4',
      '-ss',
      '10',
      '-to',
      '40',
      '-vn',
      '-c:a',
      'copy',
      '-movflags',
      '+faststart',
      'out.m4a',
    ]);
    expect(m4aArgs).not.toContain('-b:a');
    expect(m4aArgs).not.toContain('-ar');
    expect(m4aArgs).not.toContain('-ac');

    const aacArgs = buildFfmpegArgs('in.mp4', 'out.aac', 'video', 'aac', opts);
    expect(aacArgs).toEqual([
      '-i',
      'in.mp4',
      '-ss',
      '10',
      '-to',
      '40',
      '-vn',
      '-c:a',
      'copy',
      'out.aac',
    ]);
    expect(aacArgs).not.toContain('-b:a');
    expect(aacArgs).not.toContain('-ar');
    expect(aacArgs).not.toContain('-ac');
    expect(aacArgs).not.toContain('-movflags');

    const oggArgs = buildFfmpegArgs('in.webm', 'out.ogg', 'video', 'ogg', opts);
    expect(oggArgs).toEqual([
      '-i',
      'in.webm',
      '-ss',
      '10',
      '-to',
      '40',
      '-vn',
      '-c:a',
      'copy',
      'out.ogg',
    ]);
    expect(oggArgs).not.toContain('-b:a');
    expect(oggArgs).not.toContain('-ar');
    expect(oggArgs).not.toContain('-ac');
  });

  it('builds video speed, rotate, flip, and poster frame args cleanly', () => {
    const opts = createDefaultOptions();
    opts.video.speed = 2;
    opts.video.rotate = 90;
    opts.video.flipH = true;

    const mp4Args = buildFfmpegArgs('in.mp4', 'out.mp4', 'video', 'mp4', opts);
    expect(mp4Args).toContain('-vf');
    expect(mp4Args[mp4Args.indexOf('-vf') + 1]).toContain('transpose=1');
    expect(mp4Args[mp4Args.indexOf('-vf') + 1]).toContain('hflip');
    expect(mp4Args[mp4Args.indexOf('-vf') + 1]).toContain('setpts=0.5*PTS');
    expect(mp4Args).toContain('-af');
    expect(mp4Args[mp4Args.indexOf('-af') + 1]).toBe('atempo=2');

    // Poster frame export
    const posterOpts = createDefaultOptions();
    posterOpts.video.trimStart = '00:05';
    const posterArgs = buildFfmpegArgs('in.mp4', 'out.jpg', 'video', 'jpg', posterOpts);
    expect(posterArgs).toEqual(['-i', 'in.mp4', '-ss', '5', '-vframes', '1', '-q:v', '2', 'out.jpg']);
  });

  it('builds audio volume, loudnorm, fade, and speed filter chain', () => {
    const opts = createDefaultOptions();
    opts.audio = {
      ...opts.audio,
      bitrate: '256k',
      volumePercent: 150,
      normalize: true,
      speed: 1.25,
      fadeInSec: 2,
      fadeOutSec: 3,
      streamCopy: false,
    };

    const args = buildFfmpegArgs('in.wav', 'out.mp3', 'audio', 'mp3', opts);
    expect(args).toContain('-af');
    expect(args[args.indexOf('-af') + 1]).toBe(
      'volume=1.5,loudnorm,atempo=1.25,afade=t=in:st=0:d=2,areverse,afade=t=in:st=0:d=3,areverse',
    );
  });

  it('throws on unsupported target formats', () => {
    const opts = createDefaultOptions();
    expect(() => buildFfmpegArgs('in.mp4', 'out.xyz', 'video', 'xyz', opts)).toThrow(
      /Unsupported video output format/,
    );
    expect(() => buildFfmpegArgs('in.mp3', 'out.xyz', 'audio', 'xyz', opts)).toThrow(
      /Unsupported audio output format/,
    );
    opts.audio.streamCopy = true;
    expect(() => buildFfmpegArgs('in.mp3', 'out.xyz', 'audio', 'xyz', opts)).toThrow(
      /Unsupported audio output format/,
    );
  });
});

describe('ffmpegLoader & mediaEngine.convert lifecycle', () => {
  const originalFetch = globalThis.fetch;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const originalCoi = Object.getOwnPropertyDescriptor(window, 'crossOriginIsolated');

  beforeEach(() => {
    mockFfmpegState.reset();
    resetFfmpeg({ revokeCache: true });

    let blobCounter = 0;
    URL.createObjectURL = vi.fn(() => `blob:mock-${++blobCounter}`);
    URL.revokeObjectURL = vi.fn();

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      return new Response(new Uint8Array([0, 1, 2, 3]), {
        status: 200,
        headers: {
          'content-length': '4',
          'content-type': url.endsWith('.wasm') ? 'application/wasm' : 'text/javascript',
        },
      });
    }) as typeof fetch;

    Object.defineProperty(window, 'crossOriginIsolated', {
      configurable: true,
      value: false,
    });
  });

  afterEach(() => {
    resetFfmpeg({ revokeCache: true });
    globalThis.fetch = originalFetch;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    if (originalCoi) {
      Object.defineProperty(window, 'crossOriginIsolated', originalCoi);
    }
    vi.restoreAllMocks();
  });

  it('serializes concurrent runExclusive calls even when an earlier task fails', async () => {
    const events: string[] = [];

    const p1 = runExclusive(async () => {
      events.push('start-1');
      await new Promise((r) => setTimeout(r, 10));
      events.push('fail-1');
      throw new Error('boom');
    });

    const p2 = runExclusive(async () => {
      events.push('start-2');
      events.push('end-2');
      return 'ok';
    });

    await expect(p1).rejects.toThrow('boom');
    await expect(p2).resolves.toBe('ok');
    expect(events).toEqual(['start-1', 'fail-1', 'start-2', 'end-2']);
  });

  it('falls back from jsDelivr to unpkg and from MT to ST automatically', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    Object.defineProperty(window, 'crossOriginIsolated', {
      configurable: true,
      value: true,
    });

    const requestedUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('@ffmpeg/core-mt')) {
        return new Response('nope', { status: 503 });
      }
      if (url.includes('cdn.jsdelivr.net/npm/@ffmpeg/core@')) {
        return new Response('not found', { status: 404 });
      }
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'content-length': '3' },
      });
    }) as typeof fetch;

    const progressUpdates: number[] = [];
    const mode = await preloadFfmpeg((pct) => progressUpdates.push(pct));

    expect(mode).toBe('st');
    expect(getFfmpegRuntimeMode()).toBe('st');
    expect(requestedUrls.some((u) => u.includes('core-mt'))).toBe(true);
    expect(requestedUrls.some((u) => u.includes('unpkg.com/@ffmpeg/core@0.12.6/dist/esm'))).toBe(true);
    expect(progressUpdates[progressUpdates.length - 1]).toBe(100);
  });

  it('converts media, clamps progress, cleans up virtual FS, and reports stderr on failure', async () => {
    const progress: number[] = [];
    mockFfmpegState.execImpl = async () => {
      mockFfmpegState.emit('log', { type: 'stderr', message: 'frame=12 ok' });
      mockFfmpegState.emit('progress', { progress: 1.4, time: 1000 });
      mockFfmpegState.emit('progress', { progress: -0.2, time: 0 });
      mockFfmpegState.emit('progress', { progress: 0.45, time: 500 });
      return 0;
    };

    const result = await mediaEngine.convert(createQueueItem(), (pct) => progress.push(pct));
    const instance = mockFfmpegState.instances[0];

    expect(result.fileName).toBe('clip.mp4');
    expect(result.mimeType).toBe('video/mp4');
    expect(result.size).toBe(4);
    expect(result.metadata?.engine).toBe('FFmpeg WASM (ST)');
    expect(progress).toContain(99);
    expect(progress).toContain(0);
    expect(progress).toContain(45);
    expect(progress[progress.length - 1]).toBe(100);
    expect(instance.deleteFile).toHaveBeenCalledTimes(2);
    expect(mockFfmpegState.listeners.get('log')?.size ?? 0).toBe(0);
    expect(mockFfmpegState.listeners.get('progress')?.size ?? 0).toBe(0);

    // Non-zero exit includes captured log lines and still removes temp input file
    mockFfmpegState.execImpl = async () => {
      mockFfmpegState.emit('log', { type: 'stderr', message: 'Invalid data found when processing input' });
      return 1;
    };
    await expect(mediaEngine.convert(createQueueItem(), () => {})).rejects.toThrow(
      /Invalid data found when processing input/,
    );
    expect(instance.deleteFile).toHaveBeenCalledTimes(3);
  });

  it('terminates and resets FFmpeg when aborted mid-conversion', async () => {
    const controller = new AbortController();
    mockFfmpegState.execImpl = async () => {
      controller.abort();
      return new Promise<number>(() => {});
    };

    await expect(
      mediaEngine.convert(createQueueItem(), () => {}, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });

    expect(mockFfmpegState.instances[0].terminate).toHaveBeenCalledTimes(1);
    expect(getFfmpegRuntimeMode()).toBe('unloaded');
  });

  it('returns stream-copy audioMode and calls exec once when stream copy succeeds', async () => {
    const opts = createDefaultOptions();
    opts.audio.streamCopy = true;
    const item = createQueueItem({ targetFormat: 'm4a', options: opts });

    const execCalls: string[][] = [];
    mockFfmpegState.execImpl = async (args) => {
      execCalls.push(args);
      return 0;
    };

    const result = await mediaEngine.convert(item, () => {});
    const instance = mockFfmpegState.instances[0];

    expect(result.fileName).toBe('clip.m4a');
    expect(result.metadata?.audioMode).toBe('stream-copy');
    expect(execCalls).toHaveLength(1);
    expect(execCalls[0]).toContain('-c:a');
    expect(execCalls[0]).toContain('copy');
    expect(execCalls[0]).toContain('-movflags');
    expect(instance.readFile).toHaveBeenCalledTimes(1);
    expect(instance.deleteFile).toHaveBeenCalledTimes(2);
  });

  it('falls back to transcoding when stream copy exits non-zero and reports stream-copy-fallback', async () => {
    const opts = createDefaultOptions();
    opts.audio = {
      bitrate: '256k',
      sampleRate: '44100',
      channels: '2',
      streamCopy: true,
    };
    const item = createQueueItem({ targetFormat: 'aac', options: opts });

    const execCalls: string[][] = [];
    mockFfmpegState.execImpl = async (args) => {
      execCalls.push(args);
      if (execCalls.length === 1) {
        mockFfmpegState.emit('log', {
          type: 'stderr',
          message: 'Could not write header for output file #0',
        });
        return 1;
      }
      return 0;
    };

    const messages: string[] = [];
    const result = await mediaEngine.convert(item, (_pct, msg) => {
      if (msg) messages.push(msg);
    });
    const instance = mockFfmpegState.instances[0];

    expect(result.fileName).toBe('clip.aac');
    expect(result.metadata?.audioMode).toBe('stream-copy-fallback');
    expect(execCalls).toHaveLength(2);
    expect(execCalls[0]).toContain('copy');
    expect(execCalls[1]).toContain('aac');
    expect(execCalls[1]).toContain('-b:a');
    expect(execCalls[1]).toContain('256k');
    expect(execCalls[1]).not.toContain('copy');
    expect(messages.some((m) => m.includes('Container mismatch'))).toBe(true);
    // Deletes partial output after failed stream copy, then deletes input & final output
    expect(instance.deleteFile).toHaveBeenCalledTimes(3);
  });

  it('sets audioMode to transcode when streamCopy is disabled for audio output', async () => {
    const opts = createDefaultOptions();
    opts.audio.streamCopy = false;
    const item = createQueueItem({ targetFormat: 'ogg', options: opts });

    const result = await mediaEngine.convert(item, () => {});
    expect(result.fileName).toBe('clip.ogg');
    expect(result.metadata?.audioMode).toBe('transcode');
  });

  it('falls back to transcoding when stream copy exits 0 with an empty output file', async () => {
    const opts = createDefaultOptions();
    opts.audio.streamCopy = true;
    const item = createQueueItem({ targetFormat: 'm4a', options: opts });

    let execCount = 0;
    mockFfmpegState.execImpl = async () => {
      execCount += 1;
      return 0;
    };
    let readCount = 0;
    mockFfmpegState.readFileImpl = async () => {
      readCount += 1;
      return readCount === 1 ? new Uint8Array(0) : new Uint8Array([5, 6, 7]);
    };

    const result = await mediaEngine.convert(item, () => {});
    expect(execCount).toBe(2);
    expect(readCount).toBe(2);
    expect(result.size).toBe(3);
    expect(result.metadata?.audioMode).toBe('stream-copy-fallback');
  });
});
