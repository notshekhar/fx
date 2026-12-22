import { type ConflictKind, isStaged, isUnstaged, parsePorcelainV2, type StatusCode } from "../porcelain";
import { defaultBranch } from "./refs";
import { isInsideWorkTree, readGit } from "./run";

/**
 * One changed file, with the index and the working tree kept apart.
 *
 * `workingTree.files` below answers "what has changed since the last commit"
 * and fuses the two, which is all the old flat list ever needed. Staging needs
 * them separate — a file can be modified in the index AND modified again on
 * disk, and that file belongs in both groups of the panel showing different
 * diffs. Line counts are per side for the same reason.
 */
export interface GitFileChange {
    readonly path: string;
    /** Where a rename or copy came from. */
    readonly originalPath?: string;
    /** X — the index against HEAD. Null when the index matches HEAD. */
    readonly indexStatus: StatusCode | null;
    /** Y — the working tree against the index. Null when they match. */
    readonly worktreeStatus: StatusCode | null;
    readonly staged: boolean;
    readonly unstaged: boolean;
    readonly untracked: boolean;
    /** Present iff the file is unmerged; such a file is in neither group. */
    readonly conflict?: ConflictKind;
    readonly stagedInsertions: number;
    readonly stagedDeletions: number;
    readonly unstagedInsertions: number;
    readonly unstagedDeletions: number;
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
     * The same changes, split by index vs working tree.
     *
     * Alongside `workingTree` rather than replacing it: the existing panel reads
     * that shape, and a rewrite of the data and the UI in one step would have
     * nothing left working to compare against.
     */
    readonly changes: ReadonlyArray<GitFileChange>;
    /** A merge, rebase or cherry-pick is in progress and has conflicts. */
    readonly hasConflicts: boolean;
    readonly stagedCount: number;
    readonly unstagedCount: number;
    readonly hasUpstream: boolean;
    readonly aheadCount: number;
    readonly behindCount: number;
}

const EMPTY_STATUS: GitStatus = {
    isRepo: false,
    hasPrimaryRemote: false,
    isDefaultRef: false,
    refName: null,
    hasWorkingTreeChanges: false,
    workingTree: { files: [], insertions: 0, deletions: 0 },
    changes: [],
    hasConflicts: false,
    stagedCount: 0,
    unstagedCount: 0,
    hasUpstream: false,
    aheadCount: 0,
    behindCount: 0,
};

export async function status(cwd: string): Promise<GitStatus> {
    if (!(await isInsideWorkTree(cwd))) {
        // A folder that is not a repository shows no changes, even when
        // repositories sit inside it — open one of those as its own project.
        return EMPTY_STATUS;
    }

    const [branch, remotes, numstat, untracked, upstream, porcelain, stagedStat, unstagedStat] = await Promise.all([
        readGit(cwd, ["branch", "--show-current"]),
        readGit(cwd, ["remote"]),
        // `-z` everywhere paths are read: without it git quotes a name like
        // `é.txt`, and folds a rename into one `old => new` path.
        // HEAD covers staged and unstaged together, which is what "what has
        // changed since the last commit" means to someone reading the panel.
        readGit(cwd, ["diff", "--numstat", "-z", "HEAD"]),
        readGit(cwd, ["ls-files", "-z", "--others", "--exclude-standard"]),
        readGit(cwd, ["rev-list", "--left-right", "--count", "@{upstream}...HEAD"]),
        // The index-aware view. Porcelain v2 because v1's rename field is
        // ambiguous and the human-readable output is not a stable interface.
        readGit(cwd, ["status", "--porcelain=v2", "-z", "--untracked-files=all"]),
        readGit(cwd, ["diff", "--numstat", "-z", "--cached"]),
        readGit(cwd, ["diff", "--numstat", "-z"]),
    ]);

    const files = numstatRows(numstat ?? "");
    const insertions = files.reduce((sum, file) => sum + file.insertions, 0);
    const deletions = files.reduce((sum, file) => sum + file.deletions, 0);
    for (const path of (untracked ?? "").split("\0")) {
        if (path !== "") files.push({ path, insertions: 0, deletions: 0 });
    }

    const [behindRaw = "0", aheadRaw = "0"] = (upstream ?? "").trim().split(/\s+/);
    const refName = branch?.trim() || null;
    const localNames = refName ? new Set([refName]) : new Set<string>();

    const changes = buildChanges(porcelain ?? "", stagedStat ?? "", unstagedStat ?? "");

    return {
        isRepo: true,
        hasPrimaryRemote: (remotes ?? "").trim() !== "",
        isDefaultRef: refName !== null && refName === (await defaultBranch(cwd, localNames)),
        refName,
        hasWorkingTreeChanges: files.length > 0,
        workingTree: { files, insertions, deletions },
        changes,
        hasConflicts: changes.some((change) => change.conflict !== undefined),
        stagedCount: changes.filter((change) => change.staged).length,
        unstagedCount: changes.filter((change) => change.unstaged).length,
        // `upstream` is null when @{upstream} does not resolve — no tracking branch.
        hasUpstream: upstream !== null,
        aheadCount: Number.parseInt(aheadRaw, 10) || 0,
        behindCount: Number.parseInt(behindRaw, 10) || 0,
    };
}

/**
 * Join the porcelain statuses to the per-side line counts.
 *
 * Two numstats rather than one: `--cached` measures the index against HEAD and
 * a bare `diff` measures the working tree against the index, and those are the
 * two numbers the panel's two groups need. `diff HEAD` — what the flat list
 * used — is neither of them, and for a file that is staged and then edited
 * again it equals neither side.
 *
 * Untracked files appear in no diff at all, so they carry no counts here; the
 * panel shows them as new rather than as a line total.
 */
function buildChanges(porcelain: string, stagedStat: string, unstagedStat: string): GitFileChange[] {
    const staged = countsByPath(stagedStat);
    const unstaged = countsByPath(unstagedStat);

    return (
        parsePorcelainV2(porcelain)
            // Ignored files are reported so callers can reason about them, never listed
            // as changes — a panel full of node_modules would be useless.
            .filter((entry) => !entry.ignored)
            .map((entry) => {
                // Renames are counted under the new path by `--numstat` too, so the
                // lookup key is the same one porcelain reports.
                const stagedCounts = staged.get(entry.path) ?? { insertions: 0, deletions: 0 };
                const unstagedCounts = unstaged.get(entry.path) ?? { insertions: 0, deletions: 0 };
                return {
                    path: entry.path,
                    ...(entry.originalPath === undefined ? {} : { originalPath: entry.originalPath }),
                    indexStatus: entry.indexStatus,
                    worktreeStatus: entry.worktreeStatus,
                    staged: isStaged(entry),
                    unstaged: isUnstaged(entry),
                    untracked: entry.untracked,
                    ...(entry.conflict === undefined ? {} : { conflict: entry.conflict }),
                    stagedInsertions: stagedCounts.insertions,
                    stagedDeletions: stagedCounts.deletions,
                    unstagedInsertions: unstagedCounts.insertions,
                    unstagedDeletions: unstagedCounts.deletions,
                };
            })
    );
}

interface LineCounts {
    readonly insertions: number;
    readonly deletions: number;
}

/**
 * `--numstat -z` output: `added⇥removed⇥path` per entry, or an empty path
 * followed by the old and the new one for a rename. "-" is git's marker for a
 * binary file; it has no line counts.
 */
function numstatRows(output: string): Array<LineCounts & { readonly path: string }> {
    const rows: Array<LineCounts & { readonly path: string }> = [];
    const fields = output.split("\0").values();
    for (const field of fields) {
        const [added = "", removed = "", ...rest] = field.split("\t");
        if (rest.length === 0) continue;
        const path = rest.join("\t") || renamedTo(fields);
        rows.push({ path, insertions: lineCount(added), deletions: lineCount(removed) });
    }
    return rows;
}

/** A rename's two paths come next: the old one, then the one it has now. */
function renamedTo(fields: Iterator<string>): string {
    fields.next();
    return fields.next().value ?? "";
}

const lineCount = (value: string): number => (value === "-" ? 0 : Number.parseInt(value, 10) || 0);

const countsByPath = (numstat: string): Map<string, LineCounts> =>
    new Map(numstatRows(numstat).map((row) => [row.path, row]));
