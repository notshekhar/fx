/**
 * Image files, on this machine or another one oren works on, as URLs the
 * renderer can load: oren's desktop serves them on `oren-image://` (apps/desktop/src/window/imageProtocol.ts),
 * since the page's policy never loads `file://`.
 */

/** Must match the desktop's IMAGE_SCHEME. */
const IMAGE_SCHEME = "oren-image";

/** The URL's host for this machine's files; another machine's is its id. */
const THIS_MACHINE = "local";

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

/** The `oren-image://` URL for an image file on `machineId` (null: this machine), or null when `source` isn't one. */
export function localImageUrl(source: string, machineId: string | null = null): string | null {
  const path = localPathOf(source);
  if (!path || !IMAGE_FILE.test(path)) return null;
  return `${IMAGE_SCHEME}://${machineId ?? THIS_MACHINE}${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** The file's name, for a preview's caption. */
export function localImageName(source: string): string {
  return source.trim().split("/").pop() ?? source;
}

/** An agent's own tool for making or changing pictures, by any agent's name for it: `generate_image`, `imagegen`, `x__edit_image`. */
const IMAGE_TOOL = /(generat|creat|edit|mak)\w*?image|image_?-?(gen|edit)/i;

/**
 * The picture a call made, for the chat to show: the last line of an image
 * tool's output that names a local image. Codex puts the prompt it used above
 * it. Any other tool only looked at a picture (reading one, a screenshot), and
 * its row stays a row.
 */
export function generatedImageOf(tool: { readonly name: string; readonly output?: string | undefined }): string | null {
  const ownName = tool.name.split("__").pop()!;
  if (!tool.output || !IMAGE_TOOL.test(ownName)) return null;
  return tool.output.split("\n").findLast((line) => localImageUrl(line) !== null)?.trim() ?? null;
}
