import { createHash } from "node:crypto";
import { devNull } from "node:os";

import { baseBranchFor } from "./refs";
import { isInsideWorkTree, readGit, runGit, withGitSlot } from "./run";

/**
 * A patch, with truncation reported rather than thrown.
 *
 * The readers above collapse every failure into `null`, which is right for
 * "what branch am I on" but wrong for a diff: `git diff --no-index` exits 1
 * whenever the files differ, which is the only case that produces output at
 * all. So this keeps stdout on a non-zero exit, and caps the patch itself —
 * a 40MB diff is not something the review pane can render, and shipping it
 * over IPC would freeze the window before it tried.
 */
async function patch(
    cwd: string,
    args: readonly string[],
    maxBytes: number,
): Promise<{ diff: string; truncated: boolean }> {
    let stdout: string;
    try {
        ({ stdout } = await withGitSlot(() => runGit(cwd, args)));
    } catch (error) {
        // A diff that found differences, a diff that overflowed the buffer, and a
        // diff that failed outright all land here; the first two still carry the
        // part of the patch git managed to write.
        stdout = (error as { stdout?: string }).stdout ?? "";
    }
    if (stdout.length <= maxBytes) return { diff: stdout, truncated: false };
    // Cut on a line boundary: half a hunk header parses as garbage.
    const cut = stdout.lastIndexOf("\n", maxBytes);
    return { diff: stdout.slice(0, cut > 0 ? cut : maxBytes), truncated: true };
}

/** How much of each patch survives the trip to the renderer. */
const MAX_TRACKED_DIFF_BYTES = 400_000;
const MAX_UNTRACKED_DIFF_BYTES = 120_000;
/** Untracked files are diffed one process each, so the count is bounded too. */
const MAX_UNTRACKED_FILES = 200;

const PATCH_FLAGS = ["--patch", "--no-color", "--no-ext-diff", "--no-textconv", "--minimal"] as const;

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** Untracked files, as patches against nothing — git omits them from `diff`. */
async function untrackedPatch(cwd: string): Promise<{ diff: string; truncated: boolean }> {
    const listed = await readGit(cwd, ["ls-files", "--others", "--exclude-standard", "-z"]);
    const paths = (listed ?? "").split("\0").filter((path) => path !== "");
    if (paths.length === 0) return { diff: "", truncated: false };

    const capped = paths.slice(0, MAX_UNTRACKED_FILES);
    const patches = await Promise.all(
        capped.map((path) =>
            patch(cwd, ["diff", "--no-index", ...PATCH_FLAGS, "--", devNull, path], MAX_UNTRACKED_DIFF_BYTES),
        ),
    );
    return {
        diff: patches
            .map((result) => result.diff.trimEnd())
            .filter((diff) => diff !== "")
            .join("\n"),
        truncated: capped.length < paths.length || patches.some((result) => result.truncated),
    };
}

export interface GitDiffPreviewSource {
    readonly id: string;
    /**
     * `staged` and `unstaged` are the two halves the SCM panel's groups render;
     * `working-tree` is both of them fused, which is what "what has changed since
     * the last commit" means and what the review pane has always shown.
     */
    readonly kind: "working-tree" | "branch-range" | "staged" | "unstaged";
    readonly title: string;
    readonly baseRef: string | null;
    readonly headRef: string | null;
    readonly diff: string;
    readonly diffHash: string;
    readonly truncated: boolean;
}

export interface GitDiffPreview {
    readonly isRepo: boolean;
    readonly sources: readonly GitDiffPreviewSource[];
}

interface RepoPatches {
    readonly branch: string | null;
    readonly baseRef: string | null;
    readonly workingTree: string;
    readonly workingTreeTruncated: boolean;
    readonly range: string;
    readonly rangeTruncated: boolean;
    /** The index against HEAD — what a commit right now would contain. */
    readonly staged: string;
    readonly stagedTruncated: boolean;
    /** The working tree against the index, plus untracked files. */
    readonly unstaged: string;
    readonly unstagedTruncated: boolean;
}

/** Both patches for one repository: the working tree, and the branch range. */
async function repoPatches(
    cwd: string,
    options: {
        readonly baseRef?: string;
        readonly ignoreWhitespace?: boolean;
        readonly contextLines?: number;
    },
): Promise<RepoPatches> {
    const whitespace = options.ignoreWhitespace ? ["--ignore-all-space"] : [];
    // Bounded: a full-context diff of a huge file is still capped by the byte
    // limit below, but there is no reason to ask git for more than a file has.
    const context =
        options.contextLines === undefined
            ? []
            : [`--unified=${Math.max(0, Math.min(100_000, Math.floor(options.contextLines)))}`];
    const branch = (await readGit(cwd, ["branch", "--show-current"]))?.trim() || null;
    const baseRef = options.baseRef?.trim() || (await baseBranchFor(cwd, branch));

    const [tracked, untracked, range, staged, unstaged] = await Promise.all([
        patch(cwd, ["diff", ...PATCH_FLAGS, ...whitespace, ...context, "HEAD", "--"], MAX_TRACKED_DIFF_BYTES),
        untrackedPatch(cwd),
        baseRef
            ? patch(
                  cwd,
                  ["diff", ...PATCH_FLAGS, ...whitespace, ...context, `${baseRef}...HEAD`],
                  MAX_TRACKED_DIFF_BYTES,
              )
            : Promise.resolve({ diff: "", truncated: false }),
        // `--cached` is the index against HEAD; a bare `diff` is the working tree
        // against the index. `diff HEAD` above is neither, and for a file staged
        // and then edited again it equals neither side.
        patch(cwd, ["diff", ...PATCH_FLAGS, ...whitespace, ...context, "--cached", "--"], MAX_TRACKED_DIFF_BYTES),
        patch(cwd, ["diff", ...PATCH_FLAGS, ...whitespace, ...context, "--"], MAX_TRACKED_DIFF_BYTES),
    ]);

    return {
        branch,
        baseRef,
        staged: staged.diff,
        stagedTruncated: staged.truncated,
        // Untracked files belong here rather than with the staged side: they have
        // no index entry at all, so nothing about them is staged.
        unstaged: [unstaged.diff.trimEnd(), untracked.diff.trimEnd()].filter((diff) => diff !== "").join("\n"),
        unstagedTruncated: unstaged.truncated || untracked.truncated,
        workingTree: [tracked.diff.trimEnd(), untracked.diff.trimEnd()].filter((diff) => diff !== "").join("\n"),
        workingTreeTruncated: tracked.truncated || untracked.truncated,
        range: range.diff,
        rangeTruncated: range.truncated,
    };
}

function diffSource(source: Omit<GitDiffPreviewSource, "diffHash">): GitDiffPreviewSource {
    return { ...source, diffHash: sha256(source.diff) };
}

function diffSources(repo: RepoPatches): GitDiffPreviewSource[] {
    return [
        diffSource({
            id: "working-tree",
            kind: "working-tree",
            title: "Working tree",
            baseRef: "HEAD",
            headRef: null,
            diff: repo.workingTree,
            truncated: repo.workingTreeTruncated,
        }),
        diffSource({
            id: "branch-range",
            kind: "branch-range",
            title: repo.baseRef ? `Against ${repo.baseRef}` : "Against base branch",
            baseRef: repo.baseRef,
            headRef: repo.branch ?? "HEAD",
            diff: repo.range,
            truncated: repo.rangeTruncated,
        }),
        /**
         * The two halves, for the SCM panel's groups.
         *
         * Appended rather than inserted: the review pane picks its source by
         * `id`, so anything reading the first two entries keeps getting exactly
         * what it got before.
         */
        diffSource({
            id: "staged",
            kind: "staged",
            title: "Staged changes",
            baseRef: "HEAD",
            headRef: null,
            diff: repo.staged,
            truncated: repo.stagedTruncated,
        }),
        diffSource({
            id: "unstaged",
            kind: "unstaged",
            title: "Changes",
            baseRef: null,
            headRef: null,
            diff: repo.unstaged,
            truncated: repo.unstagedTruncated,
        }),
    ];
}

/**
 * The two patches the review pane switches between.
 *
 * "Working tree" is everything since the last commit — staged and unstaged
 * together, plus untracked files, because "what has changed" does not mean
 * "what I remembered to `git add`". "Branch changes" is `base...HEAD`, the
 * three-dot form, so commits that landed on the base after this branch started
 * do not show up as changes this branch made.
 *
 * Both are always returned, even empty: the pane keeps its two tabs and shows
 * "no changes" rather than losing one of them.
 */
export async function diffPreview(
    cwd: string,
    options: {
        readonly baseRef?: string;
        readonly ignoreWhitespace?: boolean;
        /**
         * Lines of context around each change.
         *
         * git's default of three shows hunks; a large number shows the whole file
         * with its changes marked inside it, which is what a source-control view
         * wants — you are reading the file, not auditing a patch.
         */
        readonly contextLines?: number;
    } = {},
): Promise<GitDiffPreview> {
    if (!(await isInsideWorkTree(cwd))) return { isRepo: false, sources: [] };

    return { isRepo: true, sources: diffSources(await repoPatches(cwd, options)) };
}
