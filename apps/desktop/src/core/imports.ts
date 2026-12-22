/**
 * Bringing in a conversation an agent had outside oren — in its own CLI, or in
 * another app that drives it — as an oren thread.
 *
 * Every agent oren runs keeps its sessions itself, so the agent is asked for
 * them over ACP: `session/list` names them (across every folder) and
 * `session/load` replays one's history as updates, which become the
 * thread's transcript. The thread keeps the agent's session id, so the next
 * message continues that same conversation rather than starting over.
 *
 * A replay has no turn boundaries: user chunks, then what the agent did. A
 * user chunk after agent content starts the next turn, and consecutive user
 * chunks are one message.
 */
import { randomUUID } from "node:crypto";

import type { ContentBlock, SessionInfo, SessionUpdate } from "@agentclientprotocol/sdk";
import { applyEvent, emptyTranscript, type Transcript, type TranscriptEvent, type TranscriptMessage } from "@oren/transcript";

import type { Agent } from "../acp/connection.js";
import type { SaveImages } from "../acp/imageOutput.js";
import { TurnTranslator } from "../acp/translate.js";
import type { Store } from "../store/index.js";
import { DEFAULT_MODEL } from "./agentOptions.js";
import type { AgentPool, SessionListener } from "./agentPool.js";
import type { LiveSessions } from "./live.js";
import type { MessageImages } from "./messageImages.js";
import { existingProject, projectFolder } from "./projectFolder.js";

/** What opens a reply in a replay; anything else belongs to the reply already open. */
const REPLY_START = new Set<SessionUpdate["sessionUpdate"]>([
  "agent_message_chunk",
  "agent_thought_chunk",
  "tool_call",
  "compaction_update",
]);

/** One of the agent's own sessions, as Settings lists it. */
export interface ImportableSession {
  readonly sessionId: string;
  readonly cwd: string;
  readonly title: string | null;
  readonly updatedAt: string | null;
  /** The oren thread it already is, when it was imported or started in oren. */
  readonly threadId?: string;
  /** The oren project its folder already is, as that project spells the path; absent when oren has none. */
  readonly project?: string;
}

export interface ImportablePage {
  /** False for an agent that can't list or replay its sessions. */
  readonly supported: boolean;
  readonly sessions: readonly ImportableSession[];
  readonly nextCursor?: string;
}

export interface ImportDeps {
  readonly store: Store;
  readonly live: LiveSessions;
  readonly pool: AgentPool;
  readonly messageImages: MessageImages;
}

/** One page of `agentId`'s own sessions, each marked with the thread it already is in oren. */
export async function listImportable(deps: ImportDeps, agentId: string, cursor?: string): Promise<ImportablePage> {
  const { agent } = await deps.pool.get(agentId);
  if (!agent.canImport || !agent.listSessions) return { supported: false, sessions: [] };
  const page = await agent.listSessions(cursor);
  const threads = threadsFor(deps.store, page.sessions.map((session) => session.sessionId));
  return {
    supported: true,
    sessions: page.sessions.map((session) => importable(session, threads.get(session.sessionId), existingProject(deps.store.sessions, session.cwd))),
    ...(page.nextCursor ? { nextCursor: page.nextCursor } : {}),
  };
}

function importable(session: SessionInfo, threadId: string | undefined, project: string | undefined): ImportableSession {
  return {
    ...(project ? { project } : {}),
    sessionId: session.sessionId,
    cwd: session.cwd,
    title: session.title ?? null,
    updatedAt: session.updatedAt ?? null,
    ...(threadId ? { threadId } : {}),
  };
}

export interface ImportRequest {
  readonly agentId: string;
  readonly sessionId: string;
  readonly cwd: string;
  readonly title?: string | undefined;
  /** The oren project the thread goes in, which the person picked; the session's own folder when absent. */
  readonly project?: string | undefined;
}

/** Makes the agent's session an oren thread, or finds the one it already is. Resolves with the thread's id. */
export async function importSession(deps: ImportDeps, request: ImportRequest): Promise<string> {
  const existing = threadsFor(deps.store, [request.sessionId]).get(request.sessionId);
  if (existing) return existing;
  const { agent } = await deps.pool.get(request.agentId);
  const { acpSessionId, updates } = await replayOrCopy(deps.pool, agent, request);
  const id = randomUUID();
  deps.store.sessions.create({
    id,
    cwd: projectFolder(deps.store.sessions, request.project ?? request.cwd),
    provider: request.agentId,
    model: DEFAULT_MODEL,
    ...(request.title ? { name: request.title } : {}),
  });
  const transcript = transcriptOfReplay(updates, Date.now(), (toolCallId, images) => deps.messageImages.save(id, toolCallId, images));
  const firstPrompt = transcript.messages.find((message) => message.role === "user");
  if (firstPrompt) deps.store.sessions.noteFirstUserMessage(id, userTextOf(firstPrompt));
  deps.store.sessions.setAcpSession(id, request.agentId, acpSessionId);
  if (acpSessionId !== request.sessionId) noteCopy(deps.store, request.sessionId, id);
  deps.live.replace(id, transcript);
  noteImportedSeen(deps.store, id, request.agentId, acpSessionId, transcript.messages.at(-1)?.id);
  deps.live.status(id, "created");
  return id;
}

/**
 * Settings key: agent sessions imported as a copy, to the thread each became.
 * The thread runs the copy, so its own agent session id can't say where it
 * came from.
 */
const COPIES_KEY = "import.copies";

/** The oren threads these agent sessions already are: run by one, or imported as a copy of one. */
function threadsFor(store: Store, acpSessionIds: readonly string[]): Map<string, string> {
  const threads = store.sessions.byAgentSessions(acpSessionIds);
  const copies = store.settings.get<Record<string, string>>(COPIES_KEY) ?? {};
  for (const id of acpSessionIds) {
    const thread = copies[id];
    if (thread && !threads.has(id) && store.sessions.get(thread)) threads.set(id, thread);
  }
  return threads;
}

function noteCopy(store: Store, acpSessionId: string, threadId: string): void {
  const copies = store.settings.get<Record<string, string>>(COPIES_KEY) ?? {};
  store.settings.set(COPIES_KEY, { ...copies, [acpSessionId]: threadId });
}

/** The agent's own session holds the whole imported conversation: nothing to hand off when it resumes. */
function noteImportedSeen(store: Store, threadId: string, agentId: string, acpSessionId: string, lastMessageId: string | undefined): void {
  store.agentSessions.save(threadId, agentId, acpSessionId);
  if (lastMessageId) store.agentSessions.markSeen(threadId, agentId, lastMessageId);
}

interface Replayed {
  /** The agent session the thread carries on: the one asked for, or a copy of it. */
  readonly acpSessionId: string;
  readonly updates: SessionUpdate[];
}

/**
 * The session's history. One another Claude still runs can't be opened here
 * (measured on 2026-12-19: Claude refuses it, even between that Claude's
 * turns), so it is copied (`session/fork`) and the copy imported — what
 * Claude's own error offers as `--fork-session`.
 */
async function replayOrCopy(pool: AgentPool, agent: Agent, request: ImportRequest): Promise<Replayed> {
  try {
    return { acpSessionId: request.sessionId, updates: await replay(pool, agent, request.sessionId, request.cwd) };
  } catch (error) {
    if (!heldElsewhere(error)) throw new Error(error instanceof Error ? error.message : String(error), { cause: error });
    const copy = await agent.copySession?.(request.sessionId, request.cwd);
    if (!copy) throw new Error("This conversation is still running in Claude Code. Stop it there, then import it.", { cause: error });
    return { acpSessionId: copy, updates: await replay(pool, agent, copy, request.cwd) };
  }
}

/** The session's history as the agent replays it; the agent then lets the session go, as nothing runs in it yet. */
async function replay(pool: AgentPool, agent: Agent, sessionId: string, cwd: string): Promise<SessionUpdate[]> {
  if (!agent.canImport || !agent.replaySession) throw new Error("This agent can't import its sessions");
  const updates: SessionUpdate[] = [];
  const listener = replayListener(updates);
  pool.listen(sessionId, listener);
  try {
    await agent.replaySession(sessionId, cwd);
  } finally {
    pool.unlisten(sessionId, listener);
  }
  await agent.closeSession?.(sessionId).catch(() => undefined);
  return updates;
}

/** Collects the replay; a replay asks nothing, and anything it did ask is declined. */
function replayListener(updates: SessionUpdate[]): SessionListener {
  return {
    update: (update) => updates.push(update),
    requestPermission: () => Promise.resolve({ outcome: { outcome: "cancelled" } }),
    elicit: () => Promise.resolve({ action: "cancel" }),
    completeElicitation: () => undefined,
  };
}

function heldElsewhere(error: unknown): boolean {
  return (error as { data?: { startupFailureReason?: unknown } }).data?.startupFailureReason === "session_held_by_background";
}

/** A replayed history as a transcript: what oren would have saved had the turns run here. */
export function transcriptOfReplay(updates: readonly SessionUpdate[], at: number, saveImages?: SaveImages): Transcript {
  let transcript = emptyTranscript();
  const apply = (event: TranscriptEvent) => {
    transcript = applyEvent(transcript, event, at);
  };
  let reply: TurnTranslator | undefined;
  let prompt: string[] = [];

  const endReply = () => {
    if (!reply) return;
    for (const event of reply.finish()) apply(event);
    apply({ type: "finish", data: {} });
    apply({ type: "session-running", data: { running: false } });
    reply = undefined;
  };
  const sendPrompt = () => {
    const text = prompt.join("");
    prompt = [];
    if (text.trim()) apply({ type: "user-message", data: { id: randomUUID(), text, ts: at } });
  };

  for (const update of updates) {
    if (update.sessionUpdate === "user_message_chunk") {
      endReply();
      prompt.push(textOf(update.content));
      continue;
    }
    if (!reply && !REPLY_START.has(update.sessionUpdate)) continue;
    sendPrompt();
    // As a turn the agent starts: running only after its first content, so
    // the reducer opens a new reply rather than writing into the last one.
    const opening = !reply;
    reply ??= new TurnTranslator({ compactionReason: "auto", ...(saveImages ? { saveImages } : {}) });
    reply.translate(update).forEach((event, index) => {
      apply(event);
      if (opening && index === 0) apply({ type: "session-running", data: { running: true } });
    });
  }
  sendPrompt();
  endReply();
  // A last prompt the agent never answered leaves the transcript running.
  apply({ type: "session-running", data: { running: false } });
  return transcript;
}

function textOf(content: ContentBlock): string {
  if (content.type === "text") return content.text;
  if (content.type === "resource_link") return `@${content.name}`;
  return "";
}

function userTextOf(message: TranscriptMessage): string {
  return message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");
}
