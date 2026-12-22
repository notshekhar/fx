import { PROVIDER_SEND_TURN_MAX_ATTACHMENTS } from "@loop/contracts";
import type { ComposerImageAttachment } from "../../../composerDraftStore";
import type { PromptStashEntry } from "../../../promptStashStore";

/** The prompt after a stash entry comes back into it. */
export function promptWithStash(currentPrompt: string, stashedPrompt: string): string {
  // An image-only stash must not append blank lines to whatever is
  // already in the composer.
  if (stashedPrompt.length === 0) return currentPrompt;
  return currentPrompt.trim().length
    ? `${currentPrompt.replace(/\s+$/, "")}\n\n${stashedPrompt}`
    : stashedPrompt;
}

function dedupKeyOf(image: { mimeType: string; sizeBytes: number; name: string }): string {
  return `${image.mimeType}\u0000${image.sizeBytes}\u0000${image.name}`;
}

/** Which of a stash entry's images fit beside the ones already attached. */
export function restorableAttachments(
  attachments: PromptStashEntry["attachments"],
  existing: ReadonlyArray<ComposerImageAttachment>,
): { restorable: PromptStashEntry["attachments"]; unrestoredImageNames: string[] } {
  const existingIds = new Set(existing.map((image) => image.id));
  // The draft store also dedupes by mimeType+sizeBytes+name, so filter
  // on the same key here. Counting a duplicate against capacity would
  // burn a slot the store then refuses to fill, pushing a genuinely
  // unique image into the overflow list for nothing.
  const existingDedupKeys = new Set(existing.map(dedupKeyOf));
  const capacity = Math.max(0, PROVIDER_SEND_TURN_MAX_ATTACHMENTS - existing.length);
  const pending = attachments.filter(
    (attachment) =>
      !existingIds.has(attachment.id) && !existingDedupKeys.has(dedupKeyOf(attachment)),
  );
  // Anything past the attachment limit cannot be restored. The entry is
  // already out of the queue, so report the overflow by name instead of
  // discarding it silently.
  return {
    restorable: pending.slice(0, capacity),
    unrestoredImageNames: pending.slice(capacity).map((attachment) => attachment.name),
  };
}

/**
 * Why each missing image is missing. Each cause gets its own sentence so "too
 * large" is never blamed for a file that actually failed to decode, or for one
 * the composer simply had no room to take back.
 */
export function missingImageReasons(
  entry: PromptStashEntry,
  unrestoredImageNames: ReadonlyArray<string>,
): string[] {
  const reasons: string[] = [];
  if (entry.droppedImageNames.length > 0) {
    reasons.push(
      `${entry.droppedImageNames.join(", ")} exceeded the stash size limit when this prompt was saved.`,
    );
  }
  if (entry.unreadableImageNames && entry.unreadableImageNames.length > 0) {
    reasons.push(
      `${entry.unreadableImageNames.join(", ")} could not be read when this prompt was saved.`,
    );
  }
  if (unrestoredImageNames.length > 0) {
    reasons.push(
      `${unrestoredImageNames.join(", ")} could not be restored: the composer is at its ${PROVIDER_SEND_TURN_MAX_ATTACHMENTS}-image limit.`,
    );
  }
  return reasons;
}
