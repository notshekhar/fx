import type { TranscriptMessage } from "@loop/transcript";

import { localImageName, localImageUrl } from "../../../lib/localImage";

/**
 * loop's attachment sentinel, as it appears in a PERSISTED user message.
 *
 * The RPC server writes each attachment to a temp file and appends
 * `[image:<path>]` to the input (`writeAttachmentPayloads`), and `runTurn`
 * persists that input verbatim — so the transcript's copy of the message
 * carries the token, not the picture. Matches core's own `BRACKET_RE`
 * (`packages/core/src/agent/images.ts`), extensions included.
 */
const ATTACHMENT_SENTINEL_RE =
  /\n?\[image:([^\]]+\.(?:png|jpe?g|gif|webp|bmp|pdf))\]/gi;

const ATTACHMENT_MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  pdf: "application/pdf",
};

/** An attachment on a user message's row. */
interface UserAttachment {
  readonly type: "image" | "file";
  readonly id: string;
  readonly name: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly previewUrl?: string;
}

/**
 * Lift a replayed user message's attachments out of its text.
 *
 * Two things go wrong without this, and the second is the worse one:
 *
 *   - the bubble renders `[image:/var/folders/…/loop-attach-9f2c.png]` as
 *     prose, which is the sentinel doing its job in a surface that was never
 *     meant to see it;
 *   - the message DOUBLES. The optimistic copy is matched to the transcript by
 *     exact text (`recentUserMessageId`), and the text the composer sent has no
 *     sentinel in it — loop appends that on the way in — so the two never
 *     matched and the send appeared twice as soon as anything was attached.
 *
 * The bytes are not recovered: the temp file may be long gone and the renderer
 * cannot read outside the workspace anyway. The chip falls back to the name,
 * which is the same thing every surface here already does for an attachment it
 * has no preview for.
 */
function splitUserAttachments(raw: string): { text: string; attachments: ReadonlyArray<UserAttachment> } {
  ATTACHMENT_SENTINEL_RE.lastIndex = 0;
  if (!ATTACHMENT_SENTINEL_RE.test(raw)) return { text: raw, attachments: [] };

  const attachments: UserAttachment[] = [];
  ATTACHMENT_SENTINEL_RE.lastIndex = 0;
  const text = raw.replace(ATTACHMENT_SENTINEL_RE, (_match, path: string) => {
    const name = path.slice(path.lastIndexOf("/") + 1);
    const extension = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
    const mimeType = ATTACHMENT_MIME_BY_EXT[extension] ?? "application/octet-stream";
    attachments.push({
      type: mimeType === "application/pdf" ? "file" : "image",
      // The id only has to be stable within the message and match the
      // contract's `^[a-z0-9_-]+$`; the temp file's own name is neither
      // guaranteed to be one nor meaningful to anybody.
      id: `attachment-${attachments.length}`,
      name,
      mimeType,
      // Unknown, and honestly so: nothing here has the file to measure.
      sizeBytes: 0,
    });
    return "";
  });
  return { text: text.trim(), attachments };
}

/** A user message's text, with the attachment sentinels split out of it. */
export function userContentOf(message: TranscriptMessage, machineId: string | null) {
  const { text, attachments } = splitUserAttachments(
    message.parts.map((part) => (part.type === "text" ? part.text : "")).join(""),
  );
  const sent = message.parts.flatMap((part) => (part.type === "file" ? [part.url] : []));
  return { text, attachments: [...attachments, ...imageAttachments(sent, attachments.length, machineId)] };
}

/**
 * The images sent with a message, which oren core keeps as files. Drawn from
 * the file, so they survive the sent copy being replaced and a restart.
 */
export function imageAttachments(paths: readonly string[], firstIndex: number, machineId: string | null): UserAttachment[] {
  const images: UserAttachment[] = [];
  for (const path of paths) {
    const previewUrl = localImageUrl(path, machineId);
    if (!previewUrl) continue;
    const name = localImageName(path);
    const extension = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
    images.push({
      type: "image",
      // Stable within the message and inside the contract's id pattern, like the sentinel's.
      id: `attachment-${firstIndex + images.length}`,
      name,
      mimeType: ATTACHMENT_MIME_BY_EXT[extension] ?? "image/png",
      sizeBytes: 0,
      previewUrl,
    });
  }
  return images;
}
