/**
 * The diff pane's source picker (t3code's diffs.md): Turn changes,
 * Uncommitted, Changes against the base branch, and Commits — the newest 100,
 * each on its own.
 */
import type { ScopedThreadRef, TurnId } from "@loop/contracts";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";

import { useDiffPanelStore } from "../../diffPanelStore";
import type { TurnDiffSummary } from "../../types";
import { Button } from "../ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "../ui/menu";
import { useCommitList } from "./useCommits";

export interface DiffPanelSourcePickerProps {
  readonly diffSelectionRef: ScopedThreadRef | null;
  readonly activeCwd: string | undefined;
  /** The section on screen: "Turn 3", "Uncommitted", "Changes", "Commit 1a2b3c4". */
  readonly label: string;
  readonly gitSource: "branch" | "unstaged" | "commit" | null;
  readonly selectedTurnId: TurnId | null;
  readonly selectedCommitSha: string | null;
  /** Newest first. */
  readonly turns: ReadonlyArray<TurnDiffSummary>;
}

export function DiffPanelSourcePicker(props: DiffPanelSourcePickerProps) {
  const [open, setOpen] = useState(false);
  const { diffSelectionRef } = props;
  const selectGitScope = useDiffPanelStore((state) => state.selectGitScope);
  const selectTurn = useDiffPanelStore((state) => state.selectTurn);
  const selectCommit = useDiffPanelStore((state) => state.selectCommit);
  const commits = useCommitList({ environmentId: diffSelectionRef?.environmentId ?? null, cwd: props.activeCwd }, open);
  if (!diffSelectionRef) return null;
  const scope = props.gitSource === "branch" || props.gitSource === "unstaged" ? props.gitSource : "";

  return (
    <Menu open={open} onOpenChange={setOpen}>
      <MenuTrigger render={<Button variant="ghost" size="xs" />} className="min-w-0 gap-1 text-muted-foreground hover:text-foreground">
        <span className="truncate">{props.label}</span>
        <ChevronDownIcon className="size-3 shrink-0 opacity-60" />
      </MenuTrigger>
      <MenuPopup>
        <MenuGroup>
          <MenuGroupLabel>Source</MenuGroupLabel>
          <MenuRadioGroup
            value={props.selectedTurnId === null ? scope : ""}
            onValueChange={(value) => selectGitScope(diffSelectionRef, value === "branch" ? "branch" : "unstaged")}
          >
            <MenuRadioItem value="unstaged">Uncommitted</MenuRadioItem>
            <MenuRadioItem value="branch">Changes vs base branch</MenuRadioItem>
          </MenuRadioGroup>
        </MenuGroup>
        <MenuSeparator />
        <MenuSub>
          <MenuSubTrigger disabled={props.turns.length === 0}>Turn changes</MenuSubTrigger>
          <MenuSubPopup className="max-h-80 min-w-48 overflow-y-auto">
            {props.turns.map((turn) => (
              <MenuItem key={turn.turnId} onClick={() => selectTurn(diffSelectionRef, turn.turnId)}>
                <span className={turn.turnId === props.selectedTurnId ? "font-medium" : undefined}>
                  Turn {turn.checkpointTurnCount ?? "?"}
                </span>
                <span className="ms-auto ps-3 text-muted-foreground text-xs tabular-nums">
                  {turn.files.length} {turn.files.length === 1 ? "file" : "files"}
                </span>
              </MenuItem>
            ))}
          </MenuSubPopup>
        </MenuSub>
        <MenuSub>
          <MenuSubTrigger>Commits</MenuSubTrigger>
          <MenuSubPopup className="max-h-96 w-80 overflow-y-auto">
            {commits.isPending ? <MenuItem disabled>Loading commits…</MenuItem> : null}
            {commits.error ? <MenuItem disabled>{commits.error}</MenuItem> : null}
            {commits.data?.length === 0 ? <MenuItem disabled>No commits yet</MenuItem> : null}
            {commits.data?.map((commit) => (
              <MenuItem key={commit.sha} onClick={() => selectCommit(diffSelectionRef, commit.sha)}>
                <span className="font-mono text-muted-foreground text-xs">{commit.sha.slice(0, 7)}</span>
                <span className={commit.sha === props.selectedCommitSha ? "truncate font-medium" : "truncate"}>
                  {commit.subject}
                </span>
              </MenuItem>
            ))}
          </MenuSubPopup>
        </MenuSub>
      </MenuPopup>
    </Menu>
  );
}
