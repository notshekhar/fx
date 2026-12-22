import type { MessageId } from "@loop/contracts";
import { use } from "react";
import { Undo2Icon } from "lucide-react";
import { Button } from "../../ui/button";
import { buildExpandedImagePreview } from "../ExpandedImagePreview";
import { MessageCopyButton } from "../MessageCopyButton";
import { PromptVersionSwitcher } from "../../loop/BranchControls";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { extractTrailingElementContexts } from "~/lib/elementContext";
import {
  extractTrailingPreviewAnnotation,
  type ParsedPreviewAnnotation,
} from "~/lib/previewAnnotation";
import { cn } from "~/lib/utils";
import { useClientSettings } from "~/hooks/useSettings";
import type { ChatMessage } from "../../../types";
import { MessageTime } from "./MessageTime";
import { CollapsibleUserMessageBody } from "./UserMessageBody";
import {
  UserMessageElementContextChip,
  UserMessagePreviewAnnotationCard,
} from "./UserMessageContexts";
import { TimelineRowActivityCtx, TimelineRowCtx } from "./rowContext";
import type { TimelineRowOf } from "./rowTypes";

/** A sent message's text without the contexts appended to it, and those contexts. */
function splitUserMessageText(text: string) {
  const sentElementContexts = extractTrailingElementContexts(text);
  const previewAnnotations: ParsedPreviewAnnotation[] = [];
  let visibleText = sentElementContexts.promptText;
  while (true) {
    const extracted = extractTrailingPreviewAnnotation(visibleText);
    if (!extracted.annotation) break;
    previewAnnotations.unshift(extracted.annotation);
    visibleText = extracted.promptText;
  }
  const elementContextState = extractTrailingElementContexts(visibleText);
  const elementContexts = [...sentElementContexts.contexts, ...elementContextState.contexts];
  return { text: elementContextState.promptText, elementContexts, previewAnnotations };
}

export function UserTimelineRow({ row }: { row: TimelineRowOf<"message"> }) {
  const ctx = use(TimelineRowCtx);
  const userImages = row.message.attachments ?? [];
  const { text, elementContexts, previewAnnotations } = splitUserMessageText(row.message.text);
  const previewImages = userImages.filter((image) => image.name.startsWith("preview-annotation-"));
  const regularImages = userImages.filter((image) => !image.name.startsWith("preview-annotation-"));
  const queued = row.message.queued === true;
  // Without the profile picture nothing marks the message as yours, so it gets
  // a soft fill. The fill reaches into the empty picture slot; the text stays put.
  const showAvatar = useClientSettings((settings) => settings.showProfileAvatar);

  return (
    <div className="group relative" data-user-message-queued={queued ? "true" : undefined}>
      {/* Queued: sent while the agent worked, not read yet — greyed and italic, as in Delta. */}
      <div
        className={cn(
          "relative min-w-0 max-w-full",
          !showAvatar && "-ms-3 w-fit max-w-[calc(100%+0.75rem)] rounded-lg bg-muted/70 px-3 py-1.5",
          queued && "italic opacity-55",
        )}
      >
        {regularImages.length > 0 && <UserMessageImages images={regularImages} />}
        {previewAnnotations.map((annotation, index) => (
          <UserMessagePreviewAnnotationCard
            key={annotation.id}
            annotation={annotation}
            image={previewImages[index] ?? null}
          />
        ))}
        {elementContexts.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {elementContexts.map((context) => (
              <UserMessageElementContextChip
                key={`${context.header}:${context.body}`}
                context={context}
              />
            ))}
          </div>
        ) : null}
        <CollapsibleUserMessageBody
          text={text}
          skills={ctx.skills}
          markdownCwd={ctx.markdownCwd}
        />
      </div>
      <UserMessageActions row={row} />
    </div>
  );
}

/**
 * Delta keeps your message to its words: its actions float over the
 * top-right corner on hover and take no room of their own. Branching
 * lives on the replies.
 */
function UserMessageActions({ row }: { row: TimelineRowOf<"message"> }) {
  const canRevertAgentWork =
    row.message.queued !== true && typeof row.revertTurnCount === "number";
  return (
    <div className="absolute top-0 right-0 flex items-center gap-2 ps-2 text-xs tabular-nums group-hover:bg-background">
      <div className="flex shrink-0 items-center gap-2 opacity-0 transition-opacity duration-200 focus-within:opacity-100 group-hover:opacity-100">
        <MessageTime at={row.message.createdAt} />
        <div className="flex items-center gap-0.5">
          {canRevertAgentWork && <RevertUserMessageButton messageId={row.message.id} />}
          {row.message.text && <MessageCopyButton text={row.message.text} variant="ghost" />}
        </div>
      </div>
      <PromptVersionSwitcher promptId={row.message.promptEntryId} />
    </div>
  );
}

function UserMessageImages({ images }: { images: NonNullable<ChatMessage["attachments"]> }) {
  const ctx = use(TimelineRowCtx);
  return (
    <div className="mb-2 grid max-w-[420px] grid-cols-2 gap-2">
      {images.map((image) => (
        <div
          key={image.id}
          className="overflow-hidden rounded-lg border border-border/80 bg-background/70"
        >
          {image.previewUrl ? (
            <button
              type="button"
              className="h-full w-full cursor-zoom-in"
              aria-label={`Preview ${image.name}`}
              onClick={() => {
                const preview = buildExpandedImagePreview(images, image.id);
                if (!preview) return;
                ctx.onImageExpand(preview);
              }}
            >
              <img
                src={image.previewUrl}
                alt={image.name}
                className="block h-auto max-h-[220px] w-full object-cover"
              />
            </button>
          ) : (
            <div className="flex min-h-[72px] items-center justify-center px-2 py-3 text-center text-[11px] text-muted-foreground/80">
              {image.name}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function RevertUserMessageButton({ messageId }: { messageId: MessageId }) {
  const ctx = use(TimelineRowCtx);
  const activity = use(TimelineRowActivityCtx);

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            size="xs"
            variant="ghost"
            disabled={activity.isRevertingCheckpoint || activity.isWorking}
            onClick={() => ctx.onRevertUserMessage(messageId)}
            aria-label="Edit from here"
          />
        }
      >
        <Undo2Icon className="size-3" />
      </TooltipTrigger>
      <TooltipPopup side="top">Edit from here</TooltipPopup>
    </Tooltip>
  );
}
