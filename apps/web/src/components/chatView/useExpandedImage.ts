import { useState, useCallback } from "react";
import type { ExpandedImagePreview } from "../chat/ExpandedImagePreview";

/** The image opened full size, if any. */
export function useExpandedImage() {
  const [expandedImage, setExpandedImage] = useState<ExpandedImagePreview | null>(null);

  const closeExpandedImage = useCallback(() => {
    setExpandedImage(null);
  }, []);

  const onExpandTimelineImage = useCallback((preview: ExpandedImagePreview) => {
    setExpandedImage(preview);
  }, []);
  return { expandedImage, setExpandedImage, closeExpandedImage, onExpandTimelineImage };
}

export type ExpandedImageState = ReturnType<typeof useExpandedImage>;
