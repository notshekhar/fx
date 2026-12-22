/**
 * Checking a pull request out for a thread: in the project folder ("local")
 * or in a worktree of its own ("worktree"), like t3code's PR threads.
 *
 * `gh pr view` resolves the number, URL or branch the person typed; the PR's
 * head comes from `pull/<n>/head`, which works for forks too.
 */
import { gh, ghError } from "./sourceControl";
import { createWorktree, listWorktrees, repoTop } from "./worktrees";
import { gitLine, gitOrFail } from "./gitExec";

export interface ResolvedPullRequest {
    readonly number: number;
    readonly title: string;
    readonly url: string;
    readonly baseBranch: string;
    readonly headBranch: string;
    readonly state: "open" | "closed" | "merged";
}

export async function resolvePullRequest(cwd: string, reference: string): Promise<ResolvedPullRequest> {
    const result = await gh(["pr", "view", reference, "--json", "number,title,url,baseRefName,headRefName,state"], { cwd });
    if (!result.ok) throw ghError("gh pr view", result);
    const pr = JSON.parse(result.stdout) as {
        number: number;
        title: string;
        url: string;
        baseRefName: string;
        headRefName: string;
        state: string;
    };
    const state = pr.state.toLowerCase();
    return {
        number: pr.number,
        title: pr.title,
        url: pr.url,
        baseBranch: pr.baseRefName,
        headBranch: pr.headRefName,
        state: state === "merged" || state === "closed" ? state : "open",
    };
}

export interface PreparePullRequestInput {
    readonly cwd: string;
    readonly reference: string;
    readonly mode: "local" | "worktree";
    /** The worktrees root (`~/.oren/worktrees`). */
    readonly root: string;
}

export interface PreparedPullRequest {
    readonly pullRequest: ResolvedPullRequest;
    readonly branch: string;
    readonly worktreePath: string | null;
}

export async function preparePullRequestThread(input: PreparePullRequestInput): Promise<PreparedPullRequest> {
    const pullRequest = await resolvePullRequest(input.cwd, input.reference);
    if (input.mode === "local") {
        const checkout = await gh(["pr", "checkout", String(pullRequest.number)], { cwd: input.cwd, timeoutMs: 120_000 });
        if (!checkout.ok) throw ghError("gh pr checkout", checkout);
        const branch = (await gitLine(input.cwd, ["branch", "--show-current"])) || pullRequest.headBranch;
        return { pullRequest, branch, worktreePath: null };
    }
    const top = (await repoTop(input.cwd)) ?? input.cwd;
    const branch = pullRequest.headBranch;
    // Already checked out in a worktree: that worktree is the PR's.
    const existing = (await listWorktrees(top)).find((worktree) => worktree.refName === branch);
    if (existing) return { pullRequest, branch, worktreePath: existing.path };
    const hasLocal = (await gitLine(top, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`])) !== null;
    if (!hasLocal) await gitOrFail(top, ["fetch", "origin", `pull/${pullRequest.number}/head:${branch}`], "git fetch");
    const worktree = await createWorktree({ cwd: top, refName: branch, path: null, root: input.root });
    return { pullRequest, branch, worktreePath: worktree.path };
}
