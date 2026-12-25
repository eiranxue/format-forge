const BMP_FILE_HEADER_SIZE = 14;
const BMP_INFO_HEADER_SIZE = 40;
const BMP_HEADER_SIZE = BMP_FILE_HEADER_SIZE + BMP_INFO_HEADER_SIZE;
const PIXELS_PER_METER_72_DPI = 2835;

export type BmpImageData = Pick<ImageData, 'width' | 'height' | 'data'>;

/**
 * Encodes RGBA `ImageData` into an uncompressed 32-bit BGRA BMP binary
 * (`BITMAPFILEHEADER` + 40-byte `BITMAPINFOHEADER`, bottom-up scanlines).
 */
export function encodeBmp(imageData: BmpImageData): Uint8Array<ArrayBuffer> {
  const width = Math.floor(imageData.width);
  const height = Math.floor(imageData.height);

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error(`Invalid BMP dimensions: ${imageData.width}x${imageData.height}.`);
  }

  const requiredLength = width * height * 4;
  if (imageData.data.length < requiredLength) {
    throw new Error(
      `ImageData buffer too small: expected at least ${requiredLength} bytes, got ${imageData.data.length}.`,
    );
  }

  const rowStride = width * 4; // Naturally 4-byte aligned for 32-bit pixels
  const pixelDataSize = rowStride * height;
  const fileSize = BMP_HEADER_SIZE + pixelDataSize;

  const output = new Uint8Array(fileSize);
  const view = new DataView(output.buffer, output.byteOffset, output.byteLength);

  // BITMAPFILEHEADER (14 bytes)
  output[0] = 0x42; // 'B'
  output[1] = 0x4d; // 'M'
  view.setUint32(2, fileSize, true); // File size in bytes
  view.setUint16(6, 0, true); // Reserved1
  view.setUint16(8, 0, true); // Reserved2
  view.setUint32(10, BMP_HEADER_SIZE, true); // Offset to pixel array

  // BITMAPINFOHEADER (40 bytes)
  view.setUint32(14, BMP_INFO_HEADER_SIZE, true); // DIB header size
  view.setInt32(18, width, true); // Image width
  view.setInt32(22, height, true); // Image height (positive = bottom-up)
  view.setUint16(26, 1, true); // Color planes
  view.setUint16(28, 32, true); // Bits per pixel (BGRA)
  view.setUint32(30, 0, true); // Compression: BI_RGB (none)
  view.setUint32(34, pixelDataSize, true); // Raw bitmap data size
  view.setInt32(38, PIXELS_PER_METER_72_DPI, true); // Horizontal resolution
  view.setInt32(42, PIXELS_PER_METER_72_DPI, true); // Vertical resolution
  view.setUint32(46, 0, true); // Colors in palette
  view.setUint32(50, 0, true); // Important colors

  // Pixel data: bottom-up rows, BGRA channel order
  const src = imageData.data;
  for (let dstY = 0; dstY < height; dstY += 1) {
    const srcY = height - 1 - dstY;
    let srcIndex = srcY * rowStride;
    let dstIndex = BMP_HEADER_SIZE + dstY * rowStride;

    for (let x = 0; x < width; x += 1) {
      output[dstIndex] = src[srcIndex + 2]; // B
      output[dstIndex + 1] = src[srcIndex + 1]; // G
      output[dstIndex + 2] = src[srcIndex]; // R
      output[dstIndex + 3] = src[srcIndex + 3]; // A
      srcIndex += 4;
      dstIndex += 4;
    }
  }

  return output;
}
