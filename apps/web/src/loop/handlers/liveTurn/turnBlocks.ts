import type { LiveSubagentStep, LiveText, LiveThinking, LiveToolCall, LiveTurn } from "./types.ts";

/**
 * Cap on retained subagent steps per task.
 *
 * A long subagent run is unbounded, and every step is held for the whole turn.
 * The oldest are dropped; the row says how many, so a truncated log never
 * pretends to be complete. The terminal caps the same buffer by bytes.
 */
export const MAX_SUBAGENT_STEPS = 60;

export function openText(turn: LiveTurn): LiveText {
  const last = turn.texts[turn.texts.length - 1];
  if (last?.open) return last;
  const created: LiveText = { text: "", startedAt: Date.now(), seq: turn.seq++, open: true };
  turn.texts.push(created);
  return created;
}

/**
 * Everything that must be true once a turn is over, whatever ended it.
 *
 * Shared by the `finish` event and the watchdog (endLiveTurn), because a turn closed
 * because loop says it is over has to leave exactly the same state behind as
 * one closed by its own end event — otherwise the spinner moves from the turn
 * to a thinking block and nothing looks fixed.
 */
export function closeTurn(turn: LiveTurn): void {
  turn.running = false;
  // An ended turn writes nothing more: whatever arrives next is another turn.
  endText(turn);
  // A turn cannot end still waiting on an answer.
  delete turn.ask;
  delete turn.approvals;
  // Close anything still open, or a thinking block that was interrupted
  // by the turn ending would stream a spinner forever.
  endThinking(turn);
  // Same for a compaction the turn was aborted during: runTurn emits
  // `compact-end` on abort, but a dropped connection would not.
  for (const compaction of turn.compactions) {
    if (compaction.running) {
      compaction.running = false;
      compaction.aborted = true;
    }
  }
}

export function toolFor(turn: LiveTurn, id: string): LiveToolCall {
  const found = turn.tools.find((tool) => tool.id === id);
  if (found) return found;
  const created: LiveToolCall = {
    id,
    name: "",
    input: undefined,
    done: false,
    startedAt: Date.now(),
    seq: turn.seq++,
  };
  turn.tools.push(created);
  return created;
}

/**
 * The reasoning block currently being written.
 *
 * Opened lazily by the first delta rather than only by `reasoning-start`:
 * not every provider emits the start event, and a block that never opens
 * silently drops the model's thinking.
 */
export function openThinking(turn: LiveTurn): LiveThinking {
  const last = turn.thinking[turn.thinking.length - 1];
  if (last && last.endedAt === undefined) return last;
  const created: LiveThinking = { text: "", startedAt: Date.now(), seq: turn.seq++ };
  turn.thinking.push(created);
  return created;
}

export function endThinking(turn: LiveTurn): void {
  const open = turn.thinking[turn.thinking.length - 1];
  if (open && open.endedAt === undefined) open.endedAt = Date.now();
}

/** Later text starts a new run instead of joining this one. */
export function endText(turn: LiveTurn): void {
  const text = turn.texts[turn.texts.length - 1];
  if (text) text.open = false;
}

/** Append a subagent step, dropping the oldest once the cap is reached. */
export function pushSubagentStep(tool: LiveToolCall, step: LiveSubagentStep): void {
  const activity = (tool.activity ??= []);
  activity.push(step);
  while (activity.length > MAX_SUBAGENT_STEPS) {
    activity.shift();
    tool.droppedActivity = (tool.droppedActivity ?? 0) + 1;
  }
}
