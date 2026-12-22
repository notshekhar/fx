import type { EntryClock } from "@loop/transcript";

import { formatError } from "../formatError.ts";
import type { LiveSubagentStep } from "../liveTurn.ts";
import type { Rows } from "../threadRows.ts";
import { argsOf, toolOutputText, toolSummary } from "./toolOutput.ts";

/**
 * The structured tool state a loop-shaped row is drawn from.
 *
 * The generic work log flattens a call into a heading and one `detail` string,
 * which is enough for a row that says "Tool - some text" and nothing like
 * enough for loop's grammar: a `read` row needs its `offset` to print
 * `:120-180` and to number its output lines, an `edit` needs its output kept
 * as a diff, a `task` needs its agent and live status. So the call goes into
 * the payload whole, under one key the renderer looks for.
 */
export interface LoopToolPayload {
  readonly name: string;
  readonly args: Record<string, unknown>;
  readonly output?: string;
  readonly isError: boolean;
  /** The call has not returned yet. */
  readonly isPartial: boolean;
  /** The turn ended while it was still running. */
  readonly interrupted?: boolean;
  /** Live file content while write/edit/plan stream their input. */
  readonly streamingContent?: string;
  /** When the call started and ended — a run's header times itself from these. */
  readonly clock?: EntryClock;
  /** Subagent identity and live state, for `task`. */
  readonly agent?: string;
  readonly statusText?: string;
  readonly stats?: { steps?: number; durationMs?: number; usd?: number };
  /** Epoch ms the call began, for a still-running row's own elapsed clock.
   * `stats.durationMs` only exists once it has ended. */
  readonly startedAt?: number;
  /** What the subagent did, in order — the nested log inside a task row. */
  readonly activity?: readonly LiveSubagentStep[];
  /** Steps the retention cap dropped off the front of `activity`. */
  readonly droppedActivity?: number;
}

/** Payload key for a tool call rendered the way loop's terminal renders it. */
export const LOOP_TOOL_PAYLOAD_KEY = "loopTool";

/** One tool call, as pushToolActivity turns it into a row. */
export interface ToolRow {
  readonly id: string;
  readonly turnId: string | null;
  readonly createdAt: string;
  readonly name: string;
  readonly input: unknown;
  readonly output?: unknown;
  readonly error?: unknown;
  readonly toolCallId?: string;
  readonly isPartial?: boolean;
  readonly interrupted?: boolean;
  readonly streamingContent?: string;
  readonly clock?: EntryClock;
  readonly agent?: string;
  readonly statusText?: string;
  readonly stats?: { steps?: number; durationMs?: number; usd?: number };
  readonly startedAt?: number;
  readonly activity?: readonly LiveSubagentStep[];
  readonly droppedActivity?: number;
}

export function pushToolActivity(
  out: Rows,
  options: ToolRow,
): void {
  const isError = options.error !== undefined;
  // A thrown tool error is an Error, and `JSON.stringify` makes that `{}` —
  // MEASURED: a `write` that failed rendered a red row whose whole detail was
  // two braces. formatError reads the shape loop's RPC server now sends.
  const output = isError ? formatError(options.error) : toolOutputText(options.output);
  const loopTool: LoopToolPayload = {
    name: options.name || "tool",
    args: argsOf(options.input),
    ...(output === undefined ? {} : { output }),
    isError,
    isPartial: options.isPartial ?? false,
    ...(options.interrupted ? { interrupted: true } : {}),
    ...(options.streamingContent ? { streamingContent: options.streamingContent } : {}),
    ...(options.clock === undefined ? {} : { clock: options.clock }),
    ...(options.agent === undefined ? {} : { agent: options.agent }),
    ...(options.statusText === undefined ? {} : { statusText: options.statusText }),
    ...(options.stats === undefined ? {} : { stats: options.stats }),
    ...(options.startedAt === undefined ? {} : { startedAt: options.startedAt }),
    ...(options.activity === undefined || options.activity.length === 0
      ? {}
      : { activity: options.activity }),
    ...(options.droppedActivity ? { droppedActivity: options.droppedActivity } : {}),
  };
  out.activities.push({
    id: options.id,
    tone: isError ? "error" : "tool",
    kind: `tool.${options.name || "unknown"}`,
    summary: toolSummary(options.name, options.input),
    payload: {
      // `detail` stays for the generic consumers (search, the collapsed
      // preview); the structured copy is what the loop row actually draws.
      ...(output === undefined ? {} : { detail: output }),
      ...(options.toolCallId === undefined ? {} : { toolCallId: options.toolCallId }),
      [LOOP_TOOL_PAYLOAD_KEY]: loopTool,
    },
    turnId: options.turnId,
    createdAt: options.createdAt,
  });
}
