import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import {
  imagesToPdf,
  mergePdfFiles,
  parsePageRanges,
  pdfEngine,
} from '@/engines/pdfEngine';
import {
  convertStructuredText,
  dataEngine,
  decodeTextBytes,
  encodeTextToBytes,
} from '@/engines/dataEngine';
import { createDefaultOptions } from '@/lib/formats';
import type { QueueItem } from '@/types/converter';

// Valid 1x1 transparent PNG
const ONE_BY_ONE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function readBlob(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsArrayBuffer(blob);
  });
}

async function createTestPdfFile(name: string, pageCount: number): Promise<File> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) {
    doc.addPage([200 + i * 20, 300]);
  }
  const bytes = await doc.save();
  return new File([new Uint8Array(bytes)], name, { type: 'application/pdf' });
}

function makeQueueItem(
  file: File,
  category: QueueItem['category'],
  sourceFormat: string,
  targetFormat: string,
): QueueItem {
  return {
    id: 'test-item',
    file,
    name: file.name,
    size: file.size,
    category,
    sourceFormat,
    targetFormat,
    status: 'queued',
    progress: 0,
    options: createDefaultOptions(),
    addedAt: Date.now(),
  };
}

describe('parsePageRanges', () => {
  it('returns all pages for empty or whitespace input', () => {
    expect(parsePageRanges('', 5)).toEqual([1, 2, 3, 4, 5]);
    expect(parsePageRanges('   ', 3)).toEqual([1, 2, 3]);
    expect(parsePageRanges('1-3', 0)).toEqual([]);
  });

  it('parses comma-separated ranges and single pages sorted uniquely', () => {
    expect(parsePageRanges('1-3, 5', 6)).toEqual([1, 2, 3, 5]);
    expect(parsePageRanges('5, 2-4, 3, 1', 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it('handles reversed ranges, open-ended ranges, and out-of-bounds clamping', () => {
    expect(parsePageRanges('4-2', 5)).toEqual([2, 3, 4]);
    expect(parsePageRanges('0-2, 4-99', 5)).toEqual([1, 2, 4, 5]);
    expect(parsePageRanges('10-20, 99, abc', 5)).toEqual([]);
    expect(parsePageRanges('-2, 4-', 5)).toEqual([1, 2, 4, 5]);
  });
});

describe('pdfEngine', () => {
  it('merges multiple PDF files in order', async () => {
    const pdfA = await createTestPdfFile('a.pdf', 2);
    const pdfB = await createTestPdfFile('b.pdf', 3);

    const result = await mergePdfFiles([pdfA, pdfB]);
    expect(result.mimeType).toBe('application/pdf');
    expect(result.fileName).toBe('a-merged.pdf');
    expect(result.metadata).toEqual({ pageCount: 5, sourceFiles: 2 });

    const merged = await PDFDocument.load(await readBlob(result.blob));
    expect(merged.getPageCount()).toBe(5);
  });

  it('extracts specified page range into a single PDF', async () => {
    const pdf = await createTestPdfFile('report.pdf', 5);
    const item = makeQueueItem(pdf, 'pdf', 'pdf', 'pdf');
    item.options.pdf.pageRange = '1-2, 5';

    const result = await pdfEngine.convert(item, () => {});
    expect(result.mimeType).toBe('application/pdf');
    expect(result.metadata?.pageCount).toBe(3);

    const extracted = await PDFDocument.load(await readBlob(result.blob));
    expect(extracted.getPageCount()).toBe(3);
  });

  it('splits a multi-page PDF into a ZIP when pageRange is empty', async () => {
    const pdf = await createTestPdfFile('deck.pdf', 3);
    const item = makeQueueItem(pdf, 'pdf', 'pdf', 'pdf');
    item.options.pdf.pageRange = '';

    const result = await pdfEngine.convert(item, () => {});
    expect(result.mimeType).toBe('application/zip');
    expect(result.extraFiles).toHaveLength(3);

    const zip = await JSZip.loadAsync(await readBlob(result.blob));
    expect(Object.keys(zip.files).sort()).toEqual([
      'deck_page_1.pdf',
      'deck_page_2.pdf',
      'deck_page_3.pdf',
    ]);
  });

  it('converts PNG images to PDF with fit and a4 page sizes', async () => {
    const pngBytes = base64ToBytes(ONE_BY_ONE_PNG_BASE64);
    const pngFile = new File([new Uint8Array(pngBytes)], 'dot.png', { type: 'image/png' });

    const fitResult = await imagesToPdf([pngFile, pngFile], {
      mode: 'images-to-pdf',
      imageFormat: 'png',
      scale: 2,
      pageSize: 'fit',
      margin: 10,
    });
    expect(fitResult.mimeType).toBe('application/pdf');
    expect(fitResult.metadata?.pageCount).toBe(2);

    const fitDoc = await PDFDocument.load(await readBlob(fitResult.blob));
    expect(fitDoc.getPageCount()).toBe(2);
    expect(fitDoc.getPage(0).getSize()).toEqual({ width: 21, height: 21 });

    const a4Result = await imagesToPdf([pngFile], {
      mode: 'images-to-pdf',
      imageFormat: 'png',
      scale: 2,
      pageSize: 'a4',
      margin: 24,
    });
    const a4Doc = await PDFDocument.load(await readBlob(a4Result.blob));
    const { width, height } = a4Doc.getPage(0).getSize();
    expect(width).toBeCloseTo(595.28, 1);
    expect(height).toBeCloseTo(841.89, 1);
  });
});

describe('convertStructuredText', () => {
  const sampleRecords = [
    { name: 'Alice', age: 30, active: true },
    { name: 'Bob', age: 25, active: false },
  ];
  const sampleJson = JSON.stringify(sampleRecords);

  it('roundtrips JSON -> YAML -> JSON', () => {
    const yamlStr = convertStructuredText(sampleJson, 'json', 'yaml', { pretty: true, indent: 2 });
    expect(yamlStr).toContain('name: Alice');
    const back = convertStructuredText(yamlStr, 'yaml', 'json', { pretty: false });
    expect(JSON.parse(back)).toEqual(sampleRecords);
  });

  it('roundtrips JSON -> CSV -> JSON', () => {
    const csvStr = convertStructuredText(sampleJson, 'json', 'csv', { csvDelimiter: ',' });
    expect(csvStr).toContain('name,age,active');
    const back = convertStructuredText(csvStr, 'csv', 'json');
    expect(JSON.parse(back)).toEqual(sampleRecords);
  });

  it('converts JSON -> XML -> JSON preserving wrapped items', () => {
    const xmlStr = convertStructuredText(sampleJson, 'json', 'xml', { pretty: true, indent: 2 });
    expect(xmlStr).toContain('<root>');
    expect(xmlStr).toContain('<item>');
    const back = JSON.parse(convertStructuredText(xmlStr, 'xml', 'json'));
    expect(back.root.item).toEqual(sampleRecords);
  });

  it('converts CSV to a GFM Markdown table', () => {
    const csv = 'name,role\nAlice,Engineer\nBob,Designer';
    const md = convertStructuredText(csv, 'csv', 'md');
    expect(md).toBe(
      ['| name | role |', '| --- | --- |', '| Alice | Engineer |', '| Bob | Designer |'].join('\n'),
    );
  });

  it('roundtrips Markdown -> HTML -> Markdown', () => {
    const md = '# Title\n\nHello **world** and `code`.';
    const html = convertStructuredText(md, 'md', 'html', { pretty: true });
    expect(html).toContain('<h1>Title</h1>');
    expect(html).toContain('<strong>world</strong>');
    const backMd = convertStructuredText(html, 'html', 'md');
    expect(backMd).toContain('# Title');
    expect(backMd).toContain('**world**');
    expect(backMd).toContain('`code`');
  });

  it('respects minify vs pretty options across JSON, YAML, and XML', () => {
    const minifiedJson = convertStructuredText(sampleJson, 'json', 'json', { pretty: false });
    const prettyJson = convertStructuredText(sampleJson, 'json', 'json', { pretty: true, indent: 4 });
    expect(minifiedJson).not.toContain('\n');
    expect(prettyJson).toContain('\n    {\n        "name": "Alice"');

    const minifiedYaml = convertStructuredText(sampleJson, 'json', 'yaml', { pretty: false });
    expect(minifiedYaml).not.toContain('\n');

    const minifiedXml = convertStructuredText(sampleJson, 'json', 'xml', { pretty: false });
    const prettyXml = convertStructuredText(sampleJson, 'json', 'xml', { pretty: true, indent: 2 });
    expect(minifiedXml).not.toContain('\n');
    expect(prettyXml).toContain('\n  <item>');
  });
});

describe('text encoding conversion', () => {
  const sampleText = 'FormatForge 你好世界 café';

  it('roundtrips UTF-8 with BOM', () => {
    const { bytes, hasBom } = encodeTextToBytes(sampleText, 'utf-8', true);
    expect(hasBom).toBe(true);
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);

    const decoded = decodeTextBytes(bytes, 'auto');
    expect(decoded.detectedEncoding).toBe('utf-8-bom');
    expect(decoded.text).toBe(sampleText);
  });

  it('roundtrips UTF-16LE with BOM', () => {
    const { bytes } = encodeTextToBytes(sampleText, 'utf-16le');
    expect(Array.from(bytes.slice(0, 2))).toEqual([0xff, 0xfe]);

    const decoded = decodeTextBytes(bytes, 'auto');
    expect(decoded.detectedEncoding).toBe('utf-16le');
    expect(decoded.text).toBe(sampleText);
  });

  it('roundtrips UTF-16BE with BOM', () => {
    const { bytes } = encodeTextToBytes(sampleText, 'utf-16be');
    expect(Array.from(bytes.slice(0, 2))).toEqual([0xfe, 0xff]);

    const decoded = decodeTextBytes(bytes, 'auto');
    expect(decoded.detectedEncoding).toBe('utf-16be');
    expect(decoded.text).toBe(sampleText);
  });

  it('runs dataEngine.convert cleanly with previewText and encoding metadata', async () => {
    const file = new File([JSON.stringify({ hello: 'world', count: 2 })], 'data.json', {
      type: 'application/json',
    });
    const item = makeQueueItem(file, 'data', 'json', 'yaml');
    const result = await dataEngine.convert(item, () => {});
    expect(result.fileName).toBe('data.yaml');
    expect(result.previewText).toContain('hello: world');
    expect(result.metadata?.targetEncoding).toBe('utf-8');
  });

  it('supports TOML roundtrip, TypeScript interfaces, SQL inserts, and sortKeys', () => {
    const json = JSON.stringify({ zKey: 1, aKey: 'hello', nested: { b: true, a: 2 } });
    const sorted = convertStructuredText(json, 'json', 'json', { pretty: false, sortKeys: true });
    expect(sorted).toBe('{"aKey":"hello","nested":{"a":2,"b":true},"zKey":1}');

    const toml = convertStructuredText(json, 'json', 'toml');
    expect(toml).toContain('aKey = "hello"');
    expect(toml).toContain('[nested]');
    const fromToml = JSON.parse(convertStructuredText(toml, 'toml', 'json'));
    expect(fromToml).toEqual({ zKey: 1, aKey: 'hello', nested: { b: true, a: 2 } });

    const rowsJson = JSON.stringify([
      { id: 1, name: 'Alice', active: true },
      { id: 2, name: 'Bob', active: false },
    ]);
    const tsOut = convertStructuredText(rowsJson, 'json', 'ts');
    expect(tsOut).toContain('export interface');
    expect(tsOut).toContain('name: string;');
    expect(tsOut).toContain('active: boolean;');

    const sqlOut = convertStructuredText(rowsJson, 'json', 'sql');
    expect(sqlOut).toContain('CREATE TABLE IF NOT EXISTS "records"');
    expect(sqlOut).toContain(`INSERT INTO "records" ("id", "name", "active") VALUES (1, 'Alice', TRUE);`);
  });

  it('applies PDF rotation, watermark, page numbers, and metadata strip cleanly', async () => {
    const pdf = await createTestPdfFile('contract.pdf', 2);
    const item = makeQueueItem(pdf, 'pdf', 'pdf', 'pdf');
    item.options.pdf.rotate = 90;
    item.options.pdf.watermarkText = 'CONFIDENTIAL';
    item.options.pdf.addPageNumbers = true;
    item.options.pdf.stripMetadata = true;

    const result = await pdfEngine.convert(item, () => {});
    expect(result.mimeType).toBe('application/pdf');
    expect(result.metadata?.rotated).toBe(90);
    expect(result.metadata?.watermark).toBe('yes');
    expect(result.metadata?.pageNumbers).toBe('yes');
    expect(result.metadata?.metadataStripped).toBe('yes');

    const loaded = await PDFDocument.load(await readBlob(result.blob));
    expect(loaded.getPageCount()).toBe(2);
    expect(loaded.getPage(0).getRotation().angle).toBe(90);
  });
});
