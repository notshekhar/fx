/**
 * Images inside a tool's result.
 *
 * An agent that reads an image reports the picture itself, as base64. Kept
 * in the thread it would be saved with it, held in memory for as long as the
 * thread is, and sent to the window each time it opens (measured: 119 MB of a
 * 149 MB database). So the bytes go to a file and the output holds its path,
 * which the row draws as the picture.
 */

export interface OutputImage {
  /** Base64. */
  readonly data: string;
  readonly mediaType: string;
}

/** Writes a call's images to files and returns their paths; one of a type oren can't show is left out. */
export type SaveImages = (toolCallId: string, images: readonly OutputImage[]) => readonly string[];

/** Blocks that carry a file: a PDF comes as a `document`, which oren can't draw but mustn't store either. */
const FILE_BLOCKS: ReadonlySet<unknown> = new Set(["image", "document", undefined]);

/**
 * A result that holds images as the call's output: its text, then each
 * image's path on a line of its own. Null for a result with no image in it.
 */
export function imageOutput(result: unknown, toolCallId: string, save: SaveImages | undefined): string | null {
  const blocks = blocksOf(result);
  const images = blocks.flatMap((block) => imageOf(block) ?? []);
  if (images.length === 0) return null;
  const paths = save?.(toolCallId, images) ?? [];
  return [...blocks.flatMap(textOf), ...(paths.length > 0 ? paths : images.map(({ mediaType }) => `[${mediaType}]`))].join("\n");
}

/** The result's content blocks: a bare list (Claude), `{ content }`, or MCP's `{ result: { content } }` (Codex). */
function blocksOf(result: unknown): readonly unknown[] {
  if (Array.isArray(result)) return result;
  const { content, result: inner, ImageContent: grokImage } = recordOf(result);
  if (Array.isArray(content)) return content;
  if (grokImage) return [grokImage];
  return inner === undefined || inner === null ? [] : blocksOf(inner);
}

/** One block's image: Claude nests it under `source`, MCP and ACP keep it flat, Grok has no `type`. */
function imageOf(block: unknown): OutputImage | null {
  const record = recordOf(block);
  // ACP wraps each block of a call's content once more.
  if (record["type"] === "content") return imageOf(record["content"]);
  if (!FILE_BLOCKS.has(record["type"])) return null;
  const { data, media_type, mimeType, mime_type } = { ...record, ...recordOf(record["source"]) };
  const mediaType = media_type ?? mimeType ?? mime_type;
  return typeof data === "string" && typeof mediaType === "string" ? { data, mediaType } : null;
}

function textOf(block: unknown): string[] {
  const record = recordOf(block);
  if (record["type"] === "content") return textOf(record["content"]);
  return record["type"] === "text" && typeof record["text"] === "string" ? [record["text"]] : [];
}

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}
