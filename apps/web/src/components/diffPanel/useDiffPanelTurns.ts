import type { ScopedThreadRef, TurnId } from "@loop/contracts";
import { useEffect, useMemo } from "react";
import { type DiffPanelSelection, useDiffPanelStore } from "../../diffPanelStore";
import { useTurnDiffSummaries } from "../../hooks/useTurnDiffSummaries";
import type { TurnDiffSummary } from "../../types";
import type { describeDiffSelection } from "./useDiffPanelTarget";

/** The thread's turns, newest first, and the one the selection points at. */
export function useDiffPanelTurns(
  activeThread: Parameters<typeof useTurnDiffSummaries>[0],
  routeThreadRef: ScopedThreadRef | null,
  diffSelection: DiffPanelSelection,
  selectedTurnId: TurnId | null,
) {
  const { turnDiffSummaries, inferredCheckpointTurnCountByTurnId } =
    useTurnDiffSummaries(activeThread);
  const orderedTurnDiffSummaries = useMemo(
    () =>
      [...turnDiffSummaries].toSorted((left, right) => {
        const leftTurnCount =
          left.checkpointTurnCount ?? inferredCheckpointTurnCountByTurnId[left.turnId] ?? 0;
        const rightTurnCount =
          right.checkpointTurnCount ?? inferredCheckpointTurnCountByTurnId[right.turnId] ?? 0;
        if (leftTurnCount !== rightTurnCount) {
          return rightTurnCount - leftTurnCount;
        }
        return right.completedAt.localeCompare(left.completedAt);
      }),
    [inferredCheckpointTurnCountByTurnId, turnDiffSummaries],
  );

  useEffect(() => {
    if (!routeThreadRef || diffSelection.kind !== "turn") return;
    useDiffPanelStore.getState().reconcileTurnSelection(
      routeThreadRef,
      orderedTurnDiffSummaries.map((summary) => summary.turnId),
    );
  }, [diffSelection, orderedTurnDiffSummaries, routeThreadRef]);

  const selectedTurn =
    selectedTurnId === null
      ? undefined
      : (orderedTurnDiffSummaries.find((summary) => summary.turnId === selectedTurnId) ??
        orderedTurnDiffSummaries[0]);
  const selectedCheckpointTurnCount =
    selectedTurn &&
    (selectedTurn.checkpointTurnCount ?? inferredCheckpointTurnCountByTurnId[selectedTurn.turnId]);
  return { orderedTurnDiffSummaries, selectedTurn, selectedCheckpointTurnCount };
}

/** Ids and title of the section on screen, which key comments and collapse state. */
export function describeReviewSection(
  routeThreadRef: ScopedThreadRef | null,
  selectedTurn: TurnDiffSummary | undefined,
  selectedCheckpointTurnCount: number | undefined,
  selection: Pick<ReturnType<typeof describeDiffSelection>, "gitSource" | "selectedCommitSha">,
) {
  const { id: reviewSectionId, title: reviewSectionTitle } = selectedTurn
    ? { id: `turn:${selectedTurn.turnId}`, title: `Turn ${selectedCheckpointTurnCount ?? "?"}` }
    : selection.gitSource === "commit"
      ? { id: `commit:${selection.selectedCommitSha}`, title: `Commit ${selection.selectedCommitSha?.slice(0, 7)}` }
      : selection.gitSource === "branch"
        ? { id: "branch", title: "Changes" }
        : { id: "unstaged", title: "Uncommitted" };
  const collapseScopeKey = routeThreadRef
    ? `${routeThreadRef.environmentId}:${routeThreadRef.threadId}:${reviewSectionId}`
    : null;
  return { reviewSectionId, collapseScopeKey, reviewSectionTitle };
}
