import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Wrench,
  Binary,
  ShieldCheck,
  Archive,
  Palette,
  UploadCloud,
  Copy,
  Check,
  Download,
  FileText,
  FolderOpen,
  Trash2,
  CheckCircle2,
  XCircle,
  Loader2,
  Eye,
} from 'lucide-react';
import { useI18n, formatMessage } from '@/i18n';
import { blobToDataUrl, downloadBlob, formatBytes } from '@/lib/fileUtils';
import { computeAllHashes, type HashBundle } from '@/lib/cryptoHash';
import {
  extractPaletteFromImageUrl,
  hexToRgb,
  normalizeHex,
  rgbToHsl,
  rgbToOklch,
  wcagContrastRatio,
  type SwatchEntry,
} from '@/lib/colorUtils';

type ToolTab = 'base64' | 'hash' | 'zip' | 'color';

/* -------------------- 1. Base64 & Data URI Studio -------------------- */
function Base64Tool() {
  const { t } = useI18n();
  const [mode, setMode] = useState<'encode' | 'decode'>('encode');
  const [plainText, setPlainText] = useState('FormatForge Studio — 100% Client-Side');
  const [fileInfo, setFileInfo] = useState<{ name: string; mime: string; size: number; dataUrl: string } | null>(null);
  const [snippetTab, setSnippetTab] = useState<'raw' | 'uri' | 'css' | 'html'>('uri');
  const [decodeInput, setDecodeInput] = useState('');
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const encodedValues = useMemo(() => {
    if (fileInfo) {
      const commaIdx = fileInfo.dataUrl.indexOf(',');
      const raw = commaIdx >= 0 ? fileInfo.dataUrl.slice(commaIdx + 1) : fileInfo.dataUrl;
      return {
        raw,
        uri: fileInfo.dataUrl,
        css: `background-image: url('${fileInfo.dataUrl}');`,
        html: `<img src="${fileInfo.dataUrl}" alt="${fileInfo.name}" />`,
      };
    }
    try {
      const bytes = new TextEncoder().encode(plainText);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
      const raw = btoa(bin);
      const uri = `data:text/plain;charset=utf-8;base64,${raw}`;
      return {
        raw,
        uri,
        css: `/* Base64 Text (${bytes.length} B) */\nurl('${uri}')`,
        html: `<a href="${uri}" download="text.txt">Download</a>`,
      };
    } catch {
      return { raw: '', uri: '', css: '', html: '' };
    }
  }, [fileInfo, plainText]);

  const activeOutput = encodedValues[snippetTab];

  const handleFilePick = async (file: File) => {
    const dataUrl = await blobToDataUrl(file);
    setFileInfo({
      name: file.name,
      mime: file.type || 'application/octet-stream',
      size: file.size,
      dataUrl,
    });
  };

  const handleCopy = async () => {
    if (!activeOutput) return;
    try {
      await navigator.clipboard.writeText(activeOutput);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore
    }
  };

  const decodedPreview = useMemo(() => {
    const trimmed = decodeInput.trim();
    if (!trimmed) {
      setDecodeError(null);
      return null;
    }
    try {
      let mime = 'application/octet-stream';
      let b64 = trimmed;
      const uriMatch = trimmed.match(/^data:([^;]+);base64,([\s\S]+)$/);
      if (uriMatch) {
        mime = uriMatch[1];
        b64 = uriMatch[2];
      }
      b64 = b64.replace(/\s+/g, '');
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: mime });
      let textPreview: string | null = null;
      if (mime.startsWith('text/') || mime === 'application/json' || mime === 'application/octet-stream') {
        try {
          const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
          if (!/[\x00-\x08\x0e-\x1f]/.test(decoded)) {
            textPreview = decoded;
          }
        } catch {
          // Binary content
        }
      }
      setDecodeError(null);
      return {
        mime,
        size: bytes.length,
        blob,
        isImage: mime.startsWith('image/'),
        dataUrl: mime.startsWith('image/') ? `data:${mime};base64,${b64}` : null,
        textPreview,
      };
    } catch {
      setDecodeError(t.toolbox.base64.invalidBase64);
      return null;
    }
  }, [decodeInput, t.toolbox.base64.invalidBase64]);

  const handleDownloadDecoded = () => {
    if (!decodedPreview) return;
    const ext = decodedPreview.mime.split('/')[1]?.split('+')[0]?.replace('jpeg', 'jpg') || 'bin';
    downloadBlob(decodedPreview.blob, `decoded-${Date.now()}.${ext}`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">{t.toolbox.base64.title}</h2>
          <p className="text-xs text-[var(--text-muted)]">{t.toolbox.base64.desc}</p>
        </div>
        <div className="flex rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5">
          <button
            type="button"
            onClick={() => setMode('encode')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'encode' ? 'accent-btn' : 'text-[var(--text-secondary)]'
            }`}
          >
            {t.toolbox.base64.encodeTab}
          </button>
          <button
            type="button"
            onClick={() => setMode('decode')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'decode' ? 'accent-btn' : 'text-[var(--text-secondary)]'
            }`}
          >
            {t.toolbox.base64.decodeTab}
          </button>
        </div>
      </div>

      {mode === 'encode' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFilePick(f);
                e.target.value = '';
              }}
            />
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) void handleFilePick(f);
              }}
              onClick={() => fileRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/60 px-4 py-6 text-center transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/40"
            >
              <UploadCloud className="mb-2 h-6 w-6 text-[var(--accent-text)]" />
              <p className="text-xs font-medium text-[var(--text-primary)]">{t.toolbox.base64.fileToBase64}</p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">{t.toolbox.base64.dropAnyFile}</p>
            </div>

            {fileInfo ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 p-3">
                <div className="flex min-w-0 items-center gap-3">
                  {fileInfo.mime.startsWith('image/') && (
                    <img
                      src={fileInfo.dataUrl}
                      alt={fileInfo.name}
                      className="h-11 w-11 shrink-0 rounded-lg border border-[var(--border-default)] object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[var(--text-primary)]">{fileInfo.name}</p>
                    <p className="font-mono text-[10px] text-[var(--text-muted)]">
                      {fileInfo.mime} · {formatBytes(fileInfo.size)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setFileInfo(null)}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-rose-500/12 hover:text-rose-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <textarea
                value={plainText}
                onChange={(e) => setPlainText(e.target.value)}
                rows={7}
                className="focus-ring w-full resize-none rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 font-mono text-xs text-[var(--text-primary)]"
              />
            )}
          </div>

          <div className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5">
              <div className="flex items-center gap-1">
                {(
                  [
                    ['raw', t.toolbox.base64.plainBase64],
                    ['uri', t.toolbox.base64.dataUri],
                    ['css', t.toolbox.base64.cssUrl],
                    ['html', t.toolbox.base64.htmlImg],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSnippetTab(k)}
                    className={`rounded-md px-2 py-1 text-[10px] font-medium transition-colors ${
                      snippetTab === k
                        ? 'accent-pill-active border'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="focus-ring inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                {copied ? t.scratchpad.copied : t.scratchpad.copy}
              </button>
            </div>
            <textarea
              readOnly
              value={activeOutput}
              rows={10}
              className="flex-1 resize-none bg-transparent p-3 font-mono text-[11.5px] leading-relaxed text-[var(--text-primary)] focus:outline-none"
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <textarea
            value={decodeInput}
            onChange={(e) => setDecodeInput(e.target.value)}
            placeholder={t.toolbox.base64.decodePlaceholder}
            rows={10}
            className="focus-ring resize-none rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 font-mono text-xs text-[var(--text-primary)]"
          />
          <div className="flex flex-col justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
            {decodeError ? (
              <p className="text-xs text-rose-500">{decodeError}</p>
            ) : decodedPreview ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-[var(--accent-text)]">{decodedPreview.mime}</span>
                  <span className="tabular-nums font-mono text-[var(--text-muted)]">
                    {formatBytes(decodedPreview.size)}
                  </span>
                </div>
                {decodedPreview.isImage && decodedPreview.dataUrl ? (
                  <img
                    src={decodedPreview.dataUrl}
                    alt="Decoded"
                    className="max-h-52 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] object-contain p-2"
                  />
                ) : decodedPreview.textPreview !== null ? (
                  <pre className="max-h-52 overflow-auto rounded-lg bg-[var(--bg-subtle)] p-3 font-mono text-xs text-[var(--text-primary)]">
                    {decodedPreview.textPreview}
                  </pre>
                ) : null}
                <button
                  type="button"
                  onClick={handleDownloadDecoded}
                  className="focus-ring accent-btn inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-medium"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t.toolbox.base64.decodeDownload}
                </button>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">{t.scratchpad.outputPlaceholder}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------- 2. File Hash & Integrity Verifier -------------------- */
function HashTool() {
  const { t } = useI18n();
  const [textInput, setTextInput] = useState('FormatForge Studio');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [hashes, setHashes] = useState<HashBundle | null>(null);
  const [computing, setComputing] = useState(false);
  const [expected, setExpected] = useState('');
  const [copiedAlgo, setCopiedAlgo] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setComputing(true);
      try {
        const bytes = selectedFile
          ? new Uint8Array(await selectedFile.arrayBuffer())
          : new TextEncoder().encode(textInput);
        const res = await computeAllHashes(bytes);
        if (!cancelled) setHashes(res);
      } finally {
        if (!cancelled) setComputing(false);
      }
    };
    const timer = window.setTimeout(() => void run(), selectedFile ? 10 : 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [selectedFile, textInput]);

  const compareResult = useMemo(() => {
    const clean = expected.trim().toLowerCase();
    if (!clean || !hashes) return null;
    if (clean === hashes.md5) return { match: true, algo: 'MD5' };
    if (clean === hashes.sha1) return { match: true, algo: 'SHA-1' };
    if (clean === hashes.sha256) return { match: true, algo: 'SHA-256' };
    if (clean === hashes.sha512) return { match: true, algo: 'SHA-512' };
    return { match: false, algo: null };
  }, [expected, hashes]);

  const copyHash = async (algo: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedAlgo(algo);
      window.setTimeout(() => setCopiedAlgo(null), 1500);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">{t.toolbox.hash.title}</h2>
        <p className="text-xs text-[var(--text-muted)]">{t.toolbox.hash.desc}</p>
      </div>

      <input
        ref={fileRef}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) setSelectedFile(f);
          e.target.value = '';
        }}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-5">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) setSelectedFile(f);
            }}
            onClick={() => fileRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/60 px-4 py-5 text-center transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/40"
          >
            <UploadCloud className="mb-1.5 h-6 w-6 text-[var(--accent-text)]" />
            <p className="text-xs font-medium text-[var(--text-primary)]">{t.toolbox.hash.dropFileOrType}</p>
          </div>

          {selectedFile ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/45 p-3">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-[var(--text-primary)]">{selectedFile.name}</p>
                <p className="font-mono text-[10px] text-[var(--text-muted)]">{formatBytes(selectedFile.size)}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFile(null)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-rose-500/12 hover:text-rose-500"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <textarea
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={t.toolbox.hash.textPlaceholder}
              rows={4}
              className="focus-ring w-full resize-none rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 font-mono text-xs text-[var(--text-primary)]"
            />
          )}

          {/* Compare Expected Hash */}
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
              {t.toolbox.hash.compareLabel}
            </label>
            <input
              type="text"
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
              placeholder={t.toolbox.hash.comparePlaceholder}
              className="focus-ring h-9 w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 font-mono text-xs text-[var(--text-primary)]"
            />
            {compareResult && (
              <div
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                  compareResult.match
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                }`}
              >
                {compareResult.match ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      {t.toolbox.hash.match} ({compareResult.algo})
                    </span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-4 w-4 shrink-0" />
                    <span>{t.toolbox.hash.mismatch}</span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Digest cards */}
        <div className="space-y-2.5 lg:col-span-7">
          {computing && (
            <div className="flex items-center gap-2 text-xs text-[var(--accent-text)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{t.toolbox.hash.computing}</span>
            </div>
          )}
          {(
            [
              ['MD5', hashes?.md5],
              ['SHA-1', hashes?.sha1],
              ['SHA-256', hashes?.sha256],
              ['SHA-512', hashes?.sha512],
            ] as const
          ).map(([algo, val]) => {
            const matched = compareResult?.match && compareResult.algo === algo;
            return (
              <div
                key={algo}
                className={`rounded-xl border p-3 transition-colors ${
                  matched
                    ? 'border-emerald-500/45 bg-emerald-500/10'
                    : 'border-[var(--border-default)] bg-[var(--bg-canvas)]/70'
                }`}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span className="font-mono text-[11px] font-bold text-[var(--accent-text)]">{algo}</span>
                  <button
                    type="button"
                    disabled={!val}
                    onClick={() => val && void copyHash(algo, val)}
                    className="focus-ring inline-flex items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
                  >
                    {copiedAlgo === algo ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                    {copiedAlgo === algo ? t.scratchpad.copied : t.scratchpad.copy}
                  </button>
                </div>
                <p className="break-all font-mono text-[11.5px] leading-relaxed text-[var(--text-primary)] select-all">
                  {val || '—'}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* -------------------- 3. ZIP Explorer & Packer -------------------- */
interface ZipEntryInfo {
  name: string;
  size: number;
  isDir: boolean;
  extract: () => Promise<Blob>;
}

function ZipTool() {
  const { t } = useI18n();
  const [mode, setMode] = useState<'inspect' | 'pack'>('inspect');
  const [archiveTitle, setArchiveTitle] = useState('');
  const [entries, setEntries] = useState<ZipEntryInfo[]>([]);
  const [previewContent, setPreviewContent] = useState<{ name: string; text?: string; imageUrl?: string } | null>(null);
  const [packFiles, setPackFiles] = useState<File[]>([]);
  const [packName, setPackName] = useState('formatforge-archive.zip');
  const [busy, setBusy] = useState(false);
  const inspectRef = useRef<HTMLInputElement | null>(null);
  const packRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewContent?.imageUrl) URL.revokeObjectURL(previewContent.imageUrl);
    };
  }, [previewContent]);

  const handleInspectZip = async (file: File) => {
    setBusy(true);
    setPreviewContent(null);
    try {
      const { default: JSZip } = await import('jszip');
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const list: ZipEntryInfo[] = [];
      zip.forEach((relativePath, entry) => {
        if (entry.dir) return;
        const rawData = entry as unknown as { _data?: { uncompressedSize?: number } };
        list.push({
          name: relativePath,
          size: rawData._data?.uncompressedSize ?? 0,
          isDir: entry.dir,
          extract: () => entry.async('blob'),
        });
      });
      setArchiveTitle(file.name);
      setEntries(list);
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewEntry = async (entry: ZipEntryInfo) => {
    if (previewContent?.imageUrl) URL.revokeObjectURL(previewContent.imageUrl);
    const blob = await entry.extract();
    if (/\.(png|jpe?g|webp|gif|svg)$/i.test(entry.name)) {
      setPreviewContent({ name: entry.name, imageUrl: URL.createObjectURL(blob) });
    } else if (/\.(txt|json|ya?ml|toml|csv|xml|md|html?|css|js|ts|log|ini)$/i.test(entry.name)) {
      const text = (await blob.text()).slice(0, 30_000);
      setPreviewContent({ name: entry.name, text });
    } else {
      downloadBlob(blob, entry.name.split('/').pop() || entry.name);
    }
  };

  const handleCreateZip = async () => {
    if (packFiles.length === 0) return;
    setBusy(true);
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      for (const f of packFiles) {
        zip.file(f.name, f);
      }
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const outName = packName.trim().endsWith('.zip') ? packName.trim() : `${packName.trim() || 'archive'}.zip`;
      downloadBlob(blob, outName);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">{t.toolbox.zip.title}</h2>
          <p className="text-xs text-[var(--text-muted)]">{t.toolbox.zip.desc}</p>
        </div>
        <div className="flex rounded-xl border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5">
          <button
            type="button"
            onClick={() => setMode('inspect')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'inspect' ? 'accent-btn' : 'text-[var(--text-secondary)]'
            }`}
          >
            {t.toolbox.zip.inspectMode}
          </button>
          <button
            type="button"
            onClick={() => setMode('pack')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'pack' ? 'accent-btn' : 'text-[var(--text-secondary)]'
            }`}
          >
            {t.toolbox.zip.packMode}
          </button>
        </div>
      </div>

      {mode === 'inspect' ? (
        <div className="space-y-3">
          <input
            ref={inspectRef}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleInspectZip(f);
              e.target.value = '';
            }}
          />
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) void handleInspectZip(f);
            }}
            onClick={() => inspectRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/60 px-4 py-6 text-center transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/40"
          >
            <Archive className="mb-1.5 h-6 w-6 text-[var(--accent-text)]" />
            <p className="text-xs font-medium text-[var(--text-primary)]">{t.toolbox.zip.dropZip}</p>
            {archiveTitle && (
              <p className="mt-1 font-mono text-[11px] text-[var(--accent-text)]">
                {archiveTitle} · {formatMessage(t.toolbox.zip.entriesCount, { count: entries.length })}
              </p>
            )}
          </div>

          {entries.length > 0 && (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className="max-h-72 overflow-y-auto rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] divide-y divide-[var(--border-subtle)]">
                {entries.map((entry) => (
                  <div key={entry.name} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                      <span className="truncate font-mono text-[11.5px] text-[var(--text-primary)]">{entry.name}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {entry.size > 0 && (
                        <span className="tabular-nums font-mono text-[10px] text-[var(--text-muted)]">
                          {formatBytes(entry.size)}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void handlePreviewEntry(entry)}
                        title={t.queue.preview}
                        className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const blob = await entry.extract();
                          downloadBlob(blob, entry.name.split('/').pop() || entry.name);
                        }}
                        title={t.toolbox.zip.extractFile}
                        className="rounded p-1 text-emerald-600 hover:bg-emerald-500/12 dark:text-emerald-400"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex max-h-72 flex-col overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]">
                <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1.5 font-mono text-[11px] text-[var(--text-secondary)]">
                  {previewContent?.name ?? t.queue.preview}
                </div>
                <div className="flex-1 overflow-auto p-3">
                  {previewContent?.imageUrl ? (
                    <img src={previewContent.imageUrl} alt={previewContent.name} className="mx-auto max-h-56 object-contain" />
                  ) : previewContent?.text ? (
                    <pre className="font-mono text-[11px] leading-relaxed text-[var(--text-primary)]">{previewContent.text}</pre>
                  ) : (
                    <p className="text-xs text-[var(--text-muted)]">{t.scratchpad.outputPlaceholder}</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <input
            ref={packRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) setPackFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
              e.target.value = '';
            }}
          />
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files) setPackFiles((prev) => [...prev, ...Array.from(e.dataTransfer.files)]);
            }}
            onClick={() => packRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/60 px-4 py-6 text-center transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/40"
          >
            <FolderOpen className="mb-1.5 h-6 w-6 text-[var(--accent-text)]" />
            <p className="text-xs font-medium text-[var(--text-primary)]">{t.toolbox.zip.dropToPack}</p>
          </div>

          {packFiles.length > 0 && (
            <div className="space-y-3">
              <div className="max-h-48 overflow-y-auto rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] divide-y divide-[var(--border-subtle)]">
                {packFiles.map((f, idx) => (
                  <div key={`${f.name}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <span className="truncate font-mono text-[11.5px] text-[var(--text-primary)]">{f.name}</span>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="tabular-nums font-mono text-[10px] text-[var(--text-muted)]">
                        {formatBytes(f.size)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPackFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded p-1 text-[var(--text-muted)] hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <label className="text-xs text-[var(--text-secondary)]">{t.toolbox.zip.archiveName}:</label>
                  <input
                    type="text"
                    value={packName}
                    onChange={(e) => setPackName(e.target.value)}
                    className="focus-ring h-8 w-52 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 font-mono text-xs text-[var(--text-primary)]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPackFiles([])}
                    className="focus-ring h-8 rounded-lg border border-[var(--border-default)] px-3 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {t.toolbox.zip.clearList}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCreateZip()}
                    className="focus-ring accent-btn inline-flex h-8 items-center gap-1.5 rounded-lg px-4 text-xs font-medium"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />}
                    {t.toolbox.zip.createZip}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* -------------------- 4. Color & Image Palette Studio -------------------- */
function ColorTool() {
  const { t } = useI18n();
  const [hex, setHex] = useState('#6366f1');
  const [bgHex, setBgHex] = useState('#09090b');
  const [palette, setPalette] = useState<SwatchEntry[]>([]);
  const [sampleImgUrl, setSampleImgUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const imgRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (sampleImgUrl) URL.revokeObjectURL(sampleImgUrl);
    };
  }, [sampleImgUrl]);

  const parsedRgb = useMemo(() => hexToRgb(hex) ?? { r: 99, g: 102, b: 241 }, [hex]);
  const parsedBgRgb = useMemo(() => hexToRgb(bgHex) ?? { r: 9, g: 9, b: 11 }, [bgHex]);
  const hsl = useMemo(() => rgbToHsl(parsedRgb), [parsedRgb]);
  const oklch = useMemo(() => rgbToOklch(parsedRgb), [parsedRgb]);
  const ratio = useMemo(() => wcagContrastRatio(parsedRgb, parsedBgRgb), [parsedRgb, parsedBgRgb]);

  const formattedCodes = [
    { key: 'HEX', value: (normalizeHex(hex) ?? '#6366f1').toUpperCase() },
    { key: 'RGB', value: `rgb(${parsedRgb.r}, ${parsedRgb.g}, ${parsedRgb.b})` },
    { key: 'HSL', value: `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)` },
    { key: 'OKLCH', value: `oklch(${oklch.l}% ${oklch.c} ${oklch.h})` },
  ];

  const handleImageFile = async (file: File) => {
    if (sampleImgUrl) URL.revokeObjectURL(sampleImgUrl);
    const url = URL.createObjectURL(file);
    setSampleImgUrl(url);
    const extracted = await extractPaletteFromImageUrl(url, 6);
    setPalette(extracted);
    if (extracted[0]) setHex(extracted[0].hex);
  };

  const copyText = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">{t.toolbox.color.title}</h2>
        <p className="text-xs text-[var(--text-muted)]">{t.toolbox.color.desc}</p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Color Picker + Space Cards */}
        <div className="space-y-3 lg:col-span-6">
          <div className="flex items-center gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
            <input
              type="color"
              value={normalizeHex(hex) ?? '#6366f1'}
              onChange={(e) => setHex(e.target.value)}
              className="h-12 w-14 cursor-pointer rounded-lg border border-[var(--border-default)] bg-transparent p-0.5"
            />
            <div className="min-w-0 flex-1">
              <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                {t.toolbox.color.pickOrType}
              </label>
              <input
                type="text"
                value={hex}
                onChange={(e) => setHex(e.target.value)}
                className="focus-ring h-8 w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 font-mono text-xs uppercase text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {formattedCodes.map((entry) => (
              <button
                key={entry.key}
                type="button"
                onClick={() => void copyText(entry.key, entry.value)}
                className="focus-ring group rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 text-left transition-colors hover:border-[var(--accent-border)]"
              >
                <div className="flex items-center justify-between text-[10px] font-semibold text-[var(--text-muted)]">
                  <span>{entry.key}</span>
                  {copiedKey === entry.key ? (
                    <Check className="h-3 w-3 text-emerald-500" />
                  ) : (
                    <Copy className="h-3 w-3 opacity-50 group-hover:opacity-100" />
                  )}
                </div>
                <div className="mt-1 truncate font-mono text-xs font-medium text-[var(--text-primary)]">
                  {entry.value}
                </div>
              </button>
            ))}
          </div>

          {/* WCAG Contrast Checker */}
          <div className="space-y-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                {t.toolbox.color.contrastChecker}
              </span>
              <span className="tabular-nums font-mono text-sm font-bold text-[var(--accent-text)]">
                {ratio.toFixed(2)}:1
              </span>
            </div>

            <div
              className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-4 py-3"
              style={{ backgroundColor: normalizeHex(bgHex) ?? '#09090b', color: normalizeHex(hex) ?? '#6366f1' }}
            >
              <span className="text-base font-bold">FormatForge Aa</span>
              <span className="text-xs opacity-90">100% Local Studio</span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="text-[var(--text-muted)]">{t.toolbox.color.background}:</span>
                <input
                  type="color"
                  value={normalizeHex(bgHex) ?? '#09090b'}
                  onChange={(e) => setBgHex(e.target.value)}
                  className="h-6 w-8 cursor-pointer rounded border border-[var(--border-default)] bg-transparent"
                />
                <span className="font-mono text-[var(--text-secondary)]">{bgHex.toUpperCase()}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    ratio >= 4.5
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                      : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                  }`}
                >
                  AA {ratio >= 4.5 ? t.toolbox.color.pass : t.toolbox.color.fail}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    ratio >= 7
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                      : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                  }`}
                >
                  AAA {ratio >= 7 ? t.toolbox.color.pass : t.toolbox.color.fail}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Image Dominant Palette Extractor */}
        <div className="space-y-3 lg:col-span-6">
          <input
            ref={imgRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImageFile(f);
              e.target.value = '';
            }}
          />
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f && f.type.startsWith('image/')) void handleImageFile(f);
            }}
            onClick={() => imgRef.current?.click()}
            className="flex min-h-[168px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/60 p-4 text-center transition-colors hover:border-[var(--accent)]"
          >
            {sampleImgUrl ? (
              <img src={sampleImgUrl} alt="Sample" className="max-h-44 rounded-lg object-contain" />
            ) : (
              <>
                <Palette className="mb-2 h-6 w-6 text-[var(--accent-text)]" />
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  {t.toolbox.color.dropImagePalette}
                </p>
              </>
            )}
          </div>

          {palette.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                {t.toolbox.color.dominantPalette}
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {palette.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    onClick={() => {
                      setHex(sw.hex);
                      void copyText(sw.hex, sw.hex.toUpperCase());
                    }}
                    className="focus-ring flex items-center gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2 text-left transition-transform hover:-translate-y-0.5"
                  >
                    <span
                      className="h-8 w-8 shrink-0 rounded-lg border border-black/15 shadow-xs"
                      style={{ backgroundColor: sw.hex }}
                    />
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                        {copiedKey === sw.hex ? t.scratchpad.copied : sw.hex.toUpperCase()}
                      </div>
                      <div className="font-mono text-[10px] text-[var(--text-muted)]">{sw.ratio}%</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* -------------------- Toolbox Container -------------------- */
export function ToolboxView() {
  const { t } = useI18n();
  const [activeTool, setActiveTool] = useState<ToolTab>('base64');

  const toolTabs: Array<{ id: ToolTab; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'base64', label: t.toolbox.tabs.base64, Icon: Binary },
    { id: 'hash', label: t.toolbox.tabs.hash, Icon: ShieldCheck },
    { id: 'zip', label: t.toolbox.tabs.zip, Icon: Archive },
    { id: 'color', label: t.toolbox.tabs.color, Icon: Palette },
  ];

  return (
    <section className="animate-ff-fade-in space-y-4">
      {/* Header Banner */}
      <div className="surface-studio flex flex-col justify-between gap-3 rounded-2xl p-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]">
            <Wrench className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              {t.toolbox.title}
            </h1>
            <p className="text-xs text-[var(--text-muted)]">{t.toolbox.subtitle}</p>
          </div>
        </div>
      </div>

      {/* Tool Selector Grid */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {toolTabs.map(({ id, label, Icon }) => {
          const active = activeTool === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTool(id)}
              className={`focus-ring surface-studio flex items-center gap-2.5 rounded-xl px-3.5 py-3 text-left transition-all ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                  active
                    ? 'border-[var(--accent-border)] bg-[var(--bg-surface)] text-[var(--accent-text)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className="truncate text-xs font-semibold">{label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Tool Workspace */}
      <div className="surface-studio rounded-2xl p-5">
        {activeTool === 'base64' && <Base64Tool />}
        {activeTool === 'hash' && <HashTool />}
        {activeTool === 'zip' && <ZipTool />}
        {activeTool === 'color' && <ColorTool />}
      </div>
    </section>
  );
}
