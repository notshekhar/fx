/**
 * Settings → Worktrees: where new worktrees go, what their branches start
 * with, and whether archiving a thread deletes its worktree (t3code's
 * worktree settings). Kept in oren's settings table.
 */
import { DEFAULT_BRANCH_PREFIX } from "../workspace/worktrees.js";
import type { Settings } from "../store/settings.js";

export interface WorktreeSettings {
  /** The folder worktrees are created under; `<root>/<project>/<branch>`. */
  readonly root: string;
  /** New worktree branches are `<prefix>/<token>`; empty means no prefix. */
  readonly branchPrefix: string;
  /** Archiving a thread deletes its worktree when nothing is uncommitted there. */
  readonly deleteOnArchive: boolean;
}

export const WORKTREE_SETTING_KEYS = {
  root: "worktrees.root",
  branchPrefix: "worktrees.branchPrefix",
  deleteOnArchive: "worktrees.deleteOnArchive",
} as const satisfies Record<keyof WorktreeSettings, string>;

/** The settings in force; `defaultRoot` is `~/.oren/worktrees`. */
export function worktreeSettings(settings: Settings, defaultRoot: string): WorktreeSettings {
  const root = settings.get<string>(WORKTREE_SETTING_KEYS.root);
  return {
    root: root && root.trim() !== "" ? root : defaultRoot,
    branchPrefix: settings.get<string>(WORKTREE_SETTING_KEYS.branchPrefix) ?? DEFAULT_BRANCH_PREFIX,
    deleteOnArchive: settings.get<boolean>(WORKTREE_SETTING_KEYS.deleteOnArchive) ?? true,
  };
}

/** Saves what changed; a key left out keeps its value, an empty root goes back to the default. */
export function saveWorktreeSettings(settings: Settings, changes: Partial<WorktreeSettings>): void {
  if (typeof changes.root === "string") settings.set(WORKTREE_SETTING_KEYS.root, changes.root.trim() || undefined);
  if (typeof changes.branchPrefix === "string") settings.set(WORKTREE_SETTING_KEYS.branchPrefix, changes.branchPrefix.trim());
  if (typeof changes.deleteOnArchive === "boolean") settings.set(WORKTREE_SETTING_KEYS.deleteOnArchive, changes.deleteOnArchive);
}
