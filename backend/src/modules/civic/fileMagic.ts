import fs from "fs";

/**
 * Validates image file signature (magic bytes) for JPG, PNG, and WebP.
 */
export function hasValidImageSignature(
  filePath: string,
  mimeType: string,
): boolean {
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
    if (bytesRead < 4) return false;

    if (mimeType === "image/jpeg") {
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }

    if (mimeType === "image/png") {
      return (
        bytesRead >= 8 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
      );
    }

    if (mimeType === "image/webp") {
      return (
        bytesRead >= 12 &&
        buf.toString("ascii", 0, 4) === "RIFF" &&
        buf.toString("ascii", 8, 12) === "WEBP"
      );
    }

    return false;
  } finally {
    fs.closeSync(fd);
  }
}
