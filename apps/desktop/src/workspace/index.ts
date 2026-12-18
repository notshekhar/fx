/**
 * The workspace a session works in — files, git, source-control
 * hosts — as one table of named handlers, hosted by the desktop's utility
 * process. Vendored from loop core (packages/core/src/workspace) without its
 * terminals: fx has no terminal.
 */
export { createHostHandlers, type HostHandler, type HostServices, type HostTable } from "./hostHandlers";
export { HOST_CHANNELS } from "./channels";
export { GitWatchers, isStatusRelevant } from "./gitWatch";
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
