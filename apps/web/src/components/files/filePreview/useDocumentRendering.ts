import * as Schema from "effect/Schema";
import { useState } from "react";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { renderedPreviewKind, renderToggleLabels } from "../filePreviewMode";

const RENDER_MARKDOWN_STORAGE_KEY = "loop.renderMarkdown";

/** Whether a document shows rendered or as its source. */
export function useDocumentRendering(
  relativePath: string | null,
  revealLine: number | null,
  revealRequestId: number,
) {
  // Reading markdown rendered is a preference, not a property of one file. Keeping
  // it on the panel meant a thread switch dropped it and forced source back.
  const [renderMarkdownPreferred, setRenderMarkdownPreferred] = useLocalStorage(
    RENDER_MARKDOWN_STORAGE_KEY,
    false,
    Schema.Boolean,
  );
  // Paired with the path on purpose: each file surface counts its reveals from
  // one, so a bare id would let a dismissed reveal on one file swallow the first
  // reveal on the next.
  const [handledReveal, setHandledReveal] = useState<{ path: string; requestId: number } | null>(
    null,
  );
  const renderedKind = relativePath ? renderedPreviewKind(relativePath) : null;
  const toggleLabels = renderedKind ? renderToggleLabels(renderedKind) : null;
  // A reveal still wins over the preference: the line only exists in the source.
  const renderDocument =
    renderedKind !== null &&
    renderMarkdownPreferred &&
    (revealLine === null ||
      (handledReveal?.path === relativePath && handledReveal.requestId === revealRequestId));
  const setRenderDocument = (rendered: boolean) => {
    setRenderMarkdownPreferred(rendered);
    setHandledReveal(
      rendered && relativePath !== null
        ? { path: relativePath, requestId: revealRequestId }
        : null,
    );
  };
  return { renderedKind, toggleLabels, renderDocument, setRenderDocument };
}

export type DocumentRendering = ReturnType<typeof useDocumentRendering>;
