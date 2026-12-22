/**
 * Worktrees, branches, PR checkouts and turn diffs, answered by oren core
 * (apps/desktop/src/core/handlers/worktrees.ts and checkpoints.ts).
 *
 * These go to core rather than through the workspace host's git bridge:
 * core keeps the worktree settings, the threads that own each worktree and
 * the turn checkpoints. Each failure keeps git's own sentence, which is
 * what the toast shows.
 */
import {
  GitCommandError,
  GitManagerError,
  OrchestrationGetFullThreadDiffError,
  OrchestrationGetTurnDiffError,
  type GitPreparePullRequestThreadResult,
  type OrchestrationGetFullThreadDiffInput,
  type OrchestrationGetTurnDiffInput,
  type GitResolvePullRequestResult,
  type VcsCreateRefResult,
  type VcsCreateWorktreeResult,
  type VcsPullResult,
  type VcsSwitchRefResult,
} from "@loop/contracts";
import * as Effect from "effect/Effect";

import { defaultLoopHost, type LoopHost } from "../transport.ts";
import { loopSessionIdFor } from "./dispatch.ts";
import { formatError } from "./formatError.ts";

/** One core call, its failure as the contract's git error. */
function gitCall<T>(host: LoopHost, method: string, operation: string, params: { cwd: string } & Record<string, unknown>) {
  return Effect.tryPromise({
    try: () => host.call<T>(method, params, params.cwd),
    catch: (error) =>
      new GitCommandError({ operation, command: `git ${operation}`, cwd: params.cwd, detail: formatError(error) }),
  });
}

function prCall<T>(host: LoopHost, method: string, operation: string, params: { cwd: string } & Record<string, unknown>) {
  return Effect.tryPromise({
    try: () => host.call<T>(method, params, params.cwd),
    catch: (error) => new GitManagerError({ operation, cwd: params.cwd, detail: formatError(error) }),
  });
}

export const createWorktree = (
  input: { cwd: string; refName: string; newRefName?: string | undefined; baseRefName?: string | undefined; path: string | null },
  host: LoopHost = defaultLoopHost,
) =>
  gitCall<VcsCreateWorktreeResult>(host, "worktree.create", "worktree add", {
    cwd: input.cwd,
    refName: input.refName,
    ...(input.newRefName ? { newRefName: input.newRefName } : {}),
    ...(input.baseRefName ? { baseRefName: input.baseRefName } : {}),
    path: input.path,
  });

export const removeWorktree = (
  input: { cwd: string; path: string; force?: boolean | undefined },
  host: LoopHost = defaultLoopHost,
) =>
  gitCall<unknown>(host, "worktree.remove", "worktree remove", {
    cwd: input.cwd,
    path: input.path,
    force: input.force === true,
  }).pipe(Effect.asVoid);

export const createRef = (input: { cwd: string; refName: string; switchRef?: boolean | undefined }, host: LoopHost = defaultLoopHost) =>
  gitCall<VcsCreateRefResult>(host, "git.createRef", "branch", { ...input, switchRef: input.switchRef === true });

export const switchRef = (input: { cwd: string; refName: string }, host: LoopHost = defaultLoopHost) =>
  gitCall<VcsSwitchRefResult>(host, "git.switchRef", "switch", input);

export const pullRef = (input: { cwd: string }, host: LoopHost = defaultLoopHost) =>
  gitCall<VcsPullResult>(host, "git.pull", "pull", input);

export const resolvePullRequest = (input: { cwd: string; reference: string }, host: LoopHost = defaultLoopHost) =>
  prCall<GitResolvePullRequestResult>(host, "pr.resolve", "git.resolvePullRequest", input);

export const preparePullRequestThread = (
  input: { cwd: string; reference: string; mode: "local" | "worktree" },
  host: LoopHost = defaultLoopHost,
) => prCall<GitPreparePullRequestThreadResult>(host, "pr.prepareThread", "git.preparePullRequestThread", input);

type TurnDiffInput = Omit<OrchestrationGetTurnDiffInput, "ignoreWhitespace"> & { readonly ignoreWhitespace?: boolean | undefined };

/** The patch between two of a thread's checkpoints; 0 is before its first turn. */
function checkpointDiff<E>(input: TurnDiffInput, host: LoopHost, toError: (message: string) => E) {
  return Effect.tryPromise({
    try: () =>
      host.call<{ diff: string }>("checkpoint.diff", {
        sessionId: loopSessionIdFor(input.threadId),
        fromTurnCount: input.fromTurnCount,
        toTurnCount: input.toTurnCount,
        ignoreWhitespace: input.ignoreWhitespace === true,
      }),
    catch: (error) => toError(formatError(error)),
  }).pipe(
    Effect.map(({ diff }) => ({
      threadId: input.threadId,
      fromTurnCount: input.fromTurnCount,
      toTurnCount: input.toTurnCount,
      diff,
    })),
  );
}

export const getTurnDiff = (input: TurnDiffInput, host: LoopHost = defaultLoopHost) =>
  checkpointDiff(input, host, (message) => new OrchestrationGetTurnDiffError({ message }));

export const getFullThreadDiff = (
  input: OrchestrationGetFullThreadDiffInput,
  host: LoopHost = defaultLoopHost,
) =>
  checkpointDiff({ ...input, fromTurnCount: 0 }, host, (message) => new OrchestrationGetFullThreadDiffError({ message }));
