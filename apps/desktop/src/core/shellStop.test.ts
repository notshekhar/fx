import { describe, expect, test } from "bun:test";
import { spawn, spawnSync } from "node:child_process";

import { findShellProcess, parseProcessTable, quoteForEval, stopBackgroundShell, type ProcessRow } from "./shellStop";

/** The shape Claude Code gives a background Bash (measured 2026-12-20). */
function claudeShellLine(command: string): string {
    return `/bin/zsh -c source /tmp/snap.sh 2>/dev/null || true && eval ${quoteForEval(command)} < /dev/null && pwd -P >| /tmp/cwd`;
}

describe("findShellProcess", () => {
    const rows: ProcessRow[] = [
        { pid: 10, ppid: 1, pgid: 10, command: "node claude-agent-acp" },
        { pid: 11, ppid: 10, pgid: 10, command: "claude" },
        { pid: 12, ppid: 11, pgid: 12, command: claudeShellLine("npm run dev -- --port '3000'") },
        { pid: 13, ppid: 12, pgid: 12, command: "node vite npm run dev -- --port '3000'" },
        // The same command elsewhere on the machine — never oren's to stop.
        { pid: 50, ppid: 1, pgid: 50, command: claudeShellLine("npm run dev -- --port '3000'") },
    ];

    test("picks the shell under the adapter, not its children or a stranger", () => {
        expect(findShellProcess(rows, 10, "npm run dev -- --port '3000'")?.pid).toBe(12);
    });

    test("finds nothing outside the adapter's tree", () => {
        expect(findShellProcess(rows, 999, "npm run dev -- --port '3000'")).toBeNull();
    });
});

describe("a shell whose PID the agent named (opencode)", () => {
    const rows: ProcessRow[] = [
        { pid: 20, ppid: 1, pgid: 20, command: "opencode acp" },
        { pid: 21, ppid: 20, pgid: 20, command: "opencode worker" },
        { pid: 22, ppid: 21, pgid: 22, command: "/bin/zsh +o nomatch -c sleep 60" },
        { pid: 60, ppid: 1, pgid: 60, command: "/bin/zsh +o nomatch -c sleep 60" },
    ];
    const stop = async (pid: number) => {
        const stopped: number[] = [];
        const outcome = await stopBackgroundShell({
            adapterPid: 20,
            command: "sleep 60",
            pid,
            listProcesses: async () => rows,
            terminate: (shell) => void stopped.push(shell.pid),
        });
        return { outcome, stopped };
    };

    test("stops that process when it is the adapter's", async () => {
        expect(await stop(22)).toEqual({ outcome: "stopped", stopped: [22] });
    });

    test("leaves a PID outside the adapter's tree alone", async () => {
        expect(await stop(60)).toEqual({ outcome: "not-found", stopped: [] });
    });
});

test("parseProcessTable reads ps output", () => {
    expect(parseProcessTable("  12   11   12 /bin/zsh -c eval 'x'\n")).toEqual([
        { pid: 12, ppid: 11, pgid: 12, command: "/bin/zsh -c eval 'x'" },
    ]);
});

const hasZsh = spawnSync("/bin/zsh", ["-c", "true"]).status === 0;

/** Whether any process still runs this exact text, by the real process table. */
function stillRunning(marker: string): boolean {
    const out = spawnSync("ps", ["-Aww", "-o", "command="]).stdout.toString();
    return out.split("\n").some((line) => line.includes(marker) && !line.includes("ps -Aww"));
}

describe.skipIf(!hasZsh)("stopBackgroundShell against real processes", () => {
    test("ends the shell's whole group, its sleeping child included", async () => {
        // This test process stands in for the adapter: the shell is its child,
        // leading its own group the way Claude spawns them.
        const command = "sleep 41.5; echo oren-stop-test";
        const shell = spawn("/bin/zsh", ["-c", `eval ${quoteForEval(command)} < /dev/null`], {
            detached: true,
            stdio: "ignore",
        });
        const exited = new Promise<string | null>((done) => shell.on("exit", (_code, signal) => done(signal)));
        await waitFor(() => stillRunning("sleep 41.5"));

        const outcome = await stopBackgroundShell({ adapterPid: process.pid, command });

        expect(outcome).toBe("stopped");
        expect(await exited).toBe("SIGTERM");
        await waitFor(() => !stillRunning("sleep 41.5"));
        expect(stillRunning("sleep 41.5")).toBe(false);
    });

    test("a command nobody under the adapter runs is not-found", async () => {
        expect(await stopBackgroundShell({ adapterPid: process.pid, command: "never-started-oren-cmd" })).toBe("not-found");
    });
});

async function waitFor(check: () => boolean, timeoutMs = 3000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (!check() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
}
