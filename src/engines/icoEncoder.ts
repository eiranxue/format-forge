export interface IcoFrame {
  width: number;
  height: number;
  pngBytes: Uint8Array;
}

const ICONDIR_SIZE = 6;
const ICONDIRENTRY_SIZE = 16;

/**
 * Encodes one or more PNG-compressed frames into a multi-resolution Windows `.ico`
 * binary (Vista+ PNG-in-ICO specification).
 *
 * Layout (little-endian):
 * - ICONDIR (6 bytes): reserved=0, type=1 (icon), count=frames.length
 * - ICONDIRENTRY[count] (16 bytes each): width/height (256 encoded as 0), palette=0,
 *   reserved=0, planes=1, bpp=32, dataSize, dataOffset
 * - Concatenated PNG payloads
 */
export function encodeIco(frames: readonly IcoFrame[]): Uint8Array<ArrayBuffer> {
  if (frames.length === 0) {
    throw new Error('encodeIco requires at least one frame.');
  }
  if (frames.length > 0xffff) {
    throw new Error(`encodeIco supports at most 65535 frames, got ${frames.length}.`);
  }

  let payloadLength = 0;
  for (const frame of frames) {
    const w = Math.round(frame.width);
    const h = Math.round(frame.height);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || w > 256 || h < 1 || h > 256) {
      throw new Error(`Invalid ICO frame dimensions: ${frame.width}x${frame.height} (expected 1..256).`);
    }
    if (frame.pngBytes.byteLength === 0) {
      throw new Error('ICO frame PNG payload cannot be empty.');
    }
    payloadLength += frame.pngBytes.byteLength;
  }

  const headerSize = ICONDIR_SIZE + ICONDIRENTRY_SIZE * frames.length;
  const totalSize = headerSize + payloadLength;
  const output = new Uint8Array(totalSize);
  const view = new DataView(output.buffer, output.byteOffset, output.byteLength);

  // ICONDIR header
  view.setUint16(0, 0, true); // Reserved
  view.setUint16(2, 1, true); // Image type: 1 = ICO
  view.setUint16(4, frames.length, true); // Number of images

  let entryOffset = ICONDIR_SIZE;
  let dataOffset = headerSize;

  for (const frame of frames) {
    const w = Math.round(frame.width);
    const h = Math.round(frame.height);
    const size = frame.pngBytes.byteLength;

    // ICONDIRENTRY (16 bytes)
    output[entryOffset] = w === 256 ? 0 : w; // Width (0 represents 256)
    output[entryOffset + 1] = h === 256 ? 0 : h; // Height (0 represents 256)
    output[entryOffset + 2] = 0; // Color count in palette (0 = >=256 / truecolor)
    output[entryOffset + 3] = 0; // Reserved
    view.setUint16(entryOffset + 4, 1, true); // Color planes
    view.setUint16(entryOffset + 6, 32, true); // Bits per pixel
    view.setUint32(entryOffset + 8, size, true); // Image data size in bytes
    view.setUint32(entryOffset + 12, dataOffset, true); // Offset from start of file

    output.set(frame.pngBytes, dataOffset);

    entryOffset += ICONDIRENTRY_SIZE;
    dataOffset += size;
  }

  return output;
}

/**
 * Encodes an HTMLCanvasElement as a PNG byte array.
 */
export async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array<ArrayBuffer>> {
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), 'image/png');
  });

  if (!blob) {
    throw new Error('Failed to encode canvas frame to PNG.');
  }

  const buffer = await blob.arrayBuffer();
  return new Uint8Array(buffer);
}
