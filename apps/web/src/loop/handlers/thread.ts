/**
 * A loop session, rendered as the conversation the UI knows how to draw.
 *
 * Two sources are merged. `session.history` is the transcript loop has
 * persisted — authoritative, but only written when a turn ends. The in-flight
 * turn comes from `liveTurn.ts`, fed by loop's `session.event` stream. A thread
 * is therefore "everything on disk, plus the turn currently being written".
 *
 * The mapping that makes this work without any new loop protocol:
 *
 *   loop text-delta / text parts   -> OrchestrationMessage(role: assistant)
 *   loop reasoning                 -> activity kind "task.progress", which is
 *                                     what the work log renders as thinking
 *   loop tool calls                -> activity tone "tool"
 *   loop's `plan` tool call        -> OrchestrationProposedPlan, since its
 *                                     `input.plan` IS the markdown document
 *                                     the plan card renders
 */
export { type LoopToolPayload, LOOP_TOOL_PAYLOAD_KEY } from "./thread/toolActivity.ts";
export { type LoopCompactPayload, LOOP_COMPACT_PAYLOAD_KEY, COMPACT_ACTIVITY_KIND } from "./thread/compaction.ts";
export {
  LOOP_RECAP_PAYLOAD_KEY,
  RECAP_ACTIVITY_KIND,
  LOOP_HOOK_PAYLOAD_KEY,
  HOOK_ACTIVITY_KIND,
  type LoopHookPayload,
  LOOP_HANDOFF_PAYLOAD_KEY,
  HANDOFF_ACTIVITY_KIND,
  type LoopHandoffPayload,
} from "./thread/noteActivities.ts";
export { LOOP_TEAM_PAYLOAD_KEY, TEAM_ACTIVITY_KIND } from "./thread/teamActivity.ts";
export { type LoopThinkingPayload, LOOP_THINKING_PAYLOAD_KEY } from "./thread/foldPart.ts";
export type { LoopTodo } from "./thread/foldTrailer.ts";
export { buildThread } from "./thread/buildThread.ts";
export { threadStream } from "./thread/threadStream.ts";
