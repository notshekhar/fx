import { EditFromHereDialog } from "../chat/EditFromHereDialog";
import { PullRequestThreadDialog } from "../PullRequestThreadDialog";
import { BranchSwitchDialog } from "./BranchSwitchDialog";
import type { ThreadCheckout } from "./useThreadCheckout";
import type { BranchMismatch } from "./useBranchMismatch";
import type { Thread } from "../../types";
import type { ActiveThreadState } from "./useActiveThread";
import type { TurnDispatch } from "./useTurnDispatch";
import type { PullRequestCheckout } from "./usePullRequestCheckout";
import type { EditFromHere } from "./useEditFromHere";

/** Dialogs the chat page opens over itself. */
export function ChatDialogs({
  thread,
  dispatch,
  pullRequest,
  edit,
  checkout,
  mismatch,
  activeThread,
}: {
  thread: ActiveThreadState;
  dispatch: TurnDispatch;
  pullRequest: PullRequestCheckout;
  edit: EditFromHere;
  checkout: ThreadCheckout;
  mismatch: BranchMismatch;
  activeThread: Thread;
}) {
  const { activeProject } = thread;
  const { isRevertingCheckpoint } = dispatch;
  const { pullRequestDialogState, closePullRequestDialog, handlePreparedPullRequestThread } =
    pullRequest;
  const { editFromHere, setEditFromHere, onRevertToTurnCount } = edit;
  return (
    <>
      <EditFromHereDialog
        open={editFromHere !== null}
        onOpenChange={(open) => {
          if (!open) setEditFromHere(null);
        }}
        busy={isRevertingCheckpoint}
        onRewind={(restoreFiles) => {
          if (editFromHere)
            void onRevertToTurnCount(editFromHere.turnCount, restoreFiles, editFromHere.messageId);
        }}
      />
      <BranchSwitchDialog checkout={checkout} mismatch={mismatch} />
      {pullRequestDialogState ? (
        <PullRequestThreadDialog
          key={pullRequestDialogState.key}
          open
          environmentId={activeThread.environmentId}
          threadId={activeThread.id}
          cwd={activeProject?.workspaceRoot ?? null}
          initialReference={pullRequestDialogState.initialReference}
          onOpenChange={(open) => {
            if (!open) {
              closePullRequestDialog();
            }
          }}
          onPrepared={handlePreparedPullRequestThread}
        />
      ) : null}
    </>
  );
}
