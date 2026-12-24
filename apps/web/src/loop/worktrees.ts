/**
 * Settings → Worktrees, as oren core keeps them (`worktree.*`,
 * apps/desktop/src/core/handlers/worktrees.ts): where new worktrees go, the
 * branch prefix, deleting on archive, and the worktrees that are done with.
 */
import { useCallback, useState } from "react";

import { useMachineRead } from "./machineReads";
import { loopCall } from "./transport";

export interface WorktreeSettings {
  readonly root: string;
  readonly branchPrefix: string;
  readonly deleteOnArchive: boolean;
}

export interface WorktreeCleanupCandidate {
  readonly path: string;
  readonly branch: string | null;
  readonly project: string;
  readonly reason: "archived" | "merged";
  readonly dirty: boolean;
  readonly threadIds: readonly string[];
}

export interface WorktreeCleanupOutcome {
  readonly removed: readonly string[];
  readonly keptDirty: readonly string[];
  readonly failed: readonly { path: string; error: string }[];
}

export function useWorktreeSettings() {
  const [settings, setSettings] = useState<WorktreeSettings | null>(null);
  const [candidates, setCandidates] = useState<readonly WorktreeCleanupCandidate[] | null>(null);

  const reload = useCallback(async () => {
    const [nextSettings, nextCandidates] = await Promise.all([
      loopCall<WorktreeSettings>("worktree.settings"),
      loopCall<WorktreeCleanupCandidate[]>("worktree.cleanupCandidates"),
    ]);
    setSettings(nextSettings);
    setCandidates(nextCandidates);
  }, []);

  const read = useCallback(() => reload().catch(() => setCandidates((current) => current ?? [])), [reload]);
  useMachineRead(read);

  const save = useCallback(async (changes: Partial<WorktreeSettings>) => {
    setSettings(await loopCall<WorktreeSettings>("worktree.setSettings", { ...changes }));
  }, []);

  const cleanup = useCallback(
    async (paths: readonly string[], force: boolean) => {
      const outcome = await loopCall<WorktreeCleanupOutcome>("worktree.cleanup", { paths: [...paths], force });
      await reload();
      return outcome;
    },
    [reload],
  );

  return { settings, candidates, save, cleanup };
}
