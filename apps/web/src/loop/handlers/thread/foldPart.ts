import { type EntryClock, isToolPart, type ReasoningPart, type TextPart, type TranscriptPart } from "@loop/transcript";

import type { Rows } from "../threadRows.ts";
import { pushCompaction } from "./compaction.ts";
import { pushHandoffActivity, pushHookActivity, pushRecapActivity, pushTerminalActivity } from "./noteActivities.ts";
import type { RowSlot } from "./rowSlot.ts";
import { pushTeamActivity } from "./teamActivity.ts";
import { pushToolPart } from "./toolPart.ts";

/** `kind` the work log turns into a thinking-toned row. */
const THINKING_ACTIVITY_KIND = "task.progress";

/** One reasoning block, as the thinking row draws it. */
export interface LoopThinkingPayload {
  readonly text: string;
  /** Absent on a replayed session — loop's transcript does not record it. */
  readonly durationMs?: number;
  readonly streaming: boolean;
  /** When the thought started and ended, for its run's header. */
  readonly clock?: EntryClock;
}

/** Payload key for a reasoning block. */
export const LOOP_THINKING_PAYLOAD_KEY = "loopThinking";

/** One part of a reply (or tool/system message) as its row, if it draws one. */
export function foldPart(out: Rows, part: TranscriptPart, slot: RowSlot, running: boolean): void {
  const { id, turnId, stamp } = slot;
  if (part.type === "text") pushReplyText(out, part, slot);
  else if (part.type === "reasoning") pushThinking(out, part, slot);
  else if (isToolPart(part)) pushToolPart(out, part, slot, running);
  else if (part.type === "data-compaction") pushCompaction(out, part.data, slot);
  else if (part.type === "data-recap") pushRecapActivity(out, id, turnId, stamp, part.data.text);
  else if (part.type === "data-hook") pushHookActivity(out, id, turnId, stamp, part.data.text);
  else if (part.type === "data-handoff") pushHandoffActivity(out, id, turnId, stamp, part.data);
  else if (part.type === "data-terminal") pushTerminalActivity(out, id, turnId, stamp, part.data);
  else if (part.type === "data-error") pushTurnError(out, part.data.message, slot);
  else if (part.type === "data-branch-summary") pushRecapActivity(out, id, null, stamp, part.data.summary);
  else if (part.type === "data-team") pushTeamActivity(out, id, turnId, stamp, part.data);
}

function pushReplyText(out: Rows, part: TextPart, slot: RowSlot): void {
  if (part.text.trim() === "") return;
  out.messages.push({
    id: slot.id,
    role: "assistant",
    text: part.text,
    turnId: slot.turnId,
    streaming: part.state === "streaming",
    createdAt: slot.stamp,
    updatedAt: slot.stamp,
  });
}

function pushThinking(out: Rows, part: ReasoningPart, slot: RowSlot): void {
  if (part.text.trim() === "" && part.state !== "streaming") return;
  out.activities.push({
    id: slot.id,
    tone: "info",
    kind: THINKING_ACTIVITY_KIND,
    summary: "Thinking",
    payload: {
      detail: part.text,
      [LOOP_THINKING_PAYLOAD_KEY]: {
        text: part.text,
        ...(part.durationMs === undefined ? {} : { durationMs: part.durationMs }),
        streaming: part.state === "streaming",
        ...(part.clock === undefined ? {} : { clock: part.clock }),
      } satisfies LoopThinkingPayload,
    },
    turnId: slot.turnId,
    createdAt: slot.stamp,
  });
}

function pushTurnError(out: Rows, message: string, slot: RowSlot): void {
  out.activities.push({
    id: slot.id,
    tone: "error",
    kind: "turn.error",
    summary: "The turn failed",
    payload: { detail: message },
    turnId: slot.turnId,
    createdAt: slot.stamp,
  });
}
