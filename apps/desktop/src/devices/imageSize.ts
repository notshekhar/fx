/** The pixel size of a PNG or JPEG, read from its header — no image library needed. */

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export interface PixelSize {
  readonly width: number;
  readonly height: number;
}

/** A PNG's IHDR chunk always comes first: width and height at bytes 16 and 20. */
function pngSize(data: Buffer): PixelSize | null {
  if (data.length < 24 || !data.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

/** Start-of-frame markers (SOF0-SOF15, minus DHT 0xc4, JPG 0xc8 and DAC 0xcc) carry the size. */
function isStartOfFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

function jpegSize(data: Buffer): PixelSize | null {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < data.length) {
    if (data[offset] !== 0xff) return null;
    const marker = data[offset + 1]!;
    if (isStartOfFrame(marker)) return { height: data.readUInt16BE(offset + 5), width: data.readUInt16BE(offset + 7) };
    offset += 2 + data.readUInt16BE(offset + 2);
  }
  return null;
}

export function imageSize(data: Buffer): PixelSize {
  const size = pngSize(data) ?? jpegSize(data);
  if (!size) throw new Error("the screenshot is neither a PNG nor a JPEG");
  return size;
}
