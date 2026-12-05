/**
 * Pure-TypeScript server-side image metadata & EXIF stripper.
 * Removes EXIF (including GPS coordinates), XMP, IPTC, ICC/comments, and PNG
 * text/time/eXIf chunks before storing images in private GridFS storage.
 */

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function isSupportedSanitizedImageMime(mimeType: string): boolean {
  return (
    mimeType === "image/jpeg" ||
    mimeType === "image/png" ||
    mimeType === "image/webp" ||
    mimeType === "image/gif"
  );
}

function stripJpegMetadata(input: Buffer): Buffer {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) {
    throw new Error("Invalid JPEG file.");
  }

  const parts: Buffer[] = [input.subarray(0, 2)]; // SOI 0xFFD8
  let offset = 2;

  while (offset < input.length) {
    // Skip any padding 0xFF bytes
    while (offset < input.length && input[offset] !== 0xff) {
      offset += 1;
    }
    if (offset >= input.length) break;

    while (offset + 1 < input.length && input[offset + 1] === 0xff) {
      offset += 1;
    }
    if (offset + 1 >= input.length) break;

    const marker = input[offset + 1];

    // EOI (0xD9): end of image
    if (marker === 0xd9) {
      parts.push(input.subarray(offset, offset + 2));
      break;
    }

    // Standalone markers (TEM, RST0..RST7)
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      parts.push(input.subarray(offset, offset + 2));
      offset += 2;
      continue;
    }

    // SOS (0xDA): remainder of image stream until EOI (0xFFD9)
    if (marker === 0xda) {
      parts.push(input.subarray(offset));
      break;
    }

    if (offset + 4 > input.length) {
      throw new Error("Truncated JPEG segment.");
    }

    const segmentLength = input.readUInt16BE(offset + 2);
    if (segmentLength < 2 || offset + 2 + segmentLength > input.length) {
      throw new Error("Invalid JPEG segment length.");
    }

    const segmentEnd = offset + 2 + segmentLength;

    // Strip APP1..APP15 (0xE1..0xEF: EXIF, XMP, ICC, Adobe, IPTC, etc.) and COM (0xFE).
    // Preserve APP0 (0xE0: JFIF) and all image decoding tables/headers.
    const shouldStrip =
      (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;

    if (!shouldStrip) {
      parts.push(input.subarray(offset, segmentEnd));
    }

    offset = segmentEnd;
  }

  return Buffer.concat(parts);
}

const PNG_STRIP_CHUNKS = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);

function stripPngMetadata(input: Buffer): Buffer {
  if (input.length < 8 || !input.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error("Invalid PNG file.");
  }

  const parts: Buffer[] = [input.subarray(0, 8)];
  let offset = 8;

  while (offset + 12 <= input.length) {
    const length = input.readUInt32BE(offset);
    const type = input.subarray(offset + 4, offset + 8).toString("ascii");
    const totalChunkSize = 12 + length;

    if (offset + totalChunkSize > input.length) {
      throw new Error("Truncated PNG chunk.");
    }

    if (!PNG_STRIP_CHUNKS.has(type)) {
      parts.push(input.subarray(offset, offset + totalChunkSize));
    }

    offset += totalChunkSize;
    if (type === "IEND") break;
  }

  return Buffer.concat(parts);
}

function stripWebpMetadata(input: Buffer): Buffer {
  if (
    input.length < 12 ||
    input.subarray(0, 4).toString("ascii") !== "RIFF" ||
    input.subarray(8, 12).toString("ascii") !== "WEBP"
  ) {
    throw new Error("Invalid WebP file.");
  }

  const chunks: Buffer[] = [];
  let offset = 12;

  while (offset + 8 <= input.length) {
    const fourCC = input.subarray(offset, offset + 4).toString("ascii");
    const chunkSize = input.readUInt32LE(offset + 4);
    const paddedSize = chunkSize + (chunkSize % 2);
    const totalSize = 8 + paddedSize;

    if (offset + totalSize > input.length) {
      throw new Error("Truncated WebP chunk.");
    }

    if (fourCC !== "EXIF" && fourCC !== "XMP ") {
      chunks.push(input.subarray(offset, offset + totalSize));
    }

    offset += totalSize;
  }

  const payload = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(4 + payload.length, 4);
  header.write("WEBP", 8, "ascii");
  return Buffer.concat([header, payload]);
}

function stripGifMetadata(input: Buffer): Buffer {
  if (input.length < 14) {
    throw new Error("Invalid GIF file.");
  }
  const sig = input.subarray(0, 6).toString("ascii");
  if (sig !== "GIF87a" && sig !== "GIF89a") {
    throw new Error("Invalid GIF signature.");
  }

  // Strip GIF Comment Extensions (0x21 0xFE <sub-blocks> 0x00)
  const parts: Buffer[] = [];
  const packed = input[10];
  const hasGct = (packed & 0x80) !== 0;
  const gctSize = hasGct ? 3 * (1 << ((packed & 0x07) + 1)) : 0;
  let offset = 13 + gctSize;

  if (offset > input.length) {
    throw new Error("Truncated GIF header.");
  }
  parts.push(input.subarray(0, offset));

  const skipSubBlocks = (pos: number): number => {
    while (pos < input.length) {
      const size = input[pos];
      pos += 1;
      if (size === 0) return pos;
      pos += size;
    }
    return input.length;
  };

  while (offset < input.length) {
    const blockId = input[offset];
    if (blockId === 0x3b) {
      // Trailer
      parts.push(input.subarray(offset, offset + 1));
      break;
    }
    if (blockId === 0x21 && offset + 1 < input.length) {
      const label = input[offset + 1];
      if (label === 0xfe) {
        // Comment extension — strip
        offset = skipSubBlocks(offset + 2);
        continue;
      }
      if (label === 0xf9 && offset + 8 <= input.length) {
        // Graphic Control Extension (fixed 8 bytes)
        parts.push(input.subarray(offset, offset + 8));
        offset += 8;
        continue;
      }
      // Other extensions (e.g. Application Extension NETSCAPE2.0)
      const start = offset;
      if (offset + 2 >= input.length) break;
      const extHeaderSize = input[offset + 2];
      offset = skipSubBlocks(offset + 3 + extHeaderSize);
      parts.push(input.subarray(start, offset));
      continue;
    }
    if (blockId === 0x2c && offset + 10 <= input.length) {
      // Image descriptor
      const start = offset;
      const imgPacked = input[offset + 9];
      const hasLct = (imgPacked & 0x80) !== 0;
      const lctSize = hasLct ? 3 * (1 << ((imgPacked & 0x07) + 1)) : 0;
      offset = offset + 10 + lctSize;
      if (offset >= input.length) break;
      offset += 1; // LZW min code size
      offset = skipSubBlocks(offset);
      parts.push(input.subarray(start, offset));
      continue;
    }
    // Fallback: stop on unknown structure
    parts.push(input.subarray(offset));
    break;
  }

  return Buffer.concat(parts);
}

/**
 * Validates the image format by magic bytes and strips EXIF/GPS/XMP/comment
 * metadata from JPEG, PNG, WebP, and GIF buffers.
 */
export function stripImageMetadata(
  buffer: Buffer,
  mimeType: string,
): { buffer: Buffer; exifStripped: boolean } {
  if (mimeType === "image/jpeg") {
    return { buffer: stripJpegMetadata(buffer), exifStripped: true };
  }
  if (mimeType === "image/png") {
    return { buffer: stripPngMetadata(buffer), exifStripped: true };
  }
  if (mimeType === "image/webp") {
    return { buffer: stripWebpMetadata(buffer), exifStripped: true };
  }
  if (mimeType === "image/gif") {
    return { buffer: stripGifMetadata(buffer), exifStripped: true };
  }

  throw new Error("Unsupported image format for metadata removal.");
}
