/**
 * The paths of files copied in Finder / Explorer, read from the OS clipboard.
 *
 * A paste of copied files reaches the renderer as `File`s at best (often just
 * the file's icon, for an image) and never with a path. Delta turns a pasted
 * file into its path; for that, main reads the platform's own file list.
 */
import { clipboard } from "electron";
import { fileURLToPath } from "node:url";

import { pathsFromFilenamesPlist } from "./filenamesPlist.js";

function fromFileUrls(text: string): string[] {
  const paths: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const url = line.trim();
    if (!url.startsWith("file://")) continue;
    try {
      paths.push(fileURLToPath(url));
    } catch {
      // Not a local file URL.
    }
  }
  return paths;
}

export function clipboardFilePaths(): string[] {
  try {
    if (process.platform === "darwin") {
      const listed = pathsFromFilenamesPlist(clipboard.read("NSFilenamesPboardType"));
      if (listed.length > 0) return listed;
      return fromFileUrls(clipboard.read("public.file-url"));
    }
    if (process.platform === "win32") {
      const raw = clipboard.readBuffer("FileNameW");
      if (raw.length === 0) return [];
      return raw
        .toString("utf16le")
        .split("\u0000")
        .map((path) => path.trim())
        .filter(Boolean);
    }
    return fromFileUrls(clipboard.read("text/uri-list"));
  } catch {
    return [];
  }
}
