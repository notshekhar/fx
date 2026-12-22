import type { ComposerSnapshot } from "./outgoingMessage";

/**
 * What the composer held for each message sent lately, so a message that comes
 * back (stopped before it was answered) returns with its images and contexts,
 * not only its text. Kept in memory: after a restart the text alone comes back.
 */
const sent = new Map<string, ComposerSnapshot>();

/** Only a message still unanswered or queued can come back, so a few are enough. */
const KEPT = 20;

export function rememberSentMessage(messageId: string, snapshot: ComposerSnapshot): void {
  sent.set(messageId, snapshot);
  for (const oldest of sent.keys()) {
    if (sent.size <= KEPT) return;
    sent.delete(oldest);
  }
}

/** A composer holding only `prompt`. */
export function textSnapshot(prompt: string): ComposerSnapshot {
  return { prompt, images: [], elementContexts: [], previewAnnotations: [], reviewComments: [], terminalContexts: [] };
}

/** What was in the composer when this message went, or just its text when that is all there is. */
export function takeSentMessage(message: { readonly id: string; readonly text: string }): ComposerSnapshot {
  const snapshot = sent.get(message.id);
  sent.delete(message.id);
  return snapshot ?? textSnapshot(message.text);
}

/** Several prompts as one: their texts a blank line apart, and everything attached to any of them. */
export function joinSnapshots(snapshots: readonly ComposerSnapshot[]): ComposerSnapshot {
  return {
    prompt: snapshots
      .map((snapshot) => snapshot.prompt)
      .filter((prompt) => prompt.trim() !== "")
      .join("\n\n"),
    images: snapshots.flatMap((snapshot) => snapshot.images),
    elementContexts: snapshots.flatMap((snapshot) => snapshot.elementContexts),
    previewAnnotations: snapshots.flatMap((snapshot) => snapshot.previewAnnotations),
    reviewComments: snapshots.flatMap((snapshot) => snapshot.reviewComments),
    terminalContexts: snapshots.flatMap((snapshot) => snapshot.terminalContexts),
  };
}
