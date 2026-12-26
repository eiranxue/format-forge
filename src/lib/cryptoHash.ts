/**
 * Pure TypeScript MD5 (RFC 1321) + Web Crypto SHA-1 / SHA-256 / SHA-512 utilities.
 * 100% browser-local with zero external dependencies.
 */

const S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const K = new Uint32Array(64);
for (let i = 0; i < 64; i += 1) {
  K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
}

function leftRotate(x: number, c: number): number {
  return ((x << c) | (x >>> (32 - c))) >>> 0;
}

function toHexLittleEndian(word: number): string {
  let hex = '';
  for (let i = 0; i < 4; i += 1) {
    hex += ((word >>> (i * 8)) & 0xff).toString(16).padStart(2, '0');
  }
  return hex;
}

export function computeMd5(input: Uint8Array): string {
  const origBitLen = input.length * 8;
  const padZeroBytes = (56 - ((input.length + 1) % 64) + 64) % 64;
  const paddedLen = input.length + 1 + padZeroBytes + 8;
  const padded = new Uint8Array(paddedLen);
  padded.set(input);
  padded[input.length] = 0x80;

  const view = new DataView(padded.buffer);
  const lowBits = origBitLen >>> 0;
  const highBits = Math.floor(origBitLen / 0x100000000) >>> 0;
  view.setUint32(paddedLen - 8, lowBits, true);
  view.setUint32(paddedLen - 4, highBits, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let j = 0; j < 16; j += 1) {
      M[j] = view.getUint32(offset + j * 4, true);
    }

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i += 1) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }

      const sum = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      B = (B + leftRotate(sum, S[i])) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  return (
    toHexLittleEndian(a0) +
    toHexLittleEndian(b0) +
    toHexLittleEndian(c0) +
    toHexLittleEndian(d0)
  );
}

function bufferToHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export interface HashBundle {
  md5: string;
  sha1: string;
  sha256: string;
  sha512: string;
  bytes: number;
}

export async function computeAllHashes(data: Uint8Array): Promise<HashBundle> {
  const md5 = computeMd5(data);
  const owned = new Uint8Array(data.byteLength);
  owned.set(data);
  const buf = owned.buffer;

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const [s1, s256, s512] = await Promise.all([
      crypto.subtle.digest('SHA-1', buf),
      crypto.subtle.digest('SHA-256', buf),
      crypto.subtle.digest('SHA-512', buf),
    ]);
    return {
      md5,
      sha1: bufferToHex(s1),
      sha256: bufferToHex(s256),
      sha512: bufferToHex(s512),
      bytes: data.byteLength,
    };
  }

  return {
    md5,
    sha1: '',
    sha256: '',
    sha512: '',
    bytes: data.byteLength,
  };
}
