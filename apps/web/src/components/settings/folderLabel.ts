/** How Settings writes a folder: its path with the home part as `~`, and its own name. */

export function tildePath(path: string): string {
  return path.replace(/^\/(?:Users|home)\/[^/]+/, "~");
}

/** The last part of the path, ignoring a trailing `/`. */
export function folderName(path: string): string {
  return path.replace(/\/+$/, "").split("/").pop() || path;
}
