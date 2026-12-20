/**
 * Archiving a thread, from the sidebar or an agent's `thread_archive`: it
 * leaves the list, and with Settings → Worktrees → delete on archive the last
 * thread in a worktree going takes the worktree too.
 */
import type { Store } from "../store/index.js";
import type { LiveSessions } from "./live.js";
import { cleanupAfterArchive } from "./worktreeThreads.js";
import { worktreeSettings } from "./worktreeSettings.js";

export interface ArchiveDeps {
  readonly store: Store;
  readonly live: LiveSessions;
  /** Where worktrees go unless Settings → Worktrees says otherwise. */
  readonly worktreesRoot: string;
}

export function setThreadArchived(deps: ArchiveDeps, sessionId: string, archived: boolean): void {
  deps.store.sessions.setArchived(sessionId, archived);
  deps.live.status(sessionId, "archived");
  if (archived) cleanupWorktree(deps, sessionId);
}

function cleanupWorktree(deps: ArchiveDeps, sessionId: string): void {
  if (!worktreeSettings(deps.store.settings, deps.worktreesRoot).deleteOnArchive) return;
  void cleanupAfterArchive(deps.store, sessionId)
    .then((outcome) => {
      if (outcome?.removed.length) deps.live.status(sessionId, "updated");
    })
    .catch(() => undefined);
}
