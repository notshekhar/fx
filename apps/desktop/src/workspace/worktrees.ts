/**
 * Worktrees and branches: the git a "New worktree" thread needs, and the
 * branch picker's create / switch / pull.
 *
 * A worktree thread gets its own branch and working directory (t3code's
 * thread-per-worktree), so two agents never edit the same checkout. By
 * default the folder is `~/.oren/worktrees/<project>/<branch>`; Settings →
 * Worktrees can move the root.
 *
 * Removal is guarded: a worktree with uncommitted work is only removed when
 * the caller says `force` — the person confirmed it.
 */
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";

import { gitLine, gitOrFail, gitResult } from "./gitExec";

/** What new worktree branches start with unless Settings → Worktrees says otherwise. */
export const DEFAULT_BRANCH_PREFIX = "oren";

export interface CreateWorktreeInput {
    /** Any folder of the repository the worktree is added to. */
    readonly cwd: string;
    /** The branch to check out — or, with `newRefName`, the one to start from. */
    readonly refName: string;
    readonly newRefName?: string;
    readonly baseRefName?: string;
    /** Where to put it; null picks `<root>/<project>/<branch>`. */
    readonly path: string | null;
    /** The worktrees root (`~/.oren/worktrees` by default). */
    readonly root: string;
}

export interface Worktree {
    readonly path: string;
    readonly refName: string;
}

/** A branch name as a folder name: slashes and odd characters become dashes. */
export function folderNameFor(refName: string): string {
    return refName.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "worktree";
}

/** `<root>/<project folder name>/<branch as a folder>`. */
export function defaultWorktreePath(root: string, repoTop: string, refName: string): string {
    return join(root, basename(repoTop), folderNameFor(refName));
}

/**
 * A branch name with the configured prefix in place of oren's own: the
 * renderer mints `oren/1a2b3c4d`, and a custom prefix of `shekhar` makes it
 * `shekhar/1a2b3c4d`. An empty prefix drops it.
 */
export function withBranchPrefix(refName: string, prefix: string): string {
    const own = `${DEFAULT_BRANCH_PREFIX}/`;
    if (!refName.startsWith(own)) return refName;
    const rest = refName.slice(own.length);
    const trimmed = prefix.trim().replace(/\/+$/, "");
    return trimmed === "" ? rest : `${trimmed}/${rest}`;
}

/** The repository's top folder, or null outside one. */
export function repoTop(cwd: string): Promise<string | null> {
    return gitLine(cwd, ["rev-parse", "--show-toplevel"]);
}

async function requireRepoTop(cwd: string): Promise<string> {
    const top = await repoTop(cwd);
    if (!top) throw new Error(`${cwd} is not inside a git repository`);
    return top;
}

async function localBranchExists(cwd: string, refName: string): Promise<boolean> {
    return (await gitLine(cwd, ["rev-parse", "--verify", "--quiet", `refs/heads/${refName}`])) !== null;
}

/** Adds a worktree: a new branch from a base, or an existing branch checked out. */
export async function createWorktree(input: CreateWorktreeInput): Promise<Worktree> {
    const top = await requireRepoTop(input.cwd);
    const refName = input.newRefName ?? input.refName;
    const path = resolve(input.path ?? defaultWorktreePath(input.root, top, refName));
    await mkdir(dirname(path), { recursive: true });
    const args = input.newRefName
        ? ["worktree", "add", "-b", input.newRefName, path, input.baseRefName ?? input.refName]
        : ["worktree", "add", path, input.refName];
    await gitOrFail(top, args, "git worktree add");
    return { path, refName };
}

/** Whether the folder has anything a removal would lose: changes or untracked files. A gone folder has nothing. */
export async function isDirty(path: string): Promise<boolean> {
    if (!existsSync(path)) return false;
    const status = await gitLine(path, ["status", "--porcelain", "--untracked-files=normal"]);
    return status !== null && status !== "";
}

export interface RemoveWorktreeInput {
    readonly cwd: string;
    readonly path: string;
    /** The person confirmed losing uncommitted work. */
    readonly force?: boolean;
}

/**
 * Removes a worktree; refuses a dirty one without `force`. The branch is
 * kept. A folder already deleted by hand only needs git's record pruned.
 */
export async function removeWorktree(input: RemoveWorktreeInput): Promise<void> {
    if (!input.force && (await isDirty(input.path))) {
        throw new Error(`${input.path} has uncommitted changes; confirm to delete it anyway`);
    }
    const top = (await repoTop(input.cwd)) ?? input.cwd;
    if (existsSync(input.path)) {
        await gitOrFail(top, ["worktree", "remove", ...(input.force ? ["--force"] : []), input.path], "git worktree remove");
    }
    await gitResult(top, ["worktree", "prune"]);
}

/** The branch checked out in `cwd`; null when detached. */
export async function currentBranch(cwd: string): Promise<string | null> {
    const name = await gitLine(cwd, ["branch", "--show-current"]);
    return name ? name : null;
}

export async function createRef(cwd: string, refName: string, switchTo: boolean): Promise<{ refName: string }> {
    await gitOrFail(cwd, switchTo ? ["switch", "-c", refName] : ["branch", refName], "git branch");
    return { refName };
}

/**
 * Switches branch. A remote branch (`origin/feature`) with no local one is
 * checked out as a local branch tracking it, the way the picker's remote
 * rows are meant to work.
 */
export async function switchRef(cwd: string, refName: string): Promise<{ refName: string | null }> {
    const remote = await gitLine(cwd, ["rev-parse", "--verify", "--quiet", `refs/remotes/${refName}`]);
    const local = refName.split("/").slice(1).join("/");
    if (remote !== null && !(await localBranchExists(cwd, refName)) && local !== "") {
        const args = (await localBranchExists(cwd, local)) ? ["switch", local] : ["switch", "--track", refName];
        await gitOrFail(cwd, args, "git switch");
    } else {
        await gitOrFail(cwd, ["switch", refName], "git switch");
    }
    return { refName: await currentBranch(cwd) };
}

export interface PullResult {
    readonly status: "pulled" | "skipped_up_to_date";
    readonly refName: string;
    readonly upstreamRef: string | null;
}

/** Fast-forward only: a pull never makes a merge commit the person did not ask for. */
export async function pull(cwd: string): Promise<PullResult> {
    const refName = await currentBranch(cwd);
    if (!refName) throw new Error("Pull needs a branch; HEAD is detached");
    const upstreamRef = await gitLine(cwd, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"]);
    if (!upstreamRef) throw new Error(`${refName} has no upstream branch to pull from`);
    const before = await gitLine(cwd, ["rev-parse", "HEAD"]);
    await gitOrFail(cwd, ["pull", "--ff-only"], "git pull");
    const after = await gitLine(cwd, ["rev-parse", "HEAD"]);
    return { status: before === after ? "skipped_up_to_date" : "pulled", refName, upstreamRef };
}

/** Whether every commit of `refName` is already in `baseRef`. */
export async function isMergedInto(cwd: string, refName: string, baseRef: string): Promise<boolean> {
    const result = await gitResult(cwd, ["merge-base", "--is-ancestor", refName, baseRef]);
    return result.code === 0;
}

/** The repository's default branch: origin's HEAD, else main or master. */
export async function defaultBranch(cwd: string): Promise<string | null> {
    const remoteHead = await gitLine(cwd, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
    if (remoteHead) return remoteHead.replace(/^origin\//, "");
    for (const candidate of ["main", "master"]) if (await localBranchExists(cwd, candidate)) return candidate;
    return null;
}

/** Every worktree of the repository, with the branch each has checked out. */
export async function listWorktrees(cwd: string): Promise<Worktree[]> {
    const out = await gitLine(cwd, ["worktree", "list", "--porcelain"]);
    if (!out) return [];
    return out.split("\n\n").flatMap((block) => {
        const path = /^worktree (.+)$/m.exec(block)?.[1];
        const branch = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1];
        return path && branch ? [{ path, refName: branch }] : [];
    });
}
