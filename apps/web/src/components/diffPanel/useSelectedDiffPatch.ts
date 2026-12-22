import type { ThreadId, TurnId } from "@loop/contracts";
import { useMemo } from "react";
import { useCheckpointDiff } from "~/lib/checkpointDiffState";
import { useEnvironmentQuery } from "../../state/query";
import { reviewEnvironment } from "../../state/review";
import type { TurnDiffSummary } from "../../types";
import { useCommitPatch } from "./useCommits";
import type { describeDiffSelection, useDiffPanelEnvironment, useDiffPanelThread } from "./useDiffPanelTarget";

type DiffEnvironmentId = ReturnType<typeof useDiffPanelThread>["diffEnvironmentId"];
type ServerConfig = ReturnType<typeof useDiffPanelEnvironment>["serverConfig"];

interface SelectedDiffPatchInput {
  readonly diffEnvironmentId: DiffEnvironmentId;
  readonly activeThreadId: ThreadId | null;
  readonly activeCwd: string | undefined;
  readonly serverConfig: ServerConfig;
  readonly isGitRepo: boolean;
  readonly selectedTurnId: TurnId | null;
  readonly selectedTurn: TurnDiffSummary | undefined;
  readonly selectedCheckpointTurnCount: number | undefined;
  readonly selectedBaseRef: string | null;
  readonly selectedCommitSha: string | null;
  readonly gitSource: ReturnType<typeof describeDiffSelection>["gitSource"];
  readonly diffIgnoreWhitespace: boolean;
}

/** Which patch is on screen: a turn's, one commit's, or one of the review sources. */
type PatchSource = "turn" | "commit" | "working-tree" | "branch-range";

function patchSourceOf(input: SelectedDiffPatchInput): PatchSource {
  if (input.selectedTurn) return "turn";
  if (input.gitSource === "commit") return "commit";
  return input.gitSource === "branch" ? "branch-range" : "working-tree";
}

/**
 * The patch for the current selection (t3code's diff sources): a turn's
 * checkpoint diff, the uncommitted working tree, the branch against its
 * base, or one commit.
 */
export function useSelectedDiffPatch(input: SelectedDiffPatchInput) {
  const source = patchSourceOf(input);
  const activeCheckpointDiff = useSelectedCheckpointDiff(input);
  const branchDiffPreview = useBranchDiffPreview(input);
  const commitPatch = useCommitPatch(
    { environmentId: input.diffEnvironmentId, cwd: input.activeCwd },
    source === "commit" ? input.selectedCommitSha : null,
    input.diffIgnoreWhitespace,
  );
  const selectedGitSource = branchDiffPreview.data?.sources.find((preview) => preview.kind === source);
  const reads = {
    turn: {
      patch: activeCheckpointDiff.data?.diff,
      refresh: activeCheckpointDiff.refresh,
      isPending: activeCheckpointDiff.isPending,
      error: activeCheckpointDiff.error,
    },
    commit: { patch: commitPatch.data, refresh: commitPatch.refresh, isPending: commitPatch.isPending, error: commitPatch.error },
    review: {
      patch: selectedGitSource?.diff,
      refresh: branchDiffPreview.refresh,
      isPending: branchDiffPreview.isPending,
      error: branchDiffPreview.error,
    },
  };
  const read = source === "turn" ? reads.turn : source === "commit" ? reads.commit : reads.review;
  const selectedPatch = read.patch;
  const hasResolvedPatch = typeof selectedPatch === "string";
  return {
    refresh: read.refresh,
    selectedPatch,
    isSelectedPatchTruncated: read === reads.review && selectedGitSource?.truncated === true,
    isLoadingSelectedPatch: read.isPending,
    selectedPatchError: read.error,
    hasNoNetChanges: hasResolvedPatch && selectedPatch.trim().length === 0,
  };
}

function useSelectedCheckpointDiff(input: SelectedDiffPatchInput) {
  const { selectedCheckpointTurnCount, selectedTurn } = input;
  const selectedCheckpointRange = useMemo(
    () =>
      typeof selectedCheckpointTurnCount === "number"
        ? {
            fromTurnCount: Math.max(0, selectedCheckpointTurnCount - 1),
            toTurnCount: selectedCheckpointTurnCount,
          }
        : null,
    [selectedCheckpointTurnCount],
  );
  return useCheckpointDiff(
    {
      environmentId: input.diffEnvironmentId,
      threadId: input.activeThreadId,
      fromTurnCount: selectedCheckpointRange?.fromTurnCount ?? null,
      toTurnCount: selectedCheckpointRange?.toTurnCount ?? null,
      ignoreWhitespace: input.diffIgnoreWhitespace,
      cacheScope: selectedTurn ? `turn:${selectedTurn.turnId}` : null,
    },
    { enabled: input.isGitRepo && selectedTurn !== undefined },
  );
}

function useBranchDiffPreview(input: SelectedDiffPatchInput) {
  const { diffEnvironmentId, activeCwd, serverConfig, selectedBaseRef, selectedTurnId } = input;
  const primaryBranchDiffPreview = useEnvironmentQuery(
    selectedTurnId === null && diffEnvironmentId && activeCwd
      ? reviewEnvironment.diffPreview({
          environmentId: diffEnvironmentId,
          input: {
            cwd: activeCwd,
            ...(selectedBaseRef ? { baseRef: selectedBaseRef } : {}),
            ignoreWhitespace: input.diffIgnoreWhitespace,
          },
        })
      : null,
  );
  const shouldRetryBranchDiffAtEnvironmentCwd =
    selectedTurnId === null &&
    primaryBranchDiffPreview.error?.includes("configured workspace root") === true &&
    serverConfig?.cwd !== undefined &&
    serverConfig.cwd !== activeCwd;
  const fallbackBranchDiffPreview = useEnvironmentQuery(
    shouldRetryBranchDiffAtEnvironmentCwd && diffEnvironmentId && serverConfig
      ? reviewEnvironment.diffPreview({
          environmentId: diffEnvironmentId,
          input: {
            cwd: serverConfig.cwd,
            ...(selectedBaseRef ? { baseRef: selectedBaseRef } : {}),
            ignoreWhitespace: input.diffIgnoreWhitespace,
          },
        })
      : null,
  );
  return shouldRetryBranchDiffAtEnvironmentCwd
    ? fallbackBranchDiffPreview
    : primaryBranchDiffPreview;
}
