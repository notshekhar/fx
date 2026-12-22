import { CircleAlertIcon, XIcon } from "lucide-react";
import type { ComposerImageAttachment } from "../../../composerDraftStore";
import { Button } from "../../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import type { ComposerPartsProps } from "./composerParts";
import { expandDraftImage } from "./expandDraftImage";

/** The attached images that are drawn neither as chips in the prompt nor on an annotation. */
export function ComposerImageStrip({ composer: { props, draft } }: ComposerPartsProps) {
  const { composerImages, composerPreviewAnnotations, inlinedImageIdSet } = draft;
  const images = composerImages.filter(
    (image) =>
      !inlinedImageIdSet.has(image.id) &&
      !composerPreviewAnnotations.some((annotation) => annotation.id === image.id),
  );
  if (images.length === 0) return null;
  return (
    <div className="mb-3 flex flex-wrap gap-2">
      {images.map((image) => (
        <ImageCard
          key={image.id}
          image={image}
          mayNotPersist={draft.nonPersistedComposerImageIdSet.has(image.id)}
          onExpand={() => expandDraftImage(composerImages, image.id, props.onExpandImage)}
          onRemove={() => draft.removeComposerImage(image.id)}
        />
      ))}
    </div>
  );
}

function ImageCard({
  image,
  mayNotPersist,
  onExpand,
  onRemove,
}: {
  image: ComposerImageAttachment;
  mayNotPersist: boolean;
  onExpand: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="relative h-16 w-16 overflow-hidden rounded-lg border border-border/80 bg-background">
      {image.previewUrl ? (
        <button
          type="button"
          className="h-full w-full cursor-zoom-in"
          aria-label={`Preview ${image.name}`}
          onClick={onExpand}
        >
          <img src={image.previewUrl} alt={image.name} className="h-full w-full object-cover" />
        </button>
      ) : (
        <div className="flex h-full w-full items-center justify-center px-1 text-center text-[10px] text-muted-foreground/80">
          {image.name}
        </div>
      )}
      {mayNotPersist && (
        <Tooltip>
          <TooltipTrigger
            render={
              <span
                role="img"
                aria-label="Draft attachment may not persist"
                className="absolute left-1 top-1 inline-flex items-center justify-center rounded bg-background/85 p-0.5 text-amber-600"
              >
                <CircleAlertIcon className="size-3" />
              </span>
            }
          />
          <TooltipPopup side="top" className="max-w-64 whitespace-normal leading-tight">
            Draft attachment could not be saved locally and may be lost on navigation.
          </TooltipPopup>
        </Tooltip>
      )}
      <Button
        variant="ghost"
        size="icon-xs"
        className="absolute right-1 top-1 bg-background/80 hover:bg-background/90"
        onClick={onRemove}
        aria-label={`Remove ${image.name}`}
      >
        <XIcon />
      </Button>
    </div>
  );
}
