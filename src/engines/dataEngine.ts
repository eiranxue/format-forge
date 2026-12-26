import yaml from 'js-yaml';
import Papa from 'papaparse';
import { XMLBuilder, XMLParser, XMLValidator } from 'fast-xml-parser';
import { marked } from 'marked';
import TurndownService from 'turndown';
import type {
  ConversionEngine,
  ConversionResult,
  DataOptions,
  EngineProgressCallback,
  QueueItem,
} from '@/types/converter';
import { buildOutputFileName } from '@/lib/fileUtils';
import { getMimeType } from '@/lib/formats';

const MAX_PREVIEW_CHARS = 50 * 1024;

type StructuredFormat =
  | 'json'
  | 'yaml'
  | 'toml'
  | 'csv'
  | 'tsv'
  | 'xml'
  | 'ts'
  | 'sql'
  | 'md'
  | 'html'
  | 'txt';

// Windows-1252 printable code points mapped onto 0x80..0x9F.
const WIN1252_EXTRA_MAP = new Map<number, number>([
  [0x20ac, 0x80], // €
  [0x201a, 0x82], // ‚
  [0x0192, 0x83], // ƒ
  [0x201e, 0x84], // „
  [0x2026, 0x85], // …
  [0x2020, 0x86], // †
  [0x2021, 0x87], // ‡
  [0x02c6, 0x88], // ˆ
  [0x2030, 0x89], // ‰
  [0x0160, 0x8a], // Š
  [0x2039, 0x8b], // ‹
  [0x0152, 0x8c], // Œ
  [0x017d, 0x8e], // Ž
  [0x2018, 0x91], // ‘
  [0x2019, 0x92], // ’
  [0x201c, 0x93], // “
  [0x201d, 0x94], // ”
  [0x2022, 0x95], // •
  [0x2013, 0x96], // –
  [0x2014, 0x97], // —
  [0x02dc, 0x98], // ˜
  [0x2122, 0x99], // ™
  [0x0161, 0x9a], // š
  [0x203a, 0x9b], // ›
  [0x0153, 0x9c], // œ
  [0x017e, 0x9e], // ž
  [0x0178, 0x9f], // Ÿ
]);

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
}

function readBlobArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob bytes.'));
    reader.readAsArrayBuffer(blob);
  });
}

function truncatePreview(text: string): string {
  if (text.length <= MAX_PREVIEW_CHARS) return text;
  return `${text.slice(0, MAX_PREVIEW_CHARS)}\n\n… (preview truncated at 50 KB)`;
}

function stripBomChar(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeStructuredFormat(format: string): StructuredFormat {
  const key = format.toLowerCase().replace(/^\./, '').trim();
  switch (key) {
    case 'json':
    case 'geojson':
    case 'jsonc':
      return 'json';
    case 'yaml':
    case 'yml':
      return 'yaml';
    case 'toml':
      return 'toml';
    case 'ts':
    case 'typescript':
      return 'ts';
    case 'sql':
      return 'sql';
    case 'csv':
      return 'csv';
    case 'tsv':
      return 'tsv';
    case 'xml':
      return 'xml';
    case 'md':
    case 'markdown':
    case 'mdown':
    case 'mkd':
      return 'md';
    case 'html':
    case 'htm':
    case 'xhtml':
      return 'html';
    case 'txt':
    case 'text':
    case 'log':
    case 'ini':
    case 'conf':
    case 'cfg':
    case 'srt':
    case 'vtt':
    default:
      return 'txt';
  }
}

function flattenObject(
  input: Record<string, unknown>,
  prefix = '',
  target: Record<string, unknown> = {},
): Record<string, unknown> {
  for (const [key, val] of Object.entries(input)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (isPlainObject(val)) {
      if (Object.keys(val).length === 0) {
        target[fullKey] = '';
      } else {
        flattenObject(val, fullKey, target);
      }
    } else if (Array.isArray(val)) {
      target[fullKey] = val.every((el) => el === null || typeof el !== 'object')
        ? val.join(', ')
        : JSON.stringify(val);
    } else {
      target[fullKey] = val ?? '';
    }
  }
  return target;
}

function extractTabularRows(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (isPlainObject(item)) return flattenObject(item);
      return { value: item ?? '' };
    });
  }

  if (isPlainObject(value)) {
    // Descend through single-key wrappers such as XML { root: { item: [...] } }.
    let cursor: unknown = value;
    for (let depth = 0; depth < 3; depth += 1) {
      if (Array.isArray(cursor)) {
        return extractTabularRows(cursor);
      }
      if (isPlainObject(cursor)) {
        const keys = Object.keys(cursor);
        if (keys.length === 1) {
          const child = cursor[keys[0]];
          if (Array.isArray(child) || isPlainObject(child)) {
            cursor = child;
            continue;
          }
        }
      }
      break;
    }

    if (isPlainObject(cursor)) {
      return [flattenObject(cursor)];
    }
  }

  if (value === null || value === undefined) return [];
  return [{ value }];
}

function parseXmlInput(raw: string): unknown {
  const cleaned = stripBomChar(raw).trim();
  if (!cleaned) {
    throw new Error('XML input is empty.');
  }
  const validation = XMLValidator.validate(cleaned);
  if (validation !== true) {
    const { msg, line, col } = validation.err;
    throw new Error(`Invalid XML (line ${line}, col ${col}): ${msg}`);
  }
  const parser = new XMLParser({
    ignoreDeclaration: true,
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: true,
    parseAttributeValue: true,
    trimValues: true,
  });
  return parser.parse(cleaned);
}

function wrapForXml(value: unknown): unknown {
  if (Array.isArray(value)) {
    return { root: { item: value } };
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    if (keys.length === 1 && isPlainObject(value[keys[0]])) {
      return value;
    }
    return { root: value };
  }
  return { root: { value: value ?? '' } };
}

function buildXmlOutput(value: unknown, pretty: boolean, indent: number): string {
  const builder = new XMLBuilder({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    format: pretty,
    indentBy: ' '.repeat(indent),
    suppressEmptyNode: false,
  });
  const decl = '<?xml version="1.0" encoding="UTF-8"?>';
  const body = String(builder.build(wrapForXml(value))).trim();
  return pretty ? `${decl}\n${body}` : `${decl}${body.replace(/>\s+</g, '><')}`;
}

function parseCsvInput(raw: string, delimiter?: string): unknown[] {
  const cleaned = stripBomChar(raw);
  if (!cleaned.trim()) return [];
  const parsed = Papa.parse<Record<string, unknown>>(cleaned, {
    header: true,
    skipEmptyLines: 'greedy',
    dynamicTyping: true,
    delimiter: delimiter ?? '',
  });
  const fatalError = parsed.errors.find(
    (err) => err.code !== 'UndetectableDelimiter',
  );
  if (fatalError) {
    const rowInfo = typeof fatalError.row === 'number' ? ` (row ${fatalError.row + 1})` : '';
    throw new Error(`CSV parse error${rowInfo}: ${fatalError.message}`);
  }
  return parsed.data;
}

function serializeCsv(value: unknown, delimiter: string): string {
  const rows = extractTabularRows(value);
  if (rows.length === 0) return '';
  return Papa.unparse(rows, {
    delimiter,
    header: true,
    newline: '\n',
  });
}

function escapeMarkdownCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const text = typeof val === 'object' ? JSON.stringify(val) : String(val);
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

function serializeMarkdownTable(value: unknown): string {
  // For a single non-wrapped object, render a clean Key | Value table if it has multiple keys.
  if (isPlainObject(value) && !Array.isArray(value)) {
    const keys = Object.keys(value);
    if (keys.length === 1 && Array.isArray(value[keys[0]])) {
      return serializeMarkdownTable(value[keys[0]]);
    }
    const flat = flattenObject(value);
    const entries = Object.entries(flat);
    if (entries.length === 0) return '';
    const rows = entries.map(
      ([k, v]) => `| ${escapeMarkdownCell(k)} | ${escapeMarkdownCell(v)} |`,
    );
    return ['| Key | Value |', '| --- | --- |', ...rows].join('\n');
  }

  const rows = extractTabularRows(value);
  if (rows.length === 0) return '';

  const columnSet = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      columnSet.add(key);
    }
  }
  const columns = Array.from(columnSet);
  const header = `| ${columns.map(escapeMarkdownCell).join(' | ')} |`;
  const divider = `| ${columns.map(() => '---').join(' | ')} |`;
  const body = rows.map(
    (row) => `| ${columns.map((col) => escapeMarkdownCell(row[col])).join(' | ')} |`,
  );
  return [header, divider, ...body].join('\n');
}

function createTurndownService(): TurndownService {
  const service = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*',
    strongDelimiter: '**',
  });
  service.remove(['script', 'style', 'head']);

  service.addRule('gfmTable', {
    filter: 'table',
    replacement(_content, node) {
      const table = node as HTMLTableElement;
      const trNodes = Array.from(table.querySelectorAll('tr'));
      if (trNodes.length === 0) return '';

      const grid = trNodes.map((tr) =>
        Array.from(tr.querySelectorAll('th, td')).map((cell) =>
          (cell.textContent ?? '').trim().replace(/\|/g, '\\|').replace(/\r?\n/g, ' '),
        ),
      );
      const colCount = Math.max(...grid.map((r) => r.length));
      if (colCount === 0) return '';

      const padRow = (row: string[]) => {
        const padded = [...row];
        while (padded.length < colCount) padded.push('');
        return `| ${padded.join(' | ')} |`;
      };

      const header = padRow(grid[0]);
      const divider = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`;
      const body = grid.slice(1).map(padRow);
      return `\n\n${[header, divider, ...body].join('\n')}\n\n`;
    },
  });

  return service;
}

function minifyHtmlFragment(html: string): string {
  const preserved: string[] = [];
  const withPlaceholders = html.replace(/<(pre|code|textarea)\b[\s\S]*?<\/\1>/gi, (match) => {
    const token = `__FF_PRE_${preserved.length}__`;
    preserved.push(match);
    return token;
  });
  const collapsed = withPlaceholders
    .replace(/>\s+</g, '><')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return collapsed.replace(/__FF_PRE_(\d+)__/g, (_, idx) => preserved[Number(idx)] ?? '');
}

function htmlToPlainText(html: string): string {
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, head').forEach((el) => el.remove());
    return (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
  }
  return html
    .replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function wrapStandaloneHtml(fragment: string, title: string, charset: string): string {
  const escapedTitle = title.replace(/[<>&"]/g, (ch) => {
    switch (ch) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case '"': return '&quot;';
      default: return ch;
    }
  });
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="${charset}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapedTitle}</title>
  <style>
    :root { color-scheme: light dark; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
      max-width: 820px;
      margin: 0 auto;
      padding: 2.5rem 1.5rem;
      line-height: 1.65;
    }
    pre, code { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace; }
    pre { padding: 1rem; border-radius: 8px; overflow-x: auto; background: rgba(127, 127, 127, 0.12); }
    table { border-collapse: collapse; width: 100%; margin: 1rem 0; }
    th, td { border: 1px solid rgba(127, 127, 127, 0.35); padding: 0.5rem 0.75rem; text-align: left; }
    blockquote { border-left: 3px solid rgba(99, 102, 241, 0.7); margin: 1rem 0; padding-left: 1rem; opacity: 0.85; }
  </style>
</head>
<body>
${fragment.trim()}
</body>
</html>
`;
}

function sortObjectKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortObjectKeysDeep);
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort((a, b) => a.localeCompare(b))) {
      out[key] = sortObjectKeysDeep(value[key]);
    }
    return out;
  }
  return value;
}

function parseTomlValue(rawVal: string): unknown {
  const val = rawVal.trim();
  if (val === 'true') return true;
  if (val === 'false') return false;
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    if (val.startsWith('"')) {
      try {
        return JSON.parse(val);
      } catch {
        return val.slice(1, -1);
      }
    }
    return val.slice(1, -1);
  }
  if (val.startsWith('[') && val.endsWith(']')) {
    const inner = val.slice(1, -1).trim();
    if (!inner) return [];
    const items: unknown[] = [];
    let current = '';
    let quote: string | null = null;
    let depth = 0;
    for (let i = 0; i < inner.length; i += 1) {
      const ch = inner[i];
      if (quote) {
        current += ch;
        if (ch === quote && inner[i - 1] !== '\\') quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
        current += ch;
      } else if (ch === '[' || ch === '{') {
        depth += 1;
        current += ch;
      } else if (ch === ']' || ch === '}') {
        depth -= 1;
        current += ch;
      } else if (ch === ',' && depth === 0) {
        if (current.trim()) items.push(parseTomlValue(current));
        current = '';
      } else {
        current += ch;
      }
    }
    if (current.trim()) items.push(parseTomlValue(current));
    return items;
  }
  if (/^[+-]?\d[\d_]*(\.\d[\d_]*)?$/.test(val)) {
    return Number(val.replace(/_/g, ''));
  }
  return val;
}

function stripTomlComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === quote && line[i - 1] !== '\\') quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '#') {
      return line.slice(0, i);
    }
  }
  return line;
}

export function parseTomlInput(raw: string): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  let currentTarget: Record<string, unknown> = root;
  const lines = stripBomChar(raw).split(/\r?\n/);

  for (const rawLine of lines) {
    const line = stripTomlComment(rawLine).trim();
    if (!line) continue;

    // Array of tables: [[section]]
    const arrSection = line.match(/^\[\[(.+)\]\]$/);
    if (arrSection) {
      const path = arrSection[1].split('.').map((s) => s.trim().replace(/^["']|["']$/g, ''));
      let cursor = root;
      for (let i = 0; i < path.length - 1; i += 1) {
        const key = path[i];
        if (!isPlainObject(cursor[key])) cursor[key] = {};
        cursor = cursor[key] as Record<string, unknown>;
      }
      const leaf = path[path.length - 1];
      if (!Array.isArray(cursor[leaf])) cursor[leaf] = [];
      const item: Record<string, unknown> = {};
      (cursor[leaf] as unknown[]).push(item);
      currentTarget = item;
      continue;
    }

    // Table header: [section.sub]
    const section = line.match(/^\[(.+)\]$/);
    if (section) {
      const path = section[1].split('.').map((s) => s.trim().replace(/^["']|["']$/g, ''));
      let cursor = root;
      for (const key of path) {
        if (!isPlainObject(cursor[key])) cursor[key] = {};
        cursor = cursor[key] as Record<string, unknown>;
      }
      currentTarget = cursor;
      continue;
    }

    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) {
      throw new Error(`Invalid TOML syntax: "${line}"`);
    }
    const rawKey = line.slice(0, eqIdx).trim().replace(/^["']|["']$/g, '');
    const rawVal = line.slice(eqIdx + 1).trim();
    currentTarget[rawKey] = parseTomlValue(rawVal);
  }

  return root;
}

function formatTomlKey(key: string): string {
  return /^[A-Za-z0-9_-]+$/.test(key) ? key : JSON.stringify(key);
}

function formatTomlPrimitive(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '0';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value === null || value === undefined) return '""';
  if (Array.isArray(value)) {
    return `[${value.map((item) => formatTomlPrimitive(item)).join(', ')}]`;
  }
  return JSON.stringify(value);
}

export function serializeToml(input: unknown): string {
  const rootObj: Record<string, unknown> = isPlainObject(input)
    ? input
    : Array.isArray(input)
      ? { items: input }
      : { value: input };

  const lines: string[] = [];

  const emitTable = (obj: Record<string, unknown>, prefix: string[]) => {
    const scalarEntries: Array<[string, unknown]> = [];
    const tableEntries: Array<[string, Record<string, unknown>]> = [];
    const arrayTableEntries: Array<[string, Record<string, unknown>[]]> = [];

    for (const [k, v] of Object.entries(obj)) {
      if (isPlainObject(v)) {
        tableEntries.push([k, v]);
      } else if (Array.isArray(v) && v.length > 0 && v.every((el) => isPlainObject(el))) {
        arrayTableEntries.push([k, v as Record<string, unknown>[]]);
      } else {
        scalarEntries.push([k, v]);
      }
    }

    if (prefix.length > 0 && (scalarEntries.length > 0 || (tableEntries.length === 0 && arrayTableEntries.length === 0))) {
      if (lines.length > 0) lines.push('');
      lines.push(`[${prefix.map(formatTomlKey).join('.')}]`);
    }

    for (const [k, v] of scalarEntries) {
      lines.push(`${formatTomlKey(k)} = ${formatTomlPrimitive(v)}`);
    }

    for (const [k, v] of tableEntries) {
      emitTable(v, [...prefix, k]);
    }

    for (const [k, arr] of arrayTableEntries) {
      const header = [...prefix, k].map(formatTomlKey).join('.');
      for (const entry of arr) {
        if (lines.length > 0) lines.push('');
        lines.push(`[[${header}]]`);
        for (const [ek, ev] of Object.entries(entry)) {
          if (isPlainObject(ev)) {
            emitTable(ev, [...prefix, k, ek]);
          } else {
            lines.push(`${formatTomlKey(ek)} = ${formatTomlPrimitive(ev)}`);
          }
        }
      }
    }
  };

  emitTable(rootObj, []);
  return lines.join('\n');
}

function toPascalCase(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9]+/g, ' ').trim();
  if (!cleaned) return 'Item';
  const result = cleaned
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  return /^[0-9]/.test(result) ? `T${result}` : result;
}

export function generateTypeScriptInterfaces(value: unknown, rootName = 'Root'): string {
  const declarations: string[] = [];
  const usedNames = new Set<string>();

  const claimName = (hint: string): string => {
    const base = toPascalCase(hint);
    if (!usedNames.has(base)) {
      usedNames.add(base);
      return base;
    }
    let counter = 2;
    while (usedNames.has(`${base}${counter}`)) counter += 1;
    const unique = `${base}${counter}`;
    usedNames.add(unique);
    return unique;
  };

  const inferType = (val: unknown, nameHint: string): string => {
    if (val === null) return 'null';
    if (val === undefined) return 'unknown';
    if (typeof val === 'string') return 'string';
    if (typeof val === 'number') return 'number';
    if (typeof val === 'boolean') return 'boolean';

    if (Array.isArray(val)) {
      if (val.length === 0) return 'unknown[]';
      if (val.every((el) => isPlainObject(el))) {
        const merged: Record<string, unknown[]> = {};
        for (const row of val as Record<string, unknown>[]) {
          for (const [k, v] of Object.entries(row)) {
            if (!merged[k]) merged[k] = [];
            merged[k].push(v);
          }
        }
        const ifaceName = claimName(nameHint.replace(/s$/i, '') || 'Item');
        const fields = Object.entries(merged).map(([k, vals]) => {
          const optional = vals.length < val.length ? '?' : '';
          const types = Array.from(new Set(vals.map((v) => inferType(v, k))));
          const safeKey = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
          return `  ${safeKey}${optional}: ${types.join(' | ')};`;
        });
        declarations.push(`export interface ${ifaceName} {\n${fields.join('\n')}\n}`);
        return `${ifaceName}[]`;
      }
      const elementTypes = Array.from(new Set(val.map((el) => inferType(el, nameHint))));
      return elementTypes.length === 1 ? `${elementTypes[0]}[]` : `(${elementTypes.join(' | ')})[]`;
    }

    if (isPlainObject(val)) {
      const ifaceName = claimName(nameHint);
      const fields = Object.entries(val).map(([k, v]) => {
        const safeKey = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k);
        return `  ${safeKey}: ${inferType(v, k)};`;
      });
      declarations.push(`export interface ${ifaceName} {\n${fields.join('\n')}\n}`);
      return ifaceName;
    }

    return 'unknown';
  };

  const topType = inferType(value, rootName);
  if (declarations.length === 0 || Array.isArray(value)) {
    declarations.push(`export type ${rootName}Data = ${topType};`);
  }
  return declarations.join('\n\n');
}

function sqlLiteral(val: unknown): string {
  if (val === null || val === undefined || val === '') return 'NULL';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
  return `'${str.replace(/'/g, "''")}'`;
}

export function generateSqlInserts(value: unknown, tableName = 'records'): string {
  const rows = extractTabularRows(value);
  if (rows.length === 0) return `-- No tabular rows found for table ${tableName}`;

  const colSet = new Set<string>();
  for (const row of rows) {
    for (const k of Object.keys(row)) colSet.add(k);
  }
  const cols = Array.from(colSet);
  const quotedCols = cols.map((c) => `"${c.replace(/"/g, '""')}"`).join(', ');

  const colDefs = cols.map((col) => {
    const sample = rows.find((r) => r[col] !== null && r[col] !== undefined && r[col] !== '')?.[col];
    const sqlType =
      typeof sample === 'number'
        ? Number.isInteger(sample)
          ? 'INTEGER'
          : 'REAL'
        : typeof sample === 'boolean'
          ? 'BOOLEAN'
          : 'TEXT';
    return `  "${col.replace(/"/g, '""')}" ${sqlType}`;
  });

  const ddl = `CREATE TABLE IF NOT EXISTS "${tableName}" (\n${colDefs.join(',\n')}\n);`;
  const inserts = rows.map((row) => {
    const values = cols.map((col) => sqlLiteral(row[col])).join(', ');
    return `INSERT INTO "${tableName}" (${quotedCols}) VALUES (${values});`;
  });

  return `${ddl}\n\n${inserts.join('\n')}`;
}

function parseStructuredInput(
  input: string,
  from: StructuredFormat,
  options?: Partial<DataOptions>,
): unknown {
  const cleaned = stripBomChar(input);
  switch (from) {
    case 'json':
      return JSON.parse(cleaned);
    case 'yaml':
      return yaml.load(cleaned);
    case 'toml':
      return parseTomlInput(cleaned);
    case 'csv':
      return parseCsvInput(cleaned, options?.csvDelimiter);
    case 'tsv':
      return parseCsvInput(cleaned, '\t');
    case 'xml':
      return parseXmlInput(cleaned);
    default:
      return cleaned;
  }
}

export function convertStructuredText(
  input: string,
  fromFormat: string,
  toFormat: string,
  options?: Partial<DataOptions>,
): string {
  const from = normalizeStructuredFormat(fromFormat);
  const to = normalizeStructuredFormat(toFormat);
  const pretty = options?.pretty ?? true;
  const indent = options?.indent === 4 ? 4 : 2;
  const csvDelimiter = options?.csvDelimiter ?? ',';
  const cleaned = stripBomChar(input);

  // Markdown <-> HTML / TXT
  if (from === 'md' && to === 'html') {
    const rendered = marked.parse(cleaned, { gfm: true, breaks: false, async: false }) as string;
    return pretty ? rendered.trim() : minifyHtmlFragment(rendered);
  }

  if (from === 'html' && to === 'md') {
    const turndown = createTurndownService();
    return turndown.turndown(cleaned).trim();
  }

  if (from === 'html' && to === 'txt') {
    return htmlToPlainText(cleaned);
  }

  if (from === 'md' && to === 'txt') {
    return cleaned.trim();
  }

  if (from === 'txt' && to === 'html') {
    const escaped = cleaned
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const body = escaped
      .split(/\r?\n\r?\n/)
      .map((para) => `<p>${para.replace(/\r?\n/g, '<br>')}</p>`)
      .join(pretty ? '\n' : '');
    return body;
  }

  if (from === 'txt' && to === 'md') {
    return cleaned;
  }

  if (from === 'txt' && to === 'txt') {
    return cleaned;
  }

  // Structured data conversions (JSON / YAML / TOML / CSV / TSV / XML)
  if (
    from === 'json' ||
    from === 'yaml' ||
    from === 'toml' ||
    from === 'csv' ||
    from === 'tsv' ||
    from === 'xml'
  ) {
    const parsedData = parseStructuredInput(cleaned, from, options);
    const data = options?.sortKeys ? sortObjectKeysDeep(parsedData) : parsedData;

    switch (to) {
      case 'json':
        return pretty ? JSON.stringify(data, null, indent) : JSON.stringify(data);
      case 'yaml':
        return yaml
          .dump(data, {
            indent: pretty ? indent : 2,
            flowLevel: pretty ? -1 : 0,
            lineWidth: pretty ? 120 : -1,
            noRefs: true,
          })
          .trimEnd();
      case 'toml':
        return serializeToml(data);
      case 'ts':
        return generateTypeScriptInterfaces(data);
      case 'sql':
        return generateSqlInserts(data);
      case 'csv':
        return serializeCsv(data, csvDelimiter);
      case 'tsv':
        return serializeCsv(data, '\t');
      case 'xml':
        return buildXmlOutput(data, pretty, indent);
      case 'md':
        return serializeMarkdownTable(data);
      case 'html': {
        const mdTable = serializeMarkdownTable(data);
        const rendered = marked.parse(mdTable, { gfm: true, breaks: false, async: false }) as string;
        return pretty ? rendered.trim() : minifyHtmlFragment(rendered);
      }
      case 'txt':
        if (typeof data === 'string') return data;
        return JSON.stringify(data, null, indent);
    }
  }

  throw new Error(`Unsupported conversion: ${fromFormat} -> ${toFormat}`);
}

function normalizeEncodingId(encoding: string): string {
  const key = encoding.trim().toLowerCase().replace(/_/g, '-');
  switch (key) {
    case 'utf8':
    case 'utf-8':
      return 'utf-8';
    case 'utf8-bom':
    case 'utf-8-bom':
      return 'utf-8-bom';
    case 'utf16le':
    case 'utf-16le':
      return 'utf-16le';
    case 'utf16be':
    case 'utf-16be':
      return 'utf-16be';
    case 'latin1':
    case 'iso-8859-1':
    case 'iso8859-1':
      return 'iso-8859-1';
    case 'cp1252':
    case 'win1252':
    case 'windows-1252':
      return 'windows-1252';
    case 'shift-jis':
    case 'sjis':
      return 'shift_jis';
    case 'gb2312':
    case 'gbk':
      return 'gbk';
    case 'gb18030':
      return 'gb18030';
    case 'big5':
      return 'big5';
    case 'euc-kr':
      return 'euc-kr';
    case 'auto':
      return 'auto';
    default:
      return key;
  }
}

export function decodeTextBytes(
  bytes: Uint8Array,
  sourceEncoding = 'auto',
): { text: string; detectedEncoding: string } {
  const hasUtf8Bom =
    bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const hasUtf16LeBom =
    bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe;
  const hasUtf16BeBom =
    bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff;

  const requested = normalizeEncodingId(sourceEncoding);

  if (requested === 'auto' || hasUtf8Bom || hasUtf16LeBom || hasUtf16BeBom) {
    if (hasUtf8Bom) {
      return {
        text: new TextDecoder('utf-8', { ignoreBOM: false }).decode(bytes),
        detectedEncoding: 'utf-8-bom',
      };
    }
    if (hasUtf16LeBom) {
      return {
        text: new TextDecoder('utf-16le', { ignoreBOM: false }).decode(bytes),
        detectedEncoding: 'utf-16le',
      };
    }
    if (hasUtf16BeBom) {
      return {
        text: new TextDecoder('utf-16be', { ignoreBOM: false }).decode(bytes),
        detectedEncoding: 'utf-16be',
      };
    }
    if (requested === 'auto') {
      try {
        return {
          text: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
          detectedEncoding: 'utf-8',
        };
      } catch {
        for (const fallback of ['gb18030', 'windows-1252']) {
          try {
            return {
              text: new TextDecoder(fallback, { fatal: false }).decode(bytes),
              detectedEncoding: fallback,
            };
          } catch {
            // Try next fallback encoding.
          }
        }
        return {
          text: new TextDecoder('utf-8', { fatal: false }).decode(bytes),
          detectedEncoding: 'utf-8',
        };
      }
    }
  }

  const decoderLabel = requested === 'utf-8-bom' ? 'utf-8' : requested;
  try {
    return {
      text: new TextDecoder(decoderLabel, { fatal: false }).decode(bytes),
      detectedEncoding: requested,
    };
  } catch {
    throw new Error(`Text decoding for "${sourceEncoding}" is not supported in this runtime.`);
  }
}

export function encodeTextToBytes(
  text: string,
  targetEncoding = 'utf-8',
  addBom = false,
): { bytes: Uint8Array; charset: string; hasBom: boolean } {
  const normalized = normalizeEncodingId(targetEncoding);

  if (normalized === 'utf-8' || normalized === 'utf-8-bom') {
    const encoded = new TextEncoder().encode(text);
    const shouldBom = addBom || normalized === 'utf-8-bom';
    if (!shouldBom) {
      return { bytes: encoded, charset: 'utf-8', hasBom: false };
    }
    const out = new Uint8Array(encoded.length + 3);
    out[0] = 0xef;
    out[1] = 0xbb;
    out[2] = 0xbf;
    out.set(encoded, 3);
    return { bytes: out, charset: 'utf-8', hasBom: true };
  }

  if (normalized === 'utf-16le') {
    const out = new Uint8Array(2 + text.length * 2);
    out[0] = 0xff;
    out[1] = 0xfe;
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      out[2 + i * 2] = code & 0xff;
      out[2 + i * 2 + 1] = (code >> 8) & 0xff;
    }
    return { bytes: out, charset: 'utf-16le', hasBom: true };
  }

  if (normalized === 'utf-16be') {
    const out = new Uint8Array(2 + text.length * 2);
    out[0] = 0xfe;
    out[1] = 0xff;
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      out[2 + i * 2] = (code >> 8) & 0xff;
      out[2 + i * 2 + 1] = code & 0xff;
    }
    return { bytes: out, charset: 'utf-16be', hasBom: true };
  }

  if (normalized === 'iso-8859-1') {
    const out = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      out[i] = code <= 0xff ? code : 0x3f;
    }
    return { bytes: out, charset: 'iso-8859-1', hasBom: false };
  }

  if (normalized === 'windows-1252') {
    const out = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      if (code <= 0x7f || (code >= 0xa0 && code <= 0xff)) {
        out[i] = code;
      } else {
        out[i] = WIN1252_EXTRA_MAP.get(code) ?? 0x3f;
      }
    }
    return { bytes: out, charset: 'windows-1252', hasBom: false };
  }

  throw new Error(
    `Output encoding "${targetEncoding}" is not supported natively in browsers. Please choose UTF-8, UTF-16 LE, UTF-16 BE, Windows-1252, or ISO-8859-1.`,
  );
}

export const dataEngine: ConversionEngine = {
  async convert(
    item: QueueItem,
    onProgress: EngineProgressCallback,
    signal?: AbortSignal,
  ): Promise<ConversionResult> {
    const start = performance.now();
    throwIfAborted(signal);

    onProgress(15, 'Reading input bytes...');
    const inputBytes = new Uint8Array(await readBlobArrayBuffer(item.file));
    throwIfAborted(signal);

    const dataOpts = item.options.data;
    const { text: decodedText, detectedEncoding } = decodeTextBytes(
      inputBytes,
      dataOpts.sourceEncoding || 'auto',
    );

    const from = normalizeStructuredFormat(item.sourceFormat);
    const to = normalizeStructuredFormat(item.targetFormat);

    onProgress(50, 'Converting content...');
    let outputText: string;
    if (from === to && item.category === 'text') {
      outputText = decodedText;
    } else if (from === 'md' && to === 'html') {
      const fragment = convertStructuredText(decodedText, from, to, dataOpts);
      const charset = normalizeEncodingId(dataOpts.targetEncoding || 'utf-8')
        .replace('utf-8-bom', 'utf-8');
      outputText = wrapStandaloneHtml(fragment, item.name, charset);
    } else {
      outputText = convertStructuredText(decodedText, from, to, dataOpts);
    }

    throwIfAborted(signal);
    onProgress(85, 'Encoding output...');

    const { bytes: outBytes, charset, hasBom } = encodeTextToBytes(
      outputText,
      dataOpts.targetEncoding || 'utf-8',
      Boolean(dataOpts.addBom),
    );

    const baseMime = getMimeType(item.targetFormat);
    const mimeType = baseMime.includes('charset=') ? baseMime : `${baseMime};charset=${charset}`;
    const blob = new Blob([new Uint8Array(outBytes)], { type: mimeType });

    onProgress(100, 'Done');
    return {
      blob,
      fileName: buildOutputFileName(item.name, item.targetFormat),
      mimeType,
      size: blob.size,
      durationMs: Math.round(performance.now() - start),
      previewText: truncatePreview(outputText),
      metadata: {
        sourceEncoding: detectedEncoding,
        targetEncoding: hasBom && charset === 'utf-8' ? 'utf-8-bom' : charset,
        charCount: outputText.length,
        lineCount: outputText ? outputText.split(/\r?\n/).length : 0,
      },
    };
  },
};
