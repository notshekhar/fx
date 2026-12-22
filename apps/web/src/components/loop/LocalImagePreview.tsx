/**
 * An image a tool saved to disk, shown under its row: Antigravity's
 * `generate_image` reports only where it saved the picture (the core finds
 * it, acp/generatedImages.ts), so the row would otherwise end in a bare path.
 */
import { memo, useState } from "react";

import type { ExpandedImagePreview } from "../chat/ExpandedImagePreview";
import { localImageName, localImageUrl } from "../../lib/localImage";

export const LocalImagePreview = memo(function LocalImagePreview({
  path,
  machineId,
  onExpand,
}: {
  path: string;
  /** The other machine it was saved on; null for this one. */
  machineId: string | null;
  onExpand?: ((preview: ExpandedImagePreview) => void) | undefined;
}) {
  const [failed, setFailed] = useState(false);
  const src = localImageUrl(path, machineId);
  if (!src || failed) {
    return <div className="mt-1 ml-[22px] truncate font-mono text-[11.5px] text-muted-foreground/60">{path}</div>;
  }
  const name = localImageName(path);
  const image = (
    <img
      alt={name}
      className="block max-h-72 max-w-full rounded-lg border border-border/60 bg-muted/30 object-contain"
      draggable={false}
      loading="lazy"
      onError={() => setFailed(true)}
      src={src}
    />
  );
  return (
    <div className="mt-1.5 ml-[22px]">
      {onExpand ? (
        <button
          aria-label={`Open ${name}`}
          className="block cursor-zoom-in rounded-lg outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => onExpand({ images: [{ src, name }], index: 0 })}
          type="button"
        >
          {image}
        </button>
      ) : (
        image
      )}
      <div className="mt-1 truncate text-[11px] text-muted-foreground/55">{name}</div>
    </div>
  );
});
