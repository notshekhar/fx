import { cn } from "~/lib/utils";
import { proposedPlanTitle } from "../../../proposedPlan";
import { ComposerPendingApprovalActions } from "../ComposerPendingApprovalActions";
import { ComposerPendingApprovalPanel } from "../ComposerPendingApprovalPanel";
import { ComposerPendingUserInputPanel } from "../ComposerPendingUserInputPanel";
import { ComposerPlanFollowUpBanner } from "../ComposerPlanFollowUpBanner";
import type { ComposerPartsProps } from "./composerParts";
import { PendingAnswerActions } from "./PendingAnswerActions";

const PANEL_CLASS_NAME = "rounded-t-[13px] border-b border-border/65 bg-muted/20";

/** What the agent waits on, above the open input: an approval, a question or a plan. */
export function ExpandedPendingPanel({ composer }: ComposerPartsProps) {
  const { activePendingApproval, activeProposedPlan, pendingApprovals } = composer.props;
  const { pendingUserInputs, showPlanFollowUpPrompt } = composer.props;
  if (activePendingApproval) {
    return (
      <div className={PANEL_CLASS_NAME}>
        <ComposerPendingApprovalPanel
          approval={activePendingApproval}
          pendingCount={pendingApprovals.length}
        />
      </div>
    );
  }
  if (pendingUserInputs.length > 0) {
    return (
      <div className={PANEL_CLASS_NAME}>
        <PendingQuestionPanel composer={composer} />
      </div>
    );
  }
  if (showPlanFollowUpPrompt && activeProposedPlan) {
    return (
      <div className={PANEL_CLASS_NAME}>
        <ComposerPlanFollowUpBanner
          key={activeProposedPlan.id}
          planTitle={proposedPlanTitle(activeProposedPlan.planMarkdown) ?? null}
        />
      </div>
    );
  }
  return null;
}

/** The same on a phone, where the input is folded away: answered from here. */
export function CollapsedPendingPanel({ composer }: ComposerPartsProps) {
  const { activePendingApproval, pendingApprovals, pendingUserInputs } = composer.props;
  if (activePendingApproval) {
    return (
      <div className={PANEL_CLASS_NAME} data-chat-composer-collapsed-controls="true">
        <ComposerPendingApprovalPanel
          approval={activePendingApproval}
          pendingCount={pendingApprovals.length}
        />
        <div className="flex flex-wrap items-center justify-end gap-2 px-3 pb-3 sm:px-4">
          <ApprovalActions composer={composer} />
        </div>
      </div>
    );
  }
  if (pendingUserInputs.length > 0) {
    return (
      <div className={PANEL_CLASS_NAME} data-chat-composer-collapsed-controls="true">
        <PendingQuestionPanel composer={composer} />
        <div className="px-3 pb-3 sm:px-4">
          <CompactCustomAnswer composer={composer} />
        </div>
      </div>
    );
  }
  return null;
}

/** Allow or deny, for the approval the agent waits on. */
export function ApprovalActions({ composer }: ComposerPartsProps) {
  const { activePendingApproval, onRespondToApproval, respondingRequestIds } = composer.props;
  if (!activePendingApproval) return null;
  return (
    <ComposerPendingApprovalActions
      approval={activePendingApproval}
      isResponding={respondingRequestIds.includes(activePendingApproval.requestId)}
      onRespondToApproval={onRespondToApproval}
    />
  );
}

function PendingQuestionPanel({ composer: { props } }: ComposerPartsProps) {
  return (
    <ComposerPendingUserInputPanel
      pendingUserInputs={props.pendingUserInputs}
      respondingRequestIds={props.respondingRequestIds}
      answers={props.activePendingDraftAnswers}
      questionIndex={props.activePendingQuestionIndex}
      onToggleOption={props.onSelectActivePendingUserInputOption}
      onAdvance={props.onAdvanceActivePendingUserInput}
    />
  );
}

function CompactCustomAnswer({ composer }: ComposerPartsProps) {
  const { activePendingProgress } = composer.props;
  const isMultiSelect = activePendingProgress?.activeQuestion?.multiSelect;
  return (
    <div
      data-chat-composer-mobile-pending-compact="true"
      className={cn(
        "flex min-w-0 items-center gap-2 rounded-lg border border-border/55 bg-background/55 p-1.5 pl-3 transition-colors hover:bg-background/80",
        !isMultiSelect && "p-0",
      )}
    >
      <button
        type="button"
        className={cn(
          "min-w-0 flex-1 truncate bg-transparent py-1.5 text-left text-sm",
          activePendingProgress?.customAnswer ? "text-foreground" : "text-muted-foreground/80",
          !isMultiSelect && "px-3 py-2",
        )}
        onPointerDown={(event) => event.preventDefault()}
        onClick={composer.mobile.expandMobileComposer}
        aria-label="Write custom answer"
      >
        {activePendingProgress?.customAnswer || "Write custom answer"}
      </button>
      {isMultiSelect ? <PendingAnswerActions composer={composer} /> : null}
    </div>
  );
}
