/**
 * Paths of dropped and pasted files, from the desktop bridge (`window.loop.files`).
 *
 * Delta puts a file that is not an image into the message as its path, so the
 * agent reads it from disk. The renderer cannot see paths itself; the preload
 * asks Electron (`webUtils.getPathForFile`) and main reads the files copied in
 * Finder / Explorer off the OS clipboard.
 */
interface FilesBridge {
  pathFor(file: File): string | null;
  clipboardPaths(): Promise<string[]>;
}

function bridge(): FilesBridge | undefined {
  return (window as unknown as { loop?: { files?: FilesBridge } }).loop?.files;
}

export function pathForFile(file: File): string | null {
  return bridge()?.pathFor(file) ?? null;
}

export async function clipboardFilePaths(): Promise<string[]> {
  try {
    return (await bridge()?.clipboardPaths()) ?? [];
  } catch {
    return [];
  }
}

export function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/** Paths as they go into the prompt: space-separated, a path with spaces quoted. */
export function pathsAsText(paths: readonly string[]): string {
  return paths.map((path) => (/\s/.test(path) ? `"${path}"` : path)).join(" ");
}
