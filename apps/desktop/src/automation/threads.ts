/**
 * What automation needs of oren's threads: make one, send it a prompt the way
 * `session.send` does, and hear how its turn ended. Scheduled tasks and
 * workflow agent stages both run through this seam, so a run is an ordinary
 * thread you can open, read and reply in.
 */
import type { TranscriptMessage } from "@oren/transcript";

import type { Store } from "../store/index.js";
import { splitModelId } from "../core/agentOptions.js";
import type { LiveSessions } from "../core/live.js";
import { projectFolder } from "../core/projectFolder.js";
import { replyText } from "../core/subthreads.js";
import type { SendParams } from "../core/turns.js";

/** Claude Code's default model: what a stage or task with no model runs on. */
export const DEFAULT_AUTOMATION_MODEL = "claude-code/default";

export interface TurnOutcome {
  readonly ok: boolean;
  /** The thread's last reply. */
  readonly reply: string;
  readonly error?: string;
}

export interface ThreadRunner {
  /** A new thread in `cwd`'s project, on `model`; returns its id. */
  create(input: { readonly cwd: string; readonly model: string; readonly title: string }): string;
  /** Whether the thread is there and not archived. */
  usable(threadId: string): boolean;
  start(params: SendParams): void;
  running(threadId: string): boolean;
  /** Stops the thread's running turn. */
  stop(threadId: string): Promise<unknown>;
  /** How the thread's last turn ended, given what the turn reported. */
  outcome(threadId: string, ended: "done" | "cancelled" | "error"): TurnOutcome;
}

/** The turn runner as automation uses it. */
export interface TurnStarter {
  start(params: SendParams): void;
  running(sessionId: string): boolean;
  cancel(sessionId: string): Promise<unknown>;
}

export function threadRunner(store: Store, live: LiveSessions, turns: TurnStarter): ThreadRunner {
  return {
    create: ({ cwd, model, title }) => {
      const { agentId, model: agentModel } = splitModelId(model);
      const id = crypto.randomUUID();
      store.sessions.create({ id, cwd: projectFolder(store.sessions, cwd), provider: agentId, model: agentModel, name: title });
      live.status(id, "created");
      return id;
    },
    usable: (threadId) => {
      const row = store.sessions.get(threadId);
      return row !== null && row.archivedAt === null;
    },
    start: (params) => turns.start(params),
    running: (threadId) => turns.running(threadId),
    stop: (threadId) => turns.cancel(threadId),
    outcome: (threadId, ended) => {
      const last = live.get(threadId).transcript.messages.at(-1) as TranscriptMessage | undefined;
      const reply = replyText(last);
      if (ended === "cancelled") return { ok: false, reply, error: "The run was stopped." };
      const error = errorOf(last);
      if (ended === "error" || error) return { ok: false, reply, error: error ?? "The run failed." };
      return { ok: true, reply };
    },
  };
}

function errorOf(message: TranscriptMessage | undefined): string | undefined {
  if (!message || message.role !== "assistant") return undefined;
  for (const part of message.parts) {
    if (part.type === "data-error") return part.data.message;
  }
  return undefined;
}

/** A `session.status` notification, as core sends it. */
export interface SessionStatus {
  readonly sessionId: string;
  readonly change: string;
  readonly running?: boolean;
  readonly outcome?: "done" | "cancelled" | "error";
}

export type TurnSettled = (threadId: string, outcome: TurnOutcome) => void;

/**
 * Hears the turn of a thread a run is waiting on end and settle: checked
 * after the current tick, so a held follow-up that starts the next turn at
 * once doesn't count as the thread going idle (subthreads.ts waits the same
 * way). Threads no run is waiting on are never looked at.
 */
export function watchTurns(runner: ThreadRunner, watching: (threadId: string) => boolean, onSettled: TurnSettled): (status: SessionStatus) => void {
  return (status) => {
    if (status.change !== "running" || status.running !== false || !watching(status.sessionId)) return;
    const ended = status.outcome ?? "done";
    setImmediate(() => {
      if (!watching(status.sessionId) || runner.running(status.sessionId)) return;
      onSettled(status.sessionId, runner.outcome(status.sessionId, ended));
    });
  };
}
