/**
 * What keeps a thread going without the person (oren core's `thread.state`):
 * its `/goal`, and the usage limit its last turn stopped at — plus the
 * actions the composer's banners take on them.
 *
 * Sent to the default host, like pinning: these are oren's own methods. Core
 * announces each change as a `session.status` of `state`, so the hook
 * re-reads on that rather than polling.
 */
import { useEffect, useState } from "react";

import { loopCall, onLoopEvent } from "./transport.ts";

export type LoopGoalStatus = "active" | "paused" | "complete" | "blocked" | "limited";

export interface LoopGoal {
  readonly objective: string;
  readonly status: LoopGoalStatus;
  readonly turns: number;
  readonly note: string | null;
}

export interface LoopUsageLimit {
  /** Epoch ms; null when the agent didn't say. */
  readonly resetAt: number | null;
  readonly stoppedAt: number;
  readonly message: string;
  readonly autoResume: boolean;
  readonly snoozedUntil: number | null;
}

export interface LoopThreadState {
  readonly goal: LoopGoal | null;
  readonly limit: LoopUsageLimit | null;
}

const EMPTY: LoopThreadState = { goal: null, limit: null };

/** The status changes after which the state may differ. */
const REREAD_ON: ReadonlySet<string> = new Set(["state", "running", "updated"]);

export function controlGoal(sessionId: string, action: "pause" | "resume" | "clear"): Promise<unknown> {
  return loopCall("goal.control", { sessionId, action });
}

export function resumeAfterLimit(sessionId: string): Promise<unknown> {
  return loopCall("limit.resume", { sessionId });
}

export function setLimitAutoResume(sessionId: string, autoResume: boolean): Promise<unknown> {
  return loopCall("limit.autoResume", { sessionId, autoResume });
}

export function setLimitSnooze(sessionId: string, snooze: boolean): Promise<unknown> {
  return loopCall("limit.snooze", { sessionId, snooze });
}

/** The thread's goal and usage-limit stop, kept current; empty for a draft. */
export function useThreadState(sessionId: string | null): LoopThreadState {
  const [state, setState] = useState<{ readonly id: string | null; readonly value: LoopThreadState }>({
    id: null,
    value: EMPTY,
  });
  useEffect(() => {
    if (!sessionId) return;
    let live = true;
    const read = () => {
      loopCall<LoopThreadState>("thread.state", { sessionId }).then(
        (value) => live && setState({ id: sessionId, value }),
        // A host without the method (an older oren) simply has no goals.
        () => live && setState({ id: sessionId, value: EMPTY }),
      );
    };
    read();
    const unsubscribe = onLoopEvent((event) => {
      if (event.sessionId !== sessionId) return;
      const part = event.part as { type?: string; data?: { change?: string } } | undefined;
      if (part?.type === "session-status" && REREAD_ON.has(part.data?.change ?? "")) read();
    });
    return () => {
      live = false;
      unsubscribe();
    };
  }, [sessionId]);
  return state.id === sessionId ? state.value : EMPTY;
}
