import { useCallback, useRef } from "react";
import { randomUUID } from "~/lib/utils";
import { MAX_STASH_ENTRIES, usePromptStashStore } from "../../../promptStashStore";
import { encodeImagesForStash } from "./stashImages";
import { stashToast } from "./stashToast";
import type { ChatComposerProps } from "./types";
import type { ComposerDraft } from "./useComposerDraft";
import type { ComposerInputState } from "./useComposerInputState";

/** ⌘S: moves the prompt and its images into the stash, and empties the composer. */
export function useStashCurrentPrompt({
  props,
  draft,
  input,
  toggleStashMenu,
  pulseStashBadge,
}: {
  props: Pick<ChatComposerProps, "composerDraftTarget" | "composerImagesRef" | "promptRef">;
  draft: ComposerDraft;
  input: ComposerInputState;
  toggleStashMenu: () => void;
  pulseStashBadge: () => void;
}): () => Promise<void> {
  const stashEntryToQueue = usePromptStashStore((state) => state.stashEntry);
  const finalizeStashEntryImages = usePromptStashStore((state) => state.finalizeEntryImages);
  const { composerDraftTarget, composerImagesRef, promptRef } = props;
  const { clearPromptAndImages } = draft;
  const { setComposerCursor, setComposerTrigger } = input;
  /**
   * Snapshots currently being encoded, keyed by target+prompt+image ids.
   * Keyed rather than boolean so a genuinely different prompt (or a different
   * thread) can still be stashed while an earlier encode is running.
   */
  const stashInFlightRef = useRef<Set<string>>(new Set());

  return useCallback(async () => {
    const prompt = promptRef.current.trim();
    const images = [...composerImagesRef.current];
    if (prompt.length === 0 && images.length === 0) {
      toggleStashMenu();
      return;
    }
    // A repeat ⌘S on the *same* still-unencoded snapshot would stash it
    // twice. Guard on the snapshot itself rather than a bare boolean: once
    // the composer has been cleared the user can type something genuinely
    // new (or switch threads) while encoding continues, and that deserves its
    // own entry.
    const snapshotKey = `${String(composerDraftTarget)}\u0000${prompt}\u0000${images
      .map((image) => image.id)
      .join(",")}`;
    if (stashInFlightRef.current.has(snapshotKey)) return;
    stashInFlightRef.current.add(snapshotKey);

    const entryId = randomUUID();
    try {
      // Persist the text-only entry *first*, then clear. Ordering matters in
      // both directions: writing before clearing means a crash or closed tab
      // mid-encode still leaves the prompt recoverable, while clearing before
      // the async image work means edits typed during encoding are not wiped.
      // Images are appended to the stored entry as they finish encoding.
      const { evicted, written, durable } = stashEntryToQueue({
        id: entryId,
        createdAt: new Date().toISOString(),
        prompt,
        attachments: [],
        droppedImageNames: [],
        unreadableImageNames: [],
        pendingImageCount: images.length,
      });

      // Clearing the composer is only safe once the write actually landed.
      // If it was rejected (quota) the store has already rolled itself back,
      // so leave the composer untouched rather than making it the second
      // casualty of a reload.
      if (!written) {
        stashToast(
          "error",
          "Could not stash this prompt",
          "Browser storage rejected the write, so the composer was left as-is. Free up site data and try again.",
        );
        return;
      }
      // Written but only into the in-memory fallback (localStorage blocked):
      // the entry is visible and restorable this session, so proceed with the
      // clear, but say it won't survive a reload.
      if (!durable) {
        stashToast(
          "warning",
          "Stashed prompt will not survive a reload",
          "Browser storage is unavailable, so this stash is kept in memory only for this session.",
        );
      }

      // Only the prompt and images are cleared — element contexts,
      // preview annotations, and review comments are not stashable, so
      // destroying them here would be unrecoverable.
      promptRef.current = "";
      clearPromptAndImages();
      setComposerCursor(0);
      setComposerTrigger(null);
      pulseStashBadge();

      if (evicted) {
        stashToast(
          "warning",
          "Oldest stashed prompt discarded",
          `The stash holds ${MAX_STASH_ENTRIES} prompts; the oldest was removed to make room.`,
        );
      }

      const encoded = await encodeImagesForStash(images);
      const { attached, durable: imagesDurable } = finalizeStashEntryImages(entryId, encoded);
      if (!attached) {
        reportUnattachedImages(encoded.attachments.length);
      } else if (!imagesDurable && durable && images.length > 0) {
        // The second phase can be rejected on its own: the text-only entry
        // fit, but adding image payloads pushed past the quota. Disk would
        // then still hold the phase-one entry with pendingImageCount set,
        // which reads as an orphan after reload — so say so now. Gated on the
        // entry write having been durable: on the in-memory fallback nothing
        // is ever durable, and the session-only warning already covered it.
        stashToast(
          "warning",
          "Stashed images were not saved",
          "The prompt was stashed, but browser storage rejected its images. They will be missing if you reload.",
        );
      }
    } finally {
      // Must clear on every path: a throw that left this set would wedge this
      // snapshot's ⌘S until the composer remounts.
      stashInFlightRef.current.delete(snapshotKey);
    }
  }, [
    clearPromptAndImages,
    composerDraftTarget,
    composerImagesRef,
    finalizeStashEntryImages,
    promptRef,
    pulseStashBadge,
    setComposerCursor,
    setComposerTrigger,
    stashEntryToQueue,
    toggleStashMenu,
  ]);
}

/**
 * The entry was restored or deleted before its images finished encoding, so
 * they have nowhere to land. Say so rather than letting them evaporate.
 */
function reportUnattachedImages(count: number): void {
  if (count === 0) return;
  const them = count === 1 ? "it" : "them";
  stashToast(
    "warning",
    "Stashed images did not attach",
    `That prompt was restored or deleted before ${count} image${count === 1 ? "" : "s"} finished saving. Re-attach ${them} if you still need ${them}.`,
  );
}
