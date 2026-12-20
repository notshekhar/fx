import type { ScopedThreadRef } from "@loop/contracts";
import { useRef, useState } from "react";
import type { DraftId } from "../composerDraftStore";
import { useTheme } from "../hooks/useTheme";
import { useClientSettings } from "../hooks/useSettings";
import { DiffPanelShell, type DiffPanelMode } from "./DiffPanelShell";
import type { AnnotatableCodeViewHandle } from "./diffs/AnnotatableCodeView";
import { DiffPanelContent } from "./diffPanel/DiffPanelContent";
import { DiffPanelHeaderNav, DiffPanelToolbar } from "./diffPanel/DiffPanelHeader";
import { DiffPanelSourcePicker } from "./diffPanel/DiffPanelSourcePicker";
import { useDiffPanelPatchView, useDiffPanelSource } from "./diffPanel/useDiffPanelModel";
import { useDiffViewOptions } from "./diffPanel/useDiffViewOptions";

interface DiffPanelProps {
  mode?: DiffPanelMode;
  composerDraftTarget: ScopedThreadRef | DraftId;
  initialGitScope: "branch" | "unstaged";
}

export { DiffWorkerPoolProvider } from "./DiffWorkerPoolProvider";

export default function DiffPanel({
  mode = "inline",
  composerDraftTarget,
  initialGitScope: initialGitScopeProp,
}: DiffPanelProps) {
  const { resolvedTheme } = useTheme();
  const settings = useClientSettings();
  const [initialGitScope] = useState(initialGitScopeProp);
  const viewOptions = useDiffViewOptions(settings);
  const codeViewRef = useRef<AnnotatableCodeViewHandle>(null);
  const source = useDiffPanelSource({
    composerDraftTarget,
    initialGitScope,
  });
  const { patch, files, filesView, toggleDiffFileCollapse } = useDiffPanelPatchView({
    source,
    viewOptions,
    resolvedTheme,
    composerDraftTarget,
    codeViewRef,
  });
  const { activeCwd, selectedTurnId } = source;
  const isWorkingTree = selectedTurnId === null && source.gitSource === "unstaged";

  const headerRow = (
    <>
      <DiffPanelHeaderNav
        showGitActions={isWorkingTree}
        activeCwd={activeCwd}
        diffSelectionRef={source.diffSelectionRef}
        composerDraftTarget={composerDraftTarget}
        sourcePicker={
          <DiffPanelSourcePicker
            diffSelectionRef={source.diffSelectionRef}
            activeCwd={activeCwd}
            label={source.reviewSectionTitle}
            gitSource={source.gitSource}
            selectedTurnId={selectedTurnId}
            selectedCommitSha={source.selectedCommitSha}
            turns={source.orderedTurnDiffSummaries}
          />
        }
      />
      <DiffPanelToolbar
        fileCount={files.codeViewFiles.length}
        diffLineStat={files.diffLineStat}
        allDiffFilesCollapsed={files.allDiffFilesCollapsed}
        onToggleAllFiles={toggleDiffFileCollapse}
        viewOptions={viewOptions}
      />
    </>
  );

  return (
    <DiffPanelShell mode={mode} header={headerRow}>
      <DiffPanelContent
        activeCwd={activeCwd}
        isGitRepo={source.isGitRepo}
        hasNoCompletedTurns={
          selectedTurnId !== null && source.orderedTurnDiffSummaries.length === 0
        }
        viewport={{
          isSelectedPatchTruncated: patch.isSelectedPatchTruncated,
          selectedPatchError: patch.selectedPatchError,
          renderablePatch: files.renderablePatch,
          isLoadingSelectedPatch: patch.isLoadingSelectedPatch,
          isTurnSelected: source.selectedTurn !== undefined,
          hasNoNetChanges: patch.hasNoNetChanges,
          wordWrap: viewOptions.wordWrap,
          filesView,
        }}
      />
    </DiffPanelShell>
  );
}
