/**
 * Threads that work in a worktree of their own (t3code's "New worktree"):
 * making one when the thread starts, and cleaning them up afterwards.
 *
 * Cleanup follows t3code's rules: a worktree is done with when every thread
 * working in it is archived, or its branch is merged into the project's
 * default branch. A dirty worktree is never deleted without `force` — the
 * person has to confirm losing what is uncommitted there.
 */
import { randomBytes } from "node:crypto";

import type { SessionRow, Store } from "../store/index.js";
import {
  createWorktree,
  defaultBranch,
  DEFAULT_BRANCH_PREFIX,
  isDirty,
  isMergedInto,
  removeWorktree,
  withBranchPrefix,
} from "../workspace/worktrees.js";
import { runSetupScripts } from "../workspace/projectScripts.js";
import type { WorktreeSettings } from "./worktreeSettings.js";

export interface NewThreadWorktree {
  /** The branch the worktree starts from. */
  readonly baseBranch: string;
  /** The new branch; `oren/<8 hex>` when absent. The configured prefix replaces `oren/`. */
  readonly branch?: string;
  /** Start from `origin/<base>` rather than the local base branch. */
  readonly startFromOrigin?: boolean;
}

/** Makes the thread's worktree and records it on the thread. */
export async function createThreadWorktree(
  store: Store,
  settings: WorktreeSettings,
  sessionId: string,
  request: NewThreadWorktree,
): Promise<{ worktreePath: string; branch: string }> {
  const row = store.sessions.get(sessionId);
  if (!row) throw new Error(`Unknown sessionId: ${sessionId}`);
  const minted = request.branch ?? `${DEFAULT_BRANCH_PREFIX}/${randomBytes(4).toString("hex")}`;
  const branch = withBranchPrefix(minted, settings.branchPrefix);
  const base = request.startFromOrigin ? `origin/${request.baseBranch}` : request.baseBranch;
  const worktree = await createWorktree({ cwd: row.cwd, refName: base, newRefName: branch, path: null, root: settings.root });
  store.sessions.setWorktree(sessionId, worktree.path, branch);
  // A failing setup script leaves the worktree usable — as in t3code, the
  // thread still starts and the person sees the broken install when they run it.
  await runSetupScripts(row.cwd, worktree.path).catch(() => undefined);
  return { worktreePath: worktree.path, branch };
}

export type CleanupReason = "archived" | "merged";

export interface CleanupCandidate {
  readonly path: string;
  readonly branch: string | null;
  /** The project the worktree belongs to. */
  readonly project: string;
  readonly reason: CleanupReason;
  readonly dirty: boolean;
  readonly threadIds: readonly string[];
}

/** Threads by the worktree they work in. */
function threadsByWorktree(store: Store): Map<string, SessionRow[]> {
  const byPath = new Map<string, SessionRow[]>();
  for (const row of store.sessions.list({ archived: "all" })) {
    if (!row.worktreePath) continue;
    byPath.set(row.worktreePath, [...(byPath.get(row.worktreePath) ?? []), row]);
  }
  return byPath;
}

async function candidateFor(path: string, rows: readonly SessionRow[]): Promise<CleanupCandidate | null> {
  const reason = await doneReason(rows);
  if (!reason) return null;
  return {
    path,
    branch: rows[0]!.branch,
    project: rows[0]!.cwd,
    reason,
    dirty: await isDirty(path),
    threadIds: rows.map((row) => row.id),
  };
}

/** Every worktree a thread made that is done with, and why. */
export async function cleanupCandidates(store: Store): Promise<CleanupCandidate[]> {
  const candidates: CleanupCandidate[] = [];
  for (const [path, rows] of threadsByWorktree(store)) {
    const candidate = await candidateFor(path, rows);
    if (candidate) candidates.push(candidate);
  }
  return candidates;
}

async function doneReason(rows: readonly SessionRow[]): Promise<CleanupReason | null> {
  if (rows.every((row) => row.archivedAt !== null)) return "archived";
  const { branch, cwd } = rows[0]!;
  if (!branch) return null;
  const base = await defaultBranch(cwd);
  if (!base || base === branch) return null;
  return (await isMergedInto(cwd, branch, base)) ? "merged" : null;
}

export interface CleanupOutcome {
  readonly removed: readonly string[];
  /** Kept because they had uncommitted work and `force` was not given. */
  readonly keptDirty: readonly string[];
  readonly failed: readonly { path: string; error: string }[];
}

/**
 * Deletes the given candidates. Their threads move back to the project
 * folder: a thread opened again later runs there instead of in a folder
 * that is gone.
 */
export async function removeCandidates(
  store: Store,
  candidates: readonly CleanupCandidate[],
  force: boolean,
): Promise<CleanupOutcome> {
  const removed: string[] = [];
  const keptDirty: string[] = [];
  const failed: { path: string; error: string }[] = [];
  for (const candidate of candidates) {
    if (candidate.dirty && !force) {
      keptDirty.push(candidate.path);
      continue;
    }
    try {
      await removeWorktree({ cwd: candidate.project, path: candidate.path, force });
      for (const id of candidate.threadIds) store.sessions.setWorktree(id, null, null);
      removed.push(candidate.path);
    } catch (error) {
      failed.push({ path: candidate.path, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return { removed, keptDirty, failed };
}

/** A thread was archived: delete its worktree if that was the last thread in it and nothing is uncommitted. */
export async function cleanupAfterArchive(store: Store, sessionId: string): Promise<CleanupOutcome | undefined> {
  const path = store.sessions.get(sessionId)?.worktreePath;
  if (!path) return undefined;
  const rows = threadsByWorktree(store).get(path) ?? [];
  if (!rows.every((row) => row.archivedAt !== null)) return undefined;
  const candidate = await candidateFor(path, rows);
  return candidate ? removeCandidates(store, [candidate], false) : undefined;
}
