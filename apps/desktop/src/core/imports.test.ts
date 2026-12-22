/**
 * Importing a conversation an agent had outside oren: listed and replayed by
 * the agent over ACP (faked here), saved as a thread that carries on the
 * same agent session.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SessionUpdate } from "@agentclientprotocol/sdk";

import type { TranscriptMessage } from "@oren/transcript";

import { transcriptOfReplay, type ImportablePage } from "./imports.js";
import { harness, replyScript, type FakeAgent } from "./testing.js";

const user = (text: string) => ({ sessionUpdate: "user_message_chunk", content: { type: "text", text } });
const said = (text: string) => ({ sessionUpdate: "agent_message_chunk", content: { type: "text", text } });
const ran = (toolCallId: string) => [
  { sessionUpdate: "tool_call", toolCallId, title: "ls", kind: "execute", status: "pending", rawInput: { command: "ls" } },
  { sessionUpdate: "tool_call_update", toolCallId, status: "completed", rawOutput: "a.txt" },
];

/** A Claude conversation from its own CLI: two turns, the first with a command. */
const CLI_SESSION = {
  cwd: "/work/app",
  title: "Fix the build",
  updates: [user("Fix "), user("the build"), said("Looking."), ...ran("t1"), said("Fixed."), user("Thanks"), said("Any time.")],
};

const withHistory = (agent: FakeAgent) => agent.history.set("cli-1", CLI_SESSION);

const roleAndText = (messages: readonly TranscriptMessage[]) =>
  messages.map((message) => [message.role, message.parts.flatMap((part) => (part.type === "text" ? [part.text] : [])).join("")]);

describe("importing an agent's own conversation", () => {
  test("lists it, then brings it in as a thread with its history", async () => {
    const { core, agents } = harness(replyScript, undefined, { configure: withHistory });
    const page = (await core.call("import.sessions", { agentId: "claude-code" })) as ImportablePage;
    expect(page).toEqual({ supported: true, sessions: [{ sessionId: "cli-1", cwd: "/work/app", title: "Fix the build", updatedAt: null }] });

    const { sessionId } = (await core.call("import.session", { agentId: "claude-code", sessionId: "cli-1", cwd: "/work/app", title: "Fix the build" })) as {
      sessionId: string;
    };
    const { messages } = (await core.call("session.messages", { sessionId })) as { messages: TranscriptMessage[] };
    expect(roleAndText(messages)).toEqual([
      ["user", "Fix the build"],
      ["assistant", "Looking.Fixed."],
      ["user", "Thanks"],
      ["assistant", "Any time."],
    ]);
    expect(messages[1]?.parts.some((part) => part.type.startsWith("tool-"))).toBe(true);
    const listed = (await core.call("session.get", { sessionId })) as { cwd: string; name: string; firstUserMessage: string; running: boolean };
    expect([listed.cwd, listed.name, listed.firstUserMessage, listed.running]).toEqual(["/work/app", "Fix the build", "Fix the build", false]);
    // The agent let the replayed session go: nothing runs in it until the next message.
    expect(agents[0]?.calls).toEqual(["replay cli-1", "close cli-1"]);
  });

  test("the next message carries on the agent's own session, not a new one", async () => {
    const { core, agents, ended } = harness(replyScript, undefined, { configure: withHistory });
    const { sessionId } = (await core.call("import.session", { agentId: "claude-code", sessionId: "cli-1", cwd: "/work/app" })) as { sessionId: string };
    const done = ended(sessionId);
    await core.call("session.send", { sessionId, input: "One more thing", model: "claude-code/default" });
    await done;
    expect(agents[0]?.calls).toContain("reopen cli-1");
    expect(agents[0]?.calls).not.toContain("newSession");
  });

  test("a conversation already in oren is marked, and importing it again opens the same thread", async () => {
    const { core } = harness(replyScript, undefined, { configure: withHistory });
    const first = (await core.call("import.session", { agentId: "claude-code", sessionId: "cli-1", cwd: "/work/app" })) as { sessionId: string };
    const again = (await core.call("import.session", { agentId: "claude-code", sessionId: "cli-1", cwd: "/work/app" })) as { sessionId: string };
    expect(again.sessionId).toBe(first.sessionId);
    const page = (await core.call("import.sessions", { agentId: "claude-code" })) as ImportablePage;
    expect(page.sessions[0]?.threadId).toBe(first.sessionId);
  });

  test("one another Claude still runs comes in as a copy, which the next message carries on", async () => {
    const { core, agents, ended } = harness(replyScript, undefined, {
      configure: (agent) => {
        withHistory(agent);
        agent.held.add("cli-1");
      },
    });
    const { sessionId } = (await core.call("import.session", { agentId: "claude-code", sessionId: "cli-1", cwd: "/work/app" })) as { sessionId: string };
    expect(agents[0]?.calls).toEqual(["replay cli-1", "copy cli-1", "replay copy-of-cli-1", "close copy-of-cli-1"]);
    const { messages } = (await core.call("session.messages", { sessionId })) as { messages: TranscriptMessage[] };
    expect(roleAndText(messages)[0]).toEqual(["user", "Fix the build"]);

    // Listed as already in oren, and importing it again opens the same thread.
    const page = (await core.call("import.sessions", { agentId: "claude-code" })) as ImportablePage;
    expect(page.sessions.find((session) => session.sessionId === "cli-1")?.threadId).toBe(sessionId);
    const again = (await core.call("import.session", { agentId: "claude-code", sessionId: "cli-1", cwd: "/work/app" })) as { sessionId: string };
    expect(again.sessionId).toBe(sessionId);

    const done = ended(sessionId);
    await core.call("session.send", { sessionId, input: "Go on", model: "claude-code/default" });
    await done;
    expect(agents[0]?.calls).toContain("reopen copy-of-cli-1");
  });

  test("one held elsewhere by an agent that can't copy says how to free it", async () => {
    const { core } = harness(replyScript, undefined, {
      configure: (agent) => {
        withHistory(agent);
        agent.held.add("cli-1");
        agent.canCopy = false;
      },
    });
    await expect(core.call("import.session", { agentId: "claude-code", sessionId: "cli-1", cwd: "/work/app" })).rejects.toThrow("Stop it there");
  });

  test("joins the project of its folder however the agent spells the path", async () => {
    const folder = mkdtempSync(join(tmpdir(), "oren-project-"));
    try {
      const { core } = harness(replyScript, undefined, {
        configure: (agent) => agent.history.set("cli-1", { ...CLI_SESSION, cwd: folder }),
      });
      await core.call("session.create", { provider: "claude-code", cwd: `${folder}/` });
      const page = (await core.call("import.sessions", { agentId: "claude-code" })) as ImportablePage;
      expect(page.sessions[0]?.project).toBe(`${folder}/`);
      // macOS folders are case-insensitive: the agent may spell it otherwise too.
      const upper = folder.replace(/oren-project-/, "OREN-PROJECT-");
      const spelling = existsSync(upper) ? upper : folder;
      const { sessionId } = (await core.call("import.session", { agentId: "claude-code", sessionId: "cli-1", cwd: spelling })) as { sessionId: string };
      expect(((await core.call("session.get", { sessionId })) as { cwd: string }).cwd).toBe(`${folder}/`);
      expect(((await core.call("session.projects", {})) as unknown[]).length).toBe(1);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  test("goes in the project the person picks", async () => {
    const { core } = harness(replyScript, undefined, { configure: withHistory });
    const { sessionId } = (await core.call("import.session", {
      agentId: "claude-code",
      sessionId: "cli-1",
      cwd: "/work/app",
      project: "/work/other",
    })) as { sessionId: string };
    expect(((await core.call("session.get", { sessionId })) as { cwd: string }).cwd).toBe("/work/other");
  });

  test("an agent that can't list its sessions says so", async () => {
    const { core } = harness(replyScript);
    expect(await core.call("import.sessions", { agentId: "claude-code" })).toEqual({ supported: false, sessions: [] });
  });
});

describe("a replay as a transcript", () => {
  test("a prompt nobody answered still ends settled", () => {
    const transcript = transcriptOfReplay([said("Hello"), user("Bye")] as SessionUpdate[], 1);
    expect(roleAndText(transcript.messages)).toEqual([
      ["assistant", "Hello"],
      ["user", "Bye"],
    ]);
    expect(transcript.running).toBe(false);
  });

  test("what the agent says about the session itself is not part of the conversation", () => {
    const transcript = transcriptOfReplay(
      [{ sessionUpdate: "available_commands_update", availableCommands: [] }, user("Hi"), said("Hey")] as SessionUpdate[],
      1,
    );
    expect(roleAndText(transcript.messages)).toEqual([
      ["user", "Hi"],
      ["assistant", "Hey"],
    ]);
  });
});
