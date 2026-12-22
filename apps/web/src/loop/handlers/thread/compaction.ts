import type { CompactionPart } from "@loop/transcript";

import type { Rows } from "../threadRows.ts";
import type { RowSlot } from "./rowSlot.ts";

/**
 * A compaction, as the transcript shows it.
 *
 * It is not a message and not a tool call — it is a statement about the
 * conversation: everything before the cut has been replaced, in the model's
 * context, by a summary. Rendering it is the difference between "the agent
 * forgot what we were doing" and "the context was compacted here".
 */
export interface LoopCompactPayload {
  /** loop's own word: `auto` (the threshold) or `manual` (/compact). Absent on
   * a replayed one — the transcript does not record which trigger it was, and
   * guessing would put a wrong word on the row. */
  readonly reason?: string;
  /** Still summarizing — this call takes tens of seconds. */
  readonly running: boolean;
  /** Absent while running, and when it was aborted. */
  readonly summary?: string;
  readonly tokensBefore?: number;
  readonly tokensAfter?: number;
  readonly aborted?: boolean;
  readonly error?: string;
}

/** Payload key for a context compaction. */
export const LOOP_COMPACT_PAYLOAD_KEY = "loopCompact";
/** Activity kind for a context compaction. */
export const COMPACT_ACTIVITY_KIND = "loop.compact";

function pushCompactActivity(
  out: Rows,
  id: string,
  turnId: string | null,
  createdAt: string,
  compact: LoopCompactPayload,
): void {
  out.activities.push({
    id,
    tone: "info",
    kind: COMPACT_ACTIVITY_KIND,
    summary:
      compact.reason === "idle"
        ? compact.running
          ? "Compacting while idle"
          : "Compacted while idle, before the prompt cache expired"
        : compact.running
          ? "Compacting context"
          : "Context compacted",
    payload: {
      ...(compact.summary === undefined ? {} : { detail: compact.summary }),
      [LOOP_COMPACT_PAYLOAD_KEY]: compact,
    },
    turnId,
    createdAt,
  });
}

export function pushCompaction(out: Rows, data: CompactionPart["data"], slot: RowSlot): void {
  // Claude reports a /compact's end twice; threads saved before the reducer
  // folded the echo carry it as a bare finished row right after the real one.
  const echo =
    !data.running &&
    data.reason === undefined &&
    data.summary === undefined &&
    data.error === undefined &&
    !data.aborted &&
    (out.activities.at(-1) as { kind?: unknown } | undefined)?.kind === COMPACT_ACTIVITY_KIND;
  if (echo) return;
  pushCompactActivity(out, slot.id, slot.turnId, slot.stamp, {
    running: data.running,
    ...(data.reason === undefined ? {} : { reason: data.reason }),
    ...(data.summary === undefined ? {} : { summary: data.summary }),
    ...(data.tokensBefore === undefined ? {} : { tokensBefore: data.tokensBefore }),
    ...(data.tokensAfter === undefined ? {} : { tokensAfter: data.tokensAfter }),
    ...(data.aborted ? { aborted: true } : {}),
    ...(data.error === undefined ? {} : { error: data.error }),
  });
}
