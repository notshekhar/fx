import { ProviderDriverKind, type ServerProvider } from "@loop/contracts";
import { resolvePromptInjectedEffort, applyClaudePromptEffortPrefix } from "@loop/shared/model";
import { inlineImageIds } from "@loop/shared/composerInlineTokens";
import type { ComposerImageAttachment } from "../../composerDraftStore";
import {
  appendElementContextsToPrompt,
  type ElementContextDraft,
  formatElementContextLabel,
} from "../../lib/elementContext";
import { appendPreviewAnnotationPrompt } from "../../lib/previewAnnotation";
import { getProviderModelCapabilities } from "../../providerModels";
import { appendReviewCommentsToPrompt } from "../../reviewCommentContext";
import {
  appendTerminalContextsToPrompt,
  type TerminalContext,
} from "../../terminal/terminalContext";
import type { ChatComposerHandle } from "../chat/ChatComposer";
import { readFileAsDataUrl } from "../ChatView.logic";

const IMAGE_ONLY_BOOTSTRAP_PROMPT =
  "[User attached one or more images without additional text. Respond using the conversation context and the attached image(s).]";

/** What was in the composer when a message went, kept to put back if it fails. */
export type ComposerSnapshot = Pick<
  ReturnType<ChatComposerHandle["getSendContext"]>,
  "prompt" | "images" | "elementContexts" | "previewAnnotations" | "reviewComments"
> & { terminalContexts: readonly TerminalContext[] };

export function formatOutgoingPrompt(params: {
  provider: ProviderDriverKind;
  model: string | null;
  models: ReadonlyArray<ServerProvider["models"][number]>;
  effort: string | null;
  text: string;
}): string {
  const caps = getProviderModelCapabilities(params.models, params.model, params.provider);
  const promptEffort = resolvePromptInjectedEffort(caps, params.effort);
  return applyClaudePromptEffortPrefix(params.text, promptEffort);
}

/** The composer's images with the inline ones first, in prompt order. */
export function inlineImagesFirst<T extends { readonly id: string }>(
  images: ReadonlyArray<T>,
  prompt: string,
): T[] {
  const order = inlineImageIds(prompt);
  const rank = (image: T) => {
    const index = order.indexOf(image.id);
    return index < 0 ? order.length : index;
  };
  return [...images].sort((left, right) => rank(left) - rank(right));
}

/** The message as the agent reads it: the prompt, then every context attached to it. */
export function messageTextFor(snapshot: ComposerSnapshot): string {
  const withElements = appendElementContextsToPrompt(snapshot.prompt, snapshot.elementContexts);
  const withAnnotations = snapshot.previewAnnotations.reduce(
    (text, annotation) => appendPreviewAnnotationPrompt(text, annotation),
    withElements,
  );
  const text = appendTerminalContextsToPrompt(
    appendReviewCommentsToPrompt(withAnnotations, snapshot.reviewComments),
    snapshot.terminalContexts,
  );
  return text || IMAGE_ONLY_BOOTSTRAP_PROMPT;
}

/** A new thread is named after its prompt, or its first attachment when nothing was typed. */
export function titleSeedFor(
  trimmedPrompt: string,
  images: ReadonlyArray<ComposerImageAttachment>,
  elementContexts: ReadonlyArray<ElementContextDraft>,
): string {
  if (trimmedPrompt) return trimmedPrompt;
  const firstImageName = images[0]?.name;
  if (firstImageName) return `Image: ${firstImageName}`;
  const firstElement = elementContexts[0];
  return firstElement ? formatElementContextLabel(firstElement) : "New thread";
}

/**
 * The attachments as the server takes them.
 *
 * `type` is carried from the staged attachment rather than assumed: the
 * contract pairs it with the mime type (an "image" whose mime is
 * application/pdf fails to decode), so hardcoding it here would refuse
 * every PDF at the command boundary.
 */
export function readTurnAttachments(images: ReadonlyArray<ComposerImageAttachment>) {
  return Promise.all(
    images.map(async (image) => ({
      type: image.type,
      name: image.name,
      mimeType: image.mimeType,
      sizeBytes: image.sizeBytes,
      dataUrl: await readFileAsDataUrl(image.file),
    })),
  );
}

/** The attachments as the optimistic row shows them, from local previews. */
export function optimisticAttachmentsFor(images: ReadonlyArray<ComposerImageAttachment>) {
  return images.map((image) => ({
    type: image.type,
    id: image.id,
    name: image.name,
    mimeType: image.mimeType,
    sizeBytes: image.sizeBytes,
    previewUrl: image.previewUrl,
  }));
}
