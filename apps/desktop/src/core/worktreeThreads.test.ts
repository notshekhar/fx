/**
 * Worktree threads, turn checkpoints and "Edit from here" at core's seam:
 * real git repositories, a fake agent that edits files in the folder it was
 * given.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { PromptResponse } from "@agentclientprotocol/sdk";

import type { TranscriptMessage } from "@oren/transcript";

import { tempDir, testRepo } from "../workspace/testRepo.js";
import type { OrenCore } from "./index.js";
import { harness, update, type Script } from "./testing.js";

interface Snapshot {
  readonly messages: TranscriptMessage[];
  readonly worktreePath?: string;
  readonly branch?: string;
  readonly checkpoints: { turnCount: number; userMessageId: string; files: { path: string; kind: string; additions: number; deletions: number }[] }[];
}

/** An agent that writes the prompt into `edit.txt` of the thread's folder, as an agent's edit would. */
function editingScript(folder: () => string): Script {
  return async (events, acp, prompt) => {
    writeFileSync(join(folder(), "edit.txt"), `${prompt}\n`);
    update(acp, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: `wrote ${prompt}` } });
    return { stopReason: "end_turn" } as PromptResponse;
  };
}

async function send(core: OrenCore, ended: (id: string) => Promise<void>, sessionId: string, input: string): Promise<void> {
  const done = ended(sessionId);
  await core.call("session.send", { sessionId, input });
  await done;
}

/** The thread once its last turn's checkpoint is saved (it is taken after the turn ends). */
async function settledSnapshot(core: OrenCore, sessionId: string, turns: number): Promise<Snapshot> {
  for (let attempt = 0; attempt < 100; attempt++) {
    const snapshot = (await core.call("session.messages", { sessionId })) as Snapshot;
    if (snapshot.checkpoints.length >= turns) return snapshot;
    await Bun.sleep(20);
  }
  throw new Error(`turn ${turns}'s checkpoint never landed`);
}

function worktreeHarness(repoDir: string) {
  let folder = repoDir;
  const root = tempDir("oren-worktrees-");
  const setup = harness(
    editingScript(() => folder),
    undefined,
    { homeCwd: repoDir, worktreesRoot: root },
  );
  const create = async (params: Record<string, unknown> = {}) => {
    const created = (await setup.core.call("session.create", { provider: "claude-code", cwd: repoDir, ...params })) as {
      sessionId: string;
      worktreePath?: string;
    };
    folder = created.worktreePath ?? repoDir;
    return created;
  };
  return { ...setup, root, create };
}

describe("worktree threads", () => {
  test("a New worktree thread runs its agent in its own worktree, on a prefixed branch", async () => {
    const repo = testRepo();
    const { core, agents, ended, root, create } = worktreeHarness(repo.dir);
    await core.call("worktree.setSettings", { branchPrefix: "me" });
    const { sessionId, worktreePath } = await create({ worktree: { baseBranch: "main" } });

    expect(worktreePath).toStartWith(root);
    await send(core, ended, sessionId, "hello");
    expect(agents[0]!.cwds).toEqual([worktreePath!]);
    expect(readFileSync(join(worktreePath!, "edit.txt"), "utf8")).toBe("hello\n");
    // The project folder is untouched.
    expect(existsSync(join(repo.dir, "edit.txt"))).toBe(false);
    const listed = (await core.call("session.get", { sessionId })) as { worktreePath: string; branch: string };
    expect(listed.branch).toMatch(/^me\/[0-9a-f]{8}$/);
    expect(repo.git("-C", worktreePath!, "branch", "--show-current")).toBe(listed.branch);
    await core.stop();
  });

  test("a New worktree thread runs the project's oren.json setup scripts in the worktree before it starts", async () => {
    const repo = testRepo();
    writeFileSync(
      join(repo.dir, "oren.json"),
      JSON.stringify({ scripts: [{ name: "Install", command: "touch installed.txt", runOnWorktreeCreate: true, async: false }] }),
    );
    const { core, create } = worktreeHarness(repo.dir);
    const { worktreePath } = await create({ worktree: { baseBranch: "main" } });

    expect(existsSync(join(worktreePath!, "installed.txt"))).toBe(true);
    expect(existsSync(join(repo.dir, "installed.txt"))).toBe(false);
    await core.stop();
  });

  test("each turn's checkpoint diff is exactly what that turn changed", async () => {
    const repo = testRepo();
    const { core, ended, create } = worktreeHarness(repo.dir);
    const { sessionId } = await create({ worktree: { baseBranch: "main" } });
    await send(core, ended, sessionId, "one");
    await send(core, ended, sessionId, "two");

    const snapshot = await settledSnapshot(core, sessionId, 2);
    expect(snapshot.checkpoints.map((checkpoint) => [checkpoint.turnCount, checkpoint.files])).toEqual([
      [1, [{ path: "edit.txt", kind: "added", additions: 1, deletions: 0 }]],
      [2, [{ path: "edit.txt", kind: "modified", additions: 1, deletions: 1 }]],
    ]);
    const prompts = snapshot.messages.filter((message) => message.role === "user").map((message) => message.id);
    expect(snapshot.checkpoints.map((checkpoint) => checkpoint.userMessageId)).toEqual(prompts);

    const turnTwo = (await core.call("checkpoint.diff", { sessionId, fromTurnCount: 1, toTurnCount: 2 })) as { diff: string };
    expect(turnTwo.diff).toContain("-one");
    expect(turnTwo.diff).toContain("+two");
    const whole = (await core.call("checkpoint.diff", { sessionId, fromTurnCount: 0, toTurnCount: 2 })) as { diff: string };
    expect(whole.diff).toContain("new file mode");
    await core.stop();
  });

  test("Edit from here drops the later turns, restores the files and starts the agent afresh with what is left", async () => {
    const repo = testRepo();
    const { core, agents, ended, create } = worktreeHarness(repo.dir);
    const { sessionId, worktreePath } = await create({ worktree: { baseBranch: "main" } });
    await send(core, ended, sessionId, "one");
    await send(core, ended, sessionId, "two");
    await settledSnapshot(core, sessionId, 2);

    const result = await core.call("session.rewind", { sessionId, turnCount: 1, restoreFiles: true });

    expect(result).toEqual({ text: "two", restoredFiles: true });
    expect(readFileSync(join(worktreePath!, "edit.txt"), "utf8")).toBe("one\n");
    const after = (await core.call("session.messages", { sessionId })) as Snapshot;
    expect(after.messages.map((message) => message.role)).toEqual(["user", "assistant"]);
    expect(after.checkpoints.map((checkpoint) => checkpoint.turnCount)).toEqual([1]);
    expect(repo.git("for-each-ref", "--format=%(refname)", "refs/oren/").split("\n")).toHaveLength(2);

    await send(core, ended, sessionId, "three");
    const agent = agents[0]!;
    expect(agent.calls.filter((call) => call === "newSession")).toHaveLength(2);
    const lead = agent.lastPrompt[0];
    expect(lead?.type === "text" ? lead.text : "").toContain("User: one");
    expect(lead?.type === "text" ? lead.text : "").not.toContain("two");
    await core.stop();
  });

  test("Edit from here keeps the files when asked to, and refuses to revert a folder another thread shares", async () => {
    const repo = testRepo();
    const { core, ended, create } = worktreeHarness(repo.dir);
    const { sessionId } = await create();
    await create();
    await send(core, ended, sessionId, "one");
    await send(core, ended, sessionId, "two");
    await settledSnapshot(core, sessionId, 2);

    await expect(core.call("session.rewind", { sessionId, turnCount: 1, restoreFiles: true })).rejects.toThrow("Another thread works in this folder");
    await core.call("session.rewind", { sessionId, turnCount: 1, restoreFiles: false });
    expect(readFileSync(join(repo.dir, "edit.txt"), "utf8")).toBe("two\n");
    await core.stop();
  });

  test("archiving the last thread in a clean worktree deletes it; a dirty one is kept for Delete now with confirmation", async () => {
    const repo = testRepo();
    const { core, create } = worktreeHarness(repo.dir);
    const clean = await create({ worktree: { baseBranch: "main" } });
    const dirty = await create({ worktree: { baseBranch: "main" } });
    writeFileSync(join(dirty.worktreePath!, "wip.txt"), "unsaved\n");

    await core.call("session.archive", { sessionId: clean.sessionId });
    await core.call("session.archive", { sessionId: dirty.sessionId });
    // Cleanup runs after the archive answers; it is done once the thread is back in the project folder.
    const stillInWorktree = async () => ((await core.call("session.get", { sessionId: clean.sessionId })) as { worktreePath?: string }).worktreePath;
    for (let attempt = 0; attempt < 100 && (await stillInWorktree()); attempt++) await Bun.sleep(20);
    expect(existsSync(clean.worktreePath!)).toBe(false);
    expect(existsSync(dirty.worktreePath!)).toBe(true);

    const candidates = (await core.call("worktree.cleanupCandidates", {})) as { path: string; dirty: boolean; reason: string }[];
    expect(candidates).toEqual([expect.objectContaining({ path: dirty.worktreePath, dirty: true, reason: "archived" })]);
    expect(await core.call("worktree.cleanup", {})).toEqual({ removed: [], keptDirty: [dirty.worktreePath], failed: [] });
    await core.call("worktree.cleanup", { force: true });
    expect(existsSync(dirty.worktreePath!)).toBe(false);
    await core.stop();
  });
});
