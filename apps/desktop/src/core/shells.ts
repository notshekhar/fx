/**
 * A thread's background shells: commands its agent started and left running,
 * listed in the footer the way Delta lists them.
 *
 * Which update means "went to the background" or "ended" differs per agent
 * (shellSources.ts). An agent that never says a shell ended (opencode) gives
 * its PID instead, and the tracker checks that process every SHELL_POLL_MS
 * while such a shell runs.
 */
import { open } from "node:fs/promises";

import type { SessionUpdate } from "@agentclientprotocol/sdk";

import { allShellSources, type ShellNews, type ShellSource } from "./shellSources.js";

export interface Shell {
  /** The tool call that started it. */
  readonly id: string;
  readonly command: string;
  readonly description?: string;
  readonly startedAt: number;
  readonly running: boolean;
  readonly exitCode: number | null;
  readonly outputPath?: string;
  /** Set when oren watches the process itself, because the agent never reports the end. */
  readonly pid?: number;
}

/** Finished shells kept for the footer before the oldest drops off. */
const KEEP_FINISHED = 10;
/** The end of a shell's output the footer shows. */
const OUTPUT_TAIL_BYTES = 64 * 1024;
/** How often a watched PID is checked: the badge goes grey within this of the command ending. */
const SHELL_POLL_MS = 2_000;

export interface ShellTrackerOptions {
  readonly now?: () => number;
  /** Whether process `pid` still exists; a seam so tests need no real process. */
  readonly isAlive?: (pid: number) => boolean;
  readonly pollMs?: number;
  /** The list changed without an update to say so: a watched process ended. */
  readonly onChange?: () => void;
  readonly sources?: readonly ShellSource[];
}

export class ShellTracker {
  readonly #shells = new Map<string, Shell>();
  readonly #sources: readonly ShellSource[];
  readonly #now: () => number;
  readonly #isAlive: (pid: number) => boolean;
  readonly #pollMs: number;
  readonly #onChange: (() => void) | undefined;
  #poll: ReturnType<typeof setInterval> | undefined;

  constructor(options: ShellTrackerOptions = {}) {
    this.#sources = options.sources ?? allShellSources();
    this.#now = options.now ?? Date.now;
    this.#isAlive = options.isAlive ?? processAlive;
    this.#pollMs = options.pollMs ?? SHELL_POLL_MS;
    this.#onChange = options.onChange;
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
    let changed = false;
    for (const source of this.#sources) {
      const news = source.observe(update);
      if (news) changed = this.#apply(news) || changed;
    }
    return changed;
  }

  /** An update on the agent's own extension method; true when the list changed. */
  observeAgentUpdate(update: Record<string, unknown>): boolean {
    let changed = false;
    for (const source of this.#sources) {
      for (const news of source.observeAgentUpdate?.(update) ?? []) changed = this.#apply(news) || changed;
    }
    return changed;
  }

  /** oren stopped it: finished now, without waiting for the agent to say so. */
  markStopped(id: string): boolean {
    return this.#shells.has(id) && this.#finish(id, null);
  }

  /** Stops watching processes; for a thread that is going away. */
  dispose(): void {
    clearInterval(this.#poll);
    this.#poll = undefined;
  }

  #apply(news: ShellNews): boolean {
    if (news.kind === "ended") return this.#shells.has(news.id) && this.#finish(news.id, news.exitCode);
    if (this.#shells.has(news.id)) return false;
    this.#shells.set(news.id, {
      id: news.id,
      command: news.command,
      ...(news.description ? { description: news.description } : {}),
      ...(news.outputPath ? { outputPath: news.outputPath } : {}),
      ...(news.pid !== undefined ? { pid: news.pid } : {}),
      startedAt: this.#now(),
      running: true,
      exitCode: null,
    });
    if (news.pid !== undefined) this.#watch();
    return true;
  }

  #finish(id: string, exitCode: number | null): boolean {
    const shell = this.#shells.get(id)!;
    if (!shell.running) return false;
    this.#shells.set(id, { ...shell, running: false, exitCode });
    this.#dropOldFinished();
    return true;
  }

  #watch(): void {
    if (this.#poll) return;
    this.#poll = setInterval(() => this.#sweep(), this.#pollMs);
    this.#poll.unref?.();
  }

  #sweep(): void {
    const watched = this.list().filter((shell) => shell.running && shell.pid !== undefined);
    let changed = false;
    for (const shell of watched) {
      if (!this.#isAlive(shell.pid!)) changed = this.#finish(shell.id, null) || changed;
    }
    if (watched.every((shell) => !this.#shells.get(shell.id)?.running)) this.dispose();
    if (changed) this.#onChange?.();
  }

  #dropOldFinished(): void {
    const finished = [...this.#shells.values()].filter((shell) => !shell.running);
    for (const shell of finished.slice(0, Math.max(0, finished.length - KEEP_FINISHED))) this.#shells.delete(shell.id);
  }
}

/** Signal 0 checks the process exists without touching it; EPERM means it exists but isn't ours. */
function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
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
