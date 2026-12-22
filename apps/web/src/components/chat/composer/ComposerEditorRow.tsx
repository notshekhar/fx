import { submitKeyLabel } from "../../../composer-logic";
import { useClientSettings } from "~/hooks/useSettings";
import { shortcutLabelForCommand } from "~/keybindings";
import { cn } from "~/lib/utils";
import { ComposerPromptEditor } from "../../ComposerPromptEditor";
import { UserAvatar } from "../TimelineGutter";
import type { ComposerParts, ComposerPartsProps } from "./composerParts";
import { composerPlaceholder } from "./inputHint";
import { PendingAnswerActions } from "./PendingAnswerActions";

/** You, and what you are typing. */
export function ComposerEditorRow({ composer }: ComposerPartsProps) {
  const { props, draft, model, status, input, editing, showMobilePendingAnswerActions } = composer;
  // Settings → Show profile picture: off, the input keeps its place without it.
  const showProfileAvatar = useClientSettings((settings) => settings.showProfileAvatar);
  const placeholder = useComposerPlaceholder(composer);
  const shownPrompt = props.activePendingProgress
    ? props.activePendingProgress.customAnswer
    : draft.prompt;
  return (
    <div className="relative flex items-start">
      <div className="w-[35px] shrink-0 pt-0.5">{showProfileAvatar ? <UserAvatar /> : null}</div>
      <div className="min-w-0 flex-1">
        <ComposerPromptEditor
          editorRef={input.composerEditorRef}
          images={draft.composerImages}
          onOpenImage={composer.openComposerImage}
          value={status.isComposerApprovalState ? "" : shownPrompt}
          cursor={input.composerCursor}
          historyKey={props.draftId ?? props.activeThreadId ?? ""}
          skills={model.selectedProviderStatus?.skills ?? []}
          className={cn(
            // One line at rest; it grows as you type, without a cap —
            // it is a row of the conversation, and the page scrolls.
            "min-h-6 max-h-none py-0.5",
            showMobilePendingAnswerActions && "max-sm:pb-11",
          )}
          onChange={editing.onPromptChange}
          onCommandKeyDown={composer.onComposerCommandKey}
          onPaste={composer.onComposerPaste}
          placeholder={placeholder}
          disabled={
            props.isConnecting || status.isComposerApprovalState || props.projectSelectionRequired
          }
        />
      </div>
      {showMobilePendingAnswerActions ? (
        <div
          data-chat-composer-mobile-pending-actions="true"
          className="absolute bottom-0 right-0 flex justify-end"
        >
          <PendingAnswerActions composer={composer} />
        </div>
      ) : null}
    </div>
  );
}

function useComposerPlaceholder({ props, model, status, mobile }: ComposerParts): string {
  const submitKey = useClientSettings((settings) => settings.submitKey);
  return composerPlaceholder({
    approval: props.activePendingApproval,
    isAnsweringQuestion: props.activePendingProgress !== null,
    isRefiningPlan: props.showPlanFollowUpPrompt && props.activeProposedPlan !== null,
    projectSelectionRequired: props.projectSelectionRequired,
    noProviderAvailable: model.noProviderAvailable,
    hint: {
      newThread: props.isLocalDraftThread,
      focused: mobile.isComposerFocused,
      running: props.phase === "running",
      queued: status.queuedCount,
      sendKey: submitKeyLabel(submitKey),
      replyKey: shortcutLabelForCommand(props.keybindings, "chat.reply"),
      followKey: shortcutLabelForCommand(props.keybindings, "chat.follow"),
    },
  });
}
