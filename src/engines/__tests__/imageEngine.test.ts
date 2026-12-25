import { describe, expect, it } from 'vitest';
import { encodeBmp } from '../bmpEncoder';
import { encodeIco } from '../icoEncoder';
import { computeTargetDimensions, inspectImageExif } from '../imageEngine';

function createSyntheticJpegWithApp1(payload: Uint8Array): File {
  const segmentLength = payload.length + 2;
  const bytes = new Uint8Array(2 + 2 + 2 + payload.length + 2);
  bytes[0] = 0xff;
  bytes[1] = 0xd8; // SOI
  bytes[2] = 0xff;
  bytes[3] = 0xe1; // APP1
  bytes[4] = (segmentLength >> 8) & 0xff;
  bytes[5] = segmentLength & 0xff;
  bytes.set(payload, 6);
  const eoiOffset = 6 + payload.length;
  bytes[eoiOffset] = 0xff;
  bytes[eoiOffset + 1] = 0xd9; // EOI
  return new File([bytes], 'photo.jpg', { type: 'image/jpeg' });
}

function createExifApp1Payload(options?: { make?: string; includeGps?: boolean }): Uint8Array {
  const make = options?.make ?? 'Canon';
  const makeBytes = new TextEncoder().encode(`${make}\0`);
  const entries = options?.includeGps ? 2 : 1;
  const ifd0Offset = 8;
  const ifdSize = 2 + entries * 12 + 4;
  const dataOffset = ifd0Offset + ifdSize;
  const tiffLength = dataOffset + (makeBytes.length > 4 ? makeBytes.length : 0);

  const buf = new Uint8Array(6 + tiffLength);
  // "Exif\0\0"
  buf.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 0);

  const tiff = new DataView(buf.buffer, 6, tiffLength);
  // Little-endian TIFF header "II", magic 42, IFD0 offset 8
  buf[6] = 0x49;
  buf[7] = 0x49;
  tiff.setUint16(2, 42, true);
  tiff.setUint32(4, ifd0Offset, true);

  tiff.setUint16(ifd0Offset, entries, true);

  // Entry 0: Make (0x010F), ASCII (2)
  const e0 = ifd0Offset + 2;
  tiff.setUint16(e0, 0x010f, true);
  tiff.setUint16(e0 + 2, 2, true);
  tiff.setUint32(e0 + 4, makeBytes.length, true);
  if (makeBytes.length <= 4) {
    buf.set(makeBytes, 6 + e0 + 8);
  } else {
    tiff.setUint32(e0 + 8, dataOffset, true);
    buf.set(makeBytes, 6 + dataOffset);
  }

  // Entry 1: GPS IFD pointer (0x8825)
  if (options?.includeGps) {
    const e1 = ifd0Offset + 2 + 12;
    tiff.setUint16(e1, 0x8825, true);
    tiff.setUint16(e1 + 2, 4, true);
    tiff.setUint32(e1 + 4, 1, true);
    tiff.setUint32(e1 + 8, 0, true);
  }

  return buf;
}

describe('encodeIco', () => {
  it('writes valid ICONDIR, ICONDIRENTRY (with 256 encoded as 0), and payload offsets', () => {
    const frame16 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x01]);
    const frame256 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x02, 0x03, 0x04]);

    const ico = encodeIco([
      { width: 16, height: 16, pngBytes: frame16 },
      { width: 256, height: 256, pngBytes: frame256 },
    ]);
    const view = new DataView(ico.buffer, ico.byteOffset, ico.byteLength);

    // ICONDIR header
    expect(view.getUint16(0, true)).toBe(0); // reserved
    expect(view.getUint16(2, true)).toBe(1); // type = ICO
    expect(view.getUint16(4, true)).toBe(2); // count = 2

    const expectedHeaderEnd = 6 + 16 * 2;
    expect(ico.byteLength).toBe(expectedHeaderEnd + frame16.byteLength + frame256.byteLength);

    // Entry 0: 16x16
    expect(ico[6]).toBe(16);
    expect(ico[7]).toBe(16);
    expect(view.getUint16(10, true)).toBe(1); // planes
    expect(view.getUint16(12, true)).toBe(32); // bpp
    expect(view.getUint32(14, true)).toBe(frame16.byteLength);
    expect(view.getUint32(18, true)).toBe(expectedHeaderEnd);

    // Entry 1: 256x256 -> encoded as 0, 0
    expect(ico[22]).toBe(0);
    expect(ico[23]).toBe(0);
    expect(view.getUint32(30, true)).toBe(frame256.byteLength);
    expect(view.getUint32(34, true)).toBe(expectedHeaderEnd + frame16.byteLength);

    // Payloads match verbatim
    expect(ico.subarray(expectedHeaderEnd, expectedHeaderEnd + frame16.byteLength)).toEqual(frame16);
    expect(ico.subarray(expectedHeaderEnd + frame16.byteLength)).toEqual(frame256);
  });

  it('throws on empty frames or out-of-range dimensions', () => {
    expect(() => encodeIco([])).toThrow();
    expect(() => encodeIco([{ width: 512, height: 512, pngBytes: new Uint8Array([1]) }])).toThrow();
  });
});

describe('encodeBmp', () => {
  it('writes BM signature, headers, dimensions, and bottom-up BGRA pixels', () => {
    // 2x2 image:
    // Top row (y=0):    red (255,0,0,255), green (0,255,0,255)
    // Bottom row (y=1): blue (0,0,255,255), semi-white (200,210,220,128)
    const imageData = {
      width: 2,
      height: 2,
      data: new Uint8ClampedArray([
        255, 0, 0, 255, 0, 255, 0, 255,
        0, 0, 255, 255, 200, 210, 220, 128,
      ]),
    };

    const bmp = encodeBmp(imageData);
    const view = new DataView(bmp.buffer, bmp.byteOffset, bmp.byteLength);

    // BITMAPFILEHEADER
    expect(String.fromCharCode(bmp[0], bmp[1])).toBe('BM');
    expect(view.getUint32(2, true)).toBe(54 + 16);
    expect(view.getUint32(10, true)).toBe(54);

    // BITMAPINFOHEADER
    expect(view.getUint32(14, true)).toBe(40);
    expect(view.getInt32(18, true)).toBe(2); // width
    expect(view.getInt32(22, true)).toBe(2); // height (positive = bottom-up)
    expect(view.getUint16(26, true)).toBe(1); // planes
    expect(view.getUint16(28, true)).toBe(32); // bpp
    expect(view.getUint32(30, true)).toBe(0); // BI_RGB
    expect(view.getUint32(34, true)).toBe(16); // pixel data size

    // Bottom-up BGRA pixels: first row in BMP is image row y=1
    expect(Array.from(bmp.subarray(54, 70))).toEqual([
      255, 0, 0, 255, // blue in BGRA
      220, 210, 200, 128, // semi-white in BGRA
      0, 0, 255, 255, // red in BGRA
      0, 255, 0, 255, // green in BGRA
    ]);
  });
});

describe('computeTargetDimensions', () => {
  it('preserves aspect ratio when only width or height is provided', () => {
    expect(
      computeTargetDimensions(1600, 800, { width: 400, keepAspectRatio: true, rotate: 0 }),
    ).toEqual({ width: 400, height: 200, drawWidth: 400, drawHeight: 200 });

    expect(
      computeTargetDimensions(1600, 800, { height: 200, keepAspectRatio: true, rotate: 0 }),
    ).toEqual({ width: 400, height: 200, drawWidth: 400, drawHeight: 200 });
  });

  it('fits inside bounding box when both dimensions and keepAspectRatio are set', () => {
    expect(
      computeTargetDimensions(1600, 800, {
        width: 500,
        height: 500,
        keepAspectRatio: true,
        rotate: 0,
      }),
    ).toEqual({ width: 500, height: 250, drawWidth: 500, drawHeight: 250 });

    expect(
      computeTargetDimensions(1600, 800, {
        width: 500,
        height: 500,
        keepAspectRatio: false,
        rotate: 0,
      }),
    ).toEqual({ width: 500, height: 500, drawWidth: 500, drawHeight: 500 });
  });

  it('applies scalePercent and swaps axes for 90/270 degree rotations', () => {
    expect(
      computeTargetDimensions(1000, 500, {
        scalePercent: 50,
        keepAspectRatio: true,
        rotate: 0,
      }),
    ).toEqual({ width: 500, height: 250, drawWidth: 500, drawHeight: 250 });

    expect(
      computeTargetDimensions(1000, 500, {
        scalePercent: 50,
        keepAspectRatio: true,
        rotate: 90,
      }),
    ).toEqual({ width: 250, height: 500, drawWidth: 500, drawHeight: 250 });

    expect(
      computeTargetDimensions(1000, 500, {
        scalePercent: 50,
        keepAspectRatio: true,
        rotate: 270,
      }),
    ).toEqual({ width: 250, height: 500, drawWidth: 500, drawHeight: 250 });

    expect(
      computeTargetDimensions(1000, 500, {
        keepAspectRatio: true,
        rotate: 180,
      }),
    ).toEqual({ width: 1000, height: 500, drawWidth: 1000, drawHeight: 500 });
  });
});

describe('inspectImageExif', () => {
  it('detects EXIF, Camera Make, and GPS tags in JPEG APP1 segment', async () => {
    const file = createSyntheticJpegWithApp1(
      createExifApp1Payload({ make: 'Sony', includeGps: true }),
    );
    const summary = await inspectImageExif(file);
    expect(summary.hasExif).toBe(true);
    expect(summary.tags).toContain('EXIF');
    expect(summary.tags).toContain('GPS');
    expect(summary.tags).toContain('Camera: Sony');
  });

  it('detects XMP in JPEG APP1 and eXIf/tEXt in PNG chunks', async () => {
    const xmpPrefix = new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>');
    const xmpFile = createSyntheticJpegWithApp1(xmpPrefix);
    expect(await inspectImageExif(xmpFile)).toEqual({ hasExif: true, tags: ['XMP'] });

    // Minimal PNG header + tEXt chunk with Adobe XMP keyword + IEND
    const textData = new TextEncoder().encode('XML:com.adobe.xmp\0<x:xmpmeta/>');
    const png = new Uint8Array(8 + (12 + textData.length) + 12);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    const view = new DataView(png.buffer);
    view.setUint32(8, textData.length, false);
    png.set(new TextEncoder().encode('tEXt'), 12);
    png.set(textData, 16);
    const iendOffset = 16 + textData.length + 4;
    view.setUint32(iendOffset, 0, false);
    png.set(new TextEncoder().encode('IEND'), iendOffset + 4);

    const pngFile = new File([png], 'meta.png', { type: 'image/png' });
    expect(await inspectImageExif(pngFile)).toEqual({ hasExif: true, tags: ['XMP'] });
  });

  it('returns hasExif=false for JPEG without metadata segments and invalid files', async () => {
    const cleanJpeg = new File(
      [new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xda, 0xff, 0xd9])],
      'clean.jpg',
      { type: 'image/jpeg' },
    );
    expect(await inspectImageExif(cleanJpeg)).toEqual({ hasExif: false, tags: [] });

    const invalidFile = new File([new Uint8Array([1, 2, 3])], 'broken.bin');
    expect(await inspectImageExif(invalidFile)).toEqual({ hasExif: false, tags: [] });
  });
});
