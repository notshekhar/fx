import { cn } from "~/lib/utils";
import type { ComposerPartsProps } from "./composerParts";
import { CUSTOM_ANSWER_HINT } from "./inputHint";

/** The whole composer on a phone at rest: one line to tap, and a send button. */
export function CollapsedPromptRow({ composer }: ComposerPartsProps) {
  const { props, draft, model, status, mobile, submitComposer } = composer;
  const { activePendingProgress } = props;
  const typedText = activePendingProgress
    ? activePendingProgress.customAnswer
    : draft.prompt.trim();
  const idleText = model.noProviderAvailable ? "Enable a provider in Settings" : "Ask anything...";
  const isSendButtonDisabled =
    props.phase === "running" ||
    props.isSendBusy ||
    status.isSendDisabled ||
    props.isConnecting ||
    status.isEnvironmentUnavailable ||
    !status.composerSendState.hasSendableContent;
  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2">
      <button
        type="button"
        className={cn(
          "min-w-0 flex-1 truncate bg-transparent p-0 text-left text-[14px] focus:outline-none",
          typedText ? "text-foreground" : "text-muted-foreground/80",
        )}
        onPointerDown={(event) => event.preventDefault()}
        onClick={mobile.expandMobileComposer}
        aria-label="Expand composer"
      >
        {typedText || (activePendingProgress ? CUSTOM_ANSWER_HINT : idleText)}
      </button>
      <button
        type="button"
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/90 text-primary-foreground disabled:opacity-30"
        disabled={isSendButtonDisabled}
        aria-label="Send message"
        onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.stopPropagation();
          submitComposer();
        }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M8 3L8 13M8 3L4 7M8 3L12 7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </div>
  );
}
