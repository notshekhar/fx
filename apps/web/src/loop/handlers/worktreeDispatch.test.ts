/**
 * What the composer's worktree and rewind commands ask oren core for, at the
 * bridge: a "New worktree" draft's first turn creates its session in a new
 * worktree, and "Edit from here" becomes `session.rewind`.
 */
import type { ClientOrchestrationCommand } from "@loop/contracts";
import * as Effect from "effect/Effect";
import { describe, expect, it } from "vitest";

import { dispatchCommand } from "./dispatch.ts";
import { checkpointSummaries } from "./threadCheckpoints.ts";

const globals = globalThis as { window?: Window & typeof globalThis };

async function callsFor(commands: readonly ClientOrchestrationCommand[]) {
  const calls: { method: string; params: unknown }[] = [];
  const hadWindow = globals.window !== undefined;
  globals.window ??= globals as unknown as Window & typeof globalThis;
  const previous = window.loop;
  window.loop = {
    call: (method, params) => {
      calls.push({ method, params });
      return Promise.resolve(method === "session.create" ? { sessionId: `session-${calls.length}` } : {});
    },
    onEvent: () => () => {},
    anchorCwd: () => Promise.resolve(undefined),
  };
  try {
    for (const command of commands) await Effect.runPromise(dispatchCommand(command));
    return calls;
  } finally {
    if (previous === undefined) delete window.loop;
    else window.loop = previous;
    if (!hadWindow) delete globals.window;
  }
}

const firstTurn = (threadId: string, bootstrap: Record<string, unknown>) =>
  ({
    type: "thread.turn.start",
    commandId: `cmd-${threadId}`,
    threadId,
    message: { messageId: `m-${threadId}`, role: "user", text: "hi", attachments: [] },
    bootstrap: {
      createThread: {
        projectId: "/repo",
        title: "hi",
        modelSelection: { instanceId: "claude-code", model: "default" },
        runtimeMode: "full-access",
        interactionMode: "default",
        branch: null,
        worktreePath: null,
        createdAt: "2026-12-20T00:00:00.000Z",
      },
      ...bootstrap,
    },
  }) as unknown as ClientOrchestrationCommand;

describe("worktree threads", () => {
  it("a New worktree draft's first turn creates its session in a new worktree from the base branch", async () => {
    const calls = await callsFor([
      firstTurn("draft-worktree-1", { prepareWorktree: { projectCwd: "/repo", baseBranch: "main", branch: "oren/1a2b3c4d" } }),
    ]);
    expect(calls.find((call) => call.method === "session.create")?.params).toMatchObject({
      cwd: "/repo",
      worktree: { baseBranch: "main", branch: "oren/1a2b3c4d" },
    });
  });

  it("a thread started in an existing worktree works there", async () => {
    const command = firstTurn("draft-worktree-2", {});
    const createThread = (command as { bootstrap: { createThread: Record<string, unknown> } }).bootstrap.createThread;
    createThread["worktreePath"] = "/wt/repo/oren-1";
    createThread["branch"] = "oren/1";
    const calls = await callsFor([command]);
    expect(calls.find((call) => call.method === "session.create")?.params).toMatchObject({
      worktreePath: "/wt/repo/oren-1",
      branch: "oren/1",
    });
  });

  it("Edit from here asks core to rewind, with or without the files", async () => {
    const revert = (restoreFiles: boolean) =>
      ({
        type: "thread.checkpoint.revert",
        commandId: `cmd-revert-${restoreFiles}`,
        threadId: "thread-rewind",
        turnCount: 2,
        restoreFiles,
        createdAt: "2026-12-20T00:00:00.000Z",
      }) as unknown as ClientOrchestrationCommand;
    const calls = await callsFor([revert(true), revert(false)]);
    expect(calls).toEqual([
      { method: "session.rewind", params: { sessionId: "thread-rewind", turnCount: 2, restoreFiles: true } },
      { method: "session.rewind", params: { sessionId: "thread-rewind", turnCount: 2, restoreFiles: false } },
    ]);
  });
});

describe("checkpointSummaries", () => {
  it("files each turn under its prompt and puts the card under the turn's last reply", () => {
    const summaries = checkpointSummaries(
      [{ turnCount: 1, userMessageId: "prompt-1", files: [{ path: "a.ts", kind: "added", additions: 3, deletions: 0 }], createdAt: 0 }],
      [
        { id: "prompt-1", role: "user", turnId: null },
        { id: "reply-1-0", role: "assistant", turnId: "prompt-1" },
        { id: "reply-1-2", role: "assistant", turnId: "prompt-1" },
      ],
    );
    expect(summaries).toEqual([
      {
        turnId: "prompt-1",
        checkpointTurnCount: 1,
        checkpointRef: "turn/1",
        status: "ready",
        files: [{ path: "a.ts", kind: "added", additions: 3, deletions: 0 }],
        assistantMessageId: "reply-1-2",
        completedAt: "1970-01-01T00:00:00.000Z",
      },
    ]);
  });
});
