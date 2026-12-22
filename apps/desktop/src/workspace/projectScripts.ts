/**
 * Running `oren.json` scripts outside a terminal tab: setup when a worktree is
 * created, settle when a thread settles in one (t3code's `runOnWorktreeCreate`
 * and `runOnSettle`).
 *
 * These are called by oren's code, not a person, so there may be no window to
 * hold a terminal: each script runs in the user's login shell, in the
 * worktree, with `OREN_PROJECT_ROOT` and `OREN_WORKTREE_PATH` set, and its exit
 * code and the tail of its output come back to the caller.
 */
import { spawn } from "node:child_process";

import { readProjectConfig, type ProjectScript } from "./projectConfig";
import { paneEnv, paneShell } from "./terminalShell";

export interface ScriptResult {
    readonly exitCode: number | null;
    /** The end of stdout and stderr together. */
    readonly output: string;
}

export interface ScriptRun {
    readonly script: ProjectScript;
    /** Settled when the script ends; already settled for a blocking setup script. */
    readonly result: Promise<ScriptResult>;
}

/** Runs one command; a seam so a test can count runs without a shell. */
export type ScriptRunner = (command: string, cwd: string, env: Record<string, string>) => Promise<ScriptResult>;

/** Enough of a failing install's log to see why. */
const OUTPUT_TAIL_CHARS = 16 * 1024;

/**
 * Runs the project's `runOnWorktreeCreate` scripts in a new worktree, in
 * file order. Resolves once every blocking (`"async": false`) script has
 * ended; async ones are started and keep running, their `result` pending.
 * For part A's worktree creation to call right after `git worktree add`.
 */
export async function runSetupScripts(
    projectCwd: string,
    worktreeCwd: string,
    run: ScriptRunner = runInLoginShell,
): Promise<ScriptRun[]> {
    const { scripts } = await readProjectConfig(projectCwd);
    const env = scriptEnv(projectCwd, worktreeCwd);
    const runs: ScriptRun[] = [];
    for (const script of scripts.filter((entry) => entry.runOnWorktreeCreate)) {
        const result = run(script.command, worktreeCwd, env);
        if (!script.async) await result;
        runs.push({ script, result });
    }
    return runs;
}

/** Settle scripts run one at a time across oren, as t3code's do. */
let settleQueue: Promise<unknown> = Promise.resolve();

/**
 * Runs the project's `runOnSettle` scripts in a thread's worktree once it
 * settles — never in the main checkout, which the caller must not pass.
 */
export function runSettleScripts(
    projectCwd: string,
    worktreeCwd: string,
    run: ScriptRunner = runInLoginShell,
): Promise<ScriptRun[]> {
    const next = settleQueue.then(async () => {
        const { scripts } = await readProjectConfig(projectCwd);
        const env = scriptEnv(projectCwd, worktreeCwd);
        const runs: ScriptRun[] = [];
        for (const script of scripts.filter((entry) => entry.runOnSettle)) {
            const result = run(script.command, worktreeCwd, env);
            await result;
            runs.push({ script, result });
        }
        return runs;
    });
    settleQueue = next.catch(() => undefined);
    return next;
}

export function scriptEnv(projectCwd: string, worktreeCwd: string): Record<string, string> {
    return paneEnv({ OREN_PROJECT_ROOT: projectCwd, OREN_WORKTREE_PATH: worktreeCwd });
}

function runInLoginShell(command: string, cwd: string, env: Record<string, string>): Promise<ScriptResult> {
    const { shell, args } = paneShell();
    return new Promise((resolve) => {
        let output = "";
        const keep = (chunk: Buffer) => {
            output = (output + chunk.toString("utf8")).slice(-OUTPUT_TAIL_CHARS);
        };
        const child = spawn(shell, [...args, "-c", command], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
        child.stdout.on("data", keep);
        child.stderr.on("data", keep);
        child.on("error", (error) => resolve({ exitCode: null, output: `${output}${error.message}` }));
        child.on("close", (exitCode) => resolve({ exitCode, output }));
    });
}
