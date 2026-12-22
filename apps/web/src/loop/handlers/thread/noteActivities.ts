import type { HandoffData, TerminalRunData } from "@loop/transcript";

import { toInstanceId } from "../ids.ts";
import type { Rows } from "../threadRows.ts";

/** Payload key for a post-turn recap. */
export const LOOP_RECAP_PAYLOAD_KEY = "loopRecap";
/** Activity kind for a post-turn recap. */
export const RECAP_ACTIVITY_KIND = "loop.recap";

/** Payload key for a line a hook wrote. */
export const LOOP_HOOK_PAYLOAD_KEY = "loopHook";
/** Activity kind for a line a hook wrote. */
export const HOOK_ACTIVITY_KIND = "loop.hook";

/** One line of hook output, as the transcript shows it. */
export interface LoopHookPayload {
  readonly text: string;
}

/** Payload key for a context handoff. */
export const LOOP_HANDOFF_PAYLOAD_KEY = "loopHandoff";
/** Activity kind for a context handoff. */
export const HANDOFF_ACTIVITY_KIND = "loop.handoff";

/**
 * oren caught an agent up on the thread before the person's message: after a
 * switch of agents, or when its earlier session couldn't be resumed. Agents
 * as provider instance ids, the way the picker and the gutter know them.
 */
export type LoopHandoffPayload = HandoffData;

export function pushHandoffActivity(out: Rows, id: string, turnId: string | null, createdAt: string, data: HandoffData): void {
  const handoff: LoopHandoffPayload = { ...data, from: data.from.map(toInstanceId), to: toInstanceId(data.to) };
  out.activities.push({
    id,
    tone: "info",
    kind: HANDOFF_ACTIVITY_KIND,
    summary: "Context handoff",
    payload: { [LOOP_HANDOFF_PAYLOAD_KEY]: handoff },
    turnId,
    createdAt,
  });
}

export function pushHookActivity(
  out: Rows,
  id: string,
  turnId: string | null,
  createdAt: string,
  text: string,
): void {
  out.activities.push({
    id,
    tone: "info",
    kind: HOOK_ACTIVITY_KIND,
    summary: "Hook",
    payload: { detail: text, [LOOP_HOOK_PAYLOAD_KEY]: { text } satisfies LoopHookPayload },
    turnId,
    createdAt,
  });
}

export function pushRecapActivity(
  out: Rows,
  id: string,
  turnId: string | null,
  createdAt: string,
  text: string,
): void {
  out.activities.push({
    id,
    tone: "info",
    kind: RECAP_ACTIVITY_KIND,
    summary: "Recap",
    payload: { detail: text, [LOOP_RECAP_PAYLOAD_KEY]: { text } },
    turnId,
    createdAt,
  });
}

/** Payload key for a command the person ran with `!cmd`. */
export const LOOP_TERMINAL_PAYLOAD_KEY = "loopTerminal";
/** Activity kind for a command the person ran with `!cmd`. */
export const TERMINAL_ACTIVITY_KIND = "loop.terminal";

export function pushTerminalActivity(out: Rows, id: string, turnId: string | null, createdAt: string, data: TerminalRunData): void {
  out.activities.push({
    id,
    tone: "info",
    kind: TERMINAL_ACTIVITY_KIND,
    summary: "Terminal",
    payload: { [LOOP_TERMINAL_PAYLOAD_KEY]: data },
    turnId,
    createdAt,
  });
}
