/**
 * The workspace a session works in — files, git, source-control
 * hosts and terminals — as one table of named handlers, hosted by the
 * desktop's utility process. Vendored from loop core
 * (packages/core/src/workspace).
 */
export { createHostHandlers, type HostHandler, type HostServices, type HostTable } from "./hostHandlers";
export { HOST_CHANNELS } from "./channels";
export { readProjectConfig, type ProjectConfig, type ProjectScript } from "./projectConfig";
export { runSettleScripts, runSetupScripts, type ScriptResult, type ScriptRun } from "./projectScripts";
export { electronNodeRuntime, type SandboxEvent, type SandboxLanguage } from "./sandbox";
export { GitWatchers, isStatusRelevant } from "./gitWatch";
export type { PtyProcess, PtySpawner, TerminalOutput, TerminalSnapshot } from "./terminals";
export type {
    PullRequestAction,
    PullRequestCheck,
    PullRequestCommit,
    PullRequestDetail,
    PullRequestFile,
    PullRequestReviewComment,
    PullRequestTimelineItem,
    PullRequestInvolvement,
    PullRequestListState,
    PullRequestSummary,
} from "./pullRequests";
