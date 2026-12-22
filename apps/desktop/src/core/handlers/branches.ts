/**
 * Branching a thread from any message: loop's `session.fork` and
 * `session.branches`, which drive the fork controls already in the
 * transcript.
 */
import { branchesOf, copyThread, forkThread, type ForkPosition } from "../branches.js";
import { currentBranch } from "../../workspace/worktrees.js";
import { createThreadWorktree } from "../worktreeThreads.js";
import { worktreeSettings } from "../worktreeSettings.js";
import { requireString, type CoreDeps, type HandlerTable } from "./table.js";

function positionOf(value: unknown): ForkPosition {
  if (value === "at" || value === "before") return value;
  throw new Error('position must be "at" or "before"');
}

/** The new worktree starts where the copy's files are now. Without one there is no copy: it would share the original's. */
async function moveToOwnWorktree({ store, worktreesRoot }: CoreDeps, sessionId: string): Promise<void> {
  const row = store.sessions.get(sessionId)!;
  try {
    const baseBranch = (await currentBranch(row.worktreePath ?? row.cwd)) ?? "HEAD";
    await createThreadWorktree(store, worktreeSettings(store.settings, worktreesRoot), sessionId, { baseBranch });
  } catch (error) {
    store.sessions.delete(sessionId);
    throw error;
  }
}

export function branchHandlers(deps: CoreDeps): HandlerTable {
  const { store, live } = deps;
  return {
    "session.fork": (params) => {
      const result = forkThread(store, requireString(params, "sessionId"), requireString(params, "entryId"), positionOf(params["position"]));
      live.status(result.sessionId, "created");
      return result;
    },
    /**
     * A fresh copy of a whole thread, for another machine importing it
     * (machines/). `worktree: true` gives it files of its own, so it can work
     * while the original does.
     */
    "session.copy": async (params) => {
      const result = copyThread(store, requireString(params, "sessionId"));
      if (params["worktree"] === true) await moveToOwnWorktree(deps, result.sessionId);
      live.status(result.sessionId, "created");
      return result;
    },
    "session.branches": (params) => branchesOf(store, requireString(params, "sessionId")),
  };
}
