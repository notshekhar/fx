import { isInsideWorkTree, readGit } from "./run";

export interface GitRef {
    readonly name: string;
    readonly isRemote: boolean;
    readonly remoteName?: string;
    readonly current: boolean;
    readonly isDefault: boolean;
    readonly worktreePath: string | null;
}

export interface GitRefs {
    readonly refs: readonly GitRef[];
    readonly isRepo: boolean;
    readonly hasPrimaryRemote: boolean;
    readonly totalCount: number;
}

/** The branch the remote's HEAD points at, else the conventional fallbacks. */
export async function defaultBranch(cwd: string, names: ReadonlySet<string>): Promise<string | null> {
    const head = await readGit(cwd, ["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
    const fromRemote = head?.trim().replace(/^origin\//, "");
    if (fromRemote) return fromRemote;
    for (const candidate of ["main", "master"]) if (names.has(candidate)) return candidate;
    return null;
}

/** Which worktree has each branch checked out, from `worktree list --porcelain`. */
function worktreesByBranch(porcelain: string): Map<string, string> {
    const worktreeByBranch = new Map<string, string>();
    let currentWorktree: string | null = null;
    for (const line of porcelain.split("\n")) {
        if (line.startsWith("worktree ")) currentWorktree = line.slice("worktree ".length).trim();
        else if (line.startsWith("branch ") && currentWorktree) {
            worktreeByBranch.set(line.slice("branch refs/heads/".length).trim(), currentWorktree);
        }
    }
    return worktreeByBranch;
}

export async function listRefs(cwd: string): Promise<GitRefs> {
    if (!(await isInsideWorkTree(cwd))) {
        return { refs: [], isRepo: false, hasPrimaryRemote: false, totalCount: 0 };
    }

    const [branchOutput, remoteOutput, worktreeOutput] = await Promise.all([
        // %(HEAD) is "*" for the checked-out branch — cheaper and more reliable
        // than a second rev-parse, and correct in a detached worktree.
        readGit(cwd, [
            "for-each-ref",
            "--format=%(HEAD)%09%(refname:short)%09%(refname:rstrip=-2)",
            "refs/heads",
            "refs/remotes",
        ]),
        readGit(cwd, ["remote"]),
        readGit(cwd, ["worktree", "list", "--porcelain"]),
    ]);

    const worktreeByBranch = worktreesByBranch(worktreeOutput ?? "");
    const rows = (branchOutput ?? "")
        .split("\n")
        .filter((line) => line.trim() !== "")
        .map((line) => {
            const [head = "", name = "", kind = ""] = line.split("\t");
            return { current: head === "*", name, isRemote: kind === "refs/remotes" };
        })
        // origin/HEAD is a symbolic alias, not a branch anyone means to check out.
        .filter((row) => row.name !== "" && !row.name.endsWith("/HEAD"));

    const localNames = new Set(rows.filter((row) => !row.isRemote).map((row) => row.name));
    const fallbackDefault = await defaultBranch(cwd, localNames);

    const refs: GitRef[] = rows.map((row) => {
        const remoteName = row.isRemote ? row.name.slice(0, row.name.indexOf("/")) : undefined;
        return {
            name: row.name,
            isRemote: row.isRemote,
            ...(remoteName === undefined ? {} : { remoteName }),
            current: row.current,
            isDefault: !row.isRemote && row.name === fallbackDefault,
            worktreePath: worktreeByBranch.get(row.name) ?? null,
        };
    });

    return {
        refs,
        isRepo: true,
        hasPrimaryRemote: (remoteOutput ?? "").trim() !== "",
        totalCount: refs.length,
    };
}

/** Branches worth guessing at when nothing configured says what the base is. */
const BASE_BRANCH_CANDIDATES = ["main", "master", "develop"] as const;

async function refExists(cwd: string, ref: string): Promise<boolean> {
    return (await readGit(cwd, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`])) !== null;
}

/**
 * What "the branch changes" are measured against.
 *
 * The upstream is the honest answer when there is one. Without it this walks
 * an explicitly configured merge base,
 * then the remote's default branch, then the conventional names — preferring
 * the remote copy of each, because a stale local `main` makes the diff claim
 * changes that were merged weeks ago.
 */
export async function baseBranchFor(cwd: string, branch: string | null): Promise<string | null> {
    if (!branch) return null;

    const upstream = await readGit(cwd, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"]);
    const tracked = upstream?.trim();
    // A branch tracking its own remote copy would diff against itself.
    if (tracked && tracked !== `origin/${branch}` && (await refExists(cwd, tracked))) return tracked;

    const configured = (await readGit(cwd, ["config", "--get", `branch.${branch}.gh-merge-base`]))?.trim();
    const fromRemote = await defaultBranch(cwd, new Set<string>());
    for (const raw of [configured, fromRemote, ...BASE_BRANCH_CANDIDATES]) {
        const candidate = raw?.replace(/^origin\//, "").trim();
        if (!candidate || candidate === branch) continue;
        if (await refExists(cwd, `origin/${candidate}`)) return `origin/${candidate}`;
        if (await refExists(cwd, candidate)) return candidate;
    }
    return null;
}
