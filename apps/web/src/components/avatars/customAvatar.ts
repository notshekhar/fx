/**
 * Turning a picked image file into the profile picture setting.
 *
 * The picture lives inside client settings, which persist as one blob on every
 * change, so it is stored small: centre-cropped to a square and scaled to
 * AVATAR_PIXELS. That is about 10 KB, against megabytes for a phone photo.
 */

/** Twice the largest size the avatar is drawn at (36px swatch) for sharp retina edges. */
const AVATAR_PIXELS = 96;
const AVATAR_TYPE = "image/webp";
const AVATAR_QUALITY = 0.9;

/** The image types the file picker offers. */
export const AVATAR_ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/heic";

/** The largest centred square of a `width` × `height` image, as a crop box. */
export function centreSquare(width: number, height: number): { sx: number; sy: number; side: number } {
  const side = Math.min(width, height);
  return { sx: (width - side) / 2, sy: (height - side) / 2, side };
}

/** The file as a small square data URL, ready to store in settings. */
export async function avatarFromFile(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const { sx, sy, side } = centreSquare(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_PIXELS;
    canvas.height = AVATAR_PIXELS;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This window cannot draw images.");
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, sx, sy, side, side, 0, 0, AVATAR_PIXELS, AVATAR_PIXELS);
    return canvas.toDataURL(AVATAR_TYPE, AVATAR_QUALITY);
  } finally {
    bitmap.close();
  }
}
