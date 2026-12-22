// The contract for threads, projects, the commands that change them and the events that report it.
// The schemas live in ./orchestration/; this file keeps their import path stable.
export * from "./orchestration/rpc.ts";
export {
  PROVIDER_SEND_TURN_MAX_INPUT_CHARS,
  PROVIDER_SEND_TURN_MAX_ATTACHMENTS,
  PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
  type ChatAttachmentId,
  ChatImageAttachment,
  type UploadChatImageAttachment,
  ChatFileAttachment,
  type UploadChatFileAttachment,
  ChatAttachment,
  type UploadChatAttachment,
} from "./orchestration/attachments.ts";
export * from "./orchestration/providerChoices.ts";
export {
  ProjectCreatedPayload,
  ProjectMetaUpdatedPayload,
  ProjectDeletedPayload,
  ThreadCreatedPayload,
  ThreadDeletedPayload,
  ThreadArchivedPayload,
  ThreadUnarchivedPayload,
  ThreadSettledPayload,
  ThreadUnsettledPayload,
  ThreadSnoozedPayload,
  ThreadUnsnoozedPayload,
  ThreadMetaUpdatedPayload,
  ThreadRuntimeModeSetPayload,
  ThreadInteractionModeSetPayload,
  ThreadMessageSentPayload,
  ThreadTurnStartRequestedPayload,
  ThreadTurnInterruptRequestedPayload,
  ThreadApprovalResponseRequestedPayload,
  ThreadCheckpointRevertRequestedPayload,
  ThreadRevertedPayload,
  ThreadSessionStopRequestedPayload,
  ThreadSessionSetPayload,
  ThreadProposedPlanUpsertedPayload,
  ThreadTurnDiffCompletedPayload,
  ThreadActivityAppendedPayload,
} from "./orchestration/eventPayloads.ts";
export * from "./orchestration/events.ts";
export * from "./orchestration/project.ts";
export {
  type ThreadTurnStartBootstrap,
  ThreadTurnStartCommand,
} from "./orchestration/threadCommands.ts";
export type { InternalOrchestrationCommand } from "./orchestration/internalCommands.ts";
export * from "./orchestration/commands.ts";
export * from "./orchestration/turnDiff.ts";
export * from "./orchestration/projection.ts";
export * from "./orchestration/shell.ts";
export {
  OrchestrationMessageRole,
  OrchestrationMessage,
  OrchestrationProposedPlanId,
  OrchestrationProposedPlan,
  OrchestrationSessionStatus,
  OrchestrationSession,
  OrchestrationCheckpointFile,
  OrchestrationCheckpointStatus,
  OrchestrationCheckpointSummary,
  OrchestrationThreadActivityTone,
  OrchestrationThreadActivity,
  type OrchestrationLatestTurnState,
  OrchestrationLatestTurn,
  ThreadTitleRegeneration,
  OrchestrationThread,
  OrchestrationReadModel,
  OrchestrationThreadDetailSnapshot,
} from "./orchestration/thread.ts";
