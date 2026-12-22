import type { ScopedThreadRef } from "@loop/contracts";
import type { RefObject } from "react";
import type { DraftId } from "../../composerDraftStore";
import type { AnnotatableCodeViewHandle } from "../diffs/AnnotatableCodeView";
import type { DiffFilesViewProps } from "./DiffFilesView";
import { useCollapsedDiffFiles, useDiffFileCollapseActions } from "./useCollapsedDiffFiles";
import { useDiffAutoRefresh } from "./useDiffAutoRefresh";
import { useDiffFiles, useRevealSelectedFile } from "./useDiffFiles";
import {
  describeDiffSelection,
  useDiffPanelEnvironment,
  useDiffPanelSelection,
  useDiffPanelThread,
} from "./useDiffPanelTarget";
import { describeReviewSection, useDiffPanelTurns } from "./useDiffPanelTurns";
import type { DiffViewOptions } from "./useDiffViewOptions";
import { useOpenDiffFile } from "./useOpenDiffFile";
import { useScmStatusOverride } from "./useScmStatusOverride";
import { useSelectedDiffPatch } from "./useSelectedDiffPatch";

interface DiffPanelSourceInput {
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
  readonly initialGitScope: "branch" | "unstaged";
}

/** What the panel is looking at: the thread, the folder, its git status and the selection. */
export function useDiffPanelSource(input: DiffPanelSourceInput) {
  const thread = useDiffPanelThread(input.composerDraftTarget);
  const { routeThreadRef, activeThread, diffEnvironmentId, diffSelectionRef } = thread;
  const activeCwd = thread.projectCwd;
  const environment = useDiffPanelEnvironment(diffEnvironmentId, activeCwd);
  const { gitStatusQuery } = environment;
  const diffSelection = useDiffPanelSelection(diffSelectionRef, input.initialGitScope);
  const { scmStatus, setScmOverride } = useScmStatusOverride(gitStatusQuery.data ?? null);

  const isGitRepo = gitStatusQuery.data?.isRepo ?? true;
  const selection = describeDiffSelection(diffSelection);
  const turns = useDiffPanelTurns(
    activeThread,
    routeThreadRef,
    diffSelection,
    selection.selectedTurnId,
  );
  const reviewSection = describeReviewSection(
    routeThreadRef,
    turns.selectedTurn,
    turns.selectedCheckpointTurnCount,
    selection,
  );
  return {
    ...thread,
    ...environment,
    ...selection,
    ...turns,
    ...reviewSection,
    activeCwd,
    scmStatus,
    setScmOverride,
    isGitRepo,
  };
}

type DiffPanelSource = ReturnType<typeof useDiffPanelSource>;

interface DiffPanelPatchViewInput {
  readonly source: DiffPanelSource;
  readonly viewOptions: DiffViewOptions;
  readonly resolvedTheme: DiffFilesViewProps["resolvedTheme"];
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
  readonly codeViewRef: RefObject<AnnotatableCodeViewHandle | null>;
}

/** The selection's patch, kept fresh, parsed into files, and wired to the file rows. */
export function useDiffPanelPatchView(input: DiffPanelPatchViewInput) {
  const { source, viewOptions, codeViewRef } = input;
  const { activeThread, collapseScopeKey, selectedTurn } = source;
  // Only the uncommitted working tree can be staged or discarded from the panel.
  const isWorkingTree = selectedTurn === undefined && source.gitSource === "unstaged";
  const { collapsedDiffFileKeys, setCollapsedDiffFiles } = useCollapsedDiffFiles(collapseScopeKey);
  const patch = useSelectedDiffPatch({
    ...source,
    diffIgnoreWhitespace: viewOptions.diffIgnoreWhitespace,
  });
  const refreshSelectedPatch = useDiffAutoRefresh({
    refresh: patch.refresh,
    threadRevision: activeThread?.updatedAt ?? null,
    threadIsRunning: activeThread?.session?.status === "running",
    workingTreeRevision: source.gitStatusQuery.data,
    readsLiveTree: selectedTurn === undefined && source.gitSource !== "commit",
  });
  const files = useDiffFiles(
    patch.selectedPatch,
    input.resolvedTheme,
    isWorkingTree,
    collapsedDiffFileKeys,
  );
  useRevealSelectedFile(
    codeViewRef,
    files.codeViewFiles,
    source.selectedFilePath,
    source.selectedFileRevealRequestId,
  );
  const openDiffFile = useOpenDiffFile(
    source.routeThreadRef,
    source.activeCwd,
    source.openInPreferredEditor,
  );
  const { toggleDiffFileCollapsed, toggleDiffFileCollapse } = useDiffFileCollapseActions(
    setCollapsedDiffFiles,
    collapseScopeKey,
    files.diffFileKeys,
  );
  const filesView: DiffFilesViewProps = {
    codeViewRef,
    codeViewKey: collapseScopeKey ?? source.reviewSectionId,
    files: files.codeViewFiles,
    sectionId: source.reviewSectionId,
    sectionTitle: source.reviewSectionTitle,
    composerDraftTarget: input.composerDraftTarget,
    activeCwd: source.activeCwd,
    environmentId: source.diffEnvironmentId,
    isWorkingTree,
    scmStatus: source.scmStatus,
    onDiscarded: (next) => {
      source.setScmOverride(next);
      refreshSelectedPatch.current();
    },
    onToggleFile: toggleDiffFileCollapsed,
    onOpenFile: openDiffFile,
    diffRenderMode: viewOptions.diffRenderMode,
    wordWrap: viewOptions.wordWrap,
    resolvedTheme: input.resolvedTheme,
  };
  return { patch, files, filesView, toggleDiffFileCollapse };
}
