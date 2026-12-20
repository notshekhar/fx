/**
 * The diff panel's Commits source (t3code): the newest local commits, and
 * one commit's patch at a time.
 */
import { gitOrFail, gitResult } from "./gitExec";

/** t3code shows the newest 100; older history is what `git log` is for. */
export const COMMIT_LIST_LIMIT = 100;

export interface CommitSummary {
    readonly sha: string;
    readonly subject: string;
    readonly author: string;
    /** ISO 8601. */
    readonly date: string;
}

/** Fields joined by a unit separator, records by a record separator: subjects may hold anything else. */
const FORMAT = "%H%x1f%s%x1f%an%x1f%aI%x1e";

export async function listCommits(cwd: string, limit = COMMIT_LIST_LIMIT): Promise<CommitSummary[]> {
    const result = await gitResult(cwd, ["log", `--max-count=${Math.min(limit, COMMIT_LIST_LIMIT)}`, `--format=${FORMAT}`]);
    // A repository with no commits yet has an empty history, not an error.
    if (result.code !== 0) return [];
    return result.stdout
        .split("\x1e")
        .map((record) => record.trim())
        .filter((record) => record !== "")
        .map((record) => {
            const [sha = "", subject = "", author = "", date = ""] = record.split("\x1f");
            return { sha, subject, author, date };
        });
}

/** The commit's own changes, against its first parent (the empty tree for a root commit). */
export async function commitPatch(cwd: string, sha: string, options: { ignoreWhitespace?: boolean } = {}): Promise<string> {
    if (!/^[0-9a-f]{7,64}$/i.test(sha)) throw new Error(`${sha} is not a commit id`);
    const args = ["show", "--no-color", "--no-ext-diff", "--format=", "--relative", ...(options.ignoreWhitespace ? ["-w"] : []), sha, "--", "."];
    return gitOrFail(cwd, args, "git show");
}
