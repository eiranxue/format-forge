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
  Eye,
  Table2,
  Send,
  ArrowDownAZ,
} from 'lucide-react';
import { marked } from 'marked';
import { useI18n } from '@/i18n';
import { convertStructuredText } from '@/engines';
import { downloadBlob, formatBytes } from '@/lib/fileUtils';
import { getMimeType } from '@/lib/formats';

const INPUT_FORMATS = [
  { id: 'json', label: 'JSON' },
  { id: 'yaml', label: 'YAML' },
  { id: 'toml', label: 'TOML' },
  { id: 'csv', label: 'CSV' },
  { id: 'tsv', label: 'TSV' },
  { id: 'xml', label: 'XML' },
  { id: 'md', label: 'Markdown' },
  { id: 'html', label: 'HTML' },
  { id: 'txt', label: 'TXT' },
] as const;

const OUTPUT_FORMATS = [
  { id: 'json', label: 'JSON' },
  { id: 'yaml', label: 'YAML' },
  { id: 'toml', label: 'TOML' },
  { id: 'csv', label: 'CSV' },
  { id: 'tsv', label: 'TSV' },
  { id: 'xml', label: 'XML' },
  { id: 'ts', label: 'TypeScript' },
  { id: 'sql', label: 'SQL' },
  { id: 'md', label: 'Markdown' },
  { id: 'html', label: 'HTML' },
  { id: 'txt', label: 'TXT' },
] as const;

const SAMPLES: Record<string, string> = {
  json: JSON.stringify(
    {
      name: 'FormatForge Studio',
      localOnly: true,
      features: [
        { module: 'Images', formats: 'PNG, JPG, WebP, AVIF, HEIC, ICO, BMP', speed: 'instant' },
        { module: 'Media', formats: 'MP4, WebM, MOV, GIF, MP3, WAV, FLAC', speed: 'wasm-mt' },
        { module: 'Docs', formats: 'PDF, Markdown, HTML, JSON, YAML, TOML, CSV', speed: 'instant' },
      ],
    },
    null,
    2,
  ),
  yaml: `name: FormatForge Studio\nlocalOnly: true\nfeatures:\n  - module: Images\n    speed: instant\n  - module: Media\n    speed: wasm-mt\n  - module: Docs\n    speed: instant\n`,
  toml: `name = "FormatForge Studio"\nlocalOnly = true\nversion = 2.0\n\n[engines]\nimage = "Canvas 2D"\nmedia = "FFmpeg.wasm"\npdf = "pdf-lib"\n`,
  csv: `id,service,status,latency_ms,region\n1,image-engine,ready,12,local\n2,ffmpeg-wasm,ready,48,local\n3,pdf-toolkit,ready,19,local\n4,data-hub,ready,4,local\n`,
  tsv: `id\tservice\tstatus\tlatency_ms\n1\timage-engine\tready\t12\n2\tffmpeg-wasm\tready\t48\n`,
  xml: `<formatForge localOnly="true">\n  <module name="Images" engine="Canvas" />\n  <module name="Media" engine="FFmpeg.wasm" />\n  <module name="PDF" engine="pdf-lib" />\n</formatForge>\n`,
  md: `# FormatForge Studio\n\n> **Zero uploads.** Convert files locally inside your browser.\n\n- Images: PNG, JPG, WebP, AVIF, HEIC, ICO, Watermark\n- Media: MP4, WebM, GIF, MP3, WAV, FLAC, 2× Speed\n- Data: JSON, YAML, TOML, CSV, XML, TypeScript, SQL\n`,
  html: `<article>\n  <h1>FormatForge Studio</h1>\n  <p><strong>Zero uploads.</strong> Convert files locally inside your browser.</p>\n  <ul>\n    <li>Images &amp; Watermarks</li>\n    <li>Audio &amp; Video Studio</li>\n    <li>PDF &amp; Data Suite</li>\n  </ul>\n</article>\n`,
  txt: `FormatForge Studio — 100% Client-Side Format Converter\nZero uploads. Works offline.\n`,
};

export interface ScratchpadExternalInput {
  text: string;
  format?: string;
  seq: number;
}

interface ScratchpadViewProps {
  externalInput?: ScratchpadExternalInput | null;
  onSendToQueue?: (file: File) => void;
}

function tryExtractTableData(text: string, format: string): { columns: string[]; rows: Record<string, string>[] } | null {
  try {
    const jsonStr =
      format === 'json'
        ? text
        : format === 'csv' || format === 'tsv' || format === 'yaml' || format === 'toml'
          ? convertStructuredText(text, format, 'json')
          : null;
    if (!jsonStr) return null;
    const parsed = JSON.parse(jsonStr);
    let arr: unknown[] | null = null;
    if (Array.isArray(parsed)) {
      arr = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const firstArray = Object.values(parsed).find((v) => Array.isArray(v) && v.length > 0);
      if (Array.isArray(firstArray)) arr = firstArray;
    }
    if (!arr || arr.length === 0) return null;
    const objects = arr.filter((el): el is Record<string, unknown> => Boolean(el && typeof el === 'object' && !Array.isArray(el)));
    if (objects.length === 0) return null;

    const colSet = new Set<string>();
    for (const row of objects.slice(0, 100)) {
      for (const k of Object.keys(row)) colSet.add(k);
    }
    const columns = Array.from(colSet);
    if (columns.length === 0) return null;

    const rows = objects.slice(0, 100).map((obj) => {
      const rec: Record<string, string> = {};
      for (const col of columns) {
        const v = obj[col];
        rec[col] = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
      }
      return rec;
    });
    return { columns, rows };
  } catch {
    return null;
  }
}

export function ScratchpadView({ externalInput, onSendToQueue }: ScratchpadViewProps) {
  const { t } = useI18n();
  const [inputFormat, setInputFormat] = useState<string>('json');
  const [outputFormat, setOutputFormat] = useState<string>('yaml');
  const [inputText, setInputText] = useState<string>(SAMPLES.json);
  const [outputText, setOutputText] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [pretty, setPretty] = useState(true);
  const [sortKeys, setSortKeys] = useState(false);
  const [indent, setIndent] = useState<2 | 4>(2);
  const [csvDelimiter, setCsvDelimiter] = useState<',' | ';' | '\t'>(',');
  const [viewMode, setViewMode] = useState<'code' | 'rendered' | 'table'>('code');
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
          sortKeys,
        });
        setOutputText(result);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : t.scratchpad.formatError);
      }
    },
    [pretty, indent, csvDelimiter, sortKeys, t.scratchpad.formatError],
  );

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

  useEffect(() => {
    const timer = window.setTimeout(() => {
      runConvert(inputText, inputFormat, outputFormat);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [inputText, inputFormat, outputFormat, runConvert]);

  const canSwap = INPUT_FORMATS.some((f) => f.id === outputFormat);
  const canRenderRich = outputFormat === 'html' || outputFormat === 'md';

  const tableData = useMemo(() => {
    if (error || !outputText) return null;
    return tryExtractTableData(outputText, outputFormat) ?? tryExtractTableData(inputText, inputFormat);
  }, [outputText, outputFormat, inputText, inputFormat, error]);

  useEffect(() => {
    if (viewMode === 'rendered' && !canRenderRich) setViewMode('code');
    if (viewMode === 'table' && !tableData) setViewMode('code');
  }, [viewMode, canRenderRich, tableData]);

  const renderedHtml = useMemo(() => {
    if (viewMode !== 'rendered' || !outputText) return '';
    const raw =
      outputFormat === 'md'
        ? (marked.parse(outputText, { gfm: true, breaks: false, async: false }) as string)
        : outputText;
    return raw.replace(/<script\b[\s\S]*?<\/script>/gi, '');
  }, [viewMode, outputText, outputFormat]);

  const handleSwap = () => {
    if (!canSwap) return;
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

  const handleSendToQueue = () => {
    if (!inputText.trim() || !onSendToQueue) return;
    const file = new File([inputText], `scratchpad-${Date.now()}.${inputFormat}`, {
      type: `${getMimeType(inputFormat)};charset=utf-8`,
    });
    onSendToQueue(file);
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
      <div className="surface-studio flex flex-col justify-between gap-3 rounded-2xl p-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]">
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
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent-text)]" />
            {t.scratchpad.loadSample}
          </button>
          {onSendToQueue && (
            <button
              type="button"
              disabled={!inputText.trim()}
              onClick={handleSendToQueue}
              className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-elevated)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-border)] hover:text-[var(--text-primary)] disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              {t.scratchpad.sendToQueue}
            </button>
          )}
          <button
            type="button"
            onClick={() => runConvert(inputText, inputFormat, outputFormat)}
            className="focus-ring accent-btn inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium"
          >
            <Play className="h-3 w-3 fill-current" />
            {t.scratchpad.convert}
          </button>
        </div>
      </div>

      {/* Format & options bar */}
      <div className="surface-studio flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-[11px] font-medium text-[var(--text-muted)]">
            {t.scratchpad.inputFormat}
          </label>
          <select
            value={inputFormat}
            onChange={(e) => setInputFormat(e.target.value)}
            className="focus-ring h-8 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-xs font-semibold uppercase leading-tight text-[var(--text-primary)]"
          >
            {INPUT_FORMATS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!canSwap}
            onClick={handleSwap}
            title={t.scratchpad.swap}
            aria-label={t.scratchpad.swap}
            className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-default)] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)] disabled:opacity-35"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
          </button>

          <label className="text-[11px] font-medium text-[var(--text-muted)]">
            {t.scratchpad.outputFormat}
          </label>
          <select
            value={outputFormat}
            onChange={(e) => setOutputFormat(e.target.value)}
            className="focus-ring h-8 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-xs font-semibold uppercase leading-tight text-[var(--text-primary)]"
          >
            {OUTPUT_FORMATS.map((f) => (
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
              className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
            />
            {t.options.data.prettyPrint}
          </label>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={sortKeys}
              onChange={(e) => setSortKeys(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-[var(--accent)]"
            />
            <ArrowDownAZ className="h-3.5 w-3.5 opacity-75" />
            {t.options.data.sortKeys}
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
        <div className="surface-studio flex min-h-[440px] flex-col overflow-hidden rounded-2xl">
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
            className="min-h-[400px] flex-1 resize-none bg-[var(--bg-canvas)]/60 p-4 font-mono text-[12.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
        </div>

        {/* Output */}
        <div className="surface-studio flex min-h-[440px] flex-col overflow-hidden rounded-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-4 py-1.5 text-[11px]">
            <div className="flex items-center gap-2.5">
              <span className="font-mono font-semibold uppercase tracking-wide text-[var(--accent-text)]">
                {outputFormat}
              </span>
              <span className="tabular-nums font-mono text-[var(--text-muted)]">{outputMeta}</span>
            </div>

            <div className="flex items-center gap-1.5">
              {(canRenderRich || tableData) && (
                <div className="mr-1 flex items-center rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('code')}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      viewMode === 'code'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {t.scratchpad.viewCode}
                  </button>
                  {canRenderRich && (
                    <button
                      type="button"
                      onClick={() => setViewMode('rendered')}
                      className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        viewMode === 'rendered'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      <Eye className="h-2.5 w-2.5" />
                      {t.scratchpad.viewRendered}
                    </button>
                  )}
                  {tableData && (
                    <button
                      type="button"
                      onClick={() => setViewMode('table')}
                      className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        viewMode === 'table'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      <Table2 className="h-2.5 w-2.5" />
                      {t.scratchpad.viewTable}
                    </button>
                  )}
                </div>
              )}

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
          ) : viewMode === 'rendered' && renderedHtml ? (
            <div
              className="ff-prose min-h-[400px] flex-1 overflow-auto bg-[var(--bg-canvas)]/40 p-5"
              dangerouslySetInnerHTML={{ __html: renderedHtml }}
            />
          ) : viewMode === 'table' && tableData ? (
            <div className="min-h-[400px] flex-1 overflow-auto bg-[var(--bg-canvas)]/40 p-3">
              <table className="w-full border-collapse text-left font-mono text-[11.5px]">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/80">
                    {tableData.columns.map((col) => (
                      <th key={col} className="whitespace-nowrap px-3 py-2 font-semibold text-[var(--text-primary)]">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tableData.rows.map((row, idx) => (
                    <tr
                      key={idx}
                      className="border-b border-[var(--border-subtle)] transition-colors hover:bg-[var(--bg-surface-hover)]/50"
                    >
                      {tableData.columns.map((col) => (
                        <td key={col} className="max-w-[260px] truncate px-3 py-1.5 text-[var(--text-secondary)]">
                          {row[col]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <textarea
              readOnly
              value={outputText}
              placeholder={t.scratchpad.outputPlaceholder}
              spellCheck={false}
              className="min-h-[400px] flex-1 resize-none bg-[var(--bg-canvas)]/40 p-4 font-mono text-[12.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          )}
        </div>
      </div>
    </section>
  );
}
