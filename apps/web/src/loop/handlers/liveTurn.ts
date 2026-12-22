/**
 * The in-flight turn.
 *
 * loop persists a turn to its transcript only once the turn ends, so
 * `session.history` cannot show a reply as it is being written. The live text,
 * the thinking and the tool calls arrive instead as `session.event`
 * notifications, and this module is where they accumulate until the transcript
 * catches up.
 *
 * It is deliberately a plain observable store rather than anything Effect-
 * shaped: it is fed by a socket callback, read from a stream handler, and both
 * want the same mutable snapshot.
 */
export type {
  LiveSubagentStep,
  LiveTodo,
  LiveToolCall,
  LiveThinking,
  LiveText,
  LiveCompaction,
  LiveHook,
  LiveUsage,
  LiveAsk,
  LiveApprovalChoice,
  LiveApproval,
  LiveTurn,
} from "./liveTurn/types.ts";
export { notifyThreadChanged } from "./liveTurn/turnStore.ts";
export { MAX_SUBAGENT_STEPS } from "./liveTurn/turnBlocks.ts";
export { clearLiveAsk, clearLiveApproval } from "./liveTurn/promptEvents.ts";
export { applyLoopEvent } from "./liveTurn/applyEvent.ts";
export {
  subscribeLiveTurns,
  lastEventSeq,
  forgetEventSeq,
  syncEventSeq,
} from "./liveTurn/hostEvents.ts";
export {
  liveTurnIsQuiet,
  endLiveTurn,
  confirmLiveTurnRunning,
  beginLiveTurn,
  abandonLiveTurn,
  readLiveTurn,
  restoreLiveTurn,
  clearLiveTurn,
  onLiveTurnChange,
} from "./liveTurn/turnLifecycle.ts";
