/**
 * Images on this machine, as URLs the renderer can load: fx's desktop serves
 * image files on `fx-image://` (apps/desktop/src/window/imageProtocol.ts),
 * since the page's policy never loads `file://`.
 */

/** Must match the desktop's IMAGE_SCHEME. */
const IMAGE_SCHEME = "fx-image";

const IMAGE_FILE = /\.(png|jpe?g|webp|gif|svg)$/i;

/** The absolute path a bare path or `file://` URL names; null for anything else. */
function localPathOf(source: string): string | null {
  const trimmed = source.trim();
  if (trimmed.startsWith("file://")) {
    try {
      return decodeURIComponent(new URL(trimmed).pathname);
    } catch {
      return null;
    }
  }
  return trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.includes("\n") ? trimmed : null;
}

/** The `fx-image://` URL for a local image file, or null when `source` isn't one. */
export function localImageUrl(source: string): string | null {
  const path = localPathOf(source);
  if (!path || !IMAGE_FILE.test(path)) return null;
  return `${IMAGE_SCHEME}://local${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** The file's name, for a preview's caption. */
export function localImageName(source: string): string {
  return source.trim().split("/").pop() ?? source;
}

/** The image a tool call saved, when its whole output is one local image path. */
export function savedImageOf(output: string | undefined): string | null {
  return output && localImageUrl(output) ? output.trim() : null;
}
