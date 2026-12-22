import type {
  ComposerImageAttachment,
  PersistedComposerImageAttachment,
} from "../../../composerDraftStore";
import { compressImageForStash } from "../../../lib/imageCompression";
import { partitionStashAttachments } from "../../../promptStashStore";

/**
 * Images are re-encoded for the stash rather than stored verbatim: the
 * composer allows up to 10MB per image, but localStorage gives the whole
 * origin ~5MB. Only the stashed copy shrinks; the live attachment (and
 * anything sent without stashing) keeps the original file.
 */
export async function encodeImagesForStash(images: ReadonlyArray<ComposerImageAttachment>) {
  const candidateAttachments: PersistedComposerImageAttachment[] = [];
  const oversizedImageNames: string[] = [];
  const unreadableImageNames: string[] = [];
  for (const image of images) {
    const result = await compressImageForStash(image.file);
    if (!result.ok) {
      // "too large" and "could not be read" are distinct outcomes; the
      // menu and restore toast report them separately.
      (result.reason === "too-large" ? oversizedImageNames : unreadableImageNames).push(
        image.name,
      );
      continue;
    }
    candidateAttachments.push({
      id: image.id,
      name: image.name,
      mimeType: result.image.mimeType,
      sizeBytes: result.image.sizeBytes,
      dataUrl: result.image.dataUrl,
    });
  }
  const { kept, droppedNames } = partitionStashAttachments(candidateAttachments);
  return {
    attachments: kept,
    droppedImageNames: [...oversizedImageNames, ...droppedNames],
    unreadableImageNames,
  };
}
