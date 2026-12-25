import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ArrowLeftRight,
  Copy,
  Check,
  Download,
  Sparkles,
  Play,
  AlertCircle,
  Code2,
} from 'lucide-react';
import { useI18n } from '@/i18n';
import { convertStructuredText } from '@/engines';
import { downloadBlob, formatBytes } from '@/lib/fileUtils';
import { getMimeType } from '@/lib/formats';

const SCRATCHPAD_FORMATS = [
  { id: 'json', label: 'JSON' },
  { id: 'yaml', label: 'YAML' },
  { id: 'csv', label: 'CSV' },
  { id: 'tsv', label: 'TSV' },
  { id: 'xml', label: 'XML' },
  { id: 'md', label: 'Markdown' },
  { id: 'html', label: 'HTML' },
  { id: 'txt', label: 'TXT' },
] as const;

const SAMPLES: Record<string, string> = {
  json: JSON.stringify(
    {
      name: 'FormatForge',
      localOnly: true,
      features: [
        { module: 'Images', formats: 'PNG, JPG, WebP, AVIF, HEIC, ICO, BMP', speed: 'instant' },
        { module: 'Media', formats: 'MP4, WebM, MOV, GIF, MP3, WAV, FLAC', speed: 'wasm-mt' },
        { module: 'Docs', formats: 'PDF, Markdown, HTML, JSON, YAML, CSV, XML', speed: 'instant' },
      ],
    },
    null,
    2,
  ),
  yaml: `name: FormatForge\nlocalOnly: true\nfeatures:\n  - module: Images\n    speed: instant\n  - module: Media\n    speed: wasm-mt\n  - module: Docs\n    speed: instant\n`,
  csv: `id,service,status,latency_ms,region\n1,image-engine,ready,12,local\n2,ffmpeg-wasm,ready,48,local\n3,pdf-toolkit,ready,19,local\n4,data-hub,ready,4,local\n`,
  tsv: `id\tservice\tstatus\tlatency_ms\n1\timage-engine\tready\t12\n2\tffmpeg-wasm\tready\t48\n`,
  xml: `<formatForge localOnly="true">\n  <module name="Images" engine="Canvas" />\n  <module name="Media" engine="FFmpeg.wasm" />\n  <module name="PDF" engine="pdf-lib" />\n</formatForge>\n`,
  md: `# FormatForge\n\n> **Zero uploads.** Convert files locally inside your browser.\n\n- Images: PNG, JPG, WebP, AVIF, HEIC, ICO\n- Media: MP4, WebM, GIF, MP3, WAV, FLAC\n- Data: JSON, YAML, CSV, XML, Markdown, HTML\n`,
  html: `<article>\n  <h1>FormatForge</h1>\n  <p><strong>Zero uploads.</strong> Convert files locally inside your browser.</p>\n  <ul>\n    <li>Images &amp; Icons</li>\n    <li>Audio &amp; Video</li>\n    <li>PDF &amp; Data</li>\n  </ul>\n</article>\n`,
  txt: `FormatForge — 100% Client-Side Format Converter\nZero uploads. Works offline.\n`,
};

export interface ScratchpadExternalInput {
  text: string;
  format?: string;
  seq: number;
}

interface ScratchpadViewProps {
  externalInput?: ScratchpadExternalInput | null;
}

export function ScratchpadView({ externalInput }: ScratchpadViewProps) {
  const { t } = useI18n();
  const [inputFormat, setInputFormat] = useState<string>('json');
  const [outputFormat, setOutputFormat] = useState<string>('yaml');
  const [inputText, setInputText] = useState<string>(SAMPLES.json);
  const [outputText, setOutputText] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [pretty, setPretty] = useState(true);
  const [indent, setIndent] = useState<2 | 4>(2);
  const [csvDelimiter, setCsvDelimiter] = useState<',' | ';' | '\t'>(',');
  const [copied, setCopied] = useState(false);

  const runConvert = useCallback(
    (src: string, from: string, to: string) => {
      if (!src.trim()) {
        setOutputText('');
        setError(null);
        return;
      }
      try {
        const result = convertStructuredText(src, from, to, {
          pretty,
          indent,
          csvDelimiter,
        });
        setOutputText(result);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : t.scratchpad.formatError);
      }
    },
    [pretty, indent, csvDelimiter, t.scratchpad.formatError],
  );

  // Receive external paste input from App
  useEffect(() => {
    if (!externalInput) return;
    setInputText(externalInput.text);
    if (externalInput.format) {
      setInputFormat(externalInput.format);
      if (externalInput.format === outputFormat) {
        setOutputFormat(externalInput.format === 'json' ? 'yaml' : 'json');
      }
    }
  }, [externalInput, outputFormat]);

  // Debounced live conversion
  useEffect(() => {
    const timer = window.setTimeout(() => {
      runConvert(inputText, inputFormat, outputFormat);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [inputText, inputFormat, outputFormat, runConvert]);

  const handleSwap = () => {
    const prevIn = inputFormat;
    const prevOut = outputFormat;
    setInputFormat(prevOut);
    setOutputFormat(prevIn);
    if (outputText && !error) {
      setInputText(outputText);
    }
  };

  const handleLoadSample = () => {
    const sample = SAMPLES[inputFormat] ?? SAMPLES.json;
    setInputText(sample);
  };

  const handleCopy = async () => {
    if (!outputText) return;
    try {
      await navigator.clipboard.writeText(outputText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownload = () => {
    if (!outputText) return;
    const blob = new Blob([outputText], { type: `${getMimeType(outputFormat)};charset=utf-8` });
    downloadBlob(blob, `formatforge-scratchpad.${outputFormat}`);
  };

  const inputMeta = useMemo(() => {
    const lines = inputText ? inputText.split('\n').length : 0;
    const bytes = new Blob([inputText]).size;
    return `${lines} lines · ${formatBytes(bytes)}`;
  }, [inputText]);

  const outputMeta = useMemo(() => {
    const lines = outputText ? outputText.split('\n').length : 0;
    const bytes = new Blob([outputText]).size;
    return `${lines} lines · ${formatBytes(bytes)}`;
  }, [outputText]);

  return (
    <section className="animate-ff-fade-in space-y-4">
      {/* Header card */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-500/25 bg-indigo-500/12 text-indigo-600 dark:text-indigo-400">
            <Code2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              {t.scratchpad.title}
            </h1>
            <p className="text-xs text-[var(--text-muted)]">{t.scratchpad.subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleLoadSample}
            className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
            {t.scratchpad.loadSample}
          </button>
          <button
            type="button"
            onClick={() => runConvert(inputText, inputFormat, outputFormat)}
            className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white shadow-sm shadow-indigo-500/25 transition-colors hover:bg-[var(--accent-hover)]"
          >
            <Play className="h-3 w-3 fill-current" />
            {t.scratchpad.convert}
          </button>
        </div>
      </div>

      {/* Format & options bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-[11px] font-medium text-[var(--text-muted)]">
            {t.scratchpad.inputFormat}
          </label>
          <select
            value={inputFormat}
            onChange={(e) => setInputFormat(e.target.value)}
            className="focus-ring h-8 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 font-mono text-xs font-semibold uppercase text-[var(--text-primary)]"
          >
            {SCRATCHPAD_FORMATS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleSwap}
            title={t.scratchpad.swap}
            aria-label={t.scratchpad.swap}
            className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] transition-colors hover:border-indigo-500/40 hover:bg-[var(--accent-soft)] hover:text-indigo-600 dark:hover:text-indigo-300"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
          </button>

          <label className="text-[11px] font-medium text-[var(--text-muted)]">
            {t.scratchpad.outputFormat}
          </label>
          <select
            value={outputFormat}
            onChange={(e) => setOutputFormat(e.target.value)}
            className="focus-ring h-8 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 font-mono text-xs font-semibold uppercase text-[var(--text-primary)]"
          >
            {SCRATCHPAD_FORMATS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={pretty}
              onChange={(e) => setPretty(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-indigo-500"
            />
            {t.options.data.prettyPrint}
          </label>

          <select
            value={indent}
            onChange={(e) => setIndent(Number(e.target.value) as 2 | 4)}
            aria-label={t.options.data.indent}
            className="focus-ring h-7 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 font-mono text-[11px] text-[var(--text-primary)]"
          >
            <option value={2}>2 spaces</option>
            <option value={4}>4 spaces</option>
          </select>

          <select
            value={csvDelimiter}
            onChange={(e) => setCsvDelimiter(e.target.value as ',' | ';' | '\t')}
            aria-label={t.options.data.csvDelimiter}
            className="focus-ring h-7 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 font-mono text-[11px] text-[var(--text-primary)]"
          >
            <option value=",">{t.options.data.delimiterComma}</option>
            <option value=";">{t.options.data.delimiterSemicolon}</option>
            <option value={'\t'}>{t.options.data.delimiterTab}</option>
          </select>
        </div>
      </div>

      {/* Dual Pane */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Input */}
        <div className="flex min-h-[420px] flex-col overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-4 py-2 text-[11px]">
            <span className="font-mono font-semibold uppercase tracking-wide text-[var(--text-primary)]">
              {inputFormat}
            </span>
            <span className="tabular-nums font-mono text-[var(--text-muted)]">{inputMeta}</span>
          </div>
          <textarea
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={t.scratchpad.inputPlaceholder}
            spellCheck={false}
            className="min-h-[380px] flex-1 resize-none bg-[var(--bg-canvas)]/60 p-4 font-mono text-[12.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
        </div>

        {/* Output */}
        <div className="flex min-h-[420px] flex-col overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-4 py-1.5 text-[11px]">
            <div className="flex items-center gap-2.5">
              <span className="font-mono font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                {outputFormat}
              </span>
              <span className="tabular-nums font-mono text-[var(--text-muted)]">{outputMeta}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!outputText}
                onClick={handleCopy}
                className="focus-ring inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-45"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                {copied ? t.scratchpad.copied : t.scratchpad.copy}
              </button>
              <button
                type="button"
                disabled={!outputText}
                onClick={handleDownload}
                className="focus-ring inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-45"
              >
                <Download className="h-3 w-3" />
                {t.scratchpad.download}
              </button>
            </div>
          </div>

          {error ? (
            <div className="flex flex-1 flex-col items-start gap-2 bg-rose-500/[0.04] p-4 text-xs text-rose-700 dark:text-rose-300">
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{t.scratchpad.formatError}</span>
              </div>
              <pre className="w-full overflow-auto rounded-lg border border-rose-500/20 bg-rose-500/8 p-3 font-mono text-[11px]">
                {error}
              </pre>
            </div>
          ) : (
            <textarea
              readOnly
              value={outputText}
              placeholder={t.scratchpad.outputPlaceholder}
              spellCheck={false}
              className="min-h-[380px] flex-1 resize-none bg-[var(--bg-canvas)]/40 p-4 font-mono text-[12.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          )}
        </div>
      </div>
    </section>
  );
}
