import type {
  LoopGithubLogin,
  LoopGithubLoginStatus,
  LoopPullRequestAction,
  LoopPullRequestDetail,
  LoopPullRequestDiff,
  LoopPullRequestInvolvement,
  LoopPullRequestListState,
  LoopPullRequestSummary,
  LoopPullRequestTimelineItem,
} from "../contracts/pullRequests";

export interface RepositoryInfo {
  readonly provider: "github";
  readonly nameWithOwner: string;
  readonly url: string;
  readonly sshUrl: string;
}

type ShellResult<T> = { ok: true; value: T } | { ok: false; error: string };

/** Repository-level GitHub work: find one, bring one down, put one up. */
export interface LoopSourceControlBridge {
  lookup(repository: string): Promise<ShellResult<RepositoryInfo | null>>;
  /** Pull requests through `gh`. Optional: a shell that predates them has none. */
  listPullRequests?(input: {
    cwd: string;
    state?: LoopPullRequestListState;
    involvement?: LoopPullRequestInvolvement;
    limit?: number;
  }): Promise<ShellResult<readonly LoopPullRequestSummary[]>>;
  pullRequestDetail?(cwd: string, number: number): Promise<ShellResult<LoopPullRequestDetail>>;
  pullRequestDiff?(cwd: string, number: number): Promise<ShellResult<LoopPullRequestDiff>>;
  pullRequestConversation?(
    cwd: string,
    number: number,
  ): Promise<ShellResult<readonly LoopPullRequestTimelineItem[]>>;
  pullRequestAction?(
    cwd: string,
    number: number,
    action: LoopPullRequestAction,
  ): Promise<ShellResult<{ ok: boolean }>>;
  /** Signing `gh` in without a terminal: a browser device code, or a token. */
  githubLoginStart?(): Promise<ShellResult<LoopGithubLogin>>;
  githubLoginStatus?(id: string): Promise<ShellResult<LoopGithubLoginStatus>>;
  githubLoginCancel?(id: string): Promise<ShellResult<{ ok: boolean }>>;
  githubLoginWithToken?(token: string): Promise<ShellResult<{ ok: boolean }>>;
  clone(input: {
    repository?: string;
    remoteUrl?: string;
    destinationPath: string;
    protocol?: "auto" | "ssh" | "https";
  }): Promise<ShellResult<{ cwd: string; remoteUrl: string; repository: RepositoryInfo | null }>>;
  publish(input: {
    cwd: string;
    repository: string;
    visibility: "private" | "public";
    remoteName?: string;
  }): Promise<
    ShellResult<{
      repository: RepositoryInfo;
      remoteName: string;
      remoteUrl: string;
      branch: string;
      upstreamBranch: string | null;
      status: "pushed" | "remote_added";
    }>
  >;
}
