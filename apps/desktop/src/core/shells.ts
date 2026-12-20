/**
 * A thread's background shells: commands its agent started and left running,
 * listed in the footer the way Delta lists them.
 *
 * Read from the agent's own updates (recorded from claude-agent-acp 0.118.1,
 * 2026-12-18): a Bash call whose result carries `backgroundTaskId` went to
 * the background, its output goes to the file named in
 * `backgroundOutputPath`, and — because fx asks for the terminal extension —
 * the call's terminal stays open until the command really ends, when a
 * `terminal_exit` arrives on that call, often long after the turn.
 */
import { open } from "node:fs/promises";

import type { SessionUpdate } from "@agentclientprotocol/sdk";

export interface Shell {
  /** The tool call that started it. */
  readonly id: string;
  readonly command: string;
  readonly description?: string;
  readonly startedAt: number;
  readonly running: boolean;
  readonly exitCode: number | null;
  readonly outputPath?: string;
}

/** Finished shells kept for the footer before the oldest drops off. */
const KEEP_FINISHED = 10;
/** The end of a shell's output the footer shows. */
const OUTPUT_TAIL_BYTES = 64 * 1024;

type Rec = Record<string, unknown>;
const rec = (value: unknown): Rec => (value && typeof value === "object" ? (value as Rec) : {});
const str = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

/** A Bash call seen so far: what it runs, before it is known to be a shell. */
interface Candidate {
  command?: string;
  description?: string;
}

export class ShellTracker {
  readonly #candidates = new Map<string, Candidate>();
  readonly #shells = new Map<string, Shell>();
  readonly #now: () => number;

  constructor(now: () => number = Date.now) {
    this.#now = now;
  }

  list(): Shell[] {
    return [...this.#shells.values()];
  }

  get(id: string): Shell | undefined {
    return this.#shells.get(id);
  }

  /** Takes in one update; true when the list changed. */
  observe(update: SessionUpdate): boolean {
    if (update.sessionUpdate !== "tool_call" && update.sessionUpdate !== "tool_call_update") return false;
    const meta = rec(update._meta);
    this.#note(update.toolCallId, update.rawInput, meta);
    const exit = rec(meta["terminal_exit"]);
    if (Object.keys(exit).length && this.#shells.has(update.toolCallId)) {
      return this.#finish(update.toolCallId, typeof exit["exit_code"] === "number" ? exit["exit_code"] : null);
    }
    const response = rec(rec(meta["claudeCode"])["toolResponse"]);
    if (typeof response["backgroundTaskId"] === "string" && !this.#shells.has(update.toolCallId)) {
      return this.#start(update.toolCallId, str(response["backgroundOutputPath"]));
    }
    return false;
  }

  /** fx stopped it: finished now, without waiting for the agent's `terminal_exit`. */
  markStopped(id: string): boolean {
    return this.#shells.has(id) && this.#finish(id, null);
  }

  #note(toolCallId: string, rawInput: unknown, meta: Rec): void {
    if (rec(meta["claudeCode"])["toolName"] !== "Bash") return;
    const input = rec(rawInput);
    const candidate = this.#candidates.get(toolCallId) ?? {};
    const command = str(input["command"]);
    const description = str(input["description"]);
    if (command !== undefined) candidate.command = command;
    if (description !== undefined) candidate.description = description;
    this.#candidates.set(toolCallId, candidate);
  }

  #start(toolCallId: string, outputPath: string | undefined): boolean {
    const candidate = this.#candidates.get(toolCallId) ?? {};
    this.#candidates.delete(toolCallId);
    this.#shells.set(toolCallId, {
      id: toolCallId,
      command: candidate.command ?? "",
      ...(candidate.description ? { description: candidate.description } : {}),
      startedAt: this.#now(),
      running: true,
      exitCode: null,
      ...(outputPath ? { outputPath } : {}),
    });
    return true;
  }

  #finish(id: string, exitCode: number | null): boolean {
    const shell = this.#shells.get(id)!;
    if (!shell.running) return false;
    this.#shells.set(id, { ...shell, running: false, exitCode });
    this.#dropOldFinished();
    return true;
  }

  #dropOldFinished(): void {
    const finished = [...this.#shells.values()].filter((shell) => !shell.running);
    for (const shell of finished.slice(0, Math.max(0, finished.length - KEEP_FINISHED))) this.#shells.delete(shell.id);
  }
}

/** The end of a shell's output file; empty when it has none yet. */
export async function shellOutputTail(shell: Shell): Promise<string> {
  if (!shell.outputPath) return "";
  try {
    const file = await open(shell.outputPath, "r");
    try {
      const { size } = await file.stat();
      const length = Math.min(size, OUTPUT_TAIL_BYTES);
      const buffer = Buffer.alloc(length);
      await file.read(buffer, 0, length, size - length);
      return buffer.toString("utf8");
    } finally {
      await file.close();
    }
  } catch {
    return "";
  }
}
