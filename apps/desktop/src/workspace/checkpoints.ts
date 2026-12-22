/**
 * Checkpoints: a snapshot of a thread's folder before and after each turn,
 * kept as hidden git refs — t3code's approach (apps/server/src/checkpointing).
 *
 * A capture stages the folder into a SCRATCH index (a copy of the real one,
 * so git's stat cache spares it re-hashing every file), writes a tree, wraps
 * it in a commit and points `refs/oren/checkpoints/<thread>/turn/<n>` at it.
 * The person's index, HEAD and branches are never touched, and the refs
 * keep the objects alive without showing up in `git branch` or `git log`.
 *
 * Everything is scoped to the folder (`-- .`), so a project that is a
 * subfolder of a bigger repository only snapshots and restores itself.
 */
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { gitLine, gitOrFail, gitResult } from "./gitExec";

/** The namespace oren's checkpoint refs live under; `git for-each-ref refs/oren/` lists them. */
export const CHECKPOINT_REF_PREFIX = "refs/oren/checkpoints";

/** Who checkpoint commits are by: they must not need the person's git identity to exist. */
const CHECKPOINT_IDENTITY = {
    GIT_AUTHOR_NAME: "oren",
    GIT_AUTHOR_EMAIL: "oren@localhost",
    GIT_COMMITTER_NAME: "oren",
    GIT_COMMITTER_EMAIL: "oren@localhost",
};

/** The ref holding a thread's folder as it was after `turnCount` turns (0 = before the first). */
export function checkpointRef(threadId: string, turnCount: number): string {
    return `${CHECKPOINT_REF_PREFIX}/${Buffer.from(threadId).toString("base64url")}/turn/${turnCount}`;
}

/**
 * Whether the folder is in a git work tree. A folder with no `.git` above it
 * is answered from the filesystem: every turn asks, and most chats outside a
 * repository should not pay a git spawn before their prompt goes out.
 */
export async function isGitRepository(cwd: string): Promise<boolean> {
    if (!hasGitAbove(cwd)) return false;
    return (await gitLine(cwd, ["rev-parse", "--is-inside-work-tree"])) === "true";
}

function hasGitAbove(cwd: string): boolean {
    for (let dir = resolve(cwd); ; dir = dirname(dir)) {
        if (existsSync(join(dir, ".git"))) return true;
        if (dirname(dir) === dir) return false;
    }
}

/** A commit of the folder as it is now, written through a scratch index; null outside a repository. */
async function snapshotCommit(cwd: string): Promise<string | null> {
    const gitDir = await gitLine(cwd, ["rev-parse", "--absolute-git-dir"]);
    if (!gitDir) return null;
    const indexPath = (await gitLine(cwd, ["rev-parse", "--path-format=absolute", "--git-path", "index"])) ?? join(gitDir, "index");
    const scratch = join(gitDir, `oren-checkpoint-index-${randomUUID()}`);
    const env = { GIT_INDEX_FILE: scratch, ...CHECKPOINT_IDENTITY };
    try {
        await mkdir(dirname(scratch), { recursive: true });
        const head = await gitLine(cwd, ["rev-parse", "--verify", "--quiet", "HEAD"]);
        const copied = await copyFile(indexPath, scratch).then(
            () => true,
            () => false,
        );
        if (!copied) await gitOrFail(cwd, head ? ["read-tree", head] : ["read-tree", "--empty"], "git read-tree", { env });
        await gitOrFail(cwd, ["add", "--all", "--", "."], "git add", { env });
        const tree = (await gitOrFail(cwd, ["write-tree"], "git write-tree", { env })).trim();
        const parent = head ? ["-p", head] : [];
        return (await gitOrFail(cwd, ["commit-tree", tree, ...parent, "-m", "oren checkpoint"], "git commit-tree", { env })).trim();
    } finally {
        await rm(scratch, { force: true });
    }
}

/** Snapshots the folder into `ref`. False outside a repository. */
export async function captureCheckpoint(cwd: string, ref: string): Promise<boolean> {
    const commit = await snapshotCommit(cwd);
    if (!commit) return false;
    await gitOrFail(cwd, ["update-ref", ref, commit], "git update-ref");
    return true;
}

async function resolveCommit(cwd: string, ref: string): Promise<string | null> {
    return gitLine(cwd, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
}

export interface DiffOptions {
    readonly ignoreWhitespace?: boolean;
}

/** The patch from one checkpoint to another, paths relative to the folder. */
export async function diffCheckpoints(cwd: string, fromRef: string, toRef: string, options: DiffOptions = {}): Promise<string> {
    const args = ["diff", "--no-color", "--no-ext-diff", "--relative", ...(options.ignoreWhitespace ? ["-w"] : []), fromRef, toRef, "--", "."];
    return gitOrFail(cwd, args, "git diff");
}

export interface CheckpointFile {
    readonly path: string;
    readonly kind: string;
    readonly additions: number;
    readonly deletions: number;
}

const KIND_BY_STATUS: Readonly<Record<string, string>> = { A: "added", D: "deleted", M: "modified", R: "renamed", T: "modified", C: "added" };

/** What changed between two checkpoints, file by file — the turn's changed-files card. */
export async function changedFiles(cwd: string, fromRef: string, toRef: string): Promise<CheckpointFile[]> {
    const [numstat, nameStatus] = await Promise.all([
        gitOrFail(cwd, ["diff", "--no-ext-diff", "--relative", "--numstat", "-z", "--no-renames", fromRef, toRef, "--", "."], "git diff"),
        gitOrFail(cwd, ["diff", "--no-ext-diff", "--relative", "--name-status", "-z", "--no-renames", fromRef, toRef, "--", "."], "git diff"),
    ]);
    const kinds = new Map<string, string>();
    const statusFields = nameStatus.split("\0");
    for (let at = 0; at + 1 < statusFields.length; at += 2) {
        kinds.set(statusFields[at + 1]!, KIND_BY_STATUS[statusFields[at]!.charAt(0)] ?? "modified");
    }
    return numstat
        .split("\0")
        .filter((record) => record !== "")
        .map((record) => {
            const [added = "0", deleted = "0", ...rest] = record.split("\t");
            const path = rest.join("\t");
            // A binary file reports "-": it changed, with no lines to count.
            return { path, kind: kinds.get(path) ?? "modified", additions: Number(added) || 0, deletions: Number(deleted) || 0 };
        });
}

/**
 * Puts the folder back the way `ref` recorded it: files it had are written
 * back, files made since are deleted. The index is left alone — what the
 * person staged stays staged, and `git status` shows the difference.
 */
export async function restoreCheckpoint(cwd: string, ref: string): Promise<boolean> {
    const target = await resolveCommit(cwd, ref);
    const now = await snapshotCommit(cwd);
    if (!target || !now) return false;
    const added = await gitOrFail(cwd, ["diff", "--no-ext-diff", "--relative", "--name-only", "-z", "--diff-filter=A", "--no-renames", target, now, "--", "."], "git diff");
    for (const path of added.split("\0").filter((entry) => entry !== "")) {
        await rm(join(cwd, path), { force: true });
    }
    const hasFiles = (await gitLine(cwd, ["ls-tree", "-r", "--name-only", target, "--", "."])) !== "";
    if (hasFiles) await gitOrFail(cwd, ["restore", "--source", target, "--worktree", "--", "."], "git restore");
    return true;
}

/** Drops checkpoint refs; the objects go with git's next gc. Missing refs are fine. */
export async function deleteCheckpointRefs(cwd: string, refs: readonly string[]): Promise<void> {
    for (const ref of refs) await gitResult(cwd, ["update-ref", "-d", ref]);
}
