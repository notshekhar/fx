import { useState } from "react";
import { loopSessionIdFor } from "~/loop/handlers/dispatch";
import { cn } from "~/lib/utils";
import { PromptCards } from "../PromptCard";
import { READING_COLUMN } from "../TimelineGutter";
import { CollapsedPromptRow } from "./CollapsedPromptRow";
import { ComposerAttachments } from "./ComposerAttachments";
import { ComposerEditorRow } from "./ComposerEditorRow";
import {
  ApprovalActions,
  CollapsedPendingPanel,
  ExpandedPendingPanel,
} from "./ComposerPendingPanels";
import { ComposerPopovers } from "./ComposerPopovers";
import type { ComposerPartsProps } from "./composerParts";

/** The conversation's last row: what the agent waits on, and what you are writing. */
export function ComposerInputRow({ composer }: ComposerPartsProps) {
  const { props, model, mentionDrop } = composer;
  if (props.readOnlyRow) {
    return (
      <div
        data-chat-composer-input-row="true"
        className={READING_COLUMN.className}
        style={READING_COLUMN.style}
      >
        {props.readOnlyRow}
      </div>
    );
  }
  const { choicesThreadId, composerProviderState } = model;
  return (
    <div
      // Delta's input is the conversation's last row: same reading column,
      // same gutter, no box. Portalled into the conversation (inputDock):
      // it scrolls with the messages, it is not pinned over them.
      data-chat-composer-input-row="true"
      className={cn(
        READING_COLUMN.className,
        "group",
        composerProviderState.composerFrameClassName,
      )}
      style={READING_COLUMN.style}
      onDragEnterCapture={mentionDrop.onDragEnter}
      onDragOverCapture={mentionDrop.onDragOver}
      onDragLeaveCapture={mentionDrop.onDragLeave}
      onDropCapture={mentionDrop.onDrop}
    >
      {/* What the agent is waiting on you for, answered in place above the input. */}
      <PromptCards sessionId={choicesThreadId ? loopSessionIdFor(choicesThreadId) : null} />
      <ComposerSurface composer={composer} />
    </div>
  );
}

function ComposerSurface({ composer }: ComposerPartsProps) {
  const { props, model, status, mobile } = composer;
  const { isComposerCollapsedMobile } = mobile;
  const showCollapsedMobilePromptRow =
    isComposerCollapsedMobile &&
    !status.isComposerApprovalState &&
    props.pendingUserInputs.length === 0;
  return (
    <div
      ref={mobile.composerSurfaceRef}
      data-chat-composer-mobile-collapsed={isComposerCollapsedMobile ? "true" : "false"}
      className={cn(
        // No box: what you type sits on the canvas like every other row;
        // every choice about the message lives in the footer.
        "rounded-md py-1.5",
        props.projectSelectionRequired ? "opacity-75" : null,
        model.composerProviderState.composerSurfaceClassName,
      )}
      onFocusCapture={mobile.onSurfaceFocusCapture}
      onBlurCapture={() => {
        composer.scheduleComposerCollapseCheck();
      }}
    >
      {isComposerCollapsedMobile ? null : <ExpandedPendingPanel composer={composer} />}
      {isComposerCollapsedMobile ? <CollapsedPendingPanel composer={composer} /> : null}
      {showCollapsedMobilePromptRow ? <CollapsedPromptRow composer={composer} /> : null}
      <ComposerInputArea composer={composer} />
      {!isComposerCollapsedMobile && props.activePendingApproval ? (
        <div className="flex items-center justify-end gap-2 px-3 pb-3 sm:px-4 sm:pb-4">
          <ApprovalActions composer={composer} />
        </div>
      ) : null}
    </div>
  );
}

function ComposerInputArea({ composer }: ComposerPartsProps) {
  const [composerMenuAnchor, setComposerMenuAnchor] = useState<HTMLDivElement | null>(null);
  return (
    <div
      ref={setComposerMenuAnchor}
      className={cn(
        // No side padding: the avatar lines up with the timeline's gutter.
        "relative py-1",
        composer.mobile.isComposerCollapsedMobile && "hidden",
      )}
    >
      <ComposerPopovers composer={composer} anchor={composerMenuAnchor} />
      <ComposerAttachments composer={composer} />
      <ComposerEditorRow composer={composer} />
    </div>
  );
}
