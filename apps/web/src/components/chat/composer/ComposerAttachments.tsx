import { ComposerPendingElementContexts } from "../ComposerPendingElementContexts";
import { ComposerPendingReviewComments } from "../ComposerPendingReviewComments";
import { ComposerPendingTerminalContexts } from "../ComposerPendingTerminalContexts";
import { ComposerPreviewAnnotationCards } from "../ComposerPreviewAnnotationCards";
import { ComposerImageStrip } from "./ComposerImageStrip";
import type { ComposerPartsProps } from "./composerParts";
import { expandDraftImage } from "./expandDraftImage";

/** What goes with the message, above the input: annotations, comments, terminal lines, images. */
export function ComposerAttachments({ composer }: ComposerPartsProps) {
  const { props, draft, status, mobile } = composer;
  const { composerElementContexts, composerImages } = draft;
  const { composerPreviewAnnotations, composerReviewComments } = draft;
  if (
    mobile.isComposerCollapsedMobile ||
    status.isComposerApprovalState ||
    props.pendingUserInputs.length > 0
  ) {
    return null;
  }
  return (
    <>
      {composerPreviewAnnotations.length > 0 && (
        <ComposerPreviewAnnotationCards
          annotations={composerPreviewAnnotations}
          images={composerImages}
          onRemove={draft.removePreviewAnnotation}
          onExpandImage={(imageId) =>
            expandDraftImage(composerImages, imageId, props.onExpandImage)
          }
          className="mb-3"
        />
      )}
      {composerReviewComments.length > 0 && (
        <ComposerPendingReviewComments
          comments={composerReviewComments}
          onRemove={draft.removeReviewComment}
          className="mb-3"
        />
      )}
      <ComposerPendingTerminalContexts
        threadKey={draft.composerTerminalContextKey}
        className="mb-3"
      />
      {composerElementContexts.length > 0 && (
        <ComposerPendingElementContexts
          contexts={composerElementContexts}
          onRemove={draft.removeElementContext}
          className="mb-3"
        />
      )}
      <ComposerImageStrip composer={composer} />
    </>
  );
}
