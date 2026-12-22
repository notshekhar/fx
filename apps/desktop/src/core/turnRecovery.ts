/**
 * Turns that stopped before they were done, and how they go on.
 *
 * - **Cut off by a restart** (t3code's "Continue threads after restarts"):
 *   every turn is recorded when it starts and forgotten when it ends, so one
 *   still recorded at launch was cut off by a crash, an update or a reboot.
 *   oren re-opens the agent's session and sends t3code's continuation prompt,
 *   with a row in the thread saying it resumed. A finished turn is never sent
 *   again, and a turn that keeps dying is left after MAX_RECOVERIES.
 * - **Stopped by a usage limit**: kept with its reset time, for the thread's
 *   Resume / Resume at reset / Snooze until reset. Resume at reset is saved,
 *   so it still happens after a restart.
 */
import type { QuotaPool } from "@agentclientprotocol/sdk/unstable";

import type { InterruptedTurn, Store } from "../store/index.js";
import { modelId, splitModelId } from "./agentOptions.js";
import type { TurnOptions } from "./channel.js";
import type { LiveSessions } from "./live.js";
import { snoozeThread, wakeThread } from "./snooze.js";
import type { FollowUp, TurnEnd } from "./turns.js";
import { usageLimitOf } from "./usageLimit.js";

/** t3code's continuation prompt, word for word (RestartContinuation.ts). */
export const RESTART_PROMPT =
  "Continue where you left off. Your last turn was cut short, so a command or other action it started may have finished or may still be running. Before you repeat one that changes state, confirm it did not take effect and is not still running; if you cannot tell, say so instead of repeating it.";

/** The same, for a turn a usage limit stopped. */
export const LIMIT_PROMPT =
  "Continue where you left off. Your last turn stopped at a usage limit, so a command or other action it started may not have finished. Before you repeat one that changes state, confirm it did not take effect; if you cannot tell, say so instead of repeating it.";

/** A turn that dies with oren this many times in a row waits for the person's next message (t3code's limit). */
export const MAX_RECOVERIES = 3;

/** setTimeout's longest delay (about 24.8 days); a later reset is re-armed when it fires. */
const MAX_TIMER_MS = 2_147_483_647;

export interface RecoveryDeps {
  readonly store: Store;
  readonly live: LiveSessions;
  readonly followUp: (sessionId: string, followUp: FollowUp) => boolean;
  /** The agent's last plan-usage report, for a reset time the error didn't give. */
  readonly quota: (agentId: string) => readonly QuotaPool[];
  readonly now?: () => number;
}

/** What the thread's usage-limit banner reads. */
export interface UsageLimitState {
  readonly resetAt: number | null;
  readonly stoppedAt: number;
  readonly message: string;
  readonly autoResume: boolean;
  readonly snoozedUntil: number | null;
}

export class TurnRecovery {
  readonly #deps: RecoveryDeps;
  readonly #now: () => number;
  readonly #timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Threads whose next turn resumes a cut-off one, and how many resumes that makes. */
  readonly #resuming = new Map<string, number>();
  /** Set while oren shuts down: the turns it cuts off stay recorded. */
  #stopping = false;
  /** This shutdown is a restart (an update, a reboot): the turns it cuts off go on next launch. */
  #resumeAfterStop = false;

  constructor(deps: RecoveryDeps) {
    this.#deps = deps;
    this.#now = deps.now ?? Date.now;
  }

  turnStarted(sessionId: string, turn: TurnOptions): void {
    if (this.#stopping) return;
    this.#cancelTimer(sessionId);
    const recoveries = this.#resuming.get(sessionId) ?? 0;
    this.#resuming.delete(sessionId);
    const hadLimit = this.#deps.store.interruptedTurns.get(sessionId)?.reason === "limit";
    this.#deps.store.interruptedTurns.started(sessionId, modelId(turn.agentId, turn.model), recoveries);
    if (hadLimit) this.#deps.live.status(sessionId, "state");
  }

  turnEnded(sessionId: string, end: TurnEnd): void {
    if (this.#stopping) return;
    const turns = this.#deps.store.interruptedTurns;
    const row = turns.get(sessionId);
    const limit = end.outcome === "error" && row ? usageLimitOf(end.error, this.#deps.quota(splitModelId(row.model).agentId), this.#now()) : null;
    if (!limit) {
      turns.clear(sessionId);
      if (end.outcome === "error") wakeThread(this.#deps.store, this.#deps.live, sessionId);
      return;
    }
    turns.limited(sessionId, limit);
    this.#deps.live.status(sessionId, "state");
  }

  /** The usage limit the thread's last turn stopped at, if that is why it stopped. */
  limitState(sessionId: string): UsageLimitState | null {
    const row = this.#deps.store.interruptedTurns.get(sessionId);
    if (row?.reason !== "limit") return null;
    return {
      resetAt: row.resetAt,
      stoppedAt: row.startedAt,
      message: row.message ?? "Usage limit reached",
      autoResume: row.autoResume,
      snoozedUntil: this.#deps.store.sessions.get(sessionId)?.snoozedUntil ?? null,
    };
  }

  /** Resume: retry the stopped turn now. */
  resumeNow(sessionId: string): void {
    const row = this.#limited(sessionId);
    this.#cancelTimer(sessionId);
    wakeThread(this.#deps.store, this.#deps.live, sessionId);
    if (!this.#deps.followUp(sessionId, { prompt: LIMIT_PROMPT, note: "Resumed after the usage limit", model: row.model })) {
      throw new Error("The thread is busy; it goes on with its next turn");
    }
  }

  /** Resume at reset (or Cancel auto-resume): saved, so it still happens after a restart. */
  setAutoResume(sessionId: string, autoResume: boolean): void {
    const row = this.#limited(sessionId);
    if (autoResume && row.resetAt === null) throw new Error("The agent didn't say when the limit resets; resume it by hand");
    this.#deps.store.interruptedTurns.setAutoResume(sessionId, autoResume);
    if (autoResume) this.#schedule({ ...row, autoResume });
    else this.#cancelTimer(sessionId);
    this.#deps.live.status(sessionId, "state");
  }

  /** Snooze until reset (or Wake now): hides the thread in the sidebar until the limit resets. */
  snoozeUntilReset(sessionId: string, snooze: boolean): void {
    const row = this.#limited(sessionId);
    if (snooze && (row.resetAt === null || row.resetAt <= this.#now())) throw new Error("The reset time has passed. Retry the thread manually.");
    snoozeThread(this.#deps.store, this.#deps.live, sessionId, snooze ? row.resetAt : null);
    this.#deps.live.status(sessionId, "state");
  }

  /**
   * At launch: continue the turns the last run cut off, and re-arm the
   * resumes waiting on a usage limit to reset.
   */
  resumeInterrupted(): void {
    for (const row of this.#deps.store.interruptedTurns.all()) {
      if (row.reason === "limit") {
        if (row.autoResume) this.#schedule(row);
        continue;
      }
      this.#resumeCutOff(row);
    }
  }

  /** This shutdown is a restart (the updater's, or the machine's): what it cuts off goes on next launch. */
  markForResume(): void {
    this.#resumeAfterStop = true;
  }

  /** oren is quitting. A plain quit is the person's choice: what was running isn't continued. */
  stop(): void {
    this.#stopping = true;
    for (const timer of this.#timers.values()) clearTimeout(timer);
    this.#timers.clear();
    if (!this.#resumeAfterStop) this.#deps.store.interruptedTurns.clearRunning();
  }

  #resumeCutOff(row: InterruptedTurn): void {
    const { store } = this.#deps;
    const thread = store.sessions.get(row.sessionId);
    // t3code's rules: archived and snoozed threads aren't woken, and a turn
    // that keeps dying with oren waits for the person.
    const snoozed = thread?.snoozedUntil != null && thread.snoozedUntil > this.#now();
    if (!thread || thread.archivedAt !== null || snoozed || row.recoveries >= MAX_RECOVERIES) {
      store.interruptedTurns.clear(row.sessionId);
      return;
    }
    this.#resuming.set(row.sessionId, row.recoveries + 1);
    const started = this.#deps.followUp(row.sessionId, { prompt: RESTART_PROMPT, note: "oren restarted and resumed this turn", model: row.model });
    if (!started) this.#resuming.delete(row.sessionId);
  }

  #limited(sessionId: string): InterruptedTurn {
    const row = this.#deps.store.interruptedTurns.get(sessionId);
    if (row?.reason !== "limit") throw new Error("This thread isn't stopped at a usage limit");
    return row;
  }

  #schedule(row: InterruptedTurn): void {
    if (row.resetAt === null) return;
    this.#cancelTimer(row.sessionId);
    const wait = Math.max(0, row.resetAt - this.#now());
    const timer = setTimeout(() => {
      this.#timers.delete(row.sessionId);
      if (wait > MAX_TIMER_MS) this.#schedule(row);
      else this.#autoResume(row.sessionId);
    }, Math.min(wait, MAX_TIMER_MS));
    this.#timers.set(row.sessionId, timer);
  }

  #autoResume(sessionId: string): void {
    const row = this.#deps.store.interruptedTurns.get(sessionId);
    if (row?.reason !== "limit" || !row.autoResume) return;
    this.#deps.followUp(sessionId, { prompt: LIMIT_PROMPT, note: "The usage limit reset; resumed", model: row.model });
  }

  #cancelTimer(sessionId: string): void {
    clearTimeout(this.#timers.get(sessionId));
    this.#timers.delete(sessionId);
  }
}
