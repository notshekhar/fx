/**
 * One running agent adapter, spoken to over ACP on its stdio.
 *
 * A single adapter process hosts every session of its agent; oren keeps one
 * per agent and starts a fresh one if it dies. What the agent sends back —
 * session updates and permission questions — goes to `AgentEvents`, which is
 * the seam the session runtime implements (and a test fakes).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";
import { Readable, Writable } from "node:stream";

import {
  client,
  ndJsonStream,
  PROTOCOL_VERSION,
  type ClientCapabilities,
  type ClientConnection,
  type ContentBlock,
  type InitializeResponse,
  type NewSessionResponse,
  type PromptResponse,
  type ListSessionsResponse,
  type LoadSessionRequest,
  type McpServer,
  type CreateElicitationRequest,
  type CreateElicitationResponse,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionConfigOption,
  type SessionNotification,
  type AuthMethod,
  type AuthStatusResponse,
} from "@agentclientprotocol/sdk";
import type { QuotaPool, QuotaStatusResponse } from "@agentclientprotocol/sdk/unstable";

import type { Launch } from "../agents/launch.js";
import { contextSizes } from "./turnReport.js";

export interface AgentEvents {
  update(notification: SessionNotification): void;
  /** The agent asks before running a tool; resolves with the person's choice. */
  requestPermission(request: RequestPermissionRequest, signal: AbortSignal): Promise<RequestPermissionResponse>;
  /**
   * The agent wants a form filled in (Claude's AskUserQuestion, Codex's
   * request_user_input, an MCP server's elicitation) or a page opened.
   */
  elicit(request: CreateElicitationRequest, signal: AbortSignal): Promise<CreateElicitationResponse>;
  /** A URL elicitation finished on the agent's side. */
  completeElicitation(elicitationId: string): void;
  /** The account's plan usage changed (`quota/status_update`). */
  quota(pools: readonly QuotaPool[]): void;
  /** The agent signed in or out on its own (`auth/status_update`). */
  authStatus?(status: AuthStatusResponse): void;
  /**
   * The adapters' own richer status (`_auth/status_update`, Zed's): how the
   * agent reaches a model — an account, an API key, a custom gateway — even
   * when ACP's status says "unauthenticated" (Codex behind a gateway).
   */
  credential?(status: AgentCredential): void;
  /**
   * A session update outside ACP's schema, on the agent's own extension
   * method (Grok's `_x.ai/session/update`: background tasks and their ends).
   */
  agentUpdate?(sessionId: string, update: Record<string, unknown>): void;
  /** A line the adapter wrote to stderr: its own diagnostics, for oren's log. */
  log(line: string): void;
}

/** `_auth/status_update`'s `authStatus`: `kind` is account, api_key, external, gateway or none. */
export interface AgentCredential {
  readonly kind: string;
  readonly label?: string;
  readonly detail?: string;
  readonly email?: string;
}

/** Agent-specific options for opening a session, sent as its `_meta`. */
export type SessionMeta = Record<string, unknown>;

/** How a session opens: the agent's own options, the MCP servers it gets, and what it is told. */
export interface SessionOpen {
  readonly meta?: SessionMeta | undefined;
  readonly mcpServers?: readonly McpServer[];
  /** Appended to the agent's system prompt; sent only to an agent that takes one (`takesSystemPrompt`). */
  readonly instructions?: string | undefined;
}

/** A session as the agent opened or resumed it. */
export interface OpenedSession {
  readonly sessionId: string;
  readonly configOptions: readonly SessionConfigOption[];
  /** Each model's context window, from an agent that says it only here (turnReport.ts). */
  readonly contextSizes?: ReadonlyMap<string, number>;
}

/** What became of a steered message (ACP steering extension). */
export type SteerOutcome = "injected" | "promptRequired";

/** Which network transports an adapter takes MCP servers over; stdio always works. */
export interface McpTransports {
  readonly http: boolean;
  readonly sse: boolean;
}

/** The steering extension's request, advertised in `initialize._meta.steering`. */
const STEER_METHOD = "_session/steering";

/** What the core needs of a running agent — the seam a test fakes. */
export interface Agent {
  readonly closed: Promise<void>;
  /** The adapter's process id: where oren looks for an agent's background shells to stop (core/shellStop.ts). */
  readonly pid?: number | undefined;
  newSession(cwd: string, open?: SessionOpen): Promise<OpenedSession>;
  reopenSession(sessionId: string, cwd: string, open?: SessionOpen): Promise<OpenedSession>;
  /** Whether the agent lists its own past sessions (`session/list`) and replays one (`session/load`): what importing takes. */
  readonly canImport?: boolean;
  /** One page of the agent's own sessions, across every folder. */
  listSessions?(cursor?: string): Promise<ListSessionsResponse>;
  /** Opens a past session with its history replayed as updates, which arrive before this resolves. */
  replaySession?(sessionId: string, cwd: string): Promise<void>;
  /**
   * Copies a past session into a new one (`session/fork`), its history and
   * all; resolves with the copy's id, or undefined for an agent that can't.
   */
  copySession?(sessionId: string, cwd: string): Promise<string | undefined>;
  /** Lets the adapter drop a session it holds open (`session/close`); nothing for one that can't. */
  closeSession?(sessionId: string): Promise<void>;
  /** Whether the agent takes ACP's `systemPrompt` when a session opens; one that doesn't is told in its first prompt. */
  readonly takesSystemPrompt?: boolean;
  /** The MCP transports beyond stdio the adapter takes (`agentCapabilities.mcpCapabilities`). */
  readonly mcpTransports?: McpTransports;
  prompt(sessionId: string, prompt: ContentBlock[]): Promise<PromptResponse>;
  cancel(sessionId: string): Promise<void>;
  /** Whether the agent takes follow-ups into a running turn (`_session/steering`). */
  readonly canSteer: boolean;
  /**
   * Hands a follow-up to the turn that is running, the agent's own way: it
   * reaches the model at its next step. `promptRequired` when no turn was
   * running by the time it arrived — send it as a prompt instead.
   */
  steer(sessionId: string, prompt: ContentBlock[]): Promise<SteerOutcome>;
  setConfigOption(sessionId: string, configId: string, value: string): Promise<readonly SessionConfigOption[]>;
  /** The account's plan usage; empty for an agent that doesn't report one. */
  quotaStatus(): Promise<readonly QuotaPool[]>;
  /** Who the adapter says it is (`initialize.agentInfo`). */
  readonly info?: { readonly name?: string; readonly title?: string | null; readonly version?: string } | undefined;
  /** The ways it can be signed in to (`initialize.authMethods`). */
  readonly authMethods?: readonly AuthMethod[];
  /** Whether it is signed in (`auth/status`); undefined for an agent that can't say. */
  authStatus?(): Promise<AuthStatusResponse | undefined>;
  /** Signs in with an agent-handled method (`authenticate`); terminal methods run elsewhere. */
  authenticate?(methodId: string): Promise<void>;
  /** Whether it can sign out (`agentCapabilities.auth.logout`). */
  readonly canLogout?: boolean;
  logout?(): Promise<void>;
  close(): void;
}

/**
 * What oren tells agents it can show.
 *
 * No fs or terminal methods: both adapters read, write and run commands
 * themselves (measured: neither asked oren for either). What oren does take:
 *
 * - `terminal_output_delta` (the terminal extension Zed reads): Claude then
 *   streams a command's output into its tool call, and keeps the terminal of
 *   a command that went to the background open until the command really
 *   ends — which is how oren knows a background shell is still running.
 * - `session.compaction`: compaction arrives as `compaction_update` rather
 *   than as a pretend "Compact conversation" tool call.
 * - `elicitation` (form and url): without form support Claude's adapter
 *   disallows AskUserQuestion outright and Codex answers its own
 *   request_user_input with nothing; url carries sign-ins and MCP OAuth.
 *
 * Not JetBrains' AIR extension, though Claude's adapter offers background
 * tasks through it: an AIR client stops getting `rawInput` and `rawOutput`,
 * which is what oren's tool rows are built from.
 */
const CLIENT_CAPABILITIES: ClientCapabilities = {
  session: { compaction: {} },
  // Terminal sign-in methods (Claude's `claude auth login`): Settings runs
  // them in Terminal, since they are interactive.
  auth: { terminal: true },
  elicitation: { form: {}, url: {} },
  // Each subagent runs in a child session oren draws as a thread of its own
  // (core/nativeSubagents.ts). Without this Codex hides its subagents and
  // Claude streams theirs into the parent's reply.
  subagents: {},
  _meta: { terminal_output_delta: true },
};

export class AgentConnection implements Agent {
  readonly #child: ChildProcess;
  readonly #connection: ClientConnection;
  readonly #init: InitializeResponse;

  private constructor(child: ChildProcess, connection: ClientConnection, init: InitializeResponse) {
    this.#child = child;
    this.#connection = connection;
    this.#init = init;
  }

  static async open(launch: Launch, events: AgentEvents): Promise<AgentConnection> {
    const child = spawn(launch.command, [...launch.args], { stdio: ["pipe", "pipe", "pipe"], env: launch.env });
    createInterface({ input: child.stderr! }).on("line", (line) => events.log(line));
    // Node's `stream/web` types and the DOM lib's describe the same runtime
    // objects but don't overlap in TypeScript, hence the casts.
    const stream = ndJsonStream(
      Writable.toWeb(child.stdin!) as WritableStream<Uint8Array>,
      Readable.toWeb(child.stdout!) as unknown as ReadableStream<Uint8Array>,
    );
    const connection = clientApp(events).connect(stream);
    child.once("exit", () => connection.close());
    try {
      const init = await connection.agent.request("initialize", {
        protocolVersion: PROTOCOL_VERSION,
        clientCapabilities: CLIENT_CAPABILITIES,
        clientInfo: { name: "oren", version: "0.1.0" },
      });
      return new AgentConnection(child, connection, init);
    } catch (error) {
      child.kill();
      throw error;
    }
  }

  get pid(): number | undefined {
    return this.#child.pid;
  }

  /** Resolves when the adapter is gone: it exited, or `close()` was called. */
  get closed(): Promise<void> {
    return this.#connection.closed;
  }

  async newSession(cwd: string, open: SessionOpen = {}): Promise<OpenedSession> {
    const response: NewSessionResponse = await this.#connection.agent.request("session/new", { cwd, ...this.#openParams(open) });
    return { sessionId: response.sessionId, configOptions: response.configOptions ?? [], contextSizes: contextSizes(response) };
  }

  get takesSystemPrompt(): boolean {
    return this.#init.agentCapabilities?.sessionCapabilities?.systemPrompt != null;
  }

  /** The params every way of opening a session shares. */
  #openParams({ meta, mcpServers = [], instructions }: SessionOpen) {
    return {
      mcpServers: [...mcpServers],
      ...(meta ? { _meta: meta } : {}),
      ...(instructions && this.takesSystemPrompt
        ? { systemPrompt: { mode: "append" as const, content: [{ type: "text" as const, text: instructions }] } }
        : {}),
    };
  }

  /**
   * Re-opens a session this agent created before, so it remembers the
   * conversation. `resume` restores it silently; `load` replays the whole
   * history as updates, which the runtime ignores outside a turn — oren
   * already has the transcript.
   */
  async reopenSession(sessionId: string, cwd: string, open: SessionOpen = {}): Promise<OpenedSession> {
    const canResume = this.#init.agentCapabilities?.sessionCapabilities?.resume != null;
    const params: LoadSessionRequest = { sessionId, cwd, ...this.#openParams(open) };
    if (canResume) {
      const resumed = await this.#connection.agent.request("session/resume", params);
      return { sessionId, configOptions: resumed.configOptions ?? [], contextSizes: contextSizes(resumed) };
    }
    const loaded = await this.#connection.agent.request("session/load", params);
    return { sessionId, configOptions: loaded?.configOptions ?? [], contextSizes: contextSizes(loaded) };
  }

  get canImport(): boolean {
    const capabilities = this.#init.agentCapabilities;
    return capabilities?.sessionCapabilities?.list != null && capabilities.loadSession === true;
  }

  listSessions(cursor?: string): Promise<ListSessionsResponse> {
    return this.#connection.agent.request("session/list", cursor ? { cursor } : {});
  }

  async replaySession(sessionId: string, cwd: string): Promise<void> {
    await this.#connection.agent.request("session/load", { sessionId, cwd, mcpServers: [] });
  }

  async copySession(sessionId: string, cwd: string): Promise<string | undefined> {
    // Unstable in ACP, so not in the stable capability type.
    const capabilities = this.#init.agentCapabilities?.sessionCapabilities as { fork?: unknown } | undefined;
    if (capabilities?.fork == null) return undefined;
    const copy = await this.#connection.agent.request<{ sessionId: string }>("session/fork", { sessionId, cwd, mcpServers: [] });
    return copy.sessionId;
  }

  async closeSession(sessionId: string): Promise<void> {
    if (this.#init.agentCapabilities?.sessionCapabilities?.close == null) return;
    await this.#connection.agent.request("session/close", { sessionId });
  }

  get mcpTransports(): McpTransports {
    const mcp = this.#init.agentCapabilities?.mcpCapabilities;
    return { http: mcp?.http === true, sse: mcp?.sse === true };
  }

  prompt(sessionId: string, prompt: ContentBlock[]): Promise<PromptResponse> {
    return this.#connection.agent.request("session/prompt", { sessionId, prompt });
  }

  cancel(sessionId: string): Promise<void> {
    return this.#connection.agent.notify("session/cancel", { sessionId });
  }

  get canSteer(): boolean {
    const steering = (this.#init._meta as { steering?: { supported?: unknown } } | undefined | null)?.steering;
    return steering?.supported === true;
  }

  async steer(sessionId: string, prompt: ContentBlock[]): Promise<SteerOutcome> {
    // `promptRequired` rather than letting an idle agent start a turn of its
    // own: oren then prompts it, so the turn is one oren started and follows.
    const response = await this.#connection.agent.request<{ outcome?: string }>(STEER_METHOD, {
      sessionId,
      prompt,
      _meta: { steering: { idleBehavior: "promptRequired" } },
    });
    return response.outcome === "promptRequired" ? "promptRequired" : "injected";
  }

  async setConfigOption(sessionId: string, configId: string, value: string): Promise<readonly SessionConfigOption[]> {
    const response = await this.#connection.agent.request("session/set_config_option", { sessionId, configId, value });
    return response.configOptions;
  }

  async quotaStatus(): Promise<readonly QuotaPool[]> {
    // Advertised as an empty object in `agentCapabilities.quota`; an agent
    // without it has no plan usage to report.
    const capabilities = this.#init.agentCapabilities as { quota?: unknown } | undefined;
    if (capabilities?.quota == null) return [];
    const response = await this.#connection.agent.request<QuotaStatusResponse>("quota/status", {});
    return response.pools;
  }

  get info() {
    return this.#init.agentInfo ?? undefined;
  }

  get authMethods(): readonly AuthMethod[] {
    return this.#init.authMethods ?? [];
  }

  #authCapabilities(): { status?: unknown; logout?: unknown } {
    const capabilities = this.#init.agentCapabilities as { auth?: { status?: unknown; logout?: unknown } | null } | undefined;
    return capabilities?.auth ?? {};
  }

  async authStatus(): Promise<AuthStatusResponse | undefined> {
    if (this.#authCapabilities().status == null) return undefined;
    return this.#connection.agent.request("auth/status", {});
  }

  async authenticate(methodId: string): Promise<void> {
    await this.#connection.agent.request("authenticate", { methodId });
  }

  get canLogout(): boolean {
    return this.#authCapabilities().logout != null;
  }

  async logout(): Promise<void> {
    await this.#connection.agent.request("logout", {});
  }

  close(): void {
    this.#connection.close();
    this.#child.kill();
  }
}

/** Agents' own session-update methods, beside ACP's `session/update` (measured: Grok Build 1.0.117). */
const AGENT_SESSION_UPDATES = new Set(["_x.ai/session/update"]);

function clientApp(events: AgentEvents) {
  return client({ name: "oren" })
    .onNotification("session/update", ({ params }) => events.update(params))
    .onRequest("session/request_permission", ({ params, signal }) => events.requestPermission(params, signal))
    .onRequest("elicitation/create", ({ params, signal }) => events.elicit(params, signal))
    .onNotification("elicitation/complete", ({ params }) => events.completeElicitation(params.elicitationId))
    // `quota/status_update` is in ACP's unstable schema, which the stable
    // client's typed handlers don't cover, so it arrives at the fallback.
    .onNotification("*", ({ method, params }) => {
      if (method === "quota/status_update") events.quota((params as { pools?: QuotaPool[] }).pools ?? []);
      if (method === "auth/status_update") events.authStatus?.(params as AuthStatusResponse);
      if (AGENT_SESSION_UPDATES.has(method)) {
        const { sessionId, update } = (params ?? {}) as { sessionId?: unknown; update?: unknown };
        if (typeof sessionId === "string" && update && typeof update === "object") {
          events.agentUpdate?.(sessionId, update as Record<string, unknown>);
        }
      }
      if (method === "_auth/status_update") {
        const status = (params as { authStatus?: AgentCredential } | undefined)?.authStatus;
        if (status && typeof status.kind === "string") events.credential?.(status);
      }
    });
}
