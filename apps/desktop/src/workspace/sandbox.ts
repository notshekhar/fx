/**
 * The Script Sandbox's runner: one JavaScript or TypeScript snippet, run as a
 * child process in the folder the thread works in, its stdout and stderr
 * streamed back as they arrive.
 *
 * The script runs on oren's own Node — the Electron binary started with
 * `ELECTRON_RUN_AS_NODE` — so it needs nothing installed and behaves the same
 * on every machine. That Node (24) strips TypeScript types itself, and
 * `--experimental-transform-types` covers the rest (enums, namespaces), so no
 * transpiler ships with the app.
 *
 * The snippet is written to its own temp folder with no package.json, so Node
 * decides ESM or CommonJS from the code itself: `import` and `require`
 * snippets both run as written.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

export type SandboxLanguage = "javascript" | "typescript";

export interface SandboxRunInput {
    /** Chosen by the renderer, so it can match events to the run before `run` resolves. */
    readonly runId: string;
    readonly language: SandboxLanguage;
    readonly code: string;
    /** Where the script runs, so relative paths read the project; the home folder when the thread has none. */
    readonly cwd?: string | null;
}

export type SandboxEvent =
    | { readonly runId: string; readonly type: "output"; readonly stream: "stdout" | "stderr"; readonly text: string }
    | {
          readonly runId: string;
          readonly type: "exit";
          readonly code: number | null;
          readonly signal: string | null;
          readonly durationMs: number;
          /** The run printed more than MAX_OUTPUT_BYTES and was stopped. */
          readonly truncated: boolean;
      };

/** How the script is started: which binary, with which arguments and environment. */
export interface SandboxRuntime {
    readonly command: string;
    readonly args: (scriptPath: string) => readonly string[];
    readonly env: NodeJS.ProcessEnv;
}

/**
 * Output past this is dropped and the run stopped. A `while (true)
 * console.log()` would otherwise flood IPC and the console until the app
 * stalls; 1 MB is far more than anyone reads in a console.
 */
export const MAX_OUTPUT_BYTES = 1024 * 1024;

/** How long a stopped script gets to exit before it is killed outright. */
const KILL_GRACE_MS = 2000;

/**
 * How long a run that exited waits for its output pipes to close. Whatever is
 * still in them arrives well within this; past it, something outside the run
 * holds them, and the run ends anyway.
 */
const CLOSE_GRACE_MS = 1000;

const SCRIPT_FILE: Record<SandboxLanguage, string> = {
    javascript: "script.js",
    typescript: "script.ts",
};

/** Electron's variables, which the script's own children must not inherit (see terminalShell.ts). */
const ELECTRON_ENV = ["ELECTRON_RUN_AS_NODE", "ELECTRON_NO_ATTACH_CONSOLE", "ELECTRON_NO_ASAR"];

/**
 * Runs before the script and drops the variable that made the binary Node, so
 * whatever the script spawns (another Electron app, oren itself) starts normally.
 */
const FORGET_RUN_AS_NODE = "data:text/javascript,delete process.env.ELECTRON_RUN_AS_NODE";

/**
 * Runs before the script and makes its stdout and stderr blocking, as Node's
 * are on macOS. MEASURED on Linux (2026-12-20): Electron-as-Node writes to a
 * pipe asynchronously, so a script printing in a loop never lets them flush —
 * output stopped at ~200 KB while the script queued the rest in memory
 * (2.1 GB and climbing), and the 1 MB cut-off never fired. Blocking, a
 * flooding script waits on the pipe and is cut off like anywhere else.
 */
const BLOCKING_OUTPUT = `data:text/javascript,${encodeURIComponent(
    "for (const stream of [process.stdout, process.stderr]) stream._handle?.setBlocking?.(true);",
)}`;

/** oren's own binary, run as Node. */
export function electronNodeRuntime(execPath: string, env: NodeJS.ProcessEnv): SandboxRuntime {
    const base = Object.fromEntries(Object.entries(env).filter(([key]) => !ELECTRON_ENV.includes(key)));
    return {
        command: execPath,
        args: (scriptPath) => [
            "--experimental-transform-types",
            "--disable-warning=ExperimentalWarning",
            "--import",
            FORGET_RUN_AS_NODE,
            "--import",
            BLOCKING_OUTPUT,
            scriptPath,
        ],
        // The console draws plain text; colour codes would show as junk.
        env: { ...base, ELECTRON_RUN_AS_NODE: "1", NO_COLOR: "1", FORCE_COLOR: "0" },
    };
}

interface ActiveRun {
    readonly child: ChildProcess;
    readonly folder: string;
    readonly startedAt: number;
    outputBytes: number;
    truncated: boolean;
    finished: boolean;
    killTimer: ReturnType<typeof setTimeout> | null;
    closeTimer: ReturnType<typeof setTimeout> | null;
}

export class ScriptSandbox {
    readonly #runtime: SandboxRuntime;
    readonly #emit: (event: SandboxEvent) => void;
    readonly #runs = new Map<string, ActiveRun>();

    constructor(runtime: SandboxRuntime, emit: (event: SandboxEvent) => void) {
        this.#runtime = runtime;
        this.#emit = emit;
    }

    async run(input: SandboxRunInput): Promise<{ readonly runId: string }> {
        const folder = await mkdtemp(join(tmpdir(), "oren-sandbox-"));
        const scriptPath = join(folder, SCRIPT_FILE[input.language]);
        await writeFile(scriptPath, input.code);
        const child = spawn(this.#runtime.command, [...this.#runtime.args(scriptPath)], {
            cwd: input.cwd || homedir(),
            env: this.#runtime.env,
            stdio: ["ignore", "pipe", "pipe"],
            // Its own process group, so Stop also ends anything the script started.
            detached: process.platform !== "win32",
        });
        const run: ActiveRun = {
            child,
            folder,
            startedAt: Date.now(),
            outputBytes: 0,
            truncated: false,
            finished: false,
            killTimer: null,
            closeTimer: null,
        };
        this.#runs.set(input.runId, run);
        this.#pipe(input.runId, run, "stdout");
        this.#pipe(input.runId, run, "stderr");
        child.on("error", (error) => this.#forward(input.runId, run, "stderr", `${error.message}\n`));
        // The run ends when its output pipes close. Anything the script started
        // and left behind would hold them open, so it goes with the script; and
        // whatever else might hold them, the run ends shortly after its process.
        child.on("exit", (code, signal) => {
            killGroup(child.pid, "SIGKILL");
            run.closeTimer = setTimeout(() => this.#finish(input.runId, run, code, signal), CLOSE_GRACE_MS);
        });
        child.on("close", (code, signal) => this.#finish(input.runId, run, code, signal));
        return { runId: input.runId };
    }

    /** Stops a run: a polite signal first, then a kill if it ignores it. */
    kill(runId: string): void {
        const run = this.#runs.get(runId);
        if (!run || run.killTimer) return;
        signalGroup(run.child, "SIGTERM");
        run.killTimer = setTimeout(() => signalGroup(run.child, "SIGKILL"), KILL_GRACE_MS);
    }

    /** The host is going away; nothing it started may outlive it. */
    killAll(): void {
        for (const run of this.#runs.values()) signalGroup(run.child, "SIGKILL");
    }

    #pipe(runId: string, run: ActiveRun, stream: "stdout" | "stderr"): void {
        run.child[stream]?.setEncoding("utf8");
        run.child[stream]?.on("data", (text: string) => this.#forward(runId, run, stream, text));
    }

    #forward(runId: string, run: ActiveRun, stream: "stdout" | "stderr", text: string): void {
        if (run.truncated) return;
        run.outputBytes += Buffer.byteLength(text);
        if (run.outputBytes > MAX_OUTPUT_BYTES) {
            this.#cutOff(run);
            return;
        }
        this.#emit({ runId, type: "output", stream, text });
    }

    /**
     * A run printing past the limit: nothing more is read, and it is killed
     * outright — a script flooding the console gets no grace, and with no
     * reader its next write fails too.
     */
    #cutOff(run: ActiveRun): void {
        run.truncated = true;
        run.child.stdout?.destroy();
        run.child.stderr?.destroy();
        signalGroup(run.child, "SIGKILL");
    }

    #finish(runId: string, run: ActiveRun, code: number | null, signal: NodeJS.Signals | null): void {
        if (run.finished) return;
        run.finished = true;
        if (run.killTimer) clearTimeout(run.killTimer);
        if (run.closeTimer) clearTimeout(run.closeTimer);
        run.child.stdout?.destroy();
        run.child.stderr?.destroy();
        if (this.#runs.get(runId) === run) this.#runs.delete(runId);
        void rm(run.folder, { recursive: true, force: true });
        this.#emit({
            runId,
            type: "exit",
            code,
            signal,
            durationMs: Date.now() - run.startedAt,
            truncated: run.truncated,
        });
    }
}

/**
 * Signals a run that is still going: the script and everything it started,
 * or the script alone where it has no group of its own to signal.
 */
function signalGroup(child: ChildProcess, signal: NodeJS.Signals): void {
    if (child.exitCode !== null || child.signalCode !== null) return;
    if (!killGroup(child.pid, signal)) child.kill(signal);
}

/** Signals a run's process group, which outlives the script while anything in it is alive. Whether it could. */
function killGroup(pid: number | undefined, signal: NodeJS.Signals): boolean {
    if (pid === undefined || process.platform === "win32") return false;
    try {
        process.kill(-pid, signal);
        return true;
    } catch {
        return false;
    }
}
