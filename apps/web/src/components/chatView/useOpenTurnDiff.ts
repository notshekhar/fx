import { useCallback } from "react";
import type { TurnId } from "@loop/contracts";
import { useDiffPanelStore } from "../../diffPanelStore";
import { useRightPanelStore } from "../../rightPanelStore";
import type { ActiveThreadState } from "./useActiveThread";

/** Opens one turn's changes in the diff surface. */
export function useOpenTurnDiff({
  thread,
  onDiffPanelOpen,
}: {
  thread: ActiveThreadState;
  onDiffPanelOpen: (() => void) | undefined;
}) {
  const { isServerThread, activeThreadRef } = thread;
  const onOpenTurnDiff = useCallback(
    (turnId: TurnId, filePath?: string) => {
      if (!isServerThread || !activeThreadRef) return;
      useDiffPanelStore.getState().selectTurn(activeThreadRef, turnId, filePath);
      useRightPanelStore.getState().open(activeThreadRef, "diff");
      onDiffPanelOpen?.();
    },
    [activeThreadRef, isServerThread, onDiffPanelOpen],
  );
  return { onOpenTurnDiff };
}

export type OpenTurnDiff = ReturnType<typeof useOpenTurnDiff>;
