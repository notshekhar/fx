import type { ComposerImageAttachment } from "../../../composerDraftStore";
import { buildExpandedImagePreview, type ExpandedImagePreview } from "../ExpandedImagePreview";

/** Opens one of the draft's images full size, if it has a picture to show. */
export function expandDraftImage(
  images: ComposerImageAttachment[],
  imageId: string,
  onExpandImage: (preview: ExpandedImagePreview) => void,
): void {
  const preview = buildExpandedImagePreview(images, imageId);
  if (preview) onExpandImage(preview);
}
