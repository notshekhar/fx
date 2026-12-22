export interface GitRef {
  readonly name: string;
  readonly isRemote: boolean;
  readonly remoteName?: string;
  readonly current: boolean;
  readonly isDefault: boolean;
  readonly worktreePath: string | null;
}

export interface GitStatus {
  readonly isRepo: boolean;
  readonly hasPrimaryRemote: boolean;
  readonly isDefaultRef: boolean;
  readonly refName: string | null;
  readonly hasWorkingTreeChanges: boolean;
  readonly workingTree: {
    readonly files: ReadonlyArray<{ path: string; insertions: number; deletions: number }>;
    readonly insertions: number;
    readonly deletions: number;
  };
  /**
   * The same changes with the index and the working tree kept apart.
   *
   * Optional because a shell older than this field simply does not send it, and
   * the surfaces reading `workingTree` above must keep working against one.
   * Empty on a workspace root, which has no single index.
   */
  readonly changes?: ReadonlyArray<GitFileChange>;
  readonly hasConflicts?: boolean;
  readonly stagedCount?: number;
  readonly unstagedCount?: number;
  readonly hasUpstream: boolean;
  readonly aheadCount: number;
  readonly behindCount: number;
}

/** git's XY status letters. */
export type GitStatusCode = "M" | "A" | "D" | "R" | "C" | "T" | "U" | "?" | "!";

export type GitConflictKind =
  | "both-modified"
  | "both-added"
  | "both-deleted"
  | "added-by-us"
  | "added-by-them"
  | "deleted-by-us"
  | "deleted-by-them";

/** One changed file. A file may be staged AND unstaged; see `staged`/`unstaged`. */
export interface GitFileChange {
  readonly path: string;
  readonly originalPath?: string;
  readonly indexStatus: GitStatusCode | null;
  readonly worktreeStatus: GitStatusCode | null;
  readonly staged: boolean;
  readonly unstaged: boolean;
  readonly untracked: boolean;
  /** Present iff unmerged, in which case it is in neither group. */
  readonly conflict?: GitConflictKind;
  readonly stagedInsertions: number;
  readonly stagedDeletions: number;
  readonly unstagedInsertions: number;
  readonly unstagedDeletions: number;
}

export interface GitDiffPreviewSource {
  readonly id: string;
  readonly kind: "working-tree" | "branch-range";
  readonly title: string;
  readonly baseRef: string | null;
  readonly headRef: string | null;
  readonly diff: string;
  readonly diffHash: string;
  readonly truncated: boolean;
}

export type GitStackedAction = "commit" | "push" | "create_pr" | "commit_push" | "commit_push_pr";
export type GitActionPhase = "branch" | "commit" | "push" | "pr";

/**
 * A progress event from the shell, already stamped with which action it belongs
 * to — a second commit started before the first finished must not have its
 * output painted into the wrong toast.
 */
export interface GitActionProgressMessage {
  readonly actionId: string;
  readonly cwd: string;
  readonly action: GitStackedAction;
  readonly kind:
    | "action_started"
    | "phase_started"
    | "hook_started"
    | "hook_output"
    | "hook_finished";
  readonly phases?: readonly GitActionPhase[];
  readonly phase?: GitActionPhase;
  readonly label?: string;
  readonly hookName?: string | null;
  readonly stream?: "stdout" | "stderr";
  readonly text?: string;
  readonly exitCode?: number | null;
  readonly durationMs?: number | null;
}

export interface GitStackedActionOutcome {
  readonly action: GitStackedAction;
  readonly branch: { status: "created" | "skipped_not_requested"; name?: string };
  readonly commit: {
    status: "created" | "skipped_no_changes" | "skipped_not_requested";
    commitSha?: string;
    subject?: string;
  };
  readonly push: {
    status: "pushed" | "skipped_not_requested" | "skipped_up_to_date";
    branch?: string;
    upstreamBranch?: string;
    setUpstream?: boolean;
  };
  readonly pr: {
    status: "created" | "opened_existing" | "skipped_not_requested";
    url?: string;
    number?: number;
    baseBranch?: string;
    headBranch?: string;
    title?: string;
  };
}

/**
 * Git, from the shell: reads, plus the writes the UI itself owns.
 *
 * The agent is still what writes *code*. These are the user acting on their own
 * repository through buttons they clicked — commit, push, open a PR, and the
 * `init` for a folder that is not a repo yet — which is a different thing, and
 * every one of them used to fail as "not supported by loop's desktop app".
 */
export interface LoopGitBridge {
  refs(cwd: string): Promise<{
    refs: readonly GitRef[];
    isRepo: boolean;
    hasPrimaryRemote: boolean;
    totalCount: number;
  }>;
  status(cwd: string): Promise<GitStatus>;
  /**
   * Push instead of poll (core's workspace/gitWatch.ts): `watch` starts or
   * renews a leased watch, `onChanged` fires once per settled burst of changes.
   * `native: false` means the platform refused a watcher — keep polling.
   * Optional: a shell that predates them is polled as before.
   */
  watch?(cwd: string, id: string): Promise<{ native: boolean }>;
  unwatch?(id: string): Promise<void>;
  onChanged?(listener: (event: { cwd: string }) => void): () => void;
  /** Absent on a half-updated shell, so callers must check before calling. */
  init?(cwd: string): Promise<void>;
  /** Same: added after `init`, so an older shell has no diff pane. */
  diffPreview?(
    cwd: string,
    options: { baseRef?: string; ignoreWhitespace?: boolean; contextLines?: number },
  ): Promise<{
    isRepo: boolean;
    sources: readonly GitDiffPreviewSource[];
  }>;
  /**
   * Commit / push / PR. Resolves with git's own message on failure rather than
   * rejecting, so the toast shows "lint failed" and not an IPC wrapper.
   */
  runStackedAction?(input: {
    actionId: string;
    cwd: string;
    action: GitStackedAction;
    commitMessage?: string;
    featureBranch?: boolean;
    filePaths?: readonly string[];
  }): Promise<{ ok: true; value: GitStackedActionOutcome } | { ok: false; error: string }>;
  /** Progress for every in-flight action; filter by `actionId`. */
  onActionProgress?(listener: (event: GitActionProgressMessage) => void): () => void;
  /**
   * Index writes. All optional: a shell that predates them has no SCM panel,
   * and a missing method must read as "not available here" rather than a
   * TypeError inside a click handler.
   *
   * Each resolves with the repository's fresh status, so the caller repaints
   * from what git did rather than predicting it.
   */
  stage?(cwd: string, paths: readonly string[]): Promise<GitStatus>;
  unstage?(cwd: string, paths: readonly string[]): Promise<GitStatus>;
  discard?(
    cwd: string,
    input: { tracked?: readonly string[]; untracked?: readonly string[] },
  ): Promise<GitStatus>;
  /** Partial staging: exact index content, working tree untouched. */
  stageContent?(cwd: string, path: string, content: string): Promise<GitStatus>;
  /** File content at HEAD or in the index, for computing a partial stage. */
  fileAtRevision?(cwd: string, revision: "HEAD" | "index", path: string): Promise<string | null>;
  conflictStages?(
    cwd: string,
    path: string,
  ): Promise<{ base: string | null; ours: string | null; theirs: string | null }>;
  /** What source-control tooling the machine has, for the settings panel. */
  discover?(): Promise<GitDiscovery>;
}

/** Plain nulls on the wire; the handler lifts them into the contract's Options. */
export interface GitDiscovery {
  readonly versionControlSystems: ReadonlyArray<{
    kind: "git" | "jj" | "unknown";
    implemented: boolean;
    label: string;
    executable: string;
    status: "available" | "missing";
    version: string | null;
    installHint: string;
    detail: string | null;
  }>;
  readonly sourceControlProviders: ReadonlyArray<{
    kind: "github" | "gitlab" | "azure-devops" | "bitbucket" | "unknown";
    label: string;
    executable: string;
    status: "available" | "missing";
    version: string | null;
    installHint: string;
    detail: string | null;
    auth: {
      status: "authenticated" | "unauthenticated" | "unknown";
      account: string | null;
      host: string | null;
      detail: string | null;
    };
  }>;
}
