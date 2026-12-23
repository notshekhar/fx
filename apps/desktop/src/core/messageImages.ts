/**
 * A thread's images, kept as files under oren's home: the ones the person sent
 * with a message, and the ones its tools returned (acp/imageOutput.ts). So the
 * thread still shows them after a restart, and after an agent's temporary
 * screenshot is gone. A thread moved from another machine keeps the files it
 * mentions here too (threadMove.ts). Only the paths go into the transcript — an
 * `attached-images` event, or the call's output; the bytes would bloat every
 * replay. The renderer
 * loads them over `oren-image://`, which serves only these image types.
 */
import { appendFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { TranscriptEvent } from "@oren/transcript";

export interface SentImage {
  readonly data: string;
  readonly mediaType: string;
}

const EXTENSION_OF: Readonly<Record<string, string>> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

export class MessageImages {
  constructor(readonly root: string) {}

  /** Writes the images of a message (or a tool call, by its id) and returns their paths; a type oren can't show is skipped. */
  save(sessionId: string, messageId: string, images: readonly SentImage[]): string[] {
    const shown = images.flatMap((image) => {
      const extension = EXTENSION_OF[image.mediaType.toLowerCase()];
      return extension ? [{ image, extension }] : [];
    });
    if (shown.length === 0) return [];
    const folder = this.#folder(sessionId);
    mkdirSync(folder, { recursive: true });
    return shown.map(({ image, extension }, index) => {
      const path = join(folder, `${safeName(messageId)}-${index}${extension}`);
      writeFileSync(path, Buffer.from(image.data, "base64"));
      return path;
    });
  }

  /** The event that puts saved images on the user message just before it. */
  static event(paths: readonly string[]): TranscriptEvent | undefined {
    return paths.length > 0 ? { type: "attached-images", data: paths } : undefined;
  }

  /** The paths of everything kept for a thread. */
  list(sessionId: string): string[] {
    const folder = this.#folder(sessionId);
    try {
      return readdirSync(folder).map((name) => join(folder, name));
    } catch {
      return [];
    }
  }

  /** Writes a file that comes in pieces, under the name it has (`/` between its folders); returns its path. */
  keepPiece(sessionId: string, name: string, { bytes, first }: { bytes: Uint8Array; first: boolean }): string {
    const path = join(this.#folder(sessionId), ...safeParts(name));
    mkdirSync(dirname(path), { recursive: true });
    if (first) writeFileSync(path, bytes);
    else appendFileSync(path, bytes);
    return path;
  }

  /** A deleted thread's images go with it. */
  forget(sessionId: string): void {
    rmSync(this.#folder(sessionId), { recursive: true, force: true });
  }

  #folder(sessionId: string): string {
    return join(this.root, safeName(sessionId));
  }
}

/** A file's name from another machine, folder by folder: nothing in it may climb out of where it goes. */
export function safeParts(name: string): string[] {
  const parts = name.split("/");
  if (parts.some((part) => part === "" || part === "." || part === ".." || /[\\\0]/.test(part))) throw new Error("That isn't a file name.");
  return parts;
}

/** Ids come from the client: nothing in them may climb out of the folder. */
function safeName(id: string): string {
  return id.replace(/[^\w-]/g, "_");
}
