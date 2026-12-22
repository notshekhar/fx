import { formatError } from "../formatError.ts";
import type { EventHandlers } from "./eventHandlers.ts";
import { closeTurn } from "./turnBlocks.ts";
import { touch } from "./turnStore.ts";
import type { LiveTodo, LiveUsage } from "./types.ts";

interface StepUsage {
  readonly usage?: {
    readonly inputTokens?: number;
    readonly outputTokens?: number;
  };
  readonly breakdown?: {
    readonly usd?: number;
    readonly inputTokens?: number;
    readonly outputTokens?: number;
    readonly cachedInputTokens?: number;
    readonly estimated?: boolean;
  };
}

function usageOf({ usage, breakdown }: StepUsage): LiveUsage {
  const contextTokens =
    usage === undefined ? undefined : (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0);
  return {
    ...(breakdown?.usd === undefined ? {} : { usd: breakdown.usd }),
    ...(breakdown?.estimated === undefined ? {} : { estimated: breakdown.estimated }),
    ...(breakdown?.inputTokens === undefined ? {} : { inputTokens: breakdown.inputTokens }),
    ...(breakdown?.outputTokens === undefined ? {} : { outputTokens: breakdown.outputTokens }),
    ...(breakdown?.cachedInputTokens === undefined
      ? {}
      : { cachedInputTokens: breakdown.cachedInputTokens }),
    ...(contextTokens === undefined || contextTokens === 0 ? {} : { contextTokens }),
  };
}

/** The turn as a whole: its spend, checklist, compactions and end. */
export const turnEvents: EventHandlers = {
  "step-usage": (sessionId, data) => {
    // Cost and context, per step — the terminal refreshes its status line
    // here. Not structural: it adds nothing to the transcript, and marking
    // it so would re-read the whole session on every step.
    touch(
      sessionId,
      (turn) => {
        if (data) turn.usage = usageOf(data as StepUsage);
      },
      false,
    );
  },
  "todo-update": (sessionId, data) => {
    // Replaces rather than merges: the tool's contract is that each call
    // restates the complete list, so anything kept from the previous one
    // would resurrect an item the model deliberately dropped.
    touch(sessionId, (turn) => {
      const record = data as { items?: unknown };
      if (!Array.isArray(record?.items)) return;
      turn.todos = record.items.filter(
        (item): item is LiveTodo =>
          !!item && typeof (item as LiveTodo).content === "string",
      );
    });
  },
  "compact-start": (sessionId, data) => {
    touch(sessionId, (turn) => {
      const record = data as { reason?: string } | undefined;
      turn.compactions.push({
        reason: typeof record?.reason === "string" ? record.reason : "auto",
        running: true,
        seq: turn.seq++,
        startedAt: Date.now(),
      });
    });
  },
  "compact-end": (sessionId, data) => {
    touch(sessionId, (turn) => {
      const record = data as
        | {
            summary?: string;
            tokensBefore?: number;
            tokensAfter?: number;
            aborted?: boolean;
            error?: string;
          }
        | undefined;
      // Closes the open one rather than the last one: a `compact-end` with
      // nothing open would otherwise reopen a settled row as it rewrote it.
      const open = turn.compactions.findLast((entry) => entry.running);
      if (!open) return;
      open.running = false;
      if (typeof record?.summary === "string") open.summary = record.summary;
      if (typeof record?.tokensBefore === "number") open.tokensBefore = record.tokensBefore;
      if (typeof record?.tokensAfter === "number") open.tokensAfter = record.tokensAfter;
      if (record?.aborted === true) open.aborted = true;
      if (typeof record?.error === "string") open.error = record.error;
    });
  },
  "data-recap": (sessionId, data) => {
    touch(sessionId, (turn) => {
      const record = data as { text?: string };
      if (typeof record?.text === "string" && record.text.trim() !== "") {
        turn.recap = record.text;
      }
    });
  },
  error: (sessionId, data) => {
    touch(sessionId, (turn) => {
      // Not JSON.stringify: an AI_APICallError serialises to kilobytes of
      // request dump with the one readable line buried in `responseBody`,
      // and a plain Error serialises to `{}`. The terminal has never shown
      // either — it runs the same formatter this does.
      turn.error = formatError(data);
      turn.running = false;
    });
  },
  finish: (sessionId) => {
    // The transcript now has the whole turn, so the live copy stops being
    // the source of truth. It is kept (not deleted) until the next history
    // read replaces it, or the reply would blank out for a frame.
    touch(sessionId, closeTurn);
  },
  /**
   * loop's own turn flag, which outranks everything above.
   *
   * `finish` says "the model produced an end"; this says "the server is no
   * longer executing". They normally arrive together, and when they don't it
   * is because `finish` was lost — a dropped socket, a resync past the ring,
   * an abort that unwound before the emitter ran. That is precisely the case
   * that used to strand the composer on Stop and the timeline on "Working
   * for 12m" until the view was remounted, because every other signal here
   * is derived from a stream that can miss a message. This one is set in the
   * server's `finally`, so it cannot be.
   */
  "session-running": (sessionId, data) => {
    if ((data as { running?: boolean })?.running === false) touch(sessionId, closeTurn);
  },
};
