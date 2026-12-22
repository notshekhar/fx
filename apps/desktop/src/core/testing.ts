/**
 * oren core's test harness: an agent faked at the ACP boundary and a real
 * database in a temp folder, shared by the core test files.
 */
import { afterEach } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { ContentBlock, ListSessionsResponse, McpServer, PromptResponse, SessionConfigOption, SessionUpdate } from "@agentclientprotocol/sdk";

import type { Agent, AgentEvents, OpenedSession, SessionMeta, SessionOpen } from "../acp/connection.js";
import { openStore } from "../store/index.js";
import { OrenCore, type OrenCoreOptions, type Notification } from "./index.js";

export const MODEL_OPTION: SessionConfigOption = {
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

export const MODE_OPTION: SessionConfigOption = {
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
export type Script = (events: AgentEvents, acpSessionId: string, prompt: string) => Promise<PromptResponse>;

export class FakeAgent implements Agent {
  readonly calls: string[] = [];
  readonly metas: (SessionMeta | undefined)[] = [];
  /** The MCP servers each session opened with. */
  readonly mcpServers: (readonly McpServer[])[] = [];
  /** Like both real adapters when true: takes a system prompt when a session opens. */
  takesSystemPrompt = true;
  /** The system-prompt text each session opened with, when it takes one. */
  readonly instructions: (string | undefined)[] = [];
  readonly closed = new Promise<void>(() => {});
  /** Like Claude's adapter when true: takes follow-ups into a running turn. */
  canSteer = false;
  readonly steered: string[] = [];
  /** The blocks of the last prompt, as the agent got them. */
  lastPrompt: ContentBlock[] = [];
  /** Past sessions the agent can list and replay, like both real adapters; none means it can't import. */
  readonly history = new Map<string, { readonly cwd: string; readonly title: string; readonly updates: readonly unknown[] }>();
  #sessions = 0;
  constructor(
    private readonly events: AgentEvents,
    private readonly script: Script,
  ) {}
  /** The folder each new session opened in. */
  readonly cwds: string[] = [];
  async newSession(cwd: string, { meta, mcpServers = [], instructions }: SessionOpen = {}): Promise<OpenedSession> {
    this.calls.push("newSession");
    this.cwds.push(cwd);
    this.metas.push(meta);
    this.mcpServers.push(mcpServers);
    if (this.takesSystemPrompt) this.instructions.push(instructions);
    return { sessionId: `acp-${++this.#sessions}`, configOptions: [MODEL_OPTION, MODE_OPTION] };
  }
  /** Like an adapter that lost the session (or its server is down): re-opening it fails. */
  refuseReopen = false;
  async reopenSession(sessionId: string, _cwd: string, { meta }: SessionOpen = {}): Promise<OpenedSession> {
    this.calls.push(`reopen ${sessionId}`);
    if (this.refuseReopen) throw new Error(`no session ${sessionId}`);
    this.metas.push(meta);
    return { sessionId, configOptions: [MODEL_OPTION, MODE_OPTION] };
  }
  prompt(sessionId: string, prompt: ContentBlock[]): Promise<PromptResponse> {
    this.calls.push(`prompt ${sessionId}`);
    this.lastPrompt = prompt;
    const text = prompt.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
    return this.script(this.events, sessionId, text);
  }
  async quotaStatus() {
    return [];
  }
  async steer(sessionId: string, prompt: ContentBlock[]): Promise<"injected"> {
    this.steered.push(`${sessionId} ${prompt.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("")}`);
    return "injected";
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
  get canImport(): boolean {
    return this.history.size > 0;
  }
  async listSessions(): Promise<ListSessionsResponse> {
    return { sessions: [...this.history].map(([sessionId, { cwd, title }]) => ({ sessionId, cwd, title })) };
  }
  /** Sessions another process holds, which this agent refuses to open (Claude's `session_held_by_background`). */
  readonly held = new Set<string>();
  /** Like Claude's adapter when true: copies a session (`session/fork`). */
  canCopy = true;
  async replaySession(sessionId: string): Promise<void> {
    this.calls.push(`replay ${sessionId}`);
    if (this.held.has(sessionId)) {
      throw Object.assign(new Error("That session is running in the background"), { data: { startupFailureReason: "session_held_by_background" } });
    }
    for (const u of this.history.get(sessionId)?.updates ?? []) update(sessionId, this.events, u);
  }
  async copySession(sessionId: string): Promise<string | undefined> {
    const source = this.history.get(sessionId);
    if (!this.canCopy || !source) return undefined;
    const copy = `copy-of-${sessionId}`;
    this.history.set(copy, source);
    this.calls.push(`copy ${sessionId}`);
    return copy;
  }
  async closeSession(sessionId: string): Promise<void> {
    this.calls.push(`close ${sessionId}`);
  }
  close(): void {}
}

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

export function update(acpSessionId: string, events: AgentEvents, u: unknown): void {
  events.update({ sessionId: acpSessionId, update: u as SessionUpdate });
}

/** Core options for a test, plus `configure` to set up each fake agent before its first session. */
export type HarnessOptions = Partial<OrenCoreOptions> & { readonly configure?: (agent: FakeAgent) => void };

export function harness(script: Script, dbPath?: string, { configure, ...extra }: HarnessOptions = {}) {
  const dir = mkdtempSync(join(tmpdir(), "oren-core-"));
  dirs.push(dir);
  const path = dbPath ?? join(dir, "oren.db");
  const agents: FakeAgent[] = [];
  const core = new OrenCore({
    store: openStore(path),
    homeCwd: dir,
    worktreesRoot: join(dir, "worktrees"),
    attachmentsRoot: join(dir, "attachments"),
    // Never the real ~/Downloads: a thread download lands here.
    downloadsDir: join(dir, "downloads"),
    log: () => {},
    ...extra,
    connect: async (_agentId, events) => {
      const agent = new FakeAgent(events, script);
      configure?.(agent);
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

export const replyScript: Script = async (events, acp) => {
  update(acp, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Hi " } });
  update(acp, events, { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "there." } });
  update(acp, events, { sessionUpdate: "usage_update", used: 10, size: 100, cost: { amount: 0.25, currency: "USD" } });
  update(acp, events, { sessionUpdate: "session_info_update", title: "Greeting" });
  return { stopReason: "end_turn", usage: { inputTokens: 7, outputTokens: 3, cachedReadTokens: 2 } } as PromptResponse;
};

export async function newThread(core: OrenCore): Promise<string> {
  const { sessionId } = (await core.call("session.create", { provider: "claude-code", model: "claude-code/default" })) as { sessionId: string };
  return sessionId;
}

/** Resolves once `check` holds, polling; fails the test after `timeoutMs`. */
export async function waitFor(check: () => boolean, timeoutMs = 2_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("waitFor: timed out");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
