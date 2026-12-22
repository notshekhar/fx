import * as Schema from "effect/Schema";
import * as Rpc from "effect/rpc/Rpc";

import { EnvironmentAuthorizationError } from "../auth.ts";
import {
  SourceControlCloneRepositoryInput,
  SourceControlCloneRepositoryResult,
  SourceControlPublishRepositoryInput,
  SourceControlPublishRepositoryResult,
  SourceControlRepositoryError,
  SourceControlRepositoryInfo,
  SourceControlRepositoryLookupInput,
} from "../sourceControl.ts";
import {
  LoopGithubLogin,
  LoopGithubLoginStatus,
  LoopPullRequestActionInput,
  LoopPullRequestDetail,
  LoopPullRequestDiff,
  LoopPullRequestError,
  LoopPullRequestListInput,
  LoopPullRequestRefInput,
  LoopPullRequestSummary,
  LoopPullRequestTimelineItem,
} from "../pullRequests.ts";
import { WS_METHODS } from "./methods.ts";

export const WsSourceControlLookupRepositoryRpc = Rpc.make(
  WS_METHODS.sourceControlLookupRepository,
  {
    payload: SourceControlRepositoryLookupInput,
    success: SourceControlRepositoryInfo,
    error: Schema.Union([SourceControlRepositoryError, EnvironmentAuthorizationError]),
  },
);

export const WsLoopPullRequestsListRpc = Rpc.make(WS_METHODS.loopPullRequestsList, {
  payload: LoopPullRequestListInput,
  success: Schema.Array(LoopPullRequestSummary),
  error: Schema.Union([LoopPullRequestError, EnvironmentAuthorizationError]),
});

export const WsLoopPullRequestsDetailRpc = Rpc.make(WS_METHODS.loopPullRequestsDetail, {
  payload: LoopPullRequestRefInput,
  success: LoopPullRequestDetail,
  error: Schema.Union([LoopPullRequestError, EnvironmentAuthorizationError]),
});

export const WsLoopPullRequestsDiffRpc = Rpc.make(WS_METHODS.loopPullRequestsDiff, {
  payload: LoopPullRequestRefInput,
  success: LoopPullRequestDiff,
  error: Schema.Union([LoopPullRequestError, EnvironmentAuthorizationError]),
});

export const WsLoopPullRequestsConversationRpc = Rpc.make(WS_METHODS.loopPullRequestsConversation, {
  payload: LoopPullRequestRefInput,
  success: Schema.Array(LoopPullRequestTimelineItem),
  error: Schema.Union([LoopPullRequestError, EnvironmentAuthorizationError]),
});

export const WsLoopPullRequestsActionRpc = Rpc.make(WS_METHODS.loopPullRequestsAction, {
  payload: LoopPullRequestActionInput,
  success: Schema.Struct({ ok: Schema.Boolean }),
  error: Schema.Union([LoopPullRequestError, EnvironmentAuthorizationError]),
});

export const WsLoopGithubLoginStartRpc = Rpc.make(WS_METHODS.loopGithubLoginStart, {
  payload: Schema.Struct({}),
  success: LoopGithubLogin,
  error: Schema.Union([LoopPullRequestError, EnvironmentAuthorizationError]),
});

export const WsLoopGithubLoginStatusRpc = Rpc.make(WS_METHODS.loopGithubLoginStatus, {
  payload: Schema.Struct({ id: Schema.String }),
  success: LoopGithubLoginStatus,
  error: Schema.Union([LoopPullRequestError, EnvironmentAuthorizationError]),
});

export const WsLoopGithubLoginCancelRpc = Rpc.make(WS_METHODS.loopGithubLoginCancel, {
  payload: Schema.Struct({ id: Schema.String }),
  success: Schema.Struct({ ok: Schema.Boolean }),
  error: Schema.Union([LoopPullRequestError, EnvironmentAuthorizationError]),
});

export const WsLoopGithubLoginWithTokenRpc = Rpc.make(WS_METHODS.loopGithubLoginWithToken, {
  payload: Schema.Struct({ token: Schema.String }),
  success: Schema.Struct({ ok: Schema.Boolean }),
  error: Schema.Union([LoopPullRequestError, EnvironmentAuthorizationError]),
});

export const WsSourceControlCloneRepositoryRpc = Rpc.make(WS_METHODS.sourceControlCloneRepository, {
  payload: SourceControlCloneRepositoryInput,
  success: SourceControlCloneRepositoryResult,
  error: Schema.Union([SourceControlRepositoryError, EnvironmentAuthorizationError]),
});

export const WsSourceControlPublishRepositoryRpc = Rpc.make(
  WS_METHODS.sourceControlPublishRepository,
  {
    payload: SourceControlPublishRepositoryInput,
    success: SourceControlPublishRepositoryResult,
    error: Schema.Union([SourceControlRepositoryError, EnvironmentAuthorizationError]),
  },
);
