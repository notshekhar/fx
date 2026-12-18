/**
 * fx core end to end at its seam: loop RPC in, `session.event`s out, an
 * agent faked at the ACP boundary and a real database in a temp folder.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { ContentBlock, PromptResponse, SessionConfigOption, SessionUpdate } from "@agentclientprotocol/sdk";
import { TRANSCRIPT_FORMAT, type TranscriptMessage } from "@fx/transcript";

import type { Agent, AgentEvents, OpenedSession, SessionMeta } from "../acp/connection.js";
import { openStore } from "../store/index.js";
import { FxCore, type Notification } from "./index.js";

const MODEL_OPTION: SessionConfigOption = {
  id: "model",
  name: "Model",
  category: "model",
  type: "select",
  currentValue: "default",
  options: [
    { value: "default", name: "Default" },
    { value: "haiku", name: "Haiku" },
  ],
};

const MODE_OPTION: SessionConfigOption = {
  id: "mode",
  name: "Mode",
  category: "mode",
  type: "select",
  currentValue: "auto",
  options: [
    { value: "default", name: "Manual" },
    { value: "plan", name: "Plan" },
    { value: "auto", name: "Auto" },
  ],
};

/** What the fake agent does when prompted: updates to send, then how it ends. */
type Script = (events: AgentEvents, acpSessionId: string, prompt: string) => Promise<PromptResponse>;

class FakeAgent implements Agent {
  readonly calls: string[] = [];
  readonly metas: (SessionMeta | undefined)[] = [];
  readonly closed = new Promise<void>(() => {});
  #sessions = 0;
  constructor(
    private readonly events: AgentEvents,
    private readonly script: Script,
  ) {}
  async newSession(_cwd: string, meta?: SessionMeta): Promise<OpenedSession> {
    this.calls.push("newSession");
    this.metas.push(meta);
    return { sessionId: `acp-${++this.#sessions}`, configOptions: [MODEL_OPTION, MODE_OPTION] };
  }
  async reopenSession(sessionId: string): Promise<OpenedSession> {
    this.calls.push(`reopen ${sessionId}`);
    return { sessionId, configOptions: [MODEL_OPTION, MODE_OPTION] };
  }
  prompt(sessionId: string, prompt: ContentBlock[]): Promise<PromptResponse> {
    this.calls.push(`prompt ${sessionId}`);
    const text = prompt.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
    return this.script(this.events, sessionId, text);
  }
  async quotaStatus() {
    return [];
  }
  async cancel(sessionId: string): Promise<void> {
    this.calls.push(`cancel ${sessionId}`);
  }
  async setConfigOption(_sessionId: string, configId: string, value: string): Promise<readonly SessionConfigOption[]> {
    this.calls.push(`set ${configId}=${value}`);
    if (configId === "mode") return [MODEL_OPTION, { ...MODE_OPTION, currentValue: value } as SessionConfigOption];
    // Like Codex: after a switch, the model list it reports is shorter.
    return [{ ...MODEL_OPTION, currentValue: value, options: [{ value, name: value }] } as SessionConfigOption, MODE_OPTION];
  }
  close(): void {}
}

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function update(acpSessionId: string, events: AgentEvents, u: unknown): void {
  events.update({ sessionId: acpSessionId, update: u as SessionUpdate });
}

function harness(script: Script, dbPath?: string) {
  const dir = mkdtempSync(join(tmpdir(), "fx-core-"));
  dirs.push(dir);
  const path = dbPath ?? join(dir, "fx.db");
  const agents: FakeAgent[] = [];
  const core = new FxCore({
    store: openStore(path),
    homeCwd: dir,
    log: () => {},
    connect: async (_agentId, events) => {
      const agent = new FakeAgent(events, script);
      agents.push(agent);
      return agent;
    },
  });
  const notes: Notification[] = [];
  core.on("notification", (note) => notes.push(note));
  const ended = (sessionId: string) =>
    new Promise<void>((resolve) => {
      core.on("notification", (note) => {
        const params = note.params as { sessionId: string; change?: string; running?: boolean };
        if (note.method === "session.status" && params.sessionId === sessionId && params.change === "running" && params.running === false) resolve();
      });
    });
  return { core, notes, agents, path, ended };
}

const replyScript: Script = async (events, acp) => {
  update(acp, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Hi " } });
  update(acp, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "there." } });
  update(acp, events, { sessionUpdate: "usage_update", used: 10, size: 100, cost: { amount: 0.25, currency: "USD" } });
  update(acp, events, { sessionUpdate: "session_info_update", title: "Greeting" });
  return { stopReason: "end_turn", usage: { inputTokens: 7, outputTokens: 3, cachedReadTokens: 2 } } as PromptResponse;
};

async function newThread(core: FxCore): Promise<string> {
  const { sessionId } = (await core.call("session.create", { provider: "claude-code", model: "claude-code/default" })) as { sessionId: string };
  return sessionId;
}

describe("FxCore", () => {
  test("a turn streams loop events between running true and false, and is stored with its format", async () => {
    const { core, notes, agents, ended } = harness(replyScript);
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "hello", model: "claude-code/haiku" });
    await done;

    const parts = notes.filter((n) => n.method === "session.event").map((n) => (n.params as { part: { type: string } }).part.type);
    expect(parts).toEqual(["session-running", "user-message", "text-delta", "text-delta", "finish", "session-running"]);
    const seqs = notes.filter((n) => n.method === "session.event").map((n) => (n.params as { seq: number }).seq);
    expect(seqs).toEqual([1, 2, 3, 4, 5, 6]);
    expect(agents[0]?.calls).toEqual(["newSession", "set model=haiku", "prompt acp-1"]);

    const view = (await core.call("session.messages", { sessionId: id })) as { messages: TranscriptMessage[]; seq: number; name: string; model: string };
    expect(view.seq).toBe(6);
    expect(view.name).toBe("Greeting");
    expect(view.model).toBe("claude-code/haiku");
    expect(view.messages.map((m) => [m.role, m.metadata.format])).toEqual([
      ["user", TRANSCRIPT_FORMAT],
      ["assistant", TRANSCRIPT_FORMAT],
    ]);
    expect(view.messages[1]?.parts).toMatchObject([{ type: "text", text: "Hi there.", state: "done" }]);
    await core.stop();
  });

  test("a restarted core keeps the thread, its seq and its cost, and re-opens the agent's session", async () => {
    const first = harness(replyScript);
    const id = await newThread(first.core);
    const done = first.ended(id);
    await first.core.call("session.send", { sessionId: id, input: "hello" });
    await done;
    await first.core.stop();

    const second = harness(replyScript, first.path);
    const view = (await second.core.call("session.messages", { sessionId: id })) as { messages: unknown[]; seq: number };
    expect(view.messages).toHaveLength(2);
    expect(view.seq).toBe(6);

    const doneAgain = second.ended(id);
    await second.core.call("session.send", { sessionId: id, input: "again" });
    await doneAgain;
    const seqs = second.notes.filter((n) => n.method === "session.event").map((n) => (n.params as { seq: number }).seq);
    expect(seqs[0]).toBe(7);
    expect(second.agents[0]?.calls[0]).toBe("reopen acp-1");

    const usage = openStore(first.path);
    expect(usage.usage.totals()).toMatchObject([{ agent: "claude-code", turns: 2, inputTokens: 14, costUsd: 0.5 }]);
    usage.db.close();
    await second.core.stop();
  });

  test("a second send while a turn runs is refused in loop's words", async () => {
    let finish: () => void = () => {};
    const { core, ended } = harness(async () => {
      await new Promise<void>((resolve) => (finish = resolve));
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "one" });
    expect(core.call("session.send", { sessionId: id, input: "two" })).rejects.toThrow(/already has a turn running/);
    await Bun.sleep(0);
    finish();
    await done;
    await core.stop();
  });

  test("a permission question becomes an approval, and the decision returns the matching option", async () => {
    let answer: unknown;
    const { core, notes, ended } = harness(async (events, acp) => {
      answer = await events.requestPermission(
        {
          sessionId: acp,
          toolCall: { toolCallId: "t1", title: "rm -rf build" },
          options: [
            { optionId: "yes", name: "Allow", kind: "allow_once" },
            { optionId: "no", name: "Reject", kind: "reject_once" },
          ],
        },
        new AbortController().signal,
      );
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "clean" });
    await Bun.sleep(5);
    const approval = notes.map((n) => (n.params as { part?: { type: string; data: { approvalId: string; choices: { decision: string }[] } } }).part).find((p) => p?.type === "approval");
    expect(approval?.data.choices.map((c) => c.decision)).toEqual(["deny", "once"]);
    await core.call("session.approve", { approvalId: approval!.data.approvalId, decision: "once" });
    await done;
    expect(answer).toEqual({ outcome: { outcome: "selected", optionId: "yes" } });
    await core.stop();
  });

  test("an agent that fails ends the turn with loop's error part, not a stuck thread", async () => {
    const { core, notes, ended } = harness(async () => {
      throw new Error("not signed in");
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "hi" });
    await done;
    const parts = notes.filter((n) => n.method === "session.event").map((n) => (n.params as { part: { type: string; data?: unknown } }).part);
    expect(parts.at(-2)).toEqual({ type: "error", data: { message: "not signed in" } });
    expect(parts.at(-1)).toEqual({ type: "session-running", data: { running: false } });
    await core.stop();
  });

  test("the picker keeps every model an agent offers after a turn switches model", async () => {
    const { core, ended } = harness(replyScript);
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "hello", model: "claude-code/haiku" });
    await done;
    const ids = ((await core.call("catalog.list", {})) as { id: string }[]).map((m) => m.id);
    expect(ids).toContain("claude-code/default");
    expect(ids).toContain("claude-code/haiku");
    await core.stop();
  });

  test("a background shell runs past its turn, and the turn the agent starts when it ends is a new reply", async () => {
    let agentEvents: AgentEvents | undefined;
    const claude = (toolName: string, extra: object = {}) => ({ claudeCode: { toolName, ...extra } });
    const { core, notes, ended } = harness(async (events, acp) => {
      agentEvents = events;
      update(acp, events, { sessionUpdate: "tool_call", toolCallId: "bg", title: "Terminal", name: "Bash", kind: "execute", status: "pending", rawInput: {}, _meta: claude("Bash") });
      update(acp, events, { sessionUpdate: "tool_call_update", toolCallId: "bg", rawInput: { command: "sleep 5", run_in_background: true }, _meta: claude("Bash") });
      update(acp, events, { sessionUpdate: "tool_call_update", toolCallId: "bg", _meta: claude("Bash", { toolResponse: { backgroundTaskId: "t1", backgroundOutputPath: "/nope/t1.output" } }) });
      update(acp, events, { sessionUpdate: "tool_call_update", toolCallId: "bg", status: "completed", _meta: claude("Bash") });
      update(acp, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "started" } });
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    const first = ended(id);
    await core.call("session.send", { sessionId: id, input: "run it" });
    await first;
    expect(await core.call("session.shells", { sessionId: id })).toMatchObject([{ id: "bg", command: "sleep 5", running: true }]);

    // Minutes later: the command ends, and Claude starts a turn of its own.
    const second = ended(id);
    update("acp-1", agentEvents!, { sessionUpdate: "tool_call_update", toolCallId: "bg", _meta: { terminal_exit: { terminal_id: "bg", exit_code: 0 } } });
    update("acp-1", agentEvents!, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "It finished." } });
    update("acp-1", agentEvents!, { sessionUpdate: "usage_update", used: 1, size: 2, cost: { amount: 0.01, currency: "USD" } });
    await second;

    expect(await core.call("session.shells", { sessionId: id })).toMatchObject([{ id: "bg", running: false, exitCode: 0 }]);
    const view = (await core.call("session.messages", { sessionId: id })) as { messages: TranscriptMessage[]; running: boolean };
    expect(view.running).toBe(false);
    expect(view.messages.map((m) => m.role)).toEqual(["user", "assistant", "assistant"]);
    expect(view.messages[2]?.parts).toMatchObject([{ type: "text", text: "It finished." }]);
    const shellEvents = notes.filter((n) => (n.params as { part?: { type: string } }).part?.type === "shells");
    expect(shellEvents).toHaveLength(2);
    await core.stop();
  });

  test("a mode picked in the composer is set on the agent before the prompt", async () => {
    const { core, agents, ended } = harness(replyScript);
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "plan it", agent: "mode:plan" });
    await done;
    expect(agents[0]?.calls).toEqual(["newSession", "set mode=plan", "prompt acp-1"]);
    const catalog = (await core.call("catalog.list", {})) as { modes?: { id: string }[]; currentMode?: string }[];
    expect(catalog[0]?.modes?.map((m) => m.id)).toEqual(["mode:default", "mode:plan", "mode:auto"]);
    await core.stop();
  });

  test("compacting runs the agent's /compact as its own turn and answers with the summary", async () => {
    const { core, notes, ended } = harness(async (events, acp, prompt) => {
      if (prompt === "/compact") {
        update(acp, events, { sessionUpdate: "compaction_update", compactionId: "c1", status: "in_progress" });
        update(acp, events, { sessionUpdate: "compaction_update", compactionId: "c1", status: "completed", summary: [{ type: "text", text: "We fixed the build." }] });
      }
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "hello" });
    await done;
    const result = (await core.call("session.compact", { sessionId: id })) as { summary: string };
    expect(result.summary).toBe("We fixed the build.");
    const parts = notes.map((n) => (n.params as { part?: { type: string; data?: unknown } }).part).filter(Boolean);
    expect(parts.filter((p) => p!.type === "user-message")).toHaveLength(1);
    expect(parts).toContainEqual({ type: "compact-start", data: { reason: "manual" } });
    await core.stop();
  });

  test("a /compact typed in the composer draws as manual compaction", async () => {
    const { core, notes, ended } = harness(async (events, acp, prompt) => {
      if (prompt === "/compact") {
        update(acp, events, { sessionUpdate: "compaction_update", compactionId: "c1", status: "in_progress" });
      }
      return { stopReason: "end_turn" };
    });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "/compact" });
    await done;
    const parts = notes.map((n) => (n.params as { part?: { type: string; data?: unknown } }).part).filter(Boolean);
    expect(parts).toContainEqual({ type: "compact-start", data: { reason: "manual" } });
    await core.stop();
  });

  test("compaction settings reach Claude when it opens a session", async () => {
    const { core, agents, ended } = harness(replyScript);
    const settings = (await core.call("settings.list", {})) as { key: string; value: boolean }[];
    expect(settings.map((s) => [s.key, s.value])).toEqual([
      ["claude.autoCompact", true],
      ["claude.idleCompaction", true],
      ["codex.autoCompact", true],
    ]);
    await core.call("settings.set", { key: "claude.autoCompact", value: false });
    const id = await newThread(core);
    const done = ended(id);
    await core.call("session.send", { sessionId: id, input: "hi" });
    await done;
    expect(agents.at(-1)?.metas[0]).toEqual({
      claudeCode: { options: { settings: { autoCompactEnabled: false, idleCompaction: true } } },
    });
    await core.stop();
  });

  test("an unknown method answers in loop's words", async () => {
    const { core } = harness(replyScript);
    expect(core.call("session.tree", {})).rejects.toThrow("Method not found: session.tree");
    await core.stop();
  });
});
