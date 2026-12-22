/** A person's messages as the content blocks an agent is prompted with. */
import { randomUUID } from "node:crypto";

import type { ContentBlock } from "@agentclientprotocol/sdk";

import type { SendParams } from "./turns.js";

/**
 * Queued messages as one: their text in order, a blank line apart, each
 * image kept where it was in its own message, and the choices of the last
 * one sent — the latest word on model, mode and thinking.
 */
export function combineQueued(queued: readonly SendParams[]): SendParams {
  const last = queued[queued.length - 1]!;
  const texts: string[] = [];
  const images: { data: string; mediaType: string; at?: number }[] = [];
  let offset = 0;
  for (const params of queued) {
    if (texts.length > 0) offset += 2;
    for (const image of params.images ?? []) {
      images.push({ ...image, at: offset + Math.min(params.input.length, image.at ?? 0) });
    }
    texts.push(params.input);
    offset += params.input.length;
  }
  const { messageId: _id, images: _images, ...choices } = last;
  return { ...choices, messageId: randomUUID(), input: texts.join("\n\n"), ...(images.length > 0 ? { images } : {}) };
}

export function textBlocks(texts: readonly (string | undefined)[]): ContentBlock[] {
  return texts.flatMap((text): ContentBlock[] => (text ? [{ type: "text", text }] : []));
}

/**
 * The prompt as ACP content: text and images in the order the person wrote
 * them, as Delta sends an image pasted mid-sentence. Images without a place
 * lead, as attachments always have.
 */
export function promptBlocks(params: SendParams): ContentBlock[] {
  const image = (item: { data: string; mediaType: string }): ContentBlock => ({
    type: "image",
    data: item.data,
    mimeType: item.mediaType,
  });
  const all = params.images ?? [];
  const blocks: ContentBlock[] = all.filter((item) => item.at === undefined).map(image);
  const placed = all
    .filter((item): item is typeof item & { at: number } => typeof item.at === "number")
    .sort((left, right) => left.at - right.at);
  const text = params.agentText ?? params.input;
  let cursor = 0;
  for (const item of placed) {
    const at = Math.max(cursor, Math.min(text.length, item.at));
    if (at > cursor && text.slice(cursor, at).trim()) blocks.push({ type: "text", text: text.slice(cursor, at) });
    blocks.push(image(item));
    cursor = at;
  }
  const rest = text.slice(cursor);
  if (rest.trim() || blocks.length === 0) blocks.push({ type: "text", text: rest });
  return blocks;
}
