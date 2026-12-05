import test from "node:test";
import assert from "node:assert/strict";
import { stripImageMetadata } from "./imageSanitizer";

test("strips APP1 EXIF/GPS and COM segments from JPEG while preserving image data", () => {
  const soi = Buffer.from([0xff, 0xd8]);
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46]); // APP0 JFIF
  const exifPayload = Buffer.from("Exif\0\0GPSLatitude=9.03", "ascii");
  const app1 = Buffer.concat([
    Buffer.from([0xff, 0xe1]),
    Buffer.from([(exifPayload.length + 2) >> 8, (exifPayload.length + 2) & 0xff]),
    exifPayload,
  ]);
  const commentPayload = Buffer.from("SecretCameraModel", "ascii");
  const com = Buffer.concat([
    Buffer.from([0xff, 0xfe]),
    Buffer.from([(commentPayload.length + 2) >> 8, (commentPayload.length + 2) & 0xff]),
    commentPayload,
  ]);
  const sosAndEoi = Buffer.from([0xff, 0xda, 0x00, 0x04, 0x01, 0x02, 0xff, 0xd9]);

  const input = Buffer.concat([soi, app0, app1, com, sosAndEoi]);
  const { buffer, exifStripped } = stripImageMetadata(input, "image/jpeg");

  assert.equal(exifStripped, true);
  assert.equal(buffer.includes(Buffer.from("GPSLatitude")), false);
  assert.equal(buffer.includes(Buffer.from("SecretCameraModel")), false);
  assert.equal(buffer.includes(app0), true);
  assert.equal(buffer.includes(sosAndEoi), true);
});

test("strips eXIf and tEXt chunks from PNG while preserving IHDR/IDAT/IEND", () => {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const makeChunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.from([0, 0, 0, 0]);
    return Buffer.concat([len, Buffer.from(type, "ascii"), data, crc]);
  };

  const ihdr = makeChunk("IHDR", Buffer.alloc(13, 1));
  const exif = makeChunk("eXIf", Buffer.from("GPSCoordinatesHere", "ascii"));
  const text = makeChunk("tEXt", Buffer.from("Author\0PrivateName", "ascii"));
  const idat = makeChunk("IDAT", Buffer.from([10, 20, 30]));
  const iend = makeChunk("IEND", Buffer.alloc(0));

  const input = Buffer.concat([sig, ihdr, exif, text, idat, iend]);
  const { buffer, exifStripped } = stripImageMetadata(input, "image/png");

  assert.equal(exifStripped, true);
  assert.equal(buffer.includes(Buffer.from("eXIf")), false);
  assert.equal(buffer.includes(Buffer.from("PrivateName")), false);
  assert.equal(buffer.includes(Buffer.from("IHDR")), true);
  assert.equal(buffer.includes(Buffer.from("IDAT")), true);
  assert.equal(buffer.includes(Buffer.from("IEND")), true);
});

test("rejects invalid non-JPEG buffer masquerading as image/jpeg", () => {
  assert.throws(
    () => stripImageMetadata(Buffer.from("not-an-image"), "image/jpeg"),
    /Invalid JPEG/,
  );
});
