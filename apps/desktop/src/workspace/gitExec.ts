/**
 * git for the writes that must report why they failed — worktrees, refs,
 * checkpoints. `git.ts`'s `readGit` answers null on any failure, which is
 * right for a status panel and wrong for "create this worktree".
 *
 * Every call takes a spawn slot from `withGitSlot`, so these share the same
 * ceiling as the status reads (see MAX_CONCURRENT_GIT on why that matters).
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";

import { withGitSlot } from "./git";

/** Worktree adds and checkpoint captures hash files; give them room on a big repo. */
const GIT_WRITE_TIMEOUT_MS = 120_000;
const MAX_BUFFER_BYTES = 64 * 1024 * 1024;

export interface GitResult {
    readonly code: number;
    readonly stdout: string;
    readonly stderr: string;
}

export interface GitExecOptions {
    /** Extra environment, e.g. GIT_INDEX_FILE for a checkpoint's scratch index. */
    readonly env?: Readonly<Record<string, string>>;
    readonly timeoutMs?: number;
}

/** Runs git and answers with its exit code instead of throwing. */
export function gitResult(cwd: string, args: readonly string[], options: GitExecOptions = {}): Promise<GitResult> {
    return withGitSlot(
        () =>
            new Promise<GitResult>((resolve, reject) => {
                execFile(
                    "git",
                    [...args],
                    {
                        cwd,
                        timeout: options.timeoutMs ?? GIT_WRITE_TIMEOUT_MS,
                        maxBuffer: MAX_BUFFER_BYTES,
                        // No pager, no editor, no credential prompt: any of them would
                        // hang a process with nothing on screen to explain it.
                        env: {
                            ...process.env,
                            GIT_PAGER: "cat",
                            GIT_EDITOR: "true",
                            GIT_TERMINAL_PROMPT: "0",
                            ...options.env,
                        },
                    },
                    (error, stdout, stderr) => {
                        const code = (error as { code?: unknown } | null)?.code;
                        if (error && typeof code !== "number") {
                            reject(code === "ENOENT" ? missingError(cwd) : error);
                            return;
                        }
                        resolve({ code: typeof code === "number" ? code : 0, stdout, stderr });
                    },
                );
            }),
    );
}

/** Spawn's ENOENT means either the folder or git itself is missing; say which. */
function missingError(cwd: string): Error {
    return new Error(existsSync(cwd) ? "git is not installed or not on PATH" : `${cwd} does not exist`);
}

/** Runs git and returns stdout, throwing git's own message when it fails. */
export async function gitOrFail(
    cwd: string,
    args: readonly string[],
    operation: string,
    options: GitExecOptions = {},
): Promise<string> {
    const result = await gitResult(cwd, args, options);
    if (result.code !== 0) {
        const detail = result.stderr.trim() || result.stdout.trim() || `exit code ${result.code}`;
        throw new Error(`${operation} failed: ${detail}`);
    }
    return result.stdout;
}

/** stdout trimmed, or null when git exits non-zero ("no such ref" is an answer). */
export async function gitLine(cwd: string, args: readonly string[], options: GitExecOptions = {}): Promise<string | null> {
    const result = await gitResult(cwd, args, options);
    return result.code === 0 ? result.stdout.trim() : null;
}
