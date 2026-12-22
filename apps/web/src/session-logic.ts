// The session logic lives in ./sessionLogic/; this file keeps the public import
// path stable for the many modules that read a thread's work, plans and prompts.
export {
  type ApprovalChoice,
  type PendingApproval,
  type PendingUserInput,
  derivePendingApprovals,
  derivePendingUserInputs,
} from "./sessionLogic/pendingRequests";
export {
  type WorkLogToolLifecycleStatus,
  type WorkLogEntry,
  type LoopEntryPayload,
  workLogEntryIsToolLike,
  workEntryIndicatesToolFailure,
  workEntryIndicatesToolSuccess,
  workEntryIndicatesToolNeutralStatus,
} from "./sessionLogic/workLogEntry";
export { deriveWorkLogEntries } from "./sessionLogic/workLog";
export {
  type ActivePlanState,
  type LatestProposedPlanState,
  deriveActivePlanState,
  isTaskListFinished,
  findLatestProposedPlan,
  findSidebarProposedPlan,
  hasActionableProposedPlan,
} from "./sessionLogic/plans";
export {
  type TimelineEntry,
  deriveTimelineEntries,
  inferCheckpointTurnCountByTurnId,
} from "./sessionLogic/timeline";
export {
  formatDuration,
  isLatestTurnSettled,
  deriveActiveWorkStartedAt,
  derivePhase,
} from "./sessionLogic/turnTiming";
