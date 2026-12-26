import { describe, expect, it } from 'vitest';
import { computeMd5, computeAllHashes } from '@/lib/cryptoHash';
import {
  hexToRgb,
  hslToRgb,
  normalizeHex,
  rgbToHex,
  rgbToHsl,
  rgbToOklch,
  wcagContrastRatio,
} from '@/lib/colorUtils';
import { applyRenamePattern } from '@/lib/fileUtils';

describe('cryptoHash', () => {
  it('computes RFC 1321 MD5 test vectors accurately', () => {
    const enc = new TextEncoder();
    expect(computeMd5(enc.encode(''))).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(computeMd5(enc.encode('a'))).toBe('0cc175b9c0f1b6a831c399e269772661');
    expect(computeMd5(enc.encode('abc'))).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(computeMd5(enc.encode('message digest'))).toBe('f96b697d7cb7938d525a2f31aaf161d0');
  });

  it('computes MD5 + SHA-256 bundle via computeAllHashes', async () => {
    const data = new TextEncoder().encode('abc');
    const bundle = await computeAllHashes(data);
    expect(bundle.md5).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(bundle.bytes).toBe(3);
    if (bundle.sha256) {
      expect(bundle.sha256).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    }
  });
});

describe('colorUtils', () => {
  it('converts HEX, RGB, HSL, and OKLCH cleanly', () => {
    expect(normalizeHex('#ABC')).toBe('#aabbcc');
    expect(normalizeHex('6366f1')).toBe('#6366f1');
    expect(normalizeHex('nope')).toBeNull();

    const rgb = hexToRgb('#6366f1')!;
    expect(rgb).toEqual({ r: 99, g: 102, b: 241 });
    expect(rgbToHex(rgb)).toBe('#6366f1');

    const hsl = rgbToHsl(rgb);
    expect(hsl.h).toBeGreaterThanOrEqual(235);
    expect(hsl.h).toBeLessThanOrEqual(242);
    const roundtrip = hslToRgb(hsl);
    expect(Math.abs(roundtrip.r - rgb.r)).toBeLessThanOrEqual(3);

    const oklch = rgbToOklch(rgb);
    expect(oklch.l).toBeGreaterThan(50);
    expect(oklch.c).toBeGreaterThan(0.15);
  });

  it('computes WCAG contrast ratios accurately', () => {
    const black = { r: 0, g: 0, b: 0 };
    const white = { r: 255, g: 255, b: 255 };
    expect(wcagContrastRatio(black, white)).toBe(21);
    expect(wcagContrastRatio(white, white)).toBe(1);
  });
});

describe('applyRenamePattern', () => {
  it('substitutes {name}, {index}, and {date} tokens while preserving extension', () => {
    expect(applyRenamePattern('photo.webp', '{name}', 0)).toBe('photo.webp');
    expect(applyRenamePattern('photo.webp', '{name}_{index}', 0)).toBe('photo_01.webp');
    expect(applyRenamePattern('photo.webp', 'out_{index}_{name}', 11)).toBe('out_12_photo.webp');
    const dated = applyRenamePattern('report.pdf', '{date}_{name}', 0);
    expect(dated).toMatch(/^\d{4}-\d{2}-\d{2}_report\.pdf$/);
  });
});
